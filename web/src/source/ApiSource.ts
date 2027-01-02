import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Match,
	Place,
	ProfileDraft,
	ScanResult,
} from "../model/types";
import {
	actionPath,
	isKnownExtension,
	type UiExtension,
} from "../model/uiExtension";
import type {
	ApiFeedStatus,
	ApiMatches,
	ApiOfferDetail,
	ApiQueueResult,
	ApiUiExtensions,
	Problem,
} from "./api";
import { ProfileMissingError, type HomeSource } from "./HomeSource";
import { toDeckCard, wantsViewing } from "./toDeckCard";

const PAGE_SIZE = 20;
const QUEUE_LIMIT = 1000;

/** Where homes wait for my answer: new ones first, then what an agent kept or left open. */
const DECK_VIEWS = ["to-evaluate", "shortlisted", "held", "screened"];
const OPEN_STATUSES = ["none", "viewed"];
const CLOSED_STATUSES = ["let", "sold", "gone"];

/** Talks to the housing-ops HTTP API from the same origin. */
export class ApiSource implements HomeSource {
	private readonly listeners = new Set<() => void>();
	/** Offers already read; a write to one forgets it. */
	private readonly homes = new Map<string, Promise<DeckCard>>();
	/** The last write: the next one waits for it, so an undo never overtakes its vote. */
	private writing: Promise<unknown> = Promise.resolve();

	constructor() {
		if (typeof window !== "undefined") {
			const notify = () => this.notify();
			window.addEventListener("focus", notify);
			window.addEventListener("visibilitychange", () => {
				if (document.visibilityState === "visible") notify();
			});
		}
	}

	async deck(): Promise<Deck> {
		const feed = await this.request<ApiFeedStatus>("/me/feed");
		if (feed.unjudged < PAGE_SIZE)
			await this.request("/me/feed/fill", { method: "POST" });
		const ids = new Set<string>();
		for (const view of DECK_VIEWS) {
			if (ids.size >= PAGE_SIZE) break;
			const queue = await this.request<ApiQueueResult>(
				`/me/queue?status=${view}&limit=${QUEUE_LIMIT}`,
			);
			for (const { id, userStatus } of queue.offers)
				if (OPEN_STATUSES.includes(userStatus)) ids.add(id);
		}
		return {
			cards: await Promise.all(
				[...ids].slice(0, PAGE_SIZE).map((id) => this.home(id)),
			),
		};
	}

	home(id: string): Promise<DeckCard> {
		const known = this.homes.get(id);
		if (known) return known;
		const card = this.request<ApiOfferDetail>(offerPath(id)).then(
			toDeckCard,
		);
		this.homes.set(id, card);
		card.catch(() => this.homes.delete(id));
		return card;
	}

	async liked(): Promise<DeckCard[]> {
		const { stats } = await this.digest();
		return Promise.all(
			stats.favorited.offers.map((offer) => this.home(offer.id)),
		);
	}

	async matches(): Promise<Match[]> {
		const { matches } = await this.request<ApiMatches>("/me/matches");
		return Promise.all(
			matches.map(async ({ offer, likedBy }) => ({
				card: {
					...(await this.home(offer.id)),
					viewingRequested: wantsViewing(offer),
				},
				likedBy: likedBy.map((person) => ({
					name: person.name,
					viewingRequested: wantsViewing(person),
				})),
				closed: CLOSED_STATUSES.includes(offer.marketStatus ?? ""),
			})),
		);
	}

	vote(card: DeckCard, choice: Choice): Promise<void> {
		return choice === "pass"
			? this.answer(card, "rejected", "reject", "Passed in the deck")
			: this.answer(
					card,
					choice === "favourite" ? "starred" : "favorited",
					"screened",
					"Liked in the deck",
				);
	}

	undo(card: DeckCard): Promise<void> {
		return this.answer(card, "viewed", "hold", "Vote taken back");
	}

	requestViewing(card: DeckCard): Promise<void> {
		return this.answer(
			card,
			"viewing-requested",
			"screened",
			"Viewing requested in the app",
		);
	}

	async digest(): Promise<Digest> {
		return this.request<Digest>("/me/digest");
	}

	async createProfile(input: ProfileDraft): Promise<void> {
		await this.request("/me/profile", {
			method: "POST",
			body: JSON.stringify({
				market: input.market,
				country: input.country,
				budget: input.budget,
				areas: input.areas,
				gate: input.gate,
				recheckHours: 48,
			}),
		});
		this.notify();
	}

	async setPlace(place: Place | null): Promise<void> {
		await this.request("/me/profile", {
			method: "PUT",
			body: JSON.stringify({ path: "place", value: place }),
		});
	}

	async scan(): Promise<ScanResult> {
		const result = await this.request<ScanResult>("/admin/scan", {
			method: "POST",
			body: JSON.stringify({}),
		});
		this.notify();
		return result;
	}

	async uiExtensions(): Promise<UiExtension[]> {
		try {
			const { extensions } =
				await this.request<ApiUiExtensions>("/me/ui-extensions");
			return extensions.filter(isKnownExtension);
		} catch {
			// The app is whole without them.
			return [];
		}
	}

	async runUiAction(offerId: string, extension: UiExtension): Promise<void> {
		const { method, body = {} } = extension.action;
		await this.request(actionPath(extension, offerId), {
			method,
			body: JSON.stringify(body),
		});
		this.homes.delete(offerId);
		this.notify();
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);
		return () => this.listeners.delete(listener);
	}

	/**
	 * Records my reaction and, where no agent has judged the home, the triage it amounts to:
	 * the feed only takes new homes in as the old ones are judged.
	 */
	private answer(
		{ home, judged }: DeckCard,
		action: string,
		verdict: string,
		reason: string,
	): Promise<void> {
		const post = (path: string, body: object) =>
			this.request(`${offerPath(home.id)}/${path}`, {
				method: "POST",
				body: JSON.stringify(body),
			});
		const written = this.writing.then(async () => {
			// The triage goes first: a reaction left alone would hide the home and count as a like.
			if (!judged)
				await post("verdict", { tier: "triage", verdict, reason });
			await post("interactions", { action, reason });
			this.homes.delete(home.id);
			this.notify();
		});
		this.writing = written.catch(() => {});
		return written;
	}

	private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
		const headers = new Headers(init.headers);
		if (init.body !== undefined && !headers.has("content-type"))
			headers.set("content-type", "application/json");
		const response = await fetch(path, {
			credentials: "same-origin",
			...init,
			headers,
		});
		if (response.status === 401) {
			redirectToLogin();
			throw new Error("Not signed in");
		}
		const body: unknown = await response.json().catch(() => null);
		if (!response.ok) {
			const problem = body as Problem | null;
			if (problem?.code === "PROFILE_NOT_FOUND")
				throw new ProfileMissingError();
			throw new Error(
				problem?.detail ?? `Request failed (${response.status})`,
			);
		}
		return (body as { data: T }).data;
	}

	private notify(): void {
		for (const listener of this.listeners) listener();
	}
}

function redirectToLogin(): void {
	if (typeof window === "undefined") return;
	const back = encodeURIComponent(
		window.location.pathname + window.location.search,
	);
	window.location.assign(`/auth/login?returnTo=${back}`);
}

const offerPath = (id: string) => `/me/offers/${encodeURIComponent(id)}`;

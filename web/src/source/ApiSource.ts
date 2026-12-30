import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Home,
	Layout,
	Match,
	OfferSummary,
	Photo,
	ProfileDraft,
} from "../model/types";
import { ProfileMissingError, type HomeSource } from "./HomeSource";

interface ApiOfferDetail {
	offer: {
		id: string;
		url: string;
		market: "rent" | "buy";
		price: { amount: number; currency: string; period: "month" | "once" };
		images: string[];
		description: string;
		postedAt?: string;
	};
	dwelling: {
		address: {
			freeText: string;
			locality?: string;
			region?: string;
		};
		size?: { value: number; unit: "m2" | "sqft" };
		rooms?: { bedrooms?: number; bathrooms?: number };
		layout: Layout;
		floor?: number;
		attributes: Record<string, unknown>;
	};
	decision?: { marketStatus?: string; userStatus: string };
}

interface ApiQueueResult {
	offers: OfferSummary[];
	total: number;
}

interface ApiMatches {
	matches: {
		offer: OfferSummary;
		likedBy: { name: string; userStatus: string }[];
	}[];
}

interface ApiFeedStatus {
	total: number;
	unjudged: number;
	judged: number;
}

interface Problem {
	code?: string;
	detail?: string;
}

const PAGE_SIZE = 20;
const QUEUE_LIMIT = 1000;

/** Where homes wait for my answer: new ones first, then what an agent kept or left open. */
const DECK_VIEWS = ["to-evaluate", "shortlisted", "held", "screened"];
const OPEN_STATUSES = ["none", "viewed"];
const CLOSED_STATUSES = ["let", "sold", "gone"];

const PLACEHOLDER_DRAWING = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="#f6e3df"/><path d="M180 260l140-110 140 110v130H180z" fill="#fff" stroke="#1e293b" stroke-width="10" stroke-linejoin="round"/><path d="M140 270L320 130l180 140" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/><rect x="300" y="310" width="40" height="80" fill="#ff5a5f"/></svg>',
)}`;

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
			: this.answer(card, "favorited", "screened", "Liked in the deck");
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

const wantsViewing = ({ userStatus }: { userStatus: string }): boolean =>
	userStatus === "viewing_requested";

function toDeckCard(detail: ApiOfferDetail): DeckCard {
	const { offer, dwelling, decision } = detail;
	const title = dwelling.address.freeText;
	const locality =
		[dwelling.address.locality, dwelling.address.region]
			.filter((part) => part !== undefined && part.length > 0)
			.join(", ") || "Ireland";
	const sizeM2 = dwelling.size
		? Math.round(
				dwelling.size.unit === "m2"
					? dwelling.size.value
					: dwelling.size.value * 0.092903,
			)
		: undefined;
	const energy = dwelling.attributes["ber"];
	const home: Home = {
		id: offer.id,
		title,
		market: offer.market,
		price: offer.price,
		url: offer.url,
		description: offer.description,
		postedAt: offer.postedAt,
		locality,
		layout: dwelling.layout,
		sizeM2,
		rooms: dwelling.rooms?.bedrooms,
		bathrooms: dwelling.rooms?.bathrooms,
		floor: dwelling.floor,
		energyClass: typeof energy === "string" ? energy : undefined,
		photos: photosOf(offer.images, title),
	};
	return {
		home,
		viewingRequested: decision !== undefined && wantsViewing(decision),
		judged: decision?.marketStatus !== undefined,
	};
}

function photosOf(images: string[], alt: string): Photo[] {
	if (images.length === 0)
		return [
			{
				alt: "No photos listed. Drawing of a building",
				placeholder: true,
				drawing: PLACEHOLDER_DRAWING,
			},
		];
	return images.map((src) => ({
		src,
		alt,
		drawing: PLACEHOLDER_DRAWING,
	}));
}

import type {
	Choice,
	Deck,
	DeckCard,
	Digest,
	Home,
	Layout,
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
	decision?: { userStatus: string };
}

interface ApiQueueResult {
	offers: Array<{ id: string; userStatus: string }>;
	total: number;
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
const QUEUE_LIMIT = 100;

const PLACEHOLDER_DRAWING = `data:image/svg+xml,${encodeURIComponent(
	'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480"><rect width="640" height="480" fill="#f6e3df"/><path d="M180 260l140-110 140 110v130H180z" fill="#fff" stroke="#1e293b" stroke-width="10" stroke-linejoin="round"/><path d="M140 270L320 130l180 140" fill="none" stroke="#1e293b" stroke-width="10" stroke-linecap="round"/><rect x="300" y="310" width="40" height="80" fill="#ff5a5f"/></svg>',
)}`;

/** Talks to the housing-ops HTTP API from the same origin. */
export class ApiSource implements HomeSource {
	private readonly listeners = new Set<() => void>();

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
		if (feed.unjudged === 0)
			await this.request("/me/feed/fill", { method: "POST" });
		const queue = await this.request<ApiQueueResult>(
			`/me/queue?status=to-evaluate&limit=${QUEUE_LIMIT}`,
		);
		const ids = queue.offers
			.filter((offer) => offer.userStatus === "none")
			.slice(0, PAGE_SIZE)
			.map((offer) => offer.id);
		const cards = (
			await Promise.all(ids.map((id) => this.home(id)))
		).filter((card): card is DeckCard => card !== null);
		return { cards, total: queue.total };
	}

	async home(id: string): Promise<DeckCard | null> {
		const detail = await this.request<ApiOfferDetail>(
			`/me/offers/${encodeURIComponent(id)}`,
		);
		return toDeckCard(detail);
	}

	async vote(homeId: string, choice: Choice): Promise<void> {
		const action = choice === "pass" ? "rejected" : "favorited";
		await this.interact(homeId, {
			action,
			...(choice === "pass" ? { reason: "Passed in the deck" } : {}),
		});
		this.notify();
	}

	async requestViewing(homeId: string): Promise<void> {
		await this.interact(homeId, { action: "viewing-requested" });
		this.notify();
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

	private async interact(
		homeId: string,
		input: { action: string; reason?: string },
	): Promise<void> {
		await this.request(
			`/me/offers/${encodeURIComponent(homeId)}/interactions`,
			{ method: "POST", body: JSON.stringify(input) },
		);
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
		viewingRequested: decision?.userStatus === "viewing-requested",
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

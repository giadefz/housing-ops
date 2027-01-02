/** What the housing-ops HTTP API answers, as far as the app reads it. */
import type {
	AreaPrice,
	Check,
	Layout,
	Note,
	OfferSummary,
} from "../model/types";
import type { UiExtension } from "../model/uiExtension";

export interface ApiOfferDetail {
	offer: {
		id: string;
		url: string;
		market: "rent" | "buy";
		price: { amount: number; currency: string; period: "month" | "once" };
		images: string[];
		description: string;
		postedAt?: string;
		provider?: string;
		listingId?: string;
		fetchedAt?: string;
		versions?: { fetchedAt: string; price: { amount: number } }[];
	};
	dwelling: {
		address: {
			freeText: string;
			locality?: string;
			region?: string;
			geo?: { lat: number; lng: number };
		};
		yearBuilt?: number;
		floorsTotal?: number;
		size?: { value: number; unit: "m2" | "sqft" };
		rooms?: { bedrooms?: number; bathrooms?: number };
		layout: Layout;
		floor?: number;
		attributes: Record<string, unknown>;
	};
	areaPrice?: AreaPrice;
	decision?: { marketStatus?: string; userStatus: string };
	verdicts?: {
		filterId: string;
		outcome: Check["outcome"];
		reason: string;
	}[];
	analyses?: (Omit<Note, "redFlags" | "writtenAt"> & {
		redFlags?: string[];
		author: string;
		createdAt: string;
	})[];
}

export interface ApiQueueResult {
	offers: OfferSummary[];
	total: number;
}

export interface ApiMatches {
	matches: {
		offer: OfferSummary;
		likedBy: { name: string; userStatus: string }[];
	}[];
}

export interface ApiFeedStatus {
	total: number;
	unjudged: number;
	judged: number;
}

export interface ApiUiExtensions {
	extensions: UiExtension[];
}

export interface Problem {
	code?: string;
	detail?: string;
}

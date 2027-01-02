import {
	toSquareMeters,
	type Address,
	type Attributes,
	type LayoutType,
	type Rooms,
	type Size,
} from "./dwelling.js";
import type { Market, Price } from "./offer.js";
import type { SaleEstimate, SaleRecord } from "./sale.js";

/** Under this many sales an area says nothing about what a home sells for. */
const FEWEST_SALES = 5;
/** Only sales from this many years before the valuation are considered. */
const WINDOW_YEARS = 3;
const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365.25 * DAY_MS;

/** The home being valued. */
export interface SaleSubject {
	market: Market;
	price: Price;
	size?: Size;
	rooms?: Rooms;
	layout: LayoutType;
	attributes: Attributes;
	address: Address;
}

interface SizeStage {
	maxAreaRank: number;
	sizeBand: number;
	maxBedroomGap: number;
	matchLayout: boolean;
}

/** Widen from the exact area, then the surrounding area, then size and type tolerance. */
const STAGES: SizeStage[] = [
	{ maxAreaRank: 0, sizeBand: 0.15, maxBedroomGap: 1, matchLayout: true },
	{ maxAreaRank: 1, sizeBand: 0.25, maxBedroomGap: 2, matchLayout: true },
	{
		maxAreaRank: Number.POSITIVE_INFINITY,
		sizeBand: 0.35,
		maxBedroomGap: Number.POSITIVE_INFINITY,
		matchLayout: false,
	},
];

interface PricedSale {
	sale: SaleRecord;
	sizeM2: number;
	areaRank: number;
	perM2: number;
}

/** Predicts a sale price from the median sold price per m² of comparable homes. */
export function estimateSalePrice(
	subject: SaleSubject,
	sales: SaleRecord[],
	areaKeys: string[],
	asOf: string,
): SaleEstimate | undefined {
	const subjectSize = subject.size ? toSquareMeters(subject.size) : undefined;
	if (subjectSize === undefined || subjectSize <= 0) return undefined;
	if (areaKeys.length === 0) return undefined;
	const asOfMs = Date.parse(asOf);
	if (!Number.isFinite(asOfMs)) return undefined;
	const sinceMs = asOfMs - WINDOW_YEARS * YEAR_MS;

	const candidates = sales.flatMap((sale): PricedSale[] => {
		if (sale.market !== subject.market) return [];
		if (sale.price.currency !== subject.price.currency) return [];
		if (sale.price.period !== subject.price.period) return [];
		if (sale.price.amount <= 0 || sale.size === undefined) return [];
		const soldAtMs = Date.parse(sale.soldAt);
		if (
			!Number.isFinite(soldAtMs) ||
			soldAtMs < sinceMs ||
			soldAtMs > asOfMs
		)
			return [];
		const sizeM2 = toSquareMeters(sale.size);
		if (sizeM2 <= 0) return [];
		const areaRank = areaRankOf(sale, areaKeys);
		if (areaRank < 0) return [];
		return [
			{
				sale,
				sizeM2,
				areaRank,
				perM2: sale.price.amount / sizeM2,
			},
		];
	});

	const chosen = chooseStage(subject, subjectSize, candidates);
	if (chosen === undefined) return undefined;
	const values = chosen.map((entry) => entry.perM2).sort(byNumber);
	const median = quantile(values, 0.5);
	const q25 = quantile(values, 0.25);
	const q75 = quantile(values, 0.75);
	const spread = median > 0 ? (q75 - q25) / median : 0;
	const homes = values.length;
	const confidence =
		homes >= 12 && spread <= 0.2
			? "high"
			: homes >= 8 && spread <= 0.35
				? "medium"
				: "low";
	const usedRank = Math.max(...chosen.map((entry) => entry.areaRank));
	const areas = areaKeys.slice(0, usedRank + 1);
	return {
		amount: Math.round(median * subjectSize),
		low: Math.round(q25 * subjectSize),
		high: Math.round(q75 * subjectSize),
		currency: subject.price.currency,
		confidence,
		homes,
		medianPerM2: Math.round(median * 100) / 100,
		areas,
		method: "median sold price per m² × size",
		asOf,
	};
}

function chooseStage(
	subject: SaleSubject,
	subjectSize: number,
	candidates: PricedSale[],
): PricedSale[] | undefined {
	for (const stage of STAGES) {
		const sales = candidates.filter((entry) =>
			matchesStage(subject, subjectSize, entry, stage),
		);
		if (sales.length >= FEWEST_SALES) return sales;
	}
	return undefined;
}

function matchesStage(
	subject: SaleSubject,
	subjectSize: number,
	entry: PricedSale,
	stage: SizeStage,
): boolean {
	if (entry.areaRank > stage.maxAreaRank) return false;
	if (
		stage.matchLayout &&
		subject.layout !== "other" &&
		entry.sale.layout !== subject.layout
	)
		return false;
	const subjectBeds = subject.rooms?.bedrooms;
	const saleBeds = entry.sale.rooms?.bedrooms;
	if (
		subjectBeds !== undefined &&
		saleBeds !== undefined &&
		Number.isFinite(stage.maxBedroomGap) &&
		Math.abs(subjectBeds - saleBeds) > stage.maxBedroomGap
	)
		return false;
	return (
		entry.sizeM2 >= subjectSize * (1 - stage.sizeBand) &&
		entry.sizeM2 <= subjectSize * (1 + stage.sizeBand)
	);
}

function areaRankOf(sale: SaleRecord, areaKeys: string[]): number {
	return areaKeys.findIndex((key) =>
		sale.areaKeys.some(
			(saleArea) => saleArea.toLowerCase() === key.toLowerCase(),
		),
	);
}

function quantile(sorted: number[], part: number): number {
	if (sorted.length === 0) return 0;
	const index = (sorted.length - 1) * part;
	const low = Math.floor(index);
	const high = Math.ceil(index);
	const lowValue = sorted[low] ?? 0;
	const highValue = sorted[high] ?? lowValue;
	return lowValue + (highValue - lowValue) * (index - low);
}

const byNumber = (left: number, right: number): number => left - right;

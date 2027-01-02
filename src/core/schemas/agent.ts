import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const list = z.array(text(500)).max(20);

/** Models often write null for a field they leave out. */
const optional = <T extends z.ZodTypeAny>(schema: T) =>
	schema.nullish().transform((value) => value ?? undefined);

/** What the model must answer to "analyse-offer". Anything more is refused. */
export const AgentAnswerSchema = z
	.object({
		verdict: z.enum(["shortlist", "reject", "hold"]),
		reason: text(2000).min(1),
		pros: list.default([]),
		cons: list.default([]),
		priceAssessment: optional(text(1000)),
		redFlags: optional(list),
		recommendation: optional(text(1000)),
		confidence: optional(z.number().min(0).max(1)),
	})
	.strict();

/** An analysis as the core records it: the tier is set here, never by the model. */
export type AgentAnalysis = z.infer<typeof AgentAnswerSchema> & {
	tier: "analyse";
};

/** An analyse request: force asks the model again. */
export const AnalyseInputSchema = z.object({ force: z.boolean().optional() });

/** How often one member may make the model work. Counted per process. */
export interface AgentLimits {
	maxPerDay: number;
	minIntervalMs: number;
}

export const DEFAULT_AGENT_LIMITS: AgentLimits = {
	maxPerDay: 20,
	minIntervalMs: 10_000,
};

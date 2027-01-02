import fs from "node:fs";
import { errorMessage } from "../../../../core/errors/message.js";
import {
	SaleInputSchema,
	type SaleInput,
} from "../../../../core/schemas/sales.js";
import { fail, ok, type FailResult } from "../result.js";
import type { CommandHandler } from "./types.js";

const USAGE =
	"usage: housing-ops sales import [--file <jsonl>]  (or pipe JSONL on stdin)";

/** Sale history commands: import normalized sales from JSONL. */
export const salesCommands: Record<string, CommandHandler> = {
	sales: async (app, args) => {
		const [subcommand, positional] = [args.rest[0], args.rest[1]];
		if (subcommand !== "import") {
			return fail({ code: "USAGE", message: USAGE });
		}
		const file =
			typeof args.flags["file"] === "string" &&
			args.flags["file"].length > 0
				? args.flags["file"]
				: positional;
		const source = file ?? (process.stdin.isTTY ? null : 0);
		if (source === null) return fail({ code: "USAGE", message: USAGE });
		const parsed = parseSales(await readText(source));
		if (!parsed.ok) return parsed.result;
		return ok(await app.importSales({ sales: parsed.sales }));
	},
};

async function readText(source: string | number): Promise<string | null> {
	if (typeof source === "string") {
		try {
			return fs.readFileSync(source, "utf8");
		} catch {
			return null;
		}
	}
	try {
		const chunks: Buffer[] = [];
		for await (const chunk of process.stdin) {
			chunks.push(
				typeof chunk === "string"
					? Buffer.from(chunk)
					: (chunk as Buffer),
			);
		}
		return Buffer.concat(chunks).toString("utf8");
	} catch {
		return null;
	}
}

type ParsedSales =
	{ ok: true; sales: SaleInput[] } | { ok: false; result: FailResult };

function parseSales(text: string | null): ParsedSales {
	if (text === null)
		return {
			ok: false,
			result: fail({
				code: "VALIDATION",
				message: "cannot read sales input",
			}),
		};
	const lines = text
		.split(/\r?\n/)
		.map((line) => line.trim())
		.filter((line) => line.length > 0);
	if (lines.length === 0)
		return {
			ok: false,
			result: fail({
				code: "VALIDATION",
				message: "sales input is empty",
			}),
		};
	const sales: SaleInput[] = [];
	for (const [index, line] of lines.entries()) {
		let value: unknown;
		try {
			value = JSON.parse(line);
		} catch (error) {
			return {
				ok: false,
				result: fail({
					code: "VALIDATION",
					message: `sale on line ${index + 1} is not JSON: ${errorMessage(error)}`,
				}),
			};
		}
		const parsed = SaleInputSchema.safeParse(value);
		if (!parsed.success)
			return {
				ok: false,
				result: fail({
					code: "VALIDATION",
					message: `invalid sale on line ${index + 1}: ${parsed.error.issues
						.map(
							(issue) =>
								`${issue.path.join(".") || "value"}: ${issue.message}`,
						)
						.join("; ")}`,
				}),
			};
		sales.push(parsed.data);
	}
	return { ok: true, sales };
}

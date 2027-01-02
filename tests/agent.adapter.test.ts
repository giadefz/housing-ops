import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { agentFromEnv } from "../src/adapters/secondary/agent/openai-compatible.js";

afterEach(() => vi.unstubAllGlobals());

const env = {
	HOUSING_OPS_AGENT_API_KEY: "test-key",
	HOUSING_OPS_AGENT_MODEL: "m",
	HOUSING_OPS_AGENT_BASE_URL: "http://model.invalid/v1/",
	HOUSING_OPS_AGENT_TIMEOUT_MS: "20",
};
const run = () =>
	agentFromEnv(env)!.run(
		{ task: "analyse-offer", input: { a: 1 } },
		{ signal: new AbortController().signal, log: () => {} },
	);
const completion = (content: string) =>
	new Response(
		JSON.stringify({
			model: "m-1",
			choices: [{ message: { content } }],
			usage: { prompt_tokens: 5, completion_tokens: 2 },
		}),
	);

describe("the OpenAI-compatible agent", () => {
	it("is absent without a key or a model", () => {
		expect(agentFromEnv({})).toBeUndefined();
		expect(
			agentFromEnv({ HOUSING_OPS_AGENT_API_KEY: "k" }),
		).toBeUndefined();
	});

	it("asks for a JSON object and parses it", async () => {
		const fetch = vi.fn(async () => completion('{"ok":true}'));
		vi.stubGlobal("fetch", fetch);
		expect(await run()).toEqual({
			output: { ok: true },
			model: "m-1",
			usage: { inputTokens: 5, outputTokens: 2 },
		});
		const [url, init] = fetch.mock.calls[0] as unknown as [
			string,
			RequestInit,
		];
		expect(url).toBe("http://model.invalid/v1/chat/completions");
		expect(init.headers).toMatchObject({
			authorization: "Bearer test-key",
		});
		expect(JSON.parse(String(init.body))).toMatchObject({
			model: "m",
			response_format: { type: "json_object" },
			messages: [
				{ role: "system" },
				{ role: "user", content: '{"a":1}' },
			],
		});
	});

	it("fails cleanly on a refusal, on text that is not JSON, and on silence", async () => {
		vi.stubGlobal("fetch", async () => new Response("no", { status: 401 }));
		await expect(run()).rejects.toThrow("the model answered 401");
		vi.stubGlobal("fetch", async () => completion("sure! {"));
		await expect(run()).rejects.toThrow("did not answer with JSON");
		vi.stubGlobal(
			"fetch",
			(_url: string, init: RequestInit) =>
				new Promise((_, reject) =>
					init.signal!.addEventListener("abort", () =>
						reject(init.signal!.reason),
					),
				),
		);
		await expect(run()).rejects.toThrow("timed out");
	});
});

describe("what the agent's errors tell", () => {
	it("never carries the key or the address of the model", async () => {
		const agent = agentFromEnv({
			HOUSING_OPS_AGENT_API_KEY: "first\nsecret",
			HOUSING_OPS_AGENT_MODEL: "m",
			HOUSING_OPS_AGENT_BASE_URL: "http://user:secret@model.invalid",
			HOUSING_OPS_AGENT_TIMEOUT_MS: "1.5",
		})!;
		const error: unknown = await agent
			.run(
				{ task: "analyse-offer", input: {} },
				{ signal: new AbortController().signal, log: () => {} },
			)
			.catch((caught: unknown) => caught);
		expect(error).toMatchObject({ code: "AGENT_ERROR" });
		expect(inspect(error, { depth: 9 })).not.toContain("secret");
	});
});

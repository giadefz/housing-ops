import { expect, it } from "vitest";
import { safeUrl } from "./format";

it.each<[string, string, boolean]>([
	["https passes", "https://example.com/a", true],
	["http passes", "http://example.com/a", true],
	["script links are refused", "javascript:alert(1)", false],
	["data links are refused", "data:text/html,<p>x", false],
	["relative text is refused", "/listings/1", false],
])("%s", (_name, url, allowed) => {
	expect(safeUrl(url) !== undefined).toBe(allowed);
});

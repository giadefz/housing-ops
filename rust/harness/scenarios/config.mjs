// Config, profile, providers and digest, with the start-up warnings.
const paths =
	" budget.max areas.0 areas.00 areas.length zz_custom 7 nope budget..max toString";
const commands = [
	"config get",
	...paths.split(" ").map((path) => `profile get ${path}`.trim()),
	"provider list",
	"profile digest",
];
const inherited = {
	mode: "declared",
	why: "Inherited object members are not profile paths.",
	expect: { exit: 1, code: "PROFILE_PATH_NOT_FOUND" },
};

const invalid = ["corrupt-config", "unsafe-integer"];
const fixtures = ["full", "fresh", "odd", ...invalid];
// The warnings come before every command, not only before these.
const others = ["empty version", "full version", "full queue", "odd nope"];

export default () => [
	...others.map((line) => [...line.split(" "), { warnings: true }]),
	...fixtures.flatMap((fixture) =>
		commands.map((line) => {
			// The message quotes the parser or zod, so only the code is fixed.
			const broken = invalid.includes(fixture) && line === "config get";
			const extra = line.endsWith("toString") ? inherited : {};
			const mode = broken ? { mode: "code" } : extra;
			return [fixture, line, { warnings: true, ...mode }];
		}),
	),
];

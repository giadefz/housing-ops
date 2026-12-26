// Config, profile, providers and digest, with the start-up warnings.
const paths =
	" budget.max areas.0 areas.length zz_custom 7 nope budget..max toString";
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

export default () =>
	["full", "fresh", "corrupt-config"].flatMap((fixture) =>
		commands.map((line) => {
			// The message quotes the JSON parser, so only the code is fixed.
			const broken =
				fixture === "corrupt-config" && line === "config get";
			const extra = line.endsWith("toString") ? inherited : {};
			const mode = broken ? { mode: "code" } : extra;
			return [fixture, line, { warnings: true, ...mode }];
		}),
	);

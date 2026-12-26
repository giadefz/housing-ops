// Start-up, help, argument handling and the gates in front of every command.
const names =
	"version|validate|offer get <id>|scan [--provider id]|init --file <file>|config get|config set <file>|config import [--name <name>]|queue|feed status|feed fill|feed empty|verdict set|interact|profile|filter list|filter check <id>|provider list|provider test <id>|publish now".split(
		"|",
	);
// The menu entries the port implements: add each command here when it is ported.
const ported = [
	"version",
	"offer get <id>",
	"config get",
	"queue",
	"feed status",
	"provider list",
];
const commands = names.map((name) => ({
	name,
	status: ported.includes(name)
		? "implemented"
		: name === "profile"
			? "read-only"
			: "not-ported",
}));
const envelope = { ok: true, version: 2, data: { commands } };
const menu = `${JSON.stringify(envelope, null, 2)}\n`;

const declared = (why, expect) => ({ mode: "declared", why, expect });
const refused = (why, code, exit = 1) => declared(why, { exit, code });
const listed = declared("The menu marks what is not ported.", {
	exit: 0,
	stdout: menu,
});
const older = "Only schema 2 is read; nothing is migrated.";
const schema = refused(older, "SCHEMA_UNSUPPORTED");
const narrow = "The strict instance.yml reader refuses this.";
const strict = refused(narrow, "CONFIG_ERROR");
const once = "One envelope instead of the engine's two.";
const twice = refused(once, "UNKNOWN_COMMAND", 2);
const writes = refused("Writing commands are not ported.", "NOT_PORTED");
const code = { mode: "code" };

const base =
	"version: 1\nname: Home\ncountry: ie\nmarket: rent\ninterfaces:\n  - cli\n";
const named = (value) => base.replace("Home", value);
const instances = [
	["as written by init", base],
	["single quotes", named("'My: home'")],
	["double quotes", named('"Casa è"')],
	["comments", `# mine\n${base.replace("rent", "rent # note")}`],
	["inline list", base.replace("\n  - cli", " [cli, http]")],
	["no interfaces", base.replace("interfaces:\n  - cli\n", "")],
	["version 2", base.replace("1", "2"), code],
	["numeric name", named("123"), code],
	["unknown key", `${base}colour: red\n`, strict],
	["auth block", `${base}auth:\n  clientId: abc\n`, strict],
	["folded name", named(">-\n  Home"), strict],
	["document markers", `---\n${base}...\n`, strict],
	[
		"one map in braces",
		"{version: 1, name: Home, country: ie, market: rent}\n",
		strict,
	],
	["space before a colon", base.replace("name:", "name :"), strict],
	[
		"comment stuck to a list",
		base.replace("\n  - cli", " [cli]#note"),
		strict,
	],
	["tab indent", base.replace("  - cli", "\t- cli"), code],
	["duplicate key", `${base}name: Other\n`, code],
	["date name", named("2026-01-01"), code],
	["boolean name", named("true"), code],
	["null name", named("null"), code],
];

export default () => [
	["empty", "version"],
	["empty", "", listed],
	["empty", "--help", listed],
	["empty", "help", listed],
	["empty", "--force version", listed],
	["empty", "-h"],
	["empty", "nope"],
	["empty", "provider list"],
	["empty", "queue"],
	["empty", "constructor", twice],
	["fresh", "scan", writes],
	["http-only", "version"],
	["http-only", "help"],
	["broken-instance", "version", code],
	["schema3", "version", schema],
	["schema3", "queue", schema],
	["schema0", "version", schema],
	["schema0", "queue", schema],
	...instances.map(([name, instance, extra]) => [
		"fresh",
		"version",
		{ name: `instance.yml ${name}`, instance, ...extra },
	]),
];

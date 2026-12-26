// Queue, feed and offer reads.
const views = ["to-evaluate", "screened", "shortlisted", "rejected"];
views.push("held", "let", "sold", "gone");
const code = { mode: "code" };

export default ({ offerIds, corruptId }) => [
	["full", "queue"],
	...views.map((view) => ["full", `queue --status ${view}`]),
	["full", "queue --limit 1"],
	["full", "queue --limit 0x1"],
	["full", "queue --limit=1e1"],
	["full", "queue --limit abc", code],
	["full", "queue --limit 0", code],
	["full", "queue --status nope", code],
	["full", "feed status"],
	["full", "feed"],
	["full", "offer"],
	["full", "offer get nope"],
	...offerIds.map((id) => ["full", `offer get ${id}`]),
	["corrupt-offer", `offer get ${corruptId}`, code],
	["killed", "queue"],
	["killed", "feed status"],
	["killed", `offer get ${offerIds[0]}`],
	["fresh", "queue"],
	["fresh", "feed status"],
	["fresh", "offer get nope"],
];

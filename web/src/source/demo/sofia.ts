import { floorLabel, priceLabel } from "../../model/format";
import type { Home, Message } from "../../model/types";
import { hash } from "./partner";

// Everything Sofia says. She only states what the listing says, and the same input
// always gets the same answer.

export const VIEWING_REQUEST =
	"I'd love us to see this one. Shall we request a viewing?";

interface Topic {
	word: RegExp;
	/** What she can say about this home, or nothing when the listing does not say. */
	lines: (home: Home) => string[] | undefined;
}

const TOPICS: Topic[] = [
	{
		word: /\bterrace/i,
		lines: ({ terraceM2: m2 }) =>
			m2
				? [
						`The terrace! ${m2} m² of it, perfect for dinners with friends 😍`,
						`I can't stop thinking about that ${m2} m² terrace. Breakfast out there? ❤️`,
					]
				: undefined,
	},
	{
		word: /\bgarden/i,
		lines: (home) =>
			home.hasGarden
				? [
						"A garden of our own… I'm already picturing Sunday lunches out there 😍",
						"The garden is what got me. We could grow our own basil!",
					]
				: undefined,
	},
	{
		word: /\bbath/i,
		lines: ({ bathrooms: n }) =>
			n
				? n > 1
					? [`${n} bathrooms! Mornings just got much easier 🙌`]
					: [
							"Just the one bathroom. We can take turns, you go second 😄",
						]
				: undefined,
	},
	{
		word: /\bkitchen/i,
		lines: (home) =>
			/kitchen/i.test(home.description)
				? [
						"The listing mentions the kitchen. I can see us cooking in it 😍",
						"I want to stand in that kitchen before we decide. Deal?",
					]
				: undefined,
	},
	{
		word: /\bfloor/i,
		lines: ({ floor }) =>
			floor === undefined
				? undefined
				: [
						`It's on the ${floorLabel(floor).toLowerCase()}. Shall we check the stairs and the view when we go?`,
					],
	},
	{
		word: /\b(price|rent)/i,
		lines: (home) => [
			home.market === "rent"
				? `It's ${priceLabel(home.price)}. Let's check it fits our month before we fall in love.`
				: `It's ${priceLabel(home.price)}. Shall we do the numbers together?`,
			`${priceLabel(home.price)}… a big step, but I like taking it with you ❤️`,
		],
	},
	{
		word: /\bsize\b/i,
		lines: ({ sizeM2: m2 }) =>
			m2
				? [`${m2} m². Room for both of us and all your stuff 😄`]
				: undefined,
	},
	{
		word: /\barea\b/i,
		lines: ({ area }) =>
			area
				? [
						`I like the idea of living in ${area}. Shall we wander around there first?`,
					]
				: undefined,
	},
	{
		// "See it" asks too, but not in "I see it's far".
		word: /\b(viewing|visit(s|ing)?\b|appointment|go (and )?see\b|see (it\b(?!['’])|this one\b|the place\b))/i,
		lines: () => [
			"Yes, let's go and see it together! 🙌",
			"I'm in for a viewing. I want to walk through it with you ❤️",
		],
	},
];

/** In order, for messages that name no topic. */
const CHAT: ((home: Home) => string | false | undefined)[] = [
	() => "I keep coming back to this one. Do you? ❤️",
	(home) =>
		home.photos[0]?.placeholder
			? "No photos yet, so I really want to see this one in person."
			: "Those pictures! I can already see us there 😍",
	(home) => home.area && `And it's in ${home.area}. I like that a lot.`,
	(home) => !!home.terraceM2 && "I call the best chair on the terrace 😄",
	(home) => home.hasGarden && "Can we talk about the garden for a second? 😍",
	(home) =>
		home.market === "rent"
			? "Renting it feels like a nice, easy first step to me."
			: "Buying a place together… I'm nervous, the good kind!",
	(home) =>
		home.layout === "studio" &&
		"It's cosy. We'd have to really like each other 😄",
	() => "Is it weird that I'm already arranging the furniture?",
	() => "Let's see it in person before we get too attached.",
	() => "You have good taste, you know that? ❤️",
];

/** Now and then she lets a plain remark pass; questions and requests she answers. */
export function answers(message: Message): boolean {
	const { id, text } = message;
	return (
		id.startsWith("viewing:") ||
		text.includes("?") ||
		TOPICS.some((topic) => topic.word.test(text)) ||
		hash(`${message.matchId}:${text}`) % 4 !== 0
	);
}

/** Between two and four seconds, the same for the same words. */
export const delayFor = (text: string): number => 2000 + (hash(text) % 2001);

export function replyTo(
	home: Home,
	message: Message,
	said: ReadonlySet<string>,
): string {
	const asked = message.id.startsWith("viewing:") ? "viewing" : message.text;
	const unsaid = (line: string) => !said.has(line);
	for (const { word, lines } of TOPICS) {
		if (!word.test(asked)) continue;
		const answer = lines(home)?.find(unsaid);
		if (answer) return answer;
	}
	const pool = CHAT.flatMap((line) => line(home) || []);
	return pool.find(unsaid) ?? pool[hash(asked) % pool.length]!;
}

/** She writes first about some homes only. */
export const opensFirst = (homeId: string): boolean =>
	homeId === "h01" || hash(`open:${homeId}`) % 5 < 2;

export function opening(home: Home): string {
	if (home.terraceM2)
		return "Did you see the terrace?? 😍 Perfect for dinners with friends!";
	if (home.hasGarden) return "A garden!! 😍 Tell me you saw it.";
	return home.area
		? `We matched! ${home.area} with you sounds lovely ❤️`
		: "We both liked it! What caught your eye? ❤️";
}

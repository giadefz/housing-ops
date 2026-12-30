import { useEffect, useRef, useState } from "preact/hooks";
import { clean, NAME_MAX } from "../model/limits";
import type { Me, Stats } from "../model/types";
import { Avatar } from "../ui/Avatar";

export function Profile({
	me,
	stats,
	onRename,
	onReset,
}: {
	me: Me;
	stats: Stats;
	onRename: (name: string) => void;
	/** Only the demo can start over. */
	onReset?: () => void;
}) {
	const [name, setName] = useState(me.name);
	const [asking, setAsking] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	const reset = useRef<HTMLButtonElement>(null);
	const kept = clean(name, NAME_MAX);

	useEffect(() => setName(me.name), [me.name]);
	// The question takes the focus; keeping everything gives it back.
	const asked = useRef(false);
	useEffect(() => {
		if (asking) {
			box.current?.querySelector("button")?.focus();
			box.current?.scrollIntoView({ block: "nearest" });
		} else if (asked.current) reset.current?.focus();
		asked.current = asking;
	}, [asking]);

	const people = [
		{ name: me.name, role: "You", mine: true },
		...(me.partner
			? [{ name: me.partner.name, role: "Your partner", mine: false }]
			: []),
	];
	const numbers = [
		...(stats.inTune === null ? [] : [["In tune", `${stats.inTune}%`]]),
		["Homes seen", String(stats.seen)],
		["In common", String(stats.inCommon)],
	];

	return (
		<main class="page profile">
			<h2 tabIndex={-1}>Profile</h2>
			<ul class="people">
				{people.map((person) => (
					<li key={person.role}>
						<Avatar
							name={person.name}
							mine={person.mine}
							size={80}
						/>
						<strong>{person.name}</strong>
						<span>{person.role}</span>
					</li>
				))}
			</ul>
			<dl class="numbers">
				{numbers.map(([term, value]) => (
					<div key={term}>
						<dt>{term}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			<form
				class="rename"
				onSubmit={(e) => {
					e.preventDefault();
					if (!kept) return;
					setName(kept);
					onRename(kept);
				}}
			>
				<label for="my-name">Your name</label>
				<input
					id="my-name"
					value={name}
					autocomplete="off"
					enterkeyhint="done"
					// Not maxLength: it counts an emoji as two characters or more.
					onInput={({ currentTarget: field }) => {
						const cut = [...field.value]
							.slice(0, NAME_MAX)
							.join("");
						if (cut !== field.value) field.value = cut;
						setName(cut);
					}}
				/>
				<button
					type="submit"
					class="secondary"
					disabled={!kept || kept === me.name}
				>
					Save
				</button>
			</form>
			<p class="about">
				This is a demo. Homes and {me.partner?.name} are made up, and
				everything stays in this browser.
			</p>
			{onReset &&
				(asking ? (
					<div
						ref={box}
						class="confirm"
						role="group"
						aria-labelledby="sure"
					>
						<p id="sure">
							Reset the demo? Votes, matches, messages and your
							name will be erased.
						</p>
						<button
							type="button"
							class="secondary"
							onClick={() => setAsking(false)}
						>
							Keep them
						</button>
						<button type="button" class="primary" onClick={onReset}>
							Yes, reset
						</button>
					</div>
				) : (
					<button
						ref={reset}
						type="button"
						class="secondary"
						onClick={() => setAsking(true)}
					>
						Reset demo
					</button>
				))}
		</main>
	);
}

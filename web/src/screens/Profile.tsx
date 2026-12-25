import type { Me } from "../model/types";
import { Avatar } from "../ui/Avatar";

export function Profile({ me, onReset }: { me: Me; onReset?: () => void }) {
	const people = me.partner ? [me.name, me.partner.name] : [me.name];
	return (
		<main class="page profile">
			<h2>Profile</h2>
			<ul class="people">
				{people.map((name, i) => (
					<li key={name}>
						<Avatar name={name} size={88} />
						<strong>{name}</strong>
						<span>{i === 0 ? "You" : "Your partner"}</span>
					</li>
				))}
			</ul>
			{onReset && (
				<>
					<p class="about">
						This is a demo: the homes are invented and {people[1]}{" "}
						is simulated. Your votes stay in this browser.
					</p>
					<button type="button" class="secondary" onClick={onReset}>
						Reset demo
					</button>
				</>
			)}
		</main>
	);
}

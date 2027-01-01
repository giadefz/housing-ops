import type { ComponentChildren } from "preact";

export type Fact = [name: string, value: ComponentChildren];

/** Names and values, one under the other. A fact with no value is left out. */
export function Facts({ facts }: { facts: Fact[] }) {
	return (
		<dl class="facts">
			{facts
				.filter(([, value]) => value !== undefined)
				.map(([name, value]) => (
					<div key={name}>
						<dt>{name}</dt>
						<dd>{value}</dd>
					</div>
				))}
		</dl>
	);
}

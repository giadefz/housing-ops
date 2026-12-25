import type { PartnerSignal } from "../model/types";
import { Avatar } from "./Avatar";

export function partnerText(signal: PartnerSignal, name: string): string {
	switch (signal) {
		case "liked":
			return `${name} already liked this ❤️👀`;
		case "favourite":
			return `${name}'s favourite ⭐`;
		case "sent":
			return `${name} sent you this ⚡`;
	}
}

export function PartnerStrip({
	signal,
	name,
}: {
	signal: PartnerSignal;
	name: string;
}) {
	return (
		<span class="strip">
			<Avatar name={name} size={24} />
			<span>{partnerText(signal, name)}</span>
		</span>
	);
}

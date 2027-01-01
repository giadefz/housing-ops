import type { RefObject } from "preact";
import { Logo } from "../ui/Logo";
import type { useScan } from "../ui/useScan";

/** There is nothing left to vote: look for more. */
export function EmptyDeck({
	scan: { scanning, scanMessage, runScan },
	button,
	onRefresh,
}: {
	scan: ReturnType<typeof useScan>;
	/** Where the focus goes when the last home leaves. */
	button: RefObject<HTMLButtonElement | null>;
	onRefresh: () => void;
}) {
	return (
		<div class="done">
			<Logo size={88} />
			<h2>No homes to vote on</h2>
			<p>New listings that pass your profile will appear here.</p>
			<button
				ref={button}
				type="button"
				class="primary"
				disabled={scanning}
				onClick={() => void runScan()}
			>
				{scanning ? "Scanning…" : "Scan for new homes"}
			</button>
			<button type="button" class="secondary" onClick={onRefresh}>
				Check for more
			</button>
			{scanMessage && (
				<p class="about" role="status">
					{scanMessage}
				</p>
			)}
		</div>
	);
}

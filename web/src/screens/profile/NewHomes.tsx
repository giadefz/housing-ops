import type { ScanResult } from "../../model/types";
import { useScan } from "../../ui/useScan";

/** Looks for new homes now, without waiting for the next round. */
export function NewHomes({ onScan }: { onScan: () => Promise<ScanResult> }) {
	const { scanning, scanMessage, runScan } = useScan(onScan);
	return (
		<section class="profile-section">
			<h3>New homes</h3>
			<p class="about">
				Fetch new listings from your providers and add matching ones to
				your feed.
			</p>
			<button
				type="button"
				class="primary scan"
				disabled={scanning}
				onClick={() => void runScan()}
			>
				{scanning ? "Scanning…" : "Scan for new homes"}
			</button>
			{scanMessage && (
				<p class="about scan-message" role="status">
					{scanMessage}
				</p>
			)}
		</section>
	);
}

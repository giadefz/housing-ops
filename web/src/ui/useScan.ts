import { useCallback, useState } from "preact/hooks";
import type { ScanResult } from "../model/types";

/** Runs a provider scan and exposes its progress and result. */
export function useScan(scan: () => Promise<ScanResult>) {
	const [scanning, setScanning] = useState(false);
	const [scanMessage, setScanMessage] = useState<string>();
	const runScan = useCallback(async () => {
		if (scanning) return;
		setScanning(true);
		setScanMessage("Scanning providers…");
		try {
			const result = await scan();
			setScanMessage(
				`Scan finished: ${result.fetched} fetched, ${result.stored} stored, ${result.deadLettered} skipped.`,
			);
		} catch (reason) {
			setScanMessage(
				reason instanceof Error
					? `Scan failed: ${reason.message}`
					: "Scan failed. Please try again.",
			);
		} finally {
			setScanning(false);
		}
	}, [scan, scanning]);
	return { scanning, scanMessage, runScan };
}

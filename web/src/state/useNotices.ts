import { useCallback, useEffect, useState } from "preact/hooks";

const TOAST_MS = 2600;

export interface Notices {
	/** A problem, on the screen for a moment. */
	toast?: string;
	/** The last thing said to a screen reader. */
	notice: string;
	say: (text: string) => void;
	/** Something went wrong: said to the eye and to a screen reader. */
	warn: (text: string) => void;
}

export function useNotices(): Notices {
	const [toast, setToast] = useState<string>();
	const [notice, say] = useState("");

	const warn = useCallback((text: string) => {
		setToast(text);
		say(text);
	}, []);

	useEffect(() => {
		if (!toast) return;
		const timer = setTimeout(() => setToast(undefined), TOAST_MS);
		return () => clearTimeout(timer);
	}, [toast]);

	return { toast, notice, say, warn };
}

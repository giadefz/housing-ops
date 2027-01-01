/** The colours of the app. "system" is what the phone or the computer is set to. */
export type Theme = "system" | "light" | "dark";

/** Also read in index.html, before the first paint. */
const KEY = "casamatch-theme";
/** The background of each theme, for the bar of the browser: --cream in base.css. */
const BAR = { light: "#fbf8f6", dark: "#000000" };

export function chosenTheme(): Theme {
	try {
		const kept = localStorage.getItem(KEY);
		return kept === "light" || kept === "dark" ? kept : "system";
	} catch {
		return "system";
	}
}

export function showTheme(theme: Theme): void {
	const root = document.documentElement;
	if (theme === "system") delete root.dataset.theme;
	else root.dataset.theme = theme;
	for (const bar of document.querySelectorAll<HTMLMetaElement>(
		'meta[name="theme-color"]',
	)) {
		const own = bar.media.includes("dark") ? "dark" : "light";
		bar.content = BAR[theme === "system" ? own : theme];
	}
}

export function chooseTheme(theme: Theme): void {
	showTheme(theme);
	try {
		if (theme === "system") localStorage.removeItem(KEY);
		else localStorage.setItem(KEY, theme);
	} catch {
		// Without storage it lasts until the page is closed.
	}
}

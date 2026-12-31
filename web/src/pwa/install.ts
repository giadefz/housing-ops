/** The browser's own offer to install, kept until the member asks for it. */
interface InstallPrompt extends Event {
	prompt(): Promise<unknown>;
}

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();

function keep(next: InstallPrompt | null): void {
	offer = next;
	for (const listener of listeners) listener();
}

/** Called before the first drawing: the browser makes its offer once, and early. */
export function readyApp(): void {
	window.addEventListener("beforeinstallprompt", (event) => {
		event.preventDefault();
		keep(event as InstallPrompt);
	});
	window.addEventListener("appinstalled", () => keep(null));
	if (import.meta.env.PROD)
		navigator.serviceWorker?.register("./sw.js").catch(() => {});
}

export const canInstall = (): boolean => offer !== null;

export function onInstallChange(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

export async function install(): Promise<void> {
	const asked = offer;
	// An offer can be used once.
	keep(null);
	await asked?.prompt();
}

export const isInstalled = (): boolean =>
	matchMedia("(display-mode: standalone)").matches ||
	(navigator as { standalone?: boolean }).standalone === true;

/** An iPhone or an iPad, which also says it is a Mac. */
export const isApple = (): boolean =>
	/iPhone|iPad/.test(navigator.userAgent) ||
	(/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);

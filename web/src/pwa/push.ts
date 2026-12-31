/** Why notifications cannot be switched on, in words for the member. */
export class PushError extends Error {}

export const canPush = (): boolean =>
	"serviceWorker" in navigator &&
	"PushManager" in window &&
	"Notification" in window;

async function call<T>(method: string, body?: object): Promise<T> {
	const response = await fetch("/me/push", {
		method,
		credentials: "same-origin",
		...(body && {
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body),
		}),
	});
	if (!response.ok) throw new PushError("That was not saved. Try again.");
	return ((await response.json()) as { data: T }).data;
}

async function current(): Promise<PushSubscription | null> {
	if (!canPush() || Notification.permission !== "granted") return null;
	const worker = await navigator.serviceWorker.getRegistration();
	return (await worker?.pushManager.getSubscription()) ?? null;
}

/**
 * Whether this device gets my notifications. One left by who was signed in before,
 * or that the server has forgotten, is switched off.
 */
export async function pushOn(): Promise<boolean> {
	const subscription = await current();
	if (!subscription) return false;
	const { devices } = await call<{ devices: string[] }>("GET");
	if (devices.includes(subscription.endpoint)) return true;
	await turnPushOff();
	return false;
}

export async function turnPushOn(): Promise<void> {
	if ((await Notification.requestPermission()) !== "granted")
		throw new PushError(
			"Notifications are blocked for CasaMatch. Allow them in your browser's settings.",
		);
	const { publicKey } = await call<{ publicKey: string }>("GET");
	const worker = await navigator.serviceWorker.ready;
	// One left from other keys would refuse the new ones.
	await (await worker.pushManager.getSubscription())?.unsubscribe();
	const subscription = await worker.pushManager.subscribe({
		userVisibleOnly: true,
		applicationServerKey: publicKey,
	});
	try {
		await call("POST", subscription.toJSON());
	} catch (error) {
		await subscription.unsubscribe();
		throw error;
	}
}

export async function turnPushOff(): Promise<void> {
	const subscription = await current();
	if (!subscription) return;
	const { endpoint } = subscription;
	// Off on the device first: from here nothing arrives, whatever the server says.
	await subscription.unsubscribe();
	await call("DELETE", { endpoint }).catch(() => {});
}

/** The pieces of map already seen, kept in the browser: openstreetmap.org is asked once for each. */

const STORE = "map-tiles";
const SAVED_AT = "x-saved-at";
/** Streets hardly change: a month. */
const KEPT_MS = 30 * 24 * 60 * 60 * 1000;
/** Some thirty maps, about ten megabytes. */
const MOST = 400;
/** Who passes quickly from home to home asks for no map. */
const PAUSE_MS = 300;

const pause = (signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, PAUSE_MS);
		signal.addEventListener("abort", () => {
			clearTimeout(timer);
			reject(signal.reason);
		});
	});

async function download(
	src: string,
	signal: AbortSignal,
): Promise<{ tile: Blob; lasting: boolean }> {
	await pause(signal);
	// The makers of the map ask to know which site shows it, no more than that.
	const answer = await fetch(src, { signal, referrerPolicy: "origin" });
	if (!answer.ok) throw new Error(`The map answered ${answer.status}`);
	// A refusal comes as a picture too, and only its "no-cache" tells it from a map.
	const lasting = /max-age=[1-9]/.test(
		answer.headers.get("cache-control") ?? "",
	);
	return { tile: await answer.blob(), lasting };
}

async function keep(store: Cache, src: string, tile: Blob): Promise<void> {
	await store.delete(src);
	await store.put(
		src,
		new Response(tile, { headers: { [SAVED_AT]: String(Date.now()) } }),
	);
	const all = await store.keys();
	const extra = all.slice(0, Math.max(0, all.length - MOST));
	await Promise.all(extra.map((old) => store.delete(old)));
}

/** A piece of map: the saved one, or a new one when there is none or it is old. */
export async function tilePicture(
	src: string,
	signal: AbortSignal,
): Promise<Blob> {
	// Some private windows, and pages without https, have no store.
	const store = await globalThis.caches?.open(STORE).catch(() => undefined);
	const saved = await store?.match(src);
	const age = Date.now() - Number(saved?.headers.get(SAVED_AT));
	if (saved && age < KEPT_MS) return saved.blob();
	try {
		const { tile, lasting } = await download(src, signal);
		// A full disk must not take the map away.
		if (store && lasting) void keep(store, src, tile).catch(() => {});
		return tile;
	} catch (reason) {
		if (saved) return saved.blob();
		throw reason;
	}
}

import { useState } from "preact/hooks";
import { readFound, searchUrl, type Found } from "../model/search";
import type { Place, Position } from "../model/types";
import { MapView } from "../ui/MapView";

const DUBLIN: Position = { lat: 53.3498, lng: -6.2603 };
const PATIENCE_MS = 10_000;
/** Wide enough to find one's way. */
const WIDE_ZOOM = 13;

/** The one place every home is measured from: shown, searched by address or put on the map. */
export function PlacePicker({
	place,
	near,
	country,
	onSave,
}: {
	place?: Place;
	/** Where the map opens while there is no place. */
	near?: Position;
	country: string;
	onSave: (place: Place | null) => Promise<void>;
}) {
	const [draft, setDraft] = useState<Place>();
	const [words, setWords] = useState("");
	const [found, setFound] = useState<Found[]>([]);
	const [busy, setBusy] = useState(false);
	const [problem, setProblem] = useState<string>();

	/** One thing at a time, and what goes wrong is said. */
	const attempt = async (work: () => Promise<void>, failed: string) => {
		setBusy(true);
		setProblem(undefined);
		try {
			await work();
		} catch {
			setProblem(failed);
		} finally {
			setBusy(false);
		}
	};
	const close = () => {
		setDraft(undefined);
		setFound([]);
		setWords("");
		setProblem(undefined);
	};
	const save = (next: Place | null) =>
		attempt(async () => {
			await onSave(next);
			close();
		}, "Your place was not saved. Please try again.");
	const search = () =>
		attempt(async () => {
			setFound([]);
			const answer = await fetch(searchUrl(words.trim(), country), {
				signal: AbortSignal.timeout(PATIENCE_MS),
				referrerPolicy: "origin",
			});
			if (!answer.ok) throw new Error(`Search answered ${answer.status}`);
			const places = readFound(await answer.json());
			setFound(places);
			if (places.length === 0)
				setProblem("Nothing found: try other words, or move the map.");
		}, "The search did not answer. You can still move the map.");

	return (
		<section class="profile-section place">
			<h3>Your place</h3>
			{!draft && (
				<>
					<p class="about">
						{place
							? `Every home is measured from ${place.name ?? "your point on the map"}.`
							: "Work, a station, your family: every home will say how far it is from there, and how long it takes by bike."}
					</p>
					{place && (
						<MapView
							key={`${place.lat},${place.lng}`}
							centre={place}
							pins={[{ at: place, mine: true }]}
						/>
					)}
				</>
			)}
			{draft && (
				<>
					<form
						class="place-search"
						onSubmit={(event) => {
							event.preventDefault();
							if (words.trim() && !busy) void search();
						}}
					>
						<input
							type="search"
							aria-label="Address or name of the place"
							placeholder="Address or name"
							value={words}
							onInput={(e) => setWords(e.currentTarget.value)}
						/>
						<button type="submit" class="secondary" disabled={busy}>
							Search
						</button>
					</form>
					{found.length > 0 && (
						<ul class="place-found">
							{found.map(({ address, place: at }) => (
								<li key={address}>
									<button
										type="button"
										onClick={() => {
											setDraft(at);
											setFound([]);
										}}
									>
										{address}
									</button>
								</li>
							))}
						</ul>
					)}
					<MapView
						centre={draft}
						start={WIDE_ZOOM}
						pins={[{ at: draft, mine: true }]}
						// A moved pin is no longer the place that was found.
						onMove={({ lat, lng }) => setDraft({ lat, lng })}
					/>
					<p class="hint">
						{draft.name ??
							"Drag the map, or tap it, to bring your place under the pin."}
					</p>
				</>
			)}
			{problem && (
				<p class="hint" role="alert">
					{problem}
				</p>
			)}
			<div
				class="place-buttons"
				// The buttons change under the finger: a double tap counts once.
				onClickCapture={(event) => {
					if (event.detail > 1) event.stopPropagation();
				}}
			>
				<button
					type="button"
					class={draft ? "primary" : "secondary"}
					disabled={busy}
					onClick={() =>
						draft
							? void save(draft)
							: setDraft(place ?? near ?? DUBLIN)
					}
				>
					{draft
						? "Save this place"
						: place
							? "Change place"
							: "Set your place"}
				</button>
				{(draft || place) && (
					<button
						type="button"
						class="secondary"
						disabled={busy}
						onClick={() => (draft ? close() : void save(null))}
					>
						{draft ? "Cancel" : "Remove"}
					</button>
				)}
			</div>
		</section>
	);
}

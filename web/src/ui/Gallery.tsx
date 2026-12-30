import { useEffect, useRef } from "preact/hooks";
import type { Photo } from "../model/types";
import { ChevronIcon } from "./Icons";
import { Picture } from "./Picture";

/** One big photo and all of them below: a touch on a small one makes it the big one. */
export function Gallery({
	photos,
	at,
	onAt,
	onZoom,
}: {
	photos: Photo[];
	at: number;
	onAt: (at: number) => void;
	onZoom: () => void;
}) {
	const many = photos.length > 1;

	return (
		<div class="gallery">
			<div class="big">
				<Picture key={at} photo={photos[at]!} />
				<button
					type="button"
					class="zoom"
					aria-label={`Zoom photo ${at + 1} of ${photos.length}`}
					onClick={onZoom}
				/>
				{many && (
					<>
						<button
							type="button"
							class="turn left"
							aria-label="Previous photo"
							disabled={at === 0}
							onClick={() => onAt(at - 1)}
						>
							<ChevronIcon back />
						</button>
						<button
							type="button"
							class="turn right"
							aria-label="Next photo"
							disabled={at === photos.length - 1}
							onClick={() => onAt(at + 1)}
						>
							<ChevronIcon />
						</button>
						<span class="count" aria-hidden="true">
							{at + 1} / {photos.length}
						</span>
					</>
				)}
			</div>
			<Thumbs photos={photos} at={at} onAt={onAt} />
		</div>
	);
}

/** All the photos in a row, with the one on show always in sight. */
export function Thumbs({
	photos,
	at,
	onAt,
}: {
	photos: Photo[];
	at: number;
	onAt: (at: number) => void;
}) {
	const strip = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const box = strip.current;
		const chosen = box?.children[at] as HTMLElement | undefined;
		if (box && chosen)
			box.scrollTo({
				left:
					chosen.offsetLeft -
					(box.clientWidth - chosen.offsetWidth) / 2,
			});
	}, [at]);

	if (photos.length < 2) return null;
	return (
		<div class="thumbs" ref={strip}>
			{photos.map((photo, i) => (
				<button
					key={i}
					type="button"
					aria-label={`Photo ${i + 1}`}
					aria-current={i === at ? "true" : undefined}
					onClick={() => onAt(i)}
				>
					<Picture photo={photo} alt="" />
				</button>
			))}
		</div>
	);
}

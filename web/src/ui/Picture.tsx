import { useState } from "preact/hooks";
import { safeUrl } from "../model/format";
import type { Photo } from "../model/types";

/** The one place that decides what is seen: the real photo, or the drawing when there is none. */
export function Picture({
	photo,
	alt = photo.alt,
}: {
	photo: Photo;
	/** Empty where a title beside the picture already says which home it is. */
	alt?: string;
}) {
	const [broken, setBroken] = useState<string>();
	const src = safeUrl(photo.src);
	const real = src !== undefined && src !== broken;
	return (
		<img
			class="picture"
			src={real ? src : photo.drawing}
			alt={alt}
			draggable={false}
			decoding="async"
			referrerpolicy="no-referrer"
			onError={() => real && setBroken(src)}
		/>
	);
}

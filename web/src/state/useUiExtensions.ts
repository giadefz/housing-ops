import { useEffect, useState } from "preact/hooks";
import type { UiExtension } from "../model/uiExtension";
import type { HomeSource } from "../source/HomeSource";

/** The buttons the instance adds, read once when the app opens. None until they arrive. */
export function useUiExtensions(source: HomeSource): UiExtension[] {
	const [extensions, setExtensions] = useState<UiExtension[]>([]);
	useEffect(() => {
		void source.uiExtensions().then(setExtensions, () => {});
	}, [source]);
	return extensions;
}

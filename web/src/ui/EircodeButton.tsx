import { useEffect, useState } from "preact/hooks";
import { CopyIcon } from "./Icons";

/** The Eircode of a home: a touch copies it. */
export function EircodeButton({ code }: { code: string }) {
	const [said, setSaid] = useState<string>();
	useEffect(() => {
		if (!said) return;
		const timer = setTimeout(() => setSaid(undefined), 2500);
		return () => clearTimeout(timer);
	}, [said]);

	return (
		<button
			type="button"
			class="eircode"
			aria-label={`Copy Eircode ${code}`}
			onClick={(event) => {
				const button = event.currentTarget;
				void copy(code, button).then((done) =>
					setSaid(done ? "Copied" : "Could not copy"),
				);
			}}
		>
			<CopyIcon size={18} />
			{code}
			<span role="status">{said}</span>
		</button>
	);
}

async function copy(text: string, button: HTMLElement): Promise<boolean> {
	try {
		await navigator.clipboard.writeText(text);
		return true;
	} catch {
		// Without https there is no clipboard: the old way, inside the dialog that holds the focus.
		const field = document.createElement("textarea");
		field.value = text;
		field.style.cssText = "position:fixed;opacity:0";
		button.after(field);
		field.select();
		const done = document.execCommand("copy");
		field.remove();
		button.focus();
		return done;
	}
}

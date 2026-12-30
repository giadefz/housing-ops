import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { clean, lengthOf, MESSAGE_MAX } from "../model/limits";
import { SendIcon } from "../ui/Icons";

/** The counter shows up this close to the limit. */
const WARN = 100;

/** A press on a button must not take the focus from the field, or the keyboard closes. */
const keepFocus = (event: Event) => event.preventDefault();

export function Composer({
	partner,
	requested,
	onSend,
	onViewing,
}: {
	partner: string;
	requested: boolean;
	onSend: (text: string) => Promise<unknown>;
	onViewing: () => void;
}) {
	const [text, setText] = useState("");
	const field = useRef<HTMLTextAreaElement>(null);
	const pill = useRef<HTMLParagraphElement>(null);
	const left = MESSAGE_MAX - lengthOf(text);

	useLayoutEffect(() => {
		const box = field.current!;
		box.style.height = "auto";
		box.style.height = `${box.scrollHeight + box.offsetHeight - box.clientHeight}px`;
	}, [text]);

	const submit = () => {
		// Read and emptied at once: a second tap or Enter finds nothing to send.
		const box = field.current!;
		const kept = clean(box.value, MESSAGE_MAX);
		if (!kept) return;
		box.value = "";
		setText("");
		if (document.activeElement !== document.body) box.focus();
		void onSend(kept).catch(() => setText(kept));
	};

	return (
		<div class="composer">
			{requested ? (
				<p class="viewing sent" ref={pill} tabIndex={-1} role="status">
					Viewing requested ✓
				</p>
			) : (
				<button
					type="button"
					class="viewing"
					onMouseDown={keepFocus}
					onClick={(e) => {
						const focused =
							document.activeElement === e.currentTarget;
						onViewing();
						if (focused)
							requestAnimationFrame(() => pill.current?.focus());
					}}
				>
					👉 Request a viewing together
				</button>
			)}
			{left <= WARN && (
				<p class={left < 0 ? "counter over" : "counter"} id="left">
					{Math.abs(left)} character{Math.abs(left) !== 1 && "s"}{" "}
					{left < 0 ? "too many" : "left"}
				</p>
			)}
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<textarea
					ref={field}
					rows={1}
					dir="auto"
					value={text}
					placeholder={`Write to ${partner}…`}
					aria-label={`Write to ${partner}`}
					aria-describedby={left <= WARN ? "left" : undefined}
					enterkeyhint="send"
					onInput={(e) => setText(e.currentTarget.value)}
					onKeyDown={(e) => {
						if (e.key !== "Enter" || e.shiftKey) return;
						// An Enter that ends the composing of a character is not a send.
						if (e.isComposing || e.keyCode === 229) return;
						e.preventDefault();
						submit();
					}}
				/>
				<button
					type="submit"
					class="send"
					aria-label="Send"
					disabled={!clean(text, MESSAGE_MAX)}
					onMouseDown={keepFocus}
				>
					<SendIcon size={24} />
				</button>
			</form>
		</div>
	);
}

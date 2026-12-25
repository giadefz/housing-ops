import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import {
	priceLabel,
	safeUrl,
	shortName,
	specsOf,
	titleOf,
} from "../model/format";
import type { Match, Me, Message } from "../model/types";
import type { HomeSource } from "../source/HomeSource";
import { Avatar } from "../ui/Avatar";
import { BackIcon, ChevronIcon, ExternalIcon } from "../ui/Icons";
import { Picture } from "../ui/Picture";
import { useVisibleArea } from "../ui/useVisibleArea";
import { Composer } from "./Composer";

interface Props {
	source: HomeSource;
	match: Match;
	me: Me;
	/** True while a sheet or the match screen is on top. */
	blocked: boolean;
	newKey: () => string;
	/** Something was written: the app reads again. */
	onChanged: () => Promise<void>;
	onDetails: () => void;
	onClose: () => void;
}

export function Conversation(props: Props) {
	const { source, match, me, blocked, newKey } = props;
	const { id, home } = match;
	const partner = me.partner?.name ?? "";
	const [messages, setMessages] = useState<Message[]>();
	const [about, setAbout] = useState(false);
	const box = useRef<HTMLElement>(null);
	const heading = useRef<HTMLHeadingElement>(null);
	const log = useRef<HTMLDivElement>(null);
	/** True while the newest message is in view, and must stay there. */
	const stuck = useRef(true);
	const latest = useRef(props);
	latest.current = props;
	const url = safeUrl(home.url);
	const title = titleOf(home);
	const loaded = messages !== undefined;

	useVisibleArea(box);

	useEffect(() => {
		void source.messages(id).then(setMessages);
	}, [source, id, match.last?.id]);

	// The title, not the field: on a phone the field would open the keyboard.
	useEffect(() => {
		requestAnimationFrame(() => heading.current?.focus());
		const onKey = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || latest.current.blocked) return;
			if (!event.defaultPrevented && !event.isComposing)
				latest.current.onClose();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	}, []);

	const toEnd = () => {
		const list = log.current;
		if (list && stuck.current) list.scrollTop = list.scrollHeight;
	};
	useLayoutEffect(() => {
		if (messages?.at(-1)?.from === "me") stuck.current = true;
		toEnd();
	}, [messages]);
	// The keyboard, a growing field or an opened description shrink the list.
	useEffect(() => {
		if (!log.current) return;
		const watcher = new ResizeObserver(toEnd);
		watcher.observe(log.current);
		return () => watcher.disconnect();
	}, [loaded]);

	const write = async (change: Promise<unknown>) => {
		try {
			await change;
		} finally {
			await props.onChanged();
		}
	};

	return (
		<section
			ref={box}
			class="talk"
			aria-label={`Chat with ${partner}`}
			inert={blocked}
		>
			<div class="talk-bar">
				<button
					type="button"
					class="back"
					aria-label="Back"
					onClick={props.onClose}
				>
					<BackIcon />
				</button>
				<h2 ref={heading} tabIndex={-1}>
					Chat with {partner} ❤️
				</h2>
				<p>
					Casa Match #{match.number} • {shortName(home)}
				</p>
			</div>
			<div class="talk-home">
				<button
					type="button"
					class="thumb"
					aria-label={`Details of ${title}`}
					onClick={props.onDetails}
				>
					<Picture photo={home.photos[0]!} />
				</button>
				<p>
					<strong>{title}</strong>
					<b>{priceLabel(home.price)}</b>
					<span>{specsOf(home)}</span>
				</p>
			</div>
			<div class="talk-about">
				<button
					type="button"
					aria-expanded={about}
					onClick={() => setAbout(!about)}
				>
					Full description <ChevronIcon size={18} />
				</button>
				{url && (
					<a href={url} target="_blank" rel="noopener noreferrer">
						Open listing <ExternalIcon size={16} />
					</a>
				)}
				{about && <p tabIndex={0}>{home.description}</p>}
			</div>
			{messages && (
				<div
					ref={log}
					class="log"
					role="log"
					aria-label="Messages"
					tabIndex={0}
					onScroll={({ currentTarget: at }) => {
						stuck.current =
							at.scrollHeight - at.scrollTop - at.clientHeight <
							40;
					}}
				>
					<p class="news">
						<strong>🎉 CASA MATCH!</strong>
						You both liked this home!
					</p>
					<ul>
						{messages.map((message, i) => {
							const mine = message.from === "me";
							const name = mine ? me.name : partner;
							// One face for each run of messages from the same person.
							const tail = messages[i + 1]?.from !== message.from;
							return (
								<li
									key={message.id}
									class={mine ? "mine" : "theirs"}
								>
									<span class="face" aria-hidden="true">
										{tail && (
											<Avatar name={name} mine={mine} />
										)}
									</span>
									{/* The name before is skipped, so the text sets the direction. */}
									<p dir="auto">
										<span class="sr-only" dir="ltr">
											{mine ? "You" : partner}:{" "}
										</span>
										{message.text}
									</p>
								</li>
							);
						})}
					</ul>
				</div>
			)}
			{match.inCommon ? (
				<Composer
					partner={partner}
					requested={match.viewingRequested}
					onSend={(text) => write(source.send(id, text, newKey()))}
					onViewing={() =>
						void write(source.requestViewing(id, newKey()))
					}
				/>
			) : (
				<p class="gone">
					This home is no longer in common. You can read the messages,
					not add new ones.
				</p>
			)}
		</section>
	);
}

import { useEffect, useState } from "preact/hooks";
import { play, setSounds, soundsOn } from "../fx/play";
import {
	canInstall,
	install,
	isApple,
	isInstalled,
	onInstallChange,
} from "../pwa/install";
import {
	canPush,
	PushError,
	pushOn,
	turnPushOff,
	turnPushOn,
} from "../pwa/push";
import { chooseTheme, chosenTheme, type Theme } from "./theme";

const THEMES: { theme: Theme; name: string }[] = [
	{ theme: "system", name: "System" },
	{ theme: "light", name: "Light" },
	{ theme: "dark", name: "Black" },
];

/** The app on the home screen: a button where the browser has one, the way to do it on an iPhone. */
export function Install() {
	const [ready, setReady] = useState(canInstall);
	useEffect(() => onInstallChange(() => setReady(canInstall())), []);
	if (isInstalled()) return null;
	if (ready)
		return (
			<button
				type="button"
				class="primary install"
				onClick={() => void install()}
			>
				Install the app
			</button>
		);
	if (!isApple()) return null;
	return (
		<p class="about install">
			To install the app, tap Share, then “Add to Home Screen”.
		</p>
	);
}

export function Notifications() {
	const [on, setOn] = useState(false);
	const [busy, setBusy] = useState(true);
	const [problem, setProblem] = useState<string>();

	useEffect(() => {
		pushOn()
			.then(setOn, () => setOn(false))
			.finally(() => setBusy(false));
	}, []);

	const change = async (next: boolean) => {
		setBusy(true);
		setProblem(undefined);
		try {
			await (next ? turnPushOn() : turnPushOff());
			setOn(next);
		} catch (error) {
			setOn(false);
			setProblem(
				error instanceof PushError
					? error.message
					: "Notifications could not be switched on. Try again.",
			);
		} finally {
			setBusy(false);
		}
	};

	if (!canPush())
		return (
			<p class="about">
				{isApple() && !isInstalled()
					? "Install the app to get notifications."
					: "This browser cannot show notifications."}
			</p>
		);
	return (
		<>
			<label class="sounds">
				<input
					type="checkbox"
					role="switch"
					checked={on}
					disabled={busy}
					onChange={(event) => {
						const next = event.currentTarget.checked;
						// It moves when it is done, not when it is asked.
						event.currentTarget.checked = on;
						void change(next);
					}}
				/>
				<span>
					Notifications
					<small>New homes and matches</small>
				</span>
			</label>
			{problem && (
				<p class="about push-problem" role="alert">
					{problem}
				</p>
			)}
		</>
	);
}

export function ThemeChoice() {
	const [chosen, setChosen] = useState(chosenTheme);
	return (
		<fieldset class="theme">
			<legend>Theme</legend>
			{THEMES.map(({ theme, name }) => (
				<label key={theme}>
					<input
						type="radio"
						name="theme"
						checked={theme === chosen}
						onChange={() => {
							chooseTheme(theme);
							setChosen(theme);
						}}
					/>
					{name}
				</label>
			))}
		</fieldset>
	);
}

export function Sounds() {
	const [on, setOn] = useState(soundsOn);
	return (
		<label class="sounds">
			<input
				type="checkbox"
				role="switch"
				checked={on}
				onChange={(event) => {
					const next = event.currentTarget.checked;
					setSounds(next);
					setOn(next);
					// The answer to the switch is a sound.
					play("yes");
				}}
			/>
			Sounds
		</label>
	);
}

export function SignOut() {
	return (
		<form
			method="post"
			action="/auth/logout"
			onSubmit={(event) => {
				// Whoever signs in next on this device must not get my news.
				event.preventDefault();
				const form = event.currentTarget;
				void turnPushOff()
					.catch(() => {})
					.then(() => form.submit());
			}}
		>
			<button type="submit" class="secondary">
				Sign out
			</button>
		</form>
	);
}

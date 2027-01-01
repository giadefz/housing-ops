import type { ComponentChildren } from "preact";
import type { ProfileDraft } from "../model/types";
import { ProfileSetup } from "./ProfileSetup";

interface Props {
	header: ComponentChildren;
	needsProfile: boolean;
	error?: string;
	notice: string;
	onCreate: (input: ProfileDraft) => Promise<void>;
	onRetry: () => void;
}

/** What stands in for the app until there are homes: the first setup, a problem or the wait. */
export function Welcome(props: Props) {
	const { header, needsProfile, error, notice, onCreate, onRetry } = props;
	return (
		<div class="app">
			<div class="shell">
				{header}
				{needsProfile ? (
					<ProfileSetup onCreate={onCreate} />
				) : error ? (
					<main class="page">
						<h2 tabIndex={-1}>Could not load homes</h2>
						<p class="about">{error}</p>
						<button type="button" class="primary" onClick={onRetry}>
							Try again
						</button>
					</main>
				) : (
					<main class="page">
						<h2 tabIndex={-1}>Loading…</h2>
					</main>
				)}
			</div>
			{needsProfile && (
				<p class="sr-only" role="status">
					{notice}
				</p>
			)}
		</div>
	);
}

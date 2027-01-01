import { useState } from "preact/hooks";
import type { Market, ProfileDraft } from "../model/types";

/** What was typed between the commas. */
const listOf = (text: string): string[] =>
	text
		.split(",")
		.map((part) => part.trim())
		.filter((part) => part.length > 0);

export function ProfileSetup({
	onCreate,
}: {
	onCreate: (input: ProfileDraft) => Promise<void>;
}) {
	const [market, setMarket] = useState<Market>("rent");
	const [country, setCountry] = useState("ie");
	const [max, setMax] = useState("2200");
	const [currency, setCurrency] = useState("EUR");
	const [areas, setAreas] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const amount = Number(max);
	const valid = Number.isFinite(amount) && amount > 0;

	const save = () => {
		setBusy(true);
		setError(undefined);
		void onCreate({
			market,
			country,
			budget: { max: amount, currency },
			areas: listOf(areas),
			gate: true,
		})
			.catch((reason: unknown) =>
				setError(
					reason instanceof Error
						? reason.message
						: "Could not save your profile",
				),
			)
			.finally(() => setBusy(false));
	};

	return (
		<main class="page profile setup">
			<h2 tabIndex={-1}>Set up your search</h2>
			<p class="about">
				Tell the instance what you are looking for. You can change it
				later.
			</p>
			<form
				class="setup-form"
				onSubmit={(event) => {
					event.preventDefault();
					if (valid && !busy) save();
				}}
			>
				<label for="setup-market">Market</label>
				<select
					id="setup-market"
					value={market}
					onChange={(e) => setMarket(e.currentTarget.value as Market)}
				>
					<option value="rent">Rent</option>
					<option value="buy">Buy</option>
				</select>
				<label for="setup-country">Country code</label>
				<input
					id="setup-country"
					value={country}
					onInput={(e) => setCountry(e.currentTarget.value)}
				/>
				<label for="setup-max">Maximum price</label>
				<input
					id="setup-max"
					type="number"
					min="1"
					value={max}
					onInput={(e) => setMax(e.currentTarget.value)}
				/>
				<label for="setup-currency">Currency</label>
				<input
					id="setup-currency"
					value={currency}
					onInput={(e) => setCurrency(e.currentTarget.value)}
				/>
				<label for="setup-areas">Areas (comma separated)</label>
				<input
					id="setup-areas"
					value={areas}
					placeholder="Dublin 8, Dublin 6"
					onInput={(e) => setAreas(e.currentTarget.value)}
				/>
				<button type="submit" class="primary" disabled={!valid || busy}>
					{busy ? "Saving…" : "Save and start"}
				</button>
				{error && <p class="hint">{error}</p>}
			</form>
		</main>
	);
}

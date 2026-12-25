import type { Home, Photo } from "../../model/types";
import { drawScene, type SceneName } from "./scenes";

const ALT: Record<SceneName, string> = {
	living: "Living room with a view over the roofs",
	loft: "Open living space with a brick wall and a tall window",
	kitchen: "Fitted kitchen with a window over the hills",
	bedroom: "Bedroom with a large bed and a window",
	bathroom: "Bathroom with a bathtub and a round mirror",
	terrace: "Terrace with a table, looking over the rooftops",
	facade: "Front of the building with shutters and flower boxes",
	garden: "House with a garden and a bench",
};

/** A drawing is built only when a picture is first shown. */
function drawn(scene: SceneName, palette: number, placeholder = false): Photo {
	let uri: string | undefined;
	return {
		alt: placeholder
			? "No photos listed. Drawing of a building"
			: ALT[scene],
		placeholder,
		get drawing() {
			uri ??= `data:image/svg+xml,${encodeURIComponent(drawScene(scene, palette))}`;
			return uri;
		},
	};
}

type Facts = Omit<
	Home,
	"id" | "url" | "postedAt" | "photos" | "price" | "market" | "locality"
> & {
	/** Sale price, or monthly rent when `rent` is set. */
	eur: number;
	rent?: boolean;
	/** Defaults to Rome. */
	town?: string;
	/** Drawings, cover first. Empty for a listing without photos. */
	shots: string;
	palette: number;
};

// Newest first. All homes are invented: no real listing, street number or person.
const FACTS: Facts[] = [
	{
		title: "Three-room flat with a liveable terrace",
		eur: 345000,
		area: "Garbatella",
		layout: "apartment",
		sizeM2: 85,
		rooms: 3,
		bathrooms: 2,
		terraceM2: 25,
		floor: 3,
		energyClass: "F",
		shots: "living terrace kitchen bedroom bathroom facade",
		palette: 0,
		description:
			"Bright, renovated three-room flat with a 25 m² terrace you can really eat on. Eat-in kitchen, two bathrooms, independent heating. A few minutes from the Metro B.",
	},
	{
		title: "Quiet two-room near the river",
		eur: 1150,
		rent: true,
		area: "Testaccio",
		layout: "apartment",
		sizeM2: 58,
		rooms: 2,
		bathrooms: 1,
		floor: 1,
		energyClass: "E",
		shots: "facade living bedroom kitchen",
		palette: 1,
		description:
			"Inner-courtyard flat, silent at night, with the market around the corner. Furnished kitchen, double-glazed windows, lift in the building.",
	},
	{
		title: "Brick loft in a former workshop",
		eur: 289000,
		area: "Pigneto",
		layout: "apartment",
		sizeM2: 70,
		rooms: 2,
		bathrooms: 1,
		floor: 0,
		energyClass: "D",
		shots: "loft kitchen bedroom bathroom",
		palette: 5,
		description:
			"Open space with exposed brick, a steel-framed window and a sleeping area set apart. Street-level entrance.",
	},
	{
		title: "Family flat with a big kitchen",
		eur: 410000,
		area: "San Giovanni",
		layout: "apartment",
		sizeM2: 104,
		rooms: 4,
		bathrooms: 2,
		floor: 2,
		shots: "kitchen living bedroom bedroom bathroom",
		palette: 2,
		description:
			'Four rooms <b>fully renovated</b> & ready to move in. Cellar included. The agency writes: "price < market". <script>alert("hi")</script> &amp; more.',
	},
	{
		title: "Attic with a view of the domes",
		eur: 1600,
		rent: true,
		area: "Trastevere",
		layout: "penthouse",
		rooms: 2,
		bathrooms: 1,
		terraceM2: 18,
		floor: 4,
		energyClass: "G",
		shots: "terrace living bedroom bathroom",
		palette: 3,
		description:
			"Top floor, no lift, wooden beams and a small terrace over the rooftops. Best for people who like stairs and sunsets.",
	},
	{
		eur: 365000,
		area: "Monteverde",
		layout: "apartment",
		sizeM2: 92,
		rooms: 3,
		bathrooms: 1,
		floor: 5,
		energyClass: "E",
		shots: "living kitchen bedroom facade",
		palette: 4,
		description:
			"Double exposure, plenty of morning light, a balcony off the kitchen. The park is a short walk away.",
	},
	{
		title: "Charming independent house with a garden, olive tree, barbecue corner and a surprisingly generous storage room under the stairs",
		eur: 298000,
		town: "Frascati",
		area: "Centro",
		layout: "house",
		sizeM2: 130,
		rooms: 5,
		bathrooms: 2,
		hasGarden: true,
		energyClass: "F",
		shots: "garden living kitchen bedroom bathroom facade",
		palette: 0,
		description:
			"A long one, because the owners love their house. On the ground floor you find a wide living room with a fireplace that works, a kitchen with a door straight onto the garden and a small bathroom for guests.\n\nUpstairs there are three bedrooms and the main bathroom. The largest bedroom looks at the hills; the smallest one has been used as a study for years.\n\nThe garden has an olive tree, a fig that produces far too much in August, a barbecue corner and room for a table of ten. Under the stairs there is a storage room that swallows bicycles, suitcases and the Christmas tree.\n\nThe station is fifteen minutes on foot, downhill on the way there. Supermarket, bakery and primary school are closer than that. Aveverylongwordwithoutanyspaces_toseehowthelayoutcopeswithitonanarrowphonescreen_and_a_bit_more.",
	},
	{
		title: "Studio a step from the university",
		eur: 780,
		rent: true,
		area: "San Lorenzo",
		layout: "studio",
		sizeM2: 32,
		rooms: 1,
		bathrooms: 1,
		floor: 2,
		energyClass: "F",
		shots: "bedroom kitchen bathroom",
		palette: 1,
		description:
			"Compact studio with a new bathroom and a desk under the window. Condo fees included.",
	},
	{
		title: "Rooftop terrace on a calm street",
		eur: 520000,
		area: "Trieste",
		layout: "penthouse",
		sizeM2: 96,
		bathrooms: 2,
		terraceM2: 40,
		floor: 6,
		energyClass: "D",
		shots: "terrace living kitchen bedroom bathroom",
		palette: 2,
		description:
			"Penthouse with a terrace on two sides, awnings and a water tap for the plants. Lift to the floor.",
	},
	{
		title: "Renovated flat behind the market",
		eur: 1350,
		rent: true,
		area: "Ostiense",
		layout: "apartment",
		sizeM2: 66,
		rooms: 2,
		bathrooms: 1,
		floor: 3,
		energyClass: "C",
		shots: "facade living kitchen bedroom",
		palette: 5,
		description:
			"New floors, new wiring, induction hob. Close to the train and the cycle path.",
	},
	{
		title: "Two-level flat to be refreshed",
		eur: 315000,
		area: "Appio Latino",
		layout: "duplex",
		sizeM2: 88,
		rooms: 3,
		bathrooms: 2,
		floor: 1,
		shots: "",
		palette: 4,
		description:
			"The agency has not uploaded any photo yet. Two levels joined by an internal stair; kitchen and bathrooms need work.",
	},
	{
		title: "Designer loft with high ceilings",
		eur: 1750,
		rent: true,
		area: "Flaminio",
		layout: "apartment",
		sizeM2: 78,
		rooms: 2,
		bathrooms: 1,
		floor: 1,
		energyClass: "B",
		shots: "loft kitchen bathroom bedroom",
		palette: 0,
		description:
			"Four-metre ceilings, a mezzanine for the bed and a kitchen island. Walk to the museum of modern art.",
	},
	{
		title: "Classic flat near the metro",
		eur: 438000,
		area: "Prati",
		layout: "apartment",
		sizeM2: 95,
		rooms: 3,
		bathrooms: 2,
		floor: 4,
		energyClass: "G",
		shots: "living bedroom kitchen bathroom facade",
		palette: 3,
		description:
			"Period building with a porter. Herringbone floors, two balconies and a proper entrance hall.",
	},
	{
		eur: 990,
		rent: true,
		area: "Centocelle",
		layout: "apartment",
		sizeM2: 60,
		rooms: 2,
		bathrooms: 1,
		floor: 2,
		energyClass: "E",
		shots: "kitchen living bedroom",
		palette: 1,
		description:
			"Simple and sunny. The tram stops downstairs and the park is two streets over.",
	},
	{
		title: "House with a lawn near the lake",
		eur: 268000,
		town: "Bracciano",
		layout: "house",
		sizeM2: 115,
		rooms: 4,
		bathrooms: 2,
		hasGarden: true,
		energyClass: "E",
		shots: "garden living kitchen bedroom",
		palette: 2,
		description:
			"Detached house with a lawn on three sides, parking inside the gate and a wood stove.",
	},
	{
		title: "Art-deco building, second floor",
		eur: 560000,
		area: "Parioli",
		layout: "apartment",
		sizeM2: 120,
		rooms: 4,
		bathrooms: 2,
		floor: 2,
		energyClass: "F",
		shots: "facade living kitchen bedroom bathroom",
		palette: 0,
		description:
			"Generous rooms, original doors and a quiet, leafy street. Garage available separately.",
	},
	{
		title: "Cosy two-room by the villas",
		eur: 1050,
		rent: true,
		town: "Grottaferrata",
		layout: "apartment",
		rooms: 2,
		bathrooms: 1,
		floor: 1,
		shots: "bedroom living kitchen",
		palette: 4,
		description:
			"Small building surrounded by green. The owner has not stated the floor area.",
	},
	{
		title: "Sea-breeze flat with a terrace",
		eur: 219000,
		area: "Ostia",
		layout: "apartment",
		sizeM2: 64,
		rooms: 2,
		bathrooms: 1,
		terraceM2: 14,
		floor: 3,
		energyClass: "E",
		shots: "terrace living bedroom kitchen",
		palette: 5,
		description:
			"Five minutes from the beach on foot, with a terrace wide enough for two loungers.",
	},
	{
		title: "Green and quiet, ready to move in",
		eur: 332000,
		area: "Nomentano",
		layout: "apartment",
		sizeM2: 82,
		rooms: 3,
		bathrooms: 1,
		floor: 2,
		energyClass: "D",
		shots: "living kitchen bedroom bathroom",
		palette: 2,
		description:
			"Freshly painted, new boiler, fitted wardrobes in both bedrooms.",
	},
	{
		title: "Open-plan living in Monti",
		eur: 1900,
		rent: true,
		area: "Monti",
		layout: "apartment",
		sizeM2: 72,
		rooms: 2,
		bathrooms: 1,
		floor: 2,
		energyClass: "F",
		shots: "loft bedroom bathroom",
		palette: 3,
		description:
			"In the heart of the old neighbourhood: brick, beams and a tall window on a cobbled lane.",
	},
	{
		eur: 255000,
		area: "Tuscolano",
		layout: "apartment",
		sizeM2: 75,
		rooms: 3,
		bathrooms: 1,
		floor: 7,
		energyClass: "F",
		shots: "facade living bedroom kitchen",
		palette: 4,
		description:
			"High floor with an open outlook and two lifts in the building. Metro A within reach.",
	},
	{
		title: "Country kitchen, short train ride",
		eur: 750,
		rent: true,
		town: "Monterotondo",
		layout: "apartment",
		sizeM2: 68,
		rooms: 3,
		bathrooms: 1,
		floor: 1,
		energyClass: "E",
		shots: "kitchen living bedroom facade",
		palette: 0,
		description:
			"A large kitchen is the heart of this flat. Commuter trains every fifteen minutes.",
	},
	{
		title: "Terraced house with a back garden",
		eur: 239000,
		town: "Ciampino",
		layout: "terrace",
		sizeM2: 98,
		bathrooms: 2,
		hasGarden: true,
		energyClass: "D",
		shots: "garden kitchen bedroom bathroom",
		palette: 5,
		description:
			"Two floors plus a small back garden. Room count to be confirmed with the agency.",
	},
	{
		title: "Light-filled flat by the park",
		eur: 1250,
		rent: true,
		area: "EUR",
		layout: "apartment",
		sizeM2: 80,
		rooms: 3,
		bathrooms: 1,
		floor: 3,
		energyClass: "C",
		shots: "living bedroom kitchen bathroom",
		palette: 1,
		description:
			"Wide windows on the green, parking space included, very quiet at weekends.",
	},
	{
		title: "Hill-town flat with a panorama",
		eur: 148000,
		town: "Tivoli",
		layout: "apartment",
		sizeM2: 76,
		rooms: 3,
		bathrooms: 1,
		terraceM2: 12,
		floor: 2,
		shots: "terrace living kitchen bedroom",
		palette: 0,
		description:
			"Old stone building in the upper town. The terrace looks over the whole valley.",
	},
	{
		title: "Corner flat on the Aventine slope",
		eur: 640000,
		area: "Aventino",
		layout: "apartment",
		sizeM2: 110,
		rooms: 4,
		bathrooms: 2,
		floor: 1,
		energyClass: "E",
		shots: "facade living kitchen bedroom bathroom",
		palette: 2,
		description:
			"Three exposures and orange trees under the windows. One of the calmest corners of the centre.",
	},
	{
		eur: 690,
		rent: true,
		town: "Marino",
		layout: "studio",
		sizeM2: 35,
		rooms: 1,
		bathrooms: 1,
		floor: 0,
		shots: "loft kitchen bathroom",
		palette: 4,
		description: "Small independent studio with its own entrance.",
	},
	{
		title: "Three rooms with a lake outlook",
		eur: 182000,
		town: "Castel Gandolfo",
		layout: "apartment",
		sizeM2: 84,
		rooms: 3,
		bathrooms: 1,
		floor: 2,
		energyClass: "G",
		shots: "bedroom living kitchen bathroom",
		palette: 3,
		description:
			"Needs a little love: windows to replace, but the view of the lake is already there.",
	},
	{
		title: "Garden home close to the airport",
		eur: 1100,
		rent: true,
		town: "Fiumicino",
		layout: "house",
		sizeM2: 90,
		rooms: 3,
		bathrooms: 2,
		hasGarden: true,
		energyClass: "B",
		shots: "garden living bedroom kitchen",
		palette: 1,
		description:
			"Recent build with solar panels, a private garden and space for two cars.",
	},
	{
		title: "Top-floor flat on the hill",
		eur: 379000,
		area: "Balduina",
		layout: "apartment",
		sizeM2: 89,
		rooms: 3,
		bathrooms: 2,
		floor: 5,
		energyClass: "D",
		shots: "living kitchen bedroom bathroom facade",
		palette: 5,
		description:
			"Breezy top floor with a view towards the woods. Cellar and parking space.",
	},
];

function toHome(facts: Facts, index: number): Home {
	const { eur, rent, town, shots, palette, ...rest } = facts;
	const id = `h${String(index + 1).padStart(2, "0")}`;
	const posted = new Date(Date.UTC(2026, 11, 24, 12) - index * 9 * 3600_000);
	return {
		...rest,
		id,
		market: rent ? "rent" : "buy",
		price: {
			amount: eur,
			currency: "EUR",
			period: rent ? "month" : "once",
		},
		locality: town ?? "Rome",
		url: `https://example.com/listings/${id}`,
		postedAt: posted.toISOString(),
		photos: shots
			? shots
					.split(" ")
					.map((scene) => drawn(scene as SceneName, palette))
			: [drawn("facade", palette, true)],
	};
}

export const DEMO_HOMES: readonly Home[] = FACTS.map(toHome);

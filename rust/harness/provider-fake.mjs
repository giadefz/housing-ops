// Prints invented listings, with the values that tend to trip up a reimplementation.
const second = process.env.HOUSING_OPS_FAKE_ROUND === "2";
const listing = ([id, amount, street, more = ""]) =>
	`{"listing_id":"${id}","url":"https://example.com/${id}","market":"rent",` +
	`"price":{"amount":${amount},"currency":"EUR","period":"month"},` +
	`"address_text":"${street || `${id} Imaginary Row, Portobello`}"${more}}`;

// One listing per line: id|price|street|more JSON members, printed exactly so.
const first = String.raw`
a1|${second ? 1600 : 1500}.0||,"bedrooms":2.0,"extra":{"propertyType":"apartment","floorAreaSqM":55,"ber":"B","city":"Dublin","county":"Dublin","lat":53.33,"lng":-6.26}
a2|2000||,"bedrooms":1,"extra":{"b":1,"10":1,"2":1,"tenure":"freehold","ber":"A","propertyType":"house"}
a3|2100.5||,"extra":{"big":9007199254740993,"huge":1e21,"tiny":1e-7,"minus":-0,"floor":1e999,"__proto__":1,"sizeSqFt":700,"propertyType":"studio"}
a4|1550||,"description":"cut \ud83d","bedrooms":1
a5|1650|5 Nowhere Quay, Dún Laoghaire|,"description":"café è 🏠","extra":{"eircode":"A96 X0X0"}
a6|1850||,"description":"t\tb\u0007d\u007f s\u2028e"
a8|1950||,"images":["https://example.com/a8.jpg"],"posted_at":"2026-01-01","extra":{"sizeSqft":866.5}
a9|9999
a10|1500||,"bedrooms":5
a11|1750
a12|2200||,"extra":{"type":"flat","floor":1.5,"yearBuilt":1998,"floorsTotal":3,"bathrooms":1}`
	.trim()
	.split("\n")
	.map((line) => listing(line.split("|")));
first.push(`{"listing_id":"a7","price":{}}`);
if (second) first.push(listing(["a13", 1450]));

const types = ["apartment", "house", "studio", "duplex", "penthouse", "flat"];
const amounts = [1200, 1300, 1400, 1750, 1800, 2400, 2500, 1900, 2050, 2300];
const other = Array.from({ length: second ? 13 : 12 }, (_, i) =>
	listing([
		`b${i + 1}`,
		(amounts[i] ?? 1100) + (second && i === 1 ? 50 : 0),
		`${i + 1} Placeholder Lane, Stoneybatter`,
		`,"bedrooms":${1 + (i % 3)},"extra":{"propertyType":"${types[i % 6]}","floorAreaSqM":${40 + i},"ber":"${"ABCDEFG"[i % 7]}"}`,
	]),
);

console.log((process.argv[2] === "a" ? first : other).join("\n"));

// Preload for `node --import`: two runs of the engine read the same clock and ids.
import crypto from "node:crypto";
import { syncBuiltinESMExports } from "node:module";

let next = Date.parse(process.env.HOUSING_OPS_FROZEN_NOW);
globalThis.Date = class extends Date {
	constructor(...args) {
		super(...(args.length > 0 ? args : [next++]));
	}
	static now() {
		return next++;
	}
};

const seq = Number(process.env.HOUSING_OPS_FREEZE_SEQ ?? 0).toString(16);
const head = `${seq.padStart(8, "0")}-0000-4000-8000-`;
let count = 0;
const randomUUID = () => head + (count++).toString(16).padStart(12, "0");
// The engine imports node:crypto; the global is replaced too for other builds.
crypto.randomUUID = globalThis.crypto.randomUUID = randomUUID;
syncBuiltinESMExports();

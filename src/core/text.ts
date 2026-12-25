/** Lowercases, drops accents, and collapses whitespace, so free text compares however it was typed. */
export function normalizeText(text: string): string {
	return text
		.normalize("NFD")
		.replace(/[\u0300-\u036f]/g, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.trim();
}

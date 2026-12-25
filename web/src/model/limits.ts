export const MESSAGE_MAX = 1000;
export const NAME_MAX = 24;

/** Length as a person counts it: one emoji, one character. */
export const lengthOf = (text: string): number => [...text.trim()].length;

/** The text as it is kept, or undefined when it must not be: empty, blank or too long. */
export function clean(text: string, max: number): string | undefined {
	// Blank also when only characters that show nothing are left.
	const shows = /[^\p{Default_Ignorable_Code_Point}\s]/u.test(text);
	return shows && lengthOf(text) <= max ? text.trim() : undefined;
}

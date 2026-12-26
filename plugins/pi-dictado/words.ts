// A dictation cut into words and signs exactly as the cleanup model's own tokenizer cuts it (Hex's `tokutil.rs`): its
// answer is one action per token, so both must agree on where each begins.

/** One token, and where it stands in the text it was cut from. */
export type Token = { readonly text: string; readonly start: number; readonly end: number };

const TOKEN =
	/(?:https?:\/\/[^\s,;]+|[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}|(?:\.{1,2}|~)?\/[A-Za-z0-9._~:@()[\]$-]+(?:\/[A-Za-z0-9._~:@()[\]$-]+)*|[A-Za-z0-9_.()[\]-]+(?:\/[A-Za-z0-9_.()[\]-]+)+|--?[A-Za-z0-9][A-Za-z0-9_.:-]*(?:=(?:"[^"]*"|'[^']*'|[^\s,;]+))?|[A-Za-z_][A-Za-z0-9_-]*=(?:"[^"]*"|'[^']*'|[^\s,;]+)|[A-Za-zÀ-ÖØ-öø-ÿ0-9_]+:[A-Za-zÀ-ÖØ-öø-ÿ0-9_/-]+|[A-Za-zÀ-ÖØ-öø-ÿ0-9_]+(?:[.'’-][A-Za-zÀ-ÖØ-öø-ÿ0-9_]+)*|\S)/gsu;

export function tokensOf(text: string): Token[] {
	return Array.from(text.matchAll(TOKEN), ({ 0: found, index }) => ({
		text: found,
		start: index,
		end: index + found.length,
	}));
}

/** A word as it is compared: composed, in lower case. */
export const lowered = (word: string): string => word.normalize("NFC").toLowerCase();
/** The same without accents, for what a speech model may write either way. */
export const bare = (word: string): string => lowered(word).normalize("NFD").replace(/\p{M}/gu, "");
export const isWord = (token: string): boolean => /[\p{L}\p{N}]/u.test(token);

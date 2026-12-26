// The level, from the tokens of the last seven days. Ten times more tokens are eleven levels more: it rises for anybody
// who works, and nobody is out of reach.
export const LOWEST = 5;
export const HIGHEST = 60;
export const DAYS = 7;
const FROM = 1_000_000;
const TIMES_TEN = 11;

export const levelFor = (tokens: number): number =>
	Number.isFinite(tokens)
		? Math.min(HIGHEST, LOWEST + Math.floor(TIMES_TEN * Math.log10(1 + Math.max(0, tokens) / FROM)))
		: LOWEST;
/** With how many tokens `level` is reached. */
export const tokensFor = (level: number): number => Math.ceil(FROM * (10 ** ((level - LOWEST) / TIMES_TEN) - 1));

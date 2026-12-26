/** The same numbers between 0 and 1 for the same seed, for the tests of what goes by chance. */
export function seeded(seed: number): () => number {
	let at = seed * 7919 + 1;
	return () => {
		at = (at * 16807) % 2147483647;
		return (at - 1) / 2147483646;
	};
}

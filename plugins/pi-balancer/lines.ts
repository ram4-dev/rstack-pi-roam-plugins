/** Runs works of one key one at a time, in the order asked; one with no key at once. */
export function lines<K>(): <T>(key: K | undefined, work: () => Promise<T>) => Promise<T> {
	const last = new Map<K, Promise<void>>();
	return (key, work) => {
		if (key === undefined) return work();
		const run = (last.get(key) ?? Promise.resolve()).then(work);
		const ended = run.then(
			() => undefined,
			() => undefined,
		);
		last.set(key, ended);
		void ended.then(() => {
			if (last.get(key) === ended) last.delete(key);
		});
		return run;
	};
}

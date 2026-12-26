/** What tests put in place of the world: only code already inside the server's process can. */
export type World = {
	/** How often it looks at what came. */
	readonly every?: number;
	/** How long one just said waits. */
	readonly settle?: number;
	/** Why nothing can be given to an agent now; it can change meanwhile. */
	readonly refuse?: () => string;
	/** Hears what went wrong, whole: outside tests only the word for it is kept. */
	readonly heard?: (error: unknown) => void;
};
const TEST = Symbol.for("ram4.inbox.test-world");
export const world = (): World => ((globalThis as Record<symbol, unknown>)[TEST] as World | undefined) ?? {};
export const setWorld = (to: World | undefined): void => {
	(globalThis as Record<symbol, unknown>)[TEST] = to;
};

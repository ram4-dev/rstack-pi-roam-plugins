import type { Api, Model, Provider } from "@earendil-works/pi-roam/v1/server";

/** What tests put in place of the world: only code already inside the server's process can. */
export type World = {
	/** Answers for every model instead of its provider. */
	readonly provider?: Provider;
	/** The model as it is asked: another address, say, to read all that goes out. */
	readonly model?: (model: Model<Api>) => Model<Api>;
	/** How often it looks at what came. */
	readonly every?: number;
	/** How long one just said waits. */
	readonly settle?: number;
	/** Hears what went wrong, whole: outside tests only the word for it is kept. */
	readonly heard?: (error: unknown) => void;
};
const TEST = Symbol.for("ram4.inbox.test-world");
export const world = (): World => ((globalThis as Record<symbol, unknown>)[TEST] as World | undefined) ?? {};
export const setWorld = (to: World | undefined): void => {
	(globalThis as Record<symbol, unknown>)[TEST] = to;
};

// All the rows of a selection, live. Pi hands them by pages of 50, and a page only comes to who is watching: so one watch
// is kept, and asks until it has them all. It tells whether it does. It is opened anew from time to time, so that a watch
// that went quiet is never what says that nothing is new.

import {
	type Context,
	type Ctx,
	PI_WORKSPACE,
	type PiRoamPrincipal,
	reportError,
	SelectionList,
	withCancel,
} from "@earendil-works/pi-roam/v1";
import { over, soon, within } from "./limits.ts";
import { accessPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;
type Row = Awaited<ReturnType<typeof listOf>>["list"]["value"]["rows"][number];
type Scope = (fn: (root: Root) => Promise<void>, context: Context) => Promise<unknown>;

const ANEW_MS = 30_000;
const AGAIN_MS = 1_000;

const listOf = (selection: string, screen: string, root: Root) =>
	root.get(SelectionList, { screen: accessPlugin.id(screen), selection, workspace: PI_WORKSPACE });

export class Rows {
	readonly #selection: string;
	readonly #heard: () => void;
	#rows: readonly Row[] = [];
	#whole = false;

	constructor(selection: string, heard: () => void) {
		this.#selection = selection;
		this.#heard = heard;
	}

	get rows(): readonly Row[] {
		return this.#rows;
	}

	/** Whether `rows` are all there are, as far as Pi says. */
	get whole(): boolean {
		return this.#whole;
	}

	/** Follows them until `context` ends; `scope` runs work as Pi's server. */
	async run(scope: Scope, context: Context): Promise<void> {
		let last: () => void = () => undefined;
		for (let turn = 0; !over(context); turn++) {
			const { context: own, cancel } = withCancel(context);
			let whole = false;
			try {
				await within(
					`${this.#selection}, page by page`,
					new Promise<void>((settle, fail) => {
						scope(
							(root) =>
								this.#follow(turn, root, () => {
									whole = true;
									settle();
								}),
							own,
						).catch(fail);
					}),
					60_000,
				);
			} catch (error) {
				if (over(context)) break;
				reportError("server access: a list of Pi's can't be read whole", error, context);
				this.#whole = false;
				this.#heard();
			}
			// The one before stays until this one has them all.
			last();
			last = cancel;
			// None at all may be a Pi that is still starting: asked again soon, for a while.
			await soon(whole && (this.#rows.length > 0 || turn > 10) ? ANEW_MS : AGAIN_MS, context);
		}
		last();
	}

	async #follow(turn: number, root: Root, whole: () => void): Promise<void> {
		const list = await within("the list", listOf(this.#selection, `rows-${turn % 2}`, root));
		const watch = await within("the list's watch", list.list.watch(root));
		let paging = true;
		const take = () => {
			if (over(root)) return;
			const { rows, moreAfter } = watch.value;
			// While it still pages, what it has is part of what another already told.
			if (paging && moreAfter && rows.length < this.#rows.length) return;
			this.#rows = rows;
			this.#whole = !moreAfter;
			this.#heard();
			if (!paging && moreAfter) void page().catch(() => undefined);
		};
		const page = async () => {
			paging = true;
			while (!over(root) && watch.value.moreAfter) {
				const had = watch.value.rows.length;
				await within("the next page", list.more(root));
				for (let tries = 0; watch.value.moreAfter && watch.value.rows.length === had; tries++) {
					if (tries > 400) throw new Error("the next page never came");
					await soon(20, root);
				}
				take();
			}
			paging = false;
		};
		watch.start(async () => take());
		await page();
		take();
		whole();
		await new Promise<void>((resolve) => {
			if (over(root)) resolve();
			root.abortSignal?.addEventListener("abort", () => resolve(), { once: true });
		});
	}
}

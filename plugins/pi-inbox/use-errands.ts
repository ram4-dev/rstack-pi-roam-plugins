// The person's errands as the page has them.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useMemo } from "react";
import { type Asked, type Errand, Errands, type Whom } from "./errand-contract.ts";

const MINE = ["mine"] as const;
const NONE: readonly Errand[] = [];
export type ErrandsHere = {
	readonly errands: readonly Errand[];
	/** Who has it, or had it last, of what there is to say something. */
	readonly of: (source: string, conversation: string) => Errand | undefined;
	readonly last: (source: string) => Whom | undefined;
	/** `undefined`: they can't be asked for anything now. */
	readonly give: ((asked: Asked) => Promise<Errand>) | undefined;
	readonly answer: (id: string) => Promise<string>;
	readonly see: (id: string, seen: boolean) => Promise<void>;
};
export function useErrands(): ErrandsHere {
	const host = useHost();
	const hold = useHeld(Errands, {}, MINE);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const mine = held?.data.mine;
	const plain = held?.plain;
	return useMemo(
		() => ({
			errands: mine?.errands ?? NONE,
			of: (source, conversation) =>
				mine?.errands.find((each) => each.source === source && each.conversation === conversation),
			last: (source) => mine?.last.find((each) => each.source === source)?.whom,
			give:
				plain === undefined ? undefined : (asked) => host.root((ctx) => plain.give(asked, ctx), BACKGROUND_CONTEXT),
			answer: async (id) =>
				plain === undefined ? "" : (await host.root((ctx) => plain.answer({ id }, ctx), BACKGROUND_CONTEXT)).text,
			see: async (id, seen) => {
				if (plain !== undefined) await host.root((ctx) => plain.see({ id, seen }, ctx), BACKGROUND_CONTEXT);
			},
		}),
		[mine, plain, host],
	);
}

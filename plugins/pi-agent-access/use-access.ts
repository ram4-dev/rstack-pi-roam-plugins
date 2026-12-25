import type { IdOf, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useAction, useThing, useThings } from "@earendil-works/pi-roam/v1/web";
import { useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useMemo, useState } from "react";
import { AccessKind } from "./contract.ts";

const DESK = ["desk", "answers"] as const;

/** The access as the person holds it; undefined while it loads, or where it isn't given. */
export function useAccess(workspace: WorkspaceId) {
	const rows = useThings(workspace, { kind: AccessKind });
	const thing = rows.kind === "ready" ? rows.rows.at(-1)?.thing : undefined;
	const hold = useThing(AccessKind, workspace, thing as IdOf<typeof AccessKind> | undefined, DESK);
	const can = hold.kind === "ready" ? hold.held.can.own : undefined;
	return hold.kind === "ready" && can !== undefined
		? { desk: hold.held.data.desk, answers: hold.held.data.answers, can }
		: undefined;
}
export type Held = NonNullable<ReturnType<typeof useAccess>>;

/** The models a reader can use there: `undefined` until it is known which. */
export function useReaderModels(workspace: WorkspaceId, can: Held["can"]) {
	const models = useSessionModels(workspace, "new");
	const all = models.kind === "ready" ? models.rows : undefined;
	const [usable, setUsable] = useState<{ readonly of: string; readonly providers: readonly string[] }>();
	const { run, error } = useAction();
	const of = all?.map(({ provider }) => provider).join(" ");
	useEffect(() => {
		if (of !== undefined)
			void run(async (ctx) =>
				setUsable({ of, providers: await can.usable({ providers: of === "" ? [] : of.split(" ") }, ctx) }),
			);
	}, [of, run, can]);
	const rows = useMemo(
		() => (usable?.of === of ? all?.filter(({ provider }) => usable?.providers.includes(provider)) : undefined),
		[all, usable, of],
	);
	return { rows, error: error ?? (models.kind === "failed" ? models.error : undefined) };
}

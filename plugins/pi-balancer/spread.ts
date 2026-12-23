// Sessions made with no machine chosen (the start screen, an agent's `make`) start where Pi's session defaults say: this
// keeps that at the machine with the most room. A folder a person set there stays, and so does a place's own defaults.

import { type Ctx, idOf, type PiRoamPrincipal, ThingsList, withTicks } from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";

/** How often the machine is chosen again. */
export const SPREAD_MS = 60_000;

/** Makes Pi's sessions start in a new folder on `machine`; `null`: on This device, as before any choice. */
export async function startOn(machine: MachineId | null, root: Ctx<PiRoamPrincipal>): Promise<void> {
	const pi = await (await root.get(Things, {})).pi({}, root);
	const list = await (
		await root.get(ThingsList, { workspace: pi, kind: SessionDefaultsKind.name, from: "" })
	).list.watch(root);
	await list.stop();
	const row = list.value.rows.findLast((each) => !each.hidden);
	const thing = row === undefined ? undefined : idOf(SessionDefaultsKind, row);
	if (thing === undefined) return;
	const held = withTicks(await root.get(SessionDefaultsKind.contract, { workspace: pi, thing }), "edit");
	if (held === undefined) return;
	const { location } = held.defaults.value;
	if (location?.kind === "folder" || (location?.machine ?? null) === machine) return;
	await held.setFields({ location: machine === null ? null : { kind: "scratch", machine } }, root);
}

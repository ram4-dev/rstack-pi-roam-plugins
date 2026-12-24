// A captain's place on the server: made with its session defaults (the folder and model its crew starts with) and its
// logbook, in one commit. The logbook's `made` then brings the captain itself on board (`logbook.ts`).

import {
	type Caller,
	type Ctx,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import { callerOf, OneThing, type Requirement, Things, workspaceServer } from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	machineAnswer,
	machineTick,
	placedLocation,
} from "@earendil-works/pi-roam/v1/server/environments";
import { modelOfferedCheck, nearestDefaults } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import { Captain, LogbookKind } from "./contract.ts";
import { iconNamed } from "./library.ts";
import { ownerFor } from "./owner.ts";

export function serveCaptain(host: FacetHost<PiRoamPrincipal>): void {
	workspaceServer(host, Captain, {
		making: async ({ parent, input, by }, ctx) => {
			if (input.icon !== undefined && iconNamed(input.icon) === undefined)
				throw invalid("args", `collies: no icon "${input.icon}"`);
			// Refused here, before anything is made, for agents no single person is behind.
			await ownerFor(callerOf(by), ctx);
			// Its issues are read and written with this device's `gh`: for whoever may use this device.
			if (input.repos !== undefined && input.repos.length > 0) await checkThisDevice(parent, callerOf(by), ctx);
			const above = await nearestDefaults(parent, ctx);
			const model = input.model === undefined ? above.model : input.model;
			const requires: Requirement[] = model === null ? [] : [modelOfferedCheck(parent, model)];
			let location = above.location;
			if (input.folder !== undefined || input.machine !== undefined) {
				const machine = input.machine ?? (await thisDevice(ctx));
				const caller = callerOf(by);
				// The machine rule, now and again at the commit, as a project's.
				if (caller.kind !== "server")
					checkMachine(
						machine,
						caller,
						await machineAnswer(await ctx.get(Things, {}), parent, machine, caller, ctx),
					);
				const tick = machineTick(caller);
				if (tick !== undefined) requires.push({ kind: "answer", workspace: parent, thing: machine, caller, tick });
				location =
					input.folder === undefined
						? { kind: "scratch", machine }
						: { kind: "folder", location: await placedLocation(parent, { machine, folder: input.folder }, ctx) };
			}
			const defaults = { model, location, shared: above.shared, opensWith: null };
			return {
				requires,
				things: [
					{ kind: SessionDefaultsKind, name: "Session defaults", input: { defaults }, fixed: true },
					{
						kind: LogbookKind,
						name: "Logbook",
						input: {
							mission: input.mission?.trim() ?? "",
							...(input.icon === undefined ? {} : { icon: input.icon }),
							...(input.repos === undefined || input.repos.length === 0 ? {} : { repos: input.repos }),
						},
						fixed: true,
					},
				],
			};
		},
	});
}

/** Refuses `caller` where they may not use the machine Pi runs on, whose sign-in to GitHub is used. */
export async function checkThisDevice(
	workspace: WorkspaceId,
	caller: Caller,
	ctx: Ctx<PiRoamPrincipal>,
): Promise<void> {
	if (caller.kind === "server") return;
	const device = await thisDevice(ctx);
	checkMachine(device, caller, await machineAnswer(await ctx.get(Things, {}), workspace, device, caller, ctx));
}

async function thisDevice(ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (device === "") throw forbidden("collies: no machine for the collie's folder");
	return device as MachineId;
}

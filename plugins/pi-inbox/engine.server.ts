// The Inbox's own sessions on the server (engine.ts): made as the person turns sorting on, asked, and taken away whole as
// they turn it off.

import {
	type Ctx,
	idOf,
	type PersonId,
	type PiRoamPrincipal,
	ThingsList,
	until,
	Workspace,
	withAbortSignal,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import { type ProviderId, SessionModels } from "@earendil-works/pi-roam/v1/providers";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { AgentKind, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { type Engine, EnginePlace } from "./engine.ts";
import { SorterStore } from "./sorter-store.ts";

type Root = Ctx<PiRoamPrincipal>;
type Choice = { readonly provider: string; readonly model: string };
const REACH_MS = 15_000;
const NAME = "Inbox: ordenar con IA";

async function isThere({ place, session }: Engine, root: Root): Promise<boolean> {
	const things = await root.get(Things, {});
	const both = await things.archivedOf({ workspaces: [place, session] }, root).catch(() => []);
	return both.length === 2 && both.every(({ archived }) => !archived);
}
/** One thing at a time: two never make one each. */
let turn: Promise<unknown> = Promise.resolve();
function next<T>(fn: () => Promise<T>): Promise<T> {
	const mine = turn.then(fn);
	turn = mine.catch(() => undefined);
	return mine;
}
/** Whoever is asked for `person`, with `choice`: the one there is, or a new one. */
export const engineOf = (person: PersonId, choice: Choice, root: Root): Promise<Engine> =>
	next(() => made(person, choice, root));
/** With its session, its worker and its data. */
export const endEngine = (person: PersonId, root: Root): Promise<void> => next(() => ended(person, root));

async function made(person: PersonId, { provider, model }: Choice, root: Root): Promise<Engine> {
	const choice = { provider, model };
	const store = await root.get(SorterStore, {});
	const { engine } = await store.engine({ person }, root);
	if (engine !== undefined) {
		const same = engine.provider === choice.provider && engine.model === choice.model;
		if (same && (await isThere(engine, root))) return engine;
		await ended(person, root);
	}
	const things = await root.get(Things, {});
	const pi = await things.pi({}, root);
	const by = { kind: "person", person } as const;
	const { workspace: place } = await makeWorkspace(
		things,
		EnginePlace,
		{ workspace: pi, name: NAME, input: {}, by },
		root,
	);
	// In a place just made, Pi may still be finding which providers reach it.
	const models = await root.get(SessionModels, { workspace: place, agents: "new" });
	const within = withAbortSignal(AbortSignal.timeout(REACH_MS), root);
	await until(models.providers!, (all) => all.includes(provider as ProviderId), within);
	await until(models.complete!, (complete) => complete, within);
	const input = { shared: true, model: { ...choice, thinking: "off" } } as never;
	const { workspace } = await makeWorkspace(
		things,
		SessionWorkspace,
		{ workspace: place, name: NAME, input, by },
		root,
	);
	await nowhere(workspace as Engine["session"], root);
	const now = { place, session: workspace as Engine["session"], ...choice };
	await store.setEngine({ person, engine: now }, root);
	return now;
}
/** It works on no machine: there is nothing there for it to start. */
async function nowhere(session: Engine["session"], root: Root): Promise<void> {
	const { list } = await root.get(ThingsList, { workspace: session, kind: AgentKind.name, from: "" });
	const { rows } = await until(list, ({ rows }) => rows.length > 0, root);
	const agent = await root.get(AgentKind.contract, { workspace: session, thing: idOf(AgentKind, rows[0]!)! });
	await withTicks(agent, "configure")?.moveLocation({ location: null }, root);
}
async function ended(person: PersonId, root: Root): Promise<void> {
	const store = await root.get(SorterStore, {});
	const { engine } = await store.engine({ person }, root);
	if (engine === undefined) return;
	const pi = await (await root.get(Things, {})).pi({}, root);
	const move = withTicks(await root.get(Workspace, { workspace: pi }), "move");
	await move?.removeWorkspace({ workspace: engine.place }, root).catch(() => undefined);
	await store.setEngine({ person }, root);
}

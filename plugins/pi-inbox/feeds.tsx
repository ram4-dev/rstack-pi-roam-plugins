// The services there are now, and what each answers: each on its own.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useRegistry, useThings } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useMemo, useState } from "react";
import { AGENTS_SOURCE } from "./agents.tsx";
import { useAside } from "./aside.ts";
import { requestsBroke } from "./broken.ts";
import { Guard } from "./guard.tsx";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import { once, putOf, quieted, type Told } from "./notices.ts";
import {
	ACCESS,
	AGENTS,
	AUTOMATIONS,
	CAPTAINS,
	FIRST,
	type Known,
	LIMITS,
	MAIL,
	PRS,
	SESSIONS,
	WHATSAPP,
} from "./services.ts";
import { SESSIONS_SOURCE } from "./sessions.tsx";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceAsk } from "./source.web.ts";

/** `desk`: its own section, if the person has it. */
export type Service = { readonly source: Source; readonly id: string; readonly title: string; readonly desk?: ThingId };
/** A plugin that is on and gives nothing to this list: it stays in its own entry. */
export type Apart = { readonly id: string; readonly title: string; readonly desk: ThingId };

function useKnown(workspace: WorkspaceId, { id, name, desk, Registry }: Known) {
	const { t } = useMessages(messages);
	const source = useRegistry(Registry);
	const hold = useThings(workspace, { kind: { kind: "thing", name: desk } as never });
	const thing = hold.kind === "ready" ? hold.rows.at(-1)?.thing : undefined;
	const title = t(name);
	return useMemo(() => ({ id, title, source, desk: thing }), [id, title, source, thing]);
}
/** One that only tells: there, or not and nobody notices. */
function useTeller({ id, name, Registry }: typeof CAPTAINS): Service | undefined {
	const { t } = useMessages(messages);
	const source = useRegistry(Registry);
	const title = t(name);
	return useMemo(() => (source === undefined ? undefined : { id, title, source }), [id, title, source]);
}
export function useServices(workspace: WorkspaceId): {
	readonly services: readonly Service[];
	readonly apart: readonly Apart[];
} {
	const { t } = useMessages(messages);
	const mail = useKnown(workspace, MAIL);
	const whatsapp = useKnown(workspace, WHATSAPP);
	const captains = useTeller(CAPTAINS);
	const automations = useTeller(AUTOMATIONS);
	const limits = useTeller(LIMITS);
	const access = useTeller(ACCESS);
	const prs = useTeller(PRS);
	const [agents, sessions] = [t("agents"), t("sessions")];
	return useMemo(() => {
		const known = [mail, whatsapp];
		return {
			services: [
				...known.flatMap(({ source, desk, ...each }) =>
					source === undefined ? [] : [{ ...each, source, ...(desk === undefined ? {} : { desk }) }],
				),
				{ id: AGENTS, source: AGENTS_SOURCE, title: agents },
				{ id: SESSIONS, source: SESSIONS_SOURCE, title: sessions },
				...[captains, automations, limits, access, prs].filter((each) => each !== undefined),
			],
			apart: known.flatMap(({ source, desk, ...each }) =>
				source !== undefined || desk === undefined ? [] : [{ ...each, desk }],
			),
		};
	}, [mail, whatsapp, captains, automations, limits, access, prs, agents, sessions]);
}

export type Answers = Readonly<Record<string, SourceAnswer>>;
/** What they answer to `ask`, and what must be drawn, anywhere, for them to. */
export function useAnswers(
	workspace: WorkspaceId,
	services: readonly Service[],
	ask: (
		id: string,
		state: SourceAnswer["state"] | undefined,
	) => { readonly ask: SourceAsk; readonly instead?: boolean },
) {
	const { t } = useMessages(messages);
	const { aside } = useAside();
	const [answers, setAnswers] = useState<Answers>({});
	const heard = useCallback(
		(id: string, answer: SourceAnswer) => setAnswers((before) => ({ ...before, [id]: answer })),
		[],
	);
	const fail = (id: string) => {
		if (id === AGENTS) requestsBroke();
		heard(id, { ...FAILED });
	};
	const feeds = services.map(({ id, source: { Feed } }) => (
		<Guard instead={null} key={id} onFail={() => fail(id)}>
			<Feed {...ask(id, answers[id]?.state)} onAnswer={(answer) => heard(id, answer)} workspace={workspace} />
		</Guard>
	));
	const whole = ask(AGENTS, undefined).ask.view === "all";
	/** Of those that are still here, with what the person put aside, and one of what several say. */
	const here = useMemo(() => {
		const said = services.flatMap(({ id, source }) => {
			const answer = answers[id];
			if (answer === undefined) return [];
			if (source.asides !== true) return [[id, answer] as const];
			const now = quieted(id, answer, aside, id === AGENTS ? t("notAnswered") : undefined);
			// It gives all there is: what was put aside isn't what is asked for, but in the whole list.
			return [[id, whole ? now : { ...now, rows: now.rows.filter(({ waits }) => waits) }] as const];
		});
		return once(Object.fromEntries(said), FIRST);
	}, [services, answers, aside, whole, t]);
	return { answers: here, feeds };
}
/** Takes back `done` for as long as the page offers to, and a little more. */
const SURE_MS = 9_000;
/**
 * What can be done with a row, whoever keeps it. Of a service with `asides` it is kept here, with whatever else says the
 * same; and the service hears of it once it isn't taken back.
 */
export function useDo(services: readonly Service[], answers: Answers) {
	const { put } = useAside();
	return async (row: Row, act: SourceAct | LaterAct): Promise<() => Promise<void>> => {
		const answer = answers[row.source];
		if (answer === undefined) return async () => undefined;
		const asides = services.find(({ id }) => id === row.source)?.source.asides === true;
		if (!asides || (act !== "done" && act !== "unread")) return answer.act(row.id, act);
		const all = [putOf(row.source, row), ...((row as Row & Told).same ?? [])];
		if (act === "unread") {
			await put(all, false);
			return () => put(all, true);
		}
		await put(all, true);
		const timer = setTimeout(() => {
			for (const { key } of all) {
				const cut = key.indexOf(" ");
				answers[key.slice(0, cut)]?.act(key.slice(cut + 1), "done").catch(() => undefined);
			}
		}, SURE_MS);
		return () => {
			clearTimeout(timer);
			return put(all, false);
		};
	};
}
const FAILED: SourceAnswer = {
	...{ state: "late", rows: [], more: false, waits: 0, account: { name: "", address: "" } },
	act: async () => async () => undefined,
};
/** What of a service's own needs the person. One of before only says that something does: `undefined`, what it says of it. */
export function needsOf(answer: SourceAnswer | undefined): readonly (SourceNeed | undefined)[] {
	const { needs, state } = (answer ?? {}) as Partial<AnswerWithNeeds>;
	return needs ?? (state === "stopped" ? [undefined] : []);
}
/** How many of those: not what a service tries again by itself. */
export const needing = (answers: Answers): number =>
	Object.values(answers).reduce((sum, each) => sum + needsOf(each).filter((need) => need?.quiet !== true).length, 0);
/** One number: conversations that wait, each once, however many messages it has; and what of an account needs the person. */
export const waiting = (answers: Answers): number =>
	Object.values(answers).reduce((sum, { waits }) => sum + waits, needing(answers));

// The services there are now, and what each answers: each on its own.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useRegistry, useThings } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AGENTS_SOURCE } from "./agents.tsx";
import { useAside } from "./aside.ts";
import { requestsBroke } from "./broken.ts";
import { Guard } from "./guard.tsx";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { once, Patience, putOf, quieted, type Told } from "./notices.ts";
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
import { SORTED, sortedBy, type Verdicts, withErrands } from "./sorted.ts";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceAsk, SourceRow } from "./source.web.ts";
import { useErrands } from "./use-errands.ts";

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
	/** What sorting says, while it is on. */
	sorting?: Verdicts,
) {
	const { t } = useMessages(messages);
	const { aside } = useAside();
	const { errands } = useErrands();
	const verdicts = useMemo(() => withErrands(sorting, errands), [sorting, errands]);
	/** Whether something is said of what that one gives. */
	const told = useCallback(
		(id: string) =>
			(sorting !== undefined && SORTED.has(id)) ||
			(verdicts !== undefined && errands.some(({ source }) => source === id)),
		[sorting, verdicts, errands],
	);
	const [answers, setAnswers] = useState<Answers>({});
	/** What isn't read of those that are sorted, where only what waits was asked for. */
	const [unread, setUnread] = useState<Answers>({});
	const heard = useCallback(
		(id: string, answer: SourceAnswer) => setAnswers((before) => ({ ...before, [id]: answer })),
		[],
	);
	const fail = (id: string) => {
		if (id === AGENTS) requestsBroke();
		heard(id, { ...FAILED });
	};
	const feeds = services.flatMap(({ id, source }) => {
		const { Feed } = source;
		const given = ask(id, answers[id]?.state);
		const raises = source.asides !== true && told(id) && given.ask.view === "waits";
		// What it takes out of the number is known by its rows.
		const asked = raises ? { ...given, ask: { ...given.ask, limit: Math.max(given.ask.limit, SORT_WAITS) } } : given;
		return [
			<Guard instead={null} key={id} onFail={() => fail(id)}>
				<Feed {...asked} onAnswer={(answer) => heard(id, answer)} workspace={workspace} />
			</Guard>,
			...(raises
				? [
						<Guard instead={null} key={`${id} unread`} onFail={() => undefined}>
							<Feed
								ask={{ ...given.ask, view: "unread", limit: SORT_UNREAD }}
								onAnswer={(answer) => setUnread((before) => ({ ...before, [id]: answer }))}
								workspace={workspace}
							/>
						</Guard>,
					]
				: []),
		];
	});
	const starting = services
		.filter(({ id }) => answers[id] === undefined || answers[id].state === "starting")
		.map(({ id }) => id)
		.join(" ");
	const [, setLate] = useState(0);
	useEffect(() => {
		const left = patience.heard(
			services.map(({ id }) => id),
			starting.split(" "),
			Date.now(),
		);
		if (left === undefined) return;
		const timer = setTimeout(() => setLate((before) => before + 1), left);
		return () => clearTimeout(timer);
	}, [services, starting]);
	const waited = patience.waited(starting.split(" "), Date.now()).join(" ");
	const { view } = ask(AGENTS, undefined).ask;
	const whole = view === "all";
	/** Of those that are still here, with what the person put aside, and one of what several say. */
	const here = useMemo(() => {
		const said = services.flatMap(({ id, source }): (readonly [string, SourceAnswer])[] => {
			const answer = answers[id];
			if (answer === undefined) return [];
			const words = (said: string) => {
				const [, state, name = ""] = /^(working|answered|failed|stopped) (.*)$/s.exec(said) ?? [];
				return state === undefined ? t(`said_${said}` as "said_") : t(`errand_${state as "working"}`, name);
			};
			if (verdicts !== undefined && told(id) && source.asides !== true) {
				return [
					[id, sortedBy(id, answer, verdicts, words, view === "waits" ? (unread[id] ?? NOTHING) : undefined)],
				];
			}
			if (source.asides !== true) return [[id, answer] as const];
			const rest = quieted(id, answer, aside, id === AGENTS ? t("notAnswered") : undefined);
			const now = verdicts !== undefined && told(id) ? sortedBy(id, rest, verdicts, words, NOTHING) : rest;
			// What a session says of an errand is told where it was asked of, and not twice.
			if (id === SESSIONS) {
				const twice = (row: SourceRow) =>
					errands.some(
						({ session, conversation, ended }) =>
							session === row.id && conversation !== row.id && (ended === 0 || row.at <= ended + SAME_MS),
					);
				const rows = now.rows.filter((row) => !twice(row));
				const out = now.rows.filter((row) => row.waits && twice(row)).length;
				return [
					[
						id,
						{ ...now, rows: whole ? rows : rows.filter(({ waits }) => waits), waits: now.waits - out },
					] as const,
				];
			}
			// It gives all there is: what was put aside isn't what is asked for, but in the whole list.
			return [[id, whole ? now : { ...now, rows: now.rows.filter(({ waits }) => waits) }] as const];
		});
		return once(Object.fromEntries(said), FIRST, waited.split(" "));
	}, [waited, services, answers, unread, verdicts, told, errands, aside, view, whole, t]);
	return { answers: here, feeds };
}
/** Of the page, not of a list: opened again, one that says nothing isn't waited for again. */
const patience = new Patience();
/** As many that wait, and that aren't read, as sorting looks through in a page. */
const SORT_WAITS = 500;
const SORT_UNREAD = 200;
/** An errand is told to be over a little after its session said its last word. */
const SAME_MS = 30_000;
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
const NOTHING: SourceAnswer = { ...FAILED, state: "on" };
/** One number: conversations that wait, each once, however many messages it has. */
export const waiting = (answers: Answers): number => Object.values(answers).reduce((sum, { waits }) => sum + waits, 0);

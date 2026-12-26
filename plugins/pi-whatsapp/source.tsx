// What `source.web.ts` promises, over the desk.

import {
	BACKGROUND_CONTEXT,
	type Context,
	type IdOf,
	type ThingId,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { useHost, useLinks, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { ChatView } from "./chat.tsx";
import { DeskKind, type Found, type Line, type Row } from "./contract.ts";
import { useInstead } from "./elsewhere.ts";
import { messages } from "./messages.ts";
import type { AnswerWithNeeds, SourceNeed } from "./needs.web.ts";
import { WhatsappIcon } from "./rail.tsx";
import { type ChatRoute, chatRoute } from "./route.ts";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceRow } from "./source.web.ts";
import { RETRIED, useActs, useAnswer, useDesk, useKind, useTrouble } from "./use-desk.ts";

const LIST = ["mine", "waiting"] as const;
const CHAT = ["mine"] as const;
const STATES = {
	...{ on: "on", waiting: "late", connecting: "late", stopped: "stopped", linking: "off", off: "off" },
} as const satisfies Record<Line["state"], SourceAnswer["state"]>;

/** What the phone needs of its person, with what puts it right; and the ways into the section. */
function useNeeds(
	workspace: WorkspaceId,
	desk: ThingId | undefined,
	line: Line | undefined,
	again: ((ctx: Context) => Promise<unknown>) | undefined,
) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const say = useTrouble();
	if (line === undefined || desk === undefined) return {};
	const { state, trouble, phone: who } = line;
	const to = (route: ChatRoute) =>
		links.href({ kind: "thing", workspace, thing: desk }, { kind: "piece", piece: chatRoute.format(route) });
	const phone = { id: "phone", name: t(state === "off" ? "linkTitle" : "settings"), href: to({ kind: "phone" }) };
	const retry = { label: t("retry"), run: async () => again && host.root(again, BACKGROUND_CONTEXT) };
	const needs: SourceNeed[] =
		state === "stopped"
			? [
					{
						...{ id: "phone", who, says: trouble === undefined ? t("needsYou") : say(trouble) },
						fix:
							trouble !== undefined && RETRIED.has(trouble)
								? retry
								: { label: t("linkAgain"), href: phone.href },
					},
				]
			: state === "waiting"
				? [{ id: "phone", who, says: t("tNetwork"), quiet: true, fix: retry }]
				: [];
	const linked = STATES[state] !== "off" && state !== "stopped";
	return {
		needs,
		places: [...(linked ? [{ id: "chats", name: t("placeChats"), href: to({ kind: "list" }) }] : []), phone],
	};
}

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const sayKind = useKind();
	const desk = useDesk(workspace);
	const hold = useThing(DeskKind, workspace, desk as IdOf<typeof DeskKind>, LIST);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { act } = useActs(held);
	const read = held?.can.read;
	const beat = held?.data.mine.beat ?? 0;
	const line = held?.data.mine.line;
	const waits = held?.data.waiting ?? 0;
	const needs = useNeeds(workspace, desk, line, read && ((ctx) => read.again({}, ctx)));
	const linked = line !== undefined && !["off", "linking"].includes(line.state);
	const asked = { ...ask, people: [...ask.people], pins: false };
	const { value: page } = useAnswer(
		JSON.stringify({ ...asked, limit: 0 }),
		beat + ask.limit,
		read === undefined || !linked || ask.limit === 0 ? undefined : (ctx) => read.rows(asked, ctx),
	);
	const rowOf = (row: Row): SourceRow => {
		const { id, name, phone, group, kind, text, mine, who, stands, since, unread, waits, muted } = row;
		const words = kind === "text" ? text : [sayKind(kind), text].filter(Boolean).join(" · ");
		const by = mine ? t("you") : group ? who : "";
		return {
			...{ id, who: name, person: phone, group, start: by === "" ? words : `${by}: ${words}`, at: stands },
			...{ unread, waits, ...(waits ? { why: group ? ("mention" as const) : ("direct" as const) } : {}), muted },
			acts: [...(waits ? (["done"] as const) : []), muted ? "unmute" : "mute", "archive"],
			// Looked at here: it can be as if it hadn't been. Read in the phone, it is read.
			also: unread !== 0 ? ["read"] : since > 0 ? ["unread"] : [],
		};
	};
	const foundOf = ({ chat, name, id, at, who, text }: Found): SourceRow => ({
		...{ id: chat, who: name, person: "", group: chat.endsWith("@g.us"), at, reach: id, acts: [] },
		...{ start: who === "" ? text : `${who}: ${text}`, unread: 0, waits: false, muted: false },
	});
	const ready = held?.data.mine.ready === true && (!linked || ask.limit === 0 || page !== undefined);
	const answer: AnswerWithNeeds = {
		...needs,
		state: !ready || line === undefined ? "starting" : STATES[line.state],
		rows: [...(page?.rows.map(rowOf) ?? []), ...(page?.found.map(foundOf) ?? [])],
		...{ more: page?.more ?? false, waits, account: { name: line?.name ?? "", address: line?.phone ?? "" } },
		act: async (id: string, asked: SourceAct | LaterAct) => {
			// Here a chat is read by looking at it, and nobody is told.
			if (asked === "unread") {
				await act(id, "undone");
				return () => act(id, "done");
			}
			const what = asked === "read" ? "done" : asked;
			await act(id, what);
			const back = { done: "undone", archive: "unarchive", mute: "unmute", unmute: "mute" } as const;
			return () => act(id, back[what]);
		},
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const told = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `told`: what it says changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [told]);
	return null;
};

/** What was being written in each chat, while the page is open. */
const drafts = new Map<string, string>();
const View: Source["View"] = ({ workspace, id, reach, look }) => {
	const hold = useThing(DeskKind, workspace, useDesk(workspace) as IdOf<typeof DeskKind>, CHAT);
	const held = hold.kind === "ready" ? hold.held : undefined;
	return held === undefined ? null : (
		<ChatView
			drafts={drafts}
			held={held}
			id={id}
			key={`${id} ${reach ?? ""}`}
			look={look}
			reach={reach}
			workspace={workspace}
		/>
	);
};
export const SOURCE: Source = { id: "whatsapp", name: messages.message("whatsapp"), Icon: WhatsappIcon, Feed, View };

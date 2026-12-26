// What `source.web.ts` promises, over the desk.

import { BACKGROUND_CONTEXT, formatTime, type IdOf } from "@earendil-works/pi-roam/v1";
import { useHost, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { ChatView } from "./chat.tsx";
import { DeskKind, type Found, type Line, type Row } from "./contract.ts";
import { useInstead } from "./elsewhere.ts";
import { messages } from "./messages.ts";
import { WhatsappIcon } from "./rail.tsx";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceRow } from "./source.web.ts";
import { useActs, useAnswer, useDesk, useKind } from "./use-desk.ts";

const LIST = ["mine", "waiting"] as const;
const CHAT = ["mine"] as const;
const WHEN = { dateStyle: "short", timeStyle: "short" } as const;
const STATES = {
	...{ on: "on", waiting: "late", connecting: "late", stopped: "stopped", linking: "off", off: "off" },
} as const satisfies Record<Line["state"], SourceAnswer["state"]>;

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const sayKind = useKind();
	const host = useHost();
	const hold = useThing(DeskKind, workspace, useDesk(workspace) as IdOf<typeof DeskKind>, LIST);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const { act } = useActs(held);
	const read = held?.can.read;
	const beat = held?.data.mine.beat ?? 0;
	const line = held?.data.mine.line;
	const waits = held?.data.waiting ?? 0;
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
	const answer: SourceAnswer = {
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
		give: async (id, whole) => {
			const gone = new Error(t("gone"));
			if (read === undefined) throw gone;
			const chat = await host.root(
				(ctx) => read.chat({ chat: id, limit: whole ? GIVEN.messages : 1 }, ctx),
				BACKGROUND_CONTEXT,
			);
			if (chat.kind === "gone") throw gone;
			const said = chat.items.map(({ mine, who, at, kind, text }) => {
				const words = kind === "text" ? text : [`[${sayKind(kind)}]`, text].filter(Boolean).join(" ");
				return `${mine ? t("you") : who || chat.name} · ${formatTime(at, WHEN)}\n${words}`;
			});
			const files = chat.items.flatMap(({ file }) => (file === undefined ? [] : [file.name || file.type]));
			const text = said.join("\n\n");
			return { text: text.slice(-GIVEN.letters), files, cut: text.length > GIVEN.letters || (whole && chat.more) };
		},
		draft: async (id, text) => {
			const before = drafts.get(id)?.trim() ?? "";
			drafts.set(id, before === "" ? text : `${text}\n\n${before}`);
			written.times += 1;
			for (const heard of written.heard) heard();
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
/** Goes up when one is written from somewhere else: what shows that chat begins again with it. */
const written = { times: 0, heard: new Set<() => void>() };
const onWritten = (heard: () => void) => {
	written.heard.add(heard);
	return () => void written.heard.delete(heard);
};
/** As much of a chat as goes to an agent. */
const GIVEN = { messages: 60, letters: 30_000 };
const View: Source["View"] = ({ workspace, id, reach, look }) => {
	const hold = useThing(DeskKind, workspace, useDesk(workspace) as IdOf<typeof DeskKind>, CHAT);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const times = useSyncExternalStore(onWritten, () => written.times);
	return held === undefined ? null : (
		<ChatView
			drafts={drafts}
			held={held}
			id={id}
			key={`${id} ${reach ?? ""} ${times}`}
			look={look}
			reach={reach}
			workspace={workspace}
		/>
	);
};
export const SOURCE: Source = {
	...{ id: "whatsapp", name: messages.message("whatsapp"), Icon: WhatsappIcon, Feed, View },
	whole: true,
	ideas: [
		{ id: "reply", says: messages.message("askReply"), draft: true },
		{ id: "sum", says: messages.message("askSum") },
		{ id: "see", says: messages.message("askSee") },
	],
};

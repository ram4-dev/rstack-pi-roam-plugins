// What `source.web.ts` promises, over the desk.

import type { IdOf } from "@earendil-works/pi-roam/v1";
import { useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { ChatView } from "./chat.tsx";
import { DeskKind, type Found, type Line, type Row } from "./contract.ts";
import { useInstead } from "./elsewhere.ts";
import { messages } from "./messages.ts";
import { WhatsappIcon } from "./rail.tsx";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceRow } from "./source.web.ts";
import { useActs, useAnswer, useDesk, useKind } from "./use-desk.ts";

const LIST = ["mine", "waiting"] as const;
const CHAT = ["mine"] as const;
const STATES = {
	...{ on: "on", waiting: "late", connecting: "late", stopped: "stopped", linking: "off", off: "off" },
} as const satisfies Record<Line["state"], SourceAnswer["state"]>;

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const sayKind = useKind();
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

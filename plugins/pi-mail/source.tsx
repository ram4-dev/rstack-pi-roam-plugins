// What `source.web.ts` promises, over the desk. A conversation is the same `ThreadView` as in Mail: opened, it is read,
// and its pictures and links go as there.

import { Button } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, formatTime, type IdOf } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useHeld, useHost, useMessages, useThing } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { type Account, DeskKind, Given, type Reason, type WaitRow } from "./contract.ts";
import { useInstead } from "./elsewhere.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { Outbox } from "./outbox.tsx";
import { MailIcon, REASON_WORDS, useSendTrouble, useTrouble } from "./parts.tsx";
import { threadId, threadOf } from "./route.ts";
import type { LaterAct, Source, SourceAct, SourceAnswer, SourceRow } from "./source.web.ts";
import { type Done, ThreadView } from "./thread.tsx";
import { asksPerson, useAnswer, useDesk, useLookAgain, useTongue } from "./use-mail.ts";

const LIST = ["mine", "waiting", "firsts", "letters"] as const;
const FIRSTS = 200;
const NO_REASONS: readonly { account: string; thread: string; why: Reason }[] = [];
const NO_ROWS: readonly WaitRow[] = [];
const ONE = ["mine", "letters"] as const;
const NOTHING = [] as const;
const WHEN = { dateStyle: "short", timeStyle: "short" } as const;

/** One that is on is enough to go on; one that needs its person is told, whatever the others do. */
function stateOf(ready: boolean, accounts: readonly Account[]): SourceAnswer["state"] {
	if (!ready) return "starting";
	if (accounts.length === 0) return "off";
	if (accounts.some(({ state, refused }) => state === "stopped" || refused > 0)) return "stopped";
	return accounts.some(({ state }) => state === "waiting") ? "late" : "on";
}

const Feed: Source["Feed"] = ({ workspace, ask, instead = false, onAnswer }) => {
	useInstead(instead);
	const { t } = useMessages(messages);
	const say = useTrouble();
	const sayWhy = useSendTrouble();
	const host = useHost();
	const hold = useThing(DeskKind, workspace, useDesk(workspace) as IdOf<typeof DeskKind>, LIST);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const read = held?.can.read;
	const write = held?.can.write;
	const tongue = useTongue();
	const giving = useHeld(Given, {}, NOTHING);
	const words = giving.kind === "ready" ? giving.held.plain : undefined;
	const { ready, beat, accounts } = held?.data.mine ?? { ready: false, beat: 0, accounts: [] };
	const waits = held?.data.waiting ?? 0;
	useLookAgain(ask.limit === 0 ? undefined : read?.refresh);
	const asked = { ...ask, people: [...ask.people], account: "" };
	const { value: page } = useAnswer(
		JSON.stringify({ ...asked, limit: 0 }),
		beat + ask.limit,
		read === undefined || accounts.length === 0 || ask.limit === 0 ? undefined : (ctx) => read.rows(asked, ctx),
	);
	const { value: firstRows = NO_ROWS } = useAnswer(
		"firsts",
		beat,
		read === undefined || accounts.length === 0 || ask.limit === 0
			? undefined
			: (ctx) => read.firstRows({ account: "", limit: FIRSTS }, ctx),
	);
	const firsts = new Set(firstRows.map(({ account, thread }) => threadId(account, thread)));
	const { value: reasons = NO_REASONS } = useAnswer(
		"reasons",
		beat,
		read === undefined || accounts.length === 0 || ask.limit === 0 ? undefined : (ctx) => read.reasons({}, ctx),
	);
	const whyOf = new Map(reasons.map(({ account, thread, why }) => [threadId(account, thread), why]));
	const byId = new Map(accounts.map((each) => [each.id, each]));
	const rowOf = (row: WaitRow): SourceRow => {
		const { account: id, thread, who, address, subject, start, at, unread, waits, got } = row;
		const { count, starred, files, labels } = row;
		const account = byId.get(id);
		const first = firsts.has(threadId(id, thread));
		const why = whyOf.get(threadId(id, thread));
		return {
			...{ id: threadId(id, thread), who, person: address, group: false, at, unread: unread ? 1 : 0, waits },
			...{ subject: subject === "" ? t("noSubject") : subject, start, muted: false },
			...(waits ? { why: "direct" as const } : {}),
			...(waits && why !== undefined ? { reason: t(REASON_WORDS[why]) } : {}),
			...(first ? { first } : {}),
			// Of a person, each conversation is one; a program repeats itself.
			...(waits && why !== "gmail" ? {} : { origin: address }),
			...{ count, starred, files, labels, got },
			account: { name: account?.name ?? "", address: got === "" ? (account?.address ?? "") : got },
			acts: [...(waits || first ? (["done", "quiet"] as const) : []), "archive", "trash"],
			also: [unread ? "read" : "unread", ...(waits || first ? (["always"] as const) : [])],
		};
	};
	/** Read whatever else is so: it is asked for. */
	const unsent = held?.data.letters.some(asksPerson) === true;
	const loaded = ask.limit === 0 || accounts.length === 0 || page !== undefined;
	const [first] = accounts;
	const answer: SourceAnswer = {
		// One that didn't go needs its person as much as an account does.
		state: !loaded ? "starting" : unsent ? "stopped" : stateOf(ready, accounts),
		...{ rows: page?.rows.map(rowOf) ?? [], more: page?.more ?? false, waits },
		firsts: { count: held?.data.firsts ?? 0, rows: firstRows.map(rowOf) },
		account: accounts.length === 1 ? { name: first!.name, address: first!.address } : { name: "", address: "" },
		act: async (id: string, what: SourceAct | LaterAct) => {
			const one = threadOf(id);
			if (read === undefined || one === undefined) return async () => undefined;
			const asPerson = <T,>(fn: Parameters<typeof host.root<T>>[0]) => host.root(fn, BACKGROUND_CONTEXT);
			const mark = async (act: "read" | "unread") => {
				const marked = await asPerson((ctx) => read.act({ ...one, place: "inbox", act }, ctx));
				if (marked.kind === "trouble") throw new Error(say(marked.trouble, byId.get(one.account)?.kind));
			};
			if (what === "done") {
				await asPerson((ctx) => read.settle({ ...one, done: true }, ctx));
				// Done with is read too, there as well; taken back, it isn't, and needs attention again.
				await mark("read");
				return async () => {
					await mark("unread");
					await asPerson((ctx) => read.settle({ ...one, done: false }, ctx));
				};
			}
			if (what === "quiet" || what === "always") {
				const { from, said } = await asPerson((ctx) => read.sender(one, ctx));
				const tell = (now: typeof said) =>
					asPerson((ctx) => read.tell({ account: one.account, from, said: now }, ctx));
				await tell(what === "always" ? "always" : "never");
				return async () => void (await tell(said));
			}
			if (what === "read" || what === "unread") {
				await mark(what);
				return () => mark(what === "read" ? "unread" : "read");
			}
			if (what !== "archive" && what !== "trash") return async () => undefined;
			const place = ask.words.trim() === "" ? "inbox" : "";
			const done = await asPerson((ctx) => read.act({ ...one, place, act: what }, ctx));
			if (done.kind === "trouble") throw new Error(say(done.trouble, byId.get(one.account)?.kind));
			return async () => {
				if (done.undo === "" || !(await asPerson((ctx) => read.undo({ ...one, batch: done.undo }, ctx))))
					throw new Error(t("tooLateToUndo"));
			};
		},
		give: async (id, whole) => {
			const one = threadOf(id);
			if (words === undefined || one === undefined) throw new Error(t("gone"));
			const {
				messages: all,
				cut,
				files,
			} = await host.root((ctx) => words.of({ ...one, whole }, ctx), BACKGROUND_CONTEXT);
			const text = all.map(({ who, at, text }) => `${who} · ${formatTime(at, WHEN)}\n${text}`).join("\n\n");
			return { text, cut, files };
		},
		draft: async (id, text) => {
			const one = threadOf(id);
			if (read === undefined || write === undefined || one === undefined) throw new Error(t("gone"));
			await host.root(async (ctx) => {
				const thread = await read.thread(one, ctx);
				const last = "kind" in thread ? undefined : thread.messages.at(-1);
				if (last === undefined) throw new Error(t("gone"));
				const asked = { account: one.account, message: last.id, how: "answer", text, ...tongue } as const;
				const letter = await write.begin(asked, ctx);
				if ("kind" in letter) throw new Error(sayWhy(letter.trouble));
			}, BACKGROUND_CONTEXT);
		},
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const told = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `told`: what it says changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [told]);
	return null;
};

const View: Source["View"] = ({ workspace, id, look = 1, onClose }) => {
	const { t } = useMessages(messages);
	const hold = useThing(DeskKind, workspace, useDesk(workspace) as IdOf<typeof DeskKind>, ONE);
	const action = useAction();
	const host = useHost();
	/** Archived or thrown away from here: its place says so, and takes it back while it can. */
	const [done, setDone] = useState<Done>();
	const [closed, setClosed] = useState(false);
	/** What was just done, for whoever shows this to say it once it closes (`onClose`). */
	const last = useRef<Done>(undefined);
	if (hold.kind !== "ready") return null;
	const { held } = hold;
	const close = () => {
		if (onClose === undefined) return setClosed(true);
		const { says, undo: of } = last.current ?? {};
		if (says === undefined) return onClose();
		const back = async () => {
			if (!(await host.root((ctx) => held.can.read!.undo(of!, ctx), BACKGROUND_CONTEXT)))
				throw new Error(t("tooLateToUndo"));
		};
		onClose({ says: t(says), ...(of === undefined ? {} : { undo: back }) });
	};
	const undo = (of: NonNullable<Done["undo"]>) =>
		void action.run(async (ctx) => {
			if (!(await held.can.read!.undo(of, ctx))) return setDone({ says: "tooLate" });
			setDone(undefined);
			setClosed(false);
		});
	return (
		<div className={styles.pane} data-mail-elsewhere="">
			{closed ? (
				<div className={styles.actions} data-mail-note={done?.says}>
					<p className={styles.muted}>{t(done?.says ?? "gone")}</p>
					{done?.undo === undefined ? null : (
						<Button data-mail-undo="" density="compact" hierarchy="tertiary" onClick={() => undo(done.undo!)}>
							{t("undo")}
						</Button>
					)}
					<ErrorLine text={action.error} />
				</div>
			) : (
				<ThreadView
					held={held}
					id={id}
					onClose={close}
					onDone={(done) => {
						last.current = done;
						setDone(done);
					}}
					place="inbox"
					look={look}
					seen={look > 0}
					workspace={workspace}
				/>
			)}
			<div className={styles.notes}>
				<Outbox held={held} open={({ home, thread }) => !closed && threadId(home, thread) === id} />
			</div>
		</div>
	);
};
export const SOURCE: Source = {
	...{ id: "mail", name: messages.message("mail"), Icon: MailIcon, Feed, View },
	whole: true,
	ideas: [
		{ id: "reply", says: messages.message("askReply"), draft: true },
		{ id: "sum", says: messages.message("askSum") },
		{ id: "see", says: messages.message("askSee") },
	],
};

// Asking an agent to see to something of the Inbox: what the person wants, who does it, and all that it gets, in sight
// before it goes. In Pi's own sheet, so it is the same in a phone. Only a person's press sends it.

import { Button, Input, Switch } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	CloseIcon,
	ErrorLine,
	SheetFrame,
	useHost,
	useMessages,
	useMessageText,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import { Askable } from "./contract.ts";
import { EnginePlace } from "./engine.ts";
import styles from "./errand.module.css";
import type { Row } from "./merge.ts";
import { messages } from "./messages.ts";
import { inboxPlugin } from "./plugin.ts";
import { isPrivate } from "./private.ts";
import type { Given, Idea, Source, SourceAnswer } from "./source.web.ts";

/** Whom it is asked of: a session, by itself or a collie's; `""`: one made for it. */
export type Who = { readonly to: "new" | "session" | "collie"; readonly id: string; readonly name: string };
export type Errand = {
	readonly who: Who;
	/** What the person wants, as they said it. */
	readonly wants: string;
	readonly draft: boolean;
	readonly given: Given;
	readonly title: string;
	/** The same for as long as the sheet is open: pressed twice, it is one. */
	readonly once: string;
};
const NEW: Who = { to: "new", id: "", name: "" };
/** As many as fit without looking for one. */
const FEW = 3;
const IDEAS: Readonly<Record<"tells" | "failed", readonly Idea[]>> = {
	tells: [
		{ id: "see", says: messages.message("idea_see") },
		{ id: "sum", says: messages.message("idea_sum") },
	],
	failed: [
		{ id: "why", says: messages.message("idea_why") },
		{ id: "see", says: messages.message("idea_see") },
	],
};
const TELLS_FAILURES = new Set(["automations", "sessions"]);
export const ideasOf = ({ id, ideas }: Source): readonly Idea[] =>
	ideas ?? IDEAS[TELLS_FAILURES.has(id) ? "failed" : "tells"];
/** Of one that says nothing more of itself: what the person sees in its row. */
export const rowGiven = ({ who, subject = "", start, reason = "", href }: Row): Given => ({
	text: [...new Set([who, subject, start, reason])].filter((each) => each !== "").join("\n"),
	...(href === undefined ? {} : { link: new URL(href, location.origin).href }),
});

function useWhom(workspace: WorkspaceId): readonly Who[] {
	const list = useSelection(Askable, { workspace, screen: inboxPlugin.id("askable") });
	return useMemo(() => {
		if (list.kind !== "ready") return [];
		const places = new Map(list.rows.map((row) => [row.row as string, row]));
		return list.rows.flatMap((row): Who[] => {
			if (row.kind === EnginePlace.name) return [];
			const place = places.get(row.parent);
			if (row.kind === "ram4.captains.captain") return [{ to: "collie", id: row.row, name: row.name }];
			// The Inbox's own is nobody's; a collie's goes by its place.
			if (place?.kind === EnginePlace.name || (place !== undefined && place.name === row.name)) return [];
			return [{ to: "session", id: row.row, name: row.name }];
		});
	}, [list]);
}

export function ErrandSheet({
	row,
	source,
	answer,
	workspace,
	last = NEW,
	onSend,
	onClose,
}: {
	readonly row: Row;
	readonly source: Source;
	readonly answer: SourceAnswer | undefined;
	readonly workspace: WorkspaceId;
	/** Whom the last one of its kind was asked of. */
	readonly last?: Who | undefined;
	readonly onSend: (errand: Errand) => Promise<void>;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useMessageText();
	const host = useHost();
	const ideas = ideasOf(source);
	const [once] = useState(() => crypto.randomUUID());
	const [idea, setIdea] = useState<Idea | undefined>(ideas[0]);
	const [words, setWords] = useState("");
	const whom = useWhom(workspace);
	const [picked, setPicked] = useState<Who>();
	const who = picked ?? (last.to === "new" || whom.some(({ id }) => id === last.id) ? last : NEW);
	const [finding, setFinding] = useState(false);
	const [sought, setSought] = useState("");
	const [whole, setWhole] = useState(false);
	const [given, setGiven] = useState<Given | "late">();
	const [sending, setSending] = useState(false);
	const [error, setError] = useState<string>();
	const latest = useRef(answer);
	latest.current = answer;
	// biome-ignore lint/correctness/useExhaustiveDependencies: what is read once stays as it was shown.
	useEffect(() => {
		let old = false;
		const { give } = latest.current ?? {};
		if (give === undefined) return setGiven(rowGiven(row));
		setGiven(undefined);
		host
			.root(() => give(row.id, whole), BACKGROUND_CONTEXT)
			.then(
				(now) => old || setGiven(now),
				() => old || setGiven("late"),
			);
		return () => {
			old = true;
		};
	}, [host, row.id, whole]);
	const what = given === "late" ? rowGiven(row) : given;
	const secret = what !== undefined && isPrivate(what.text);
	const wants = [idea === undefined ? "" : say(idea.says), words.trim()].filter(Boolean).join("\n\n");
	const nameOf = (one: Who) =>
		one.to === "new" ? t("askNew") : one.to === "collie" ? t("collie", one.name) : one.name;
	const near = [NEW, ...(who.to === "new" ? [] : [who]), ...whom.filter(({ id }) => id !== who.id)].slice(0, FEW + 1);
	const found = whom.filter(({ name }) => name.toLowerCase().includes(sought.trim().toLowerCase())).slice(0, 30);
	const able = wants !== "" && what !== undefined && !sending;
	const send = async () => {
		if (!able) return;
		setSending(true);
		setError(undefined);
		try {
			const title = [row.who, row.subject ?? ""].filter(Boolean).join(": ");
			await onSend({ who, wants, draft: idea?.draft === true, given: what, title, once });
			onClose();
		} catch (failed) {
			// All that was written stays as it was, to press again.
			setError(failed instanceof Error ? failed.message : String(failed));
			setSending(false);
		}
	};
	const pressed = (event: KeyboardEvent) => {
		if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
		event.preventDefault();
		void send();
	};
	return (
		<SheetFrame onClose={onClose} title={t("ask")}>
			{/* biome-ignore lint/a11y/noStaticElementInteractions: a short way to its button. */}
			<div className={styles.sheet} data-inbox-errand={row.source} onKeyDown={pressed}>
				<fieldset className={styles.part}>
					<legend className={styles.name}>{t("askWhat")}</legend>
					<div className={styles.picks}>
						{ideas.map((each) => (
							<button
								aria-pressed={idea?.id === each.id}
								className={styles.pick}
								data-inbox-idea={each.id}
								key={each.id}
								onClick={() => setIdea(idea?.id === each.id ? undefined : each)}
								type="button"
							>
								{say(each.says)}
							</button>
						))}
					</div>
					<textarea
						aria-label={t("askWhat")}
						className={styles.words}
						data-inbox-wants=""
						onChange={({ currentTarget }) => setWords(currentTarget.value)}
						placeholder={t("askWords")}
						rows={2}
						value={words}
					/>
				</fieldset>
				<fieldset className={styles.part}>
					<legend className={styles.name}>{t("askWho")}</legend>
					<div className={styles.picks}>
						{near.map((each) => (
							<button
								aria-pressed={each.id === who.id}
								className={styles.pick}
								data-inbox-who={each.id === "" ? "new" : each.name}
								key={each.id}
								onClick={() => setPicked(each)}
								type="button"
							>
								{nameOf(each)}
							</button>
						))}
						{whom.length < FEW ? null : (
							<button
								aria-expanded={finding}
								className={styles.pick}
								data-inbox-who-more=""
								onClick={() => setFinding(!finding)}
								type="button"
							>
								{finding ? <CloseIcon /> : t("askMore")}
							</button>
						)}
					</div>
					{finding ? (
						<>
							<Input
								aria-label={t("askFind")}
								autoFocus
								data-inbox-who-find=""
								onValueChange={setSought}
								placeholder={t("askFind")}
								value={sought}
							/>
							<ul className={styles.found}>
								{found.map((each) => (
									<li key={each.id}>
										<button
											className={styles.one}
											data-inbox-who-one={each.name}
											onClick={() => {
												setPicked(each);
												setFinding(false);
											}}
											type="button"
										>
											{nameOf(each)}
										</button>
									</li>
								))}
								{found.length === 0 ? <li className={styles.quiet}>{t("askNone")}</li> : null}
							</ul>
						</>
					) : null}
				</fieldset>
				<section aria-label={t("askGives")} className={styles.part}>
					<div className={styles.head}>
						<h3 className={styles.name}>{t("askGives")}</h3>
						{source.whole !== true ? null : (
							// biome-ignore lint/a11y/noLabelWithoutControl: the switch is in it.
							<label className={styles.whole}>
								{t("askWhole")}
								<Switch.Root checked={whole} data-inbox-whole="" onCheckedChange={setWhole}>
									<Switch.Thumb />
								</Switch.Root>
							</label>
						)}
					</div>
					<div
						className={styles.given}
						data-inbox-given="" // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls.
						tabIndex={0}
					>
						{what === undefined ? "…" : what.text}
						{what?.link === undefined ? null : <span className={styles.link}>{what.link}</span>}
					</div>
					{secret ? (
						<output className={styles.warns} data-inbox-secret="">
							{t("askSecret")}
						</output>
					) : null}
					{given === "late" ? <p className={styles.quiet}>{t("askLate")}</p> : null}
					{what?.cut === true ? <p className={styles.quiet}>{t("askCut")}</p> : null}
					{(what?.files ?? []).length === 0 ? null : (
						<p className={styles.quiet}>{t("askFiles", what!.files!.join(", "))}</p>
					)}
				</section>
				<footer className={styles.foot}>
					<ErrorLine text={error} />
					<p className={styles.quiet}>{t("askNever")}</p>
					<Button data-inbox-send="" disabled={!able} hierarchy="primary" onClick={() => void send()}>
						{t("askSend", who.to === "new" ? "" : nameOf(who))}
					</Button>
				</footer>
			</div>
		</SheetFrame>
	);
}

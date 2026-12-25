// A reader, inside the message plugin it reads: what it was asked and what it answered, in plain words. Nothing a
// stranger may have got into them is drawn as anything else: no pictures, and no links to press.

import { Button, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	RowList,
	SmartToyIcon,
	useAction,
	useMessages,
	VisibilityIcon,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useRef, useState } from "react";
import styles from "./access.module.css";
import type { Reader, Reading, Trouble, Turn } from "./contract.ts";
import { messages } from "./messages.ts";
import { type Held, useReaderModels } from "./use-access.ts";

const TROUBLE = {
	noModel: "tNoModel",
	provider: "tProvider",
	model: "tModel",
	stopped: "tStopped",
	interrupted: "tInterrupted",
	long: "tLong",
	gone: "tGone",
	away: "tAway",
	paused: "tPaused",
	costly: "tCostly",
	today: "tToday",
} as const satisfies Record<Trouble, string>;

/** `whole`: with what it reads, as in the overview; else beside the conversation it reads. */
export function ReaderChat({
	reader,
	access,
	workspace,
	whole,
}: {
	readonly reader: Reader;
	readonly access: Held;
	readonly workspace: WorkspaceId;
	readonly whole: boolean;
}) {
	const { t } = useMessages(messages);
	const { can } = access;
	const action = useAction();
	const [text, setText] = useState("");
	const [all, setAll] = useState(false);
	const [sure, setSure] = useState(false);
	const { id, captain, turns, busy, unseen, model, ended, uncut } = reader;
	const own = captain === "" ? t("reader") : t("readerOf", captain);
	// Its last answer and what it was asked; the rest, when wanted.
	const last = turns.findLastIndex(({ who }) => who === "reader");
	const from = all ? 0 : Math.max(0, Math.min(last, turns.length) - 1);
	const trouble = busy ? undefined : turns.at(-1)?.trouble;
	const picks = model === null || trouble === "noModel" || trouble === "provider";
	// Seen by being looked at, not by being somewhere on the page.
	const ref = useRef<HTMLElement>(null);
	const seen = useRef(() => {});
	seen.current = () => void action.run(async (ctx) => void (await can.seen({ reader: id }, ctx)));
	useEffect(() => {
		const element = ref.current;
		if (unseen === 0 || element === null) return;
		const watch = new IntersectionObserver((entries) => {
			if (document.visibilityState === "visible" && entries.some(({ isIntersecting }) => isIntersecting))
				seen.current();
		});
		watch.observe(element);
		return () => watch.disconnect();
	}, [unseen]);
	const say = () =>
		void action
			.run((ctx) => can.say({ reader: id, text: text.trim() }, ctx))
			.then(({ kind }) => kind === "done" && setText(""));
	return (
		<section
			aria-label={own}
			className={styles.reader}
			data-access-ended={ended ? "" : undefined}
			data-access-reader={id}
			ref={ref}
		>
			<header className={styles.line}>
				{whole ? <SmartToyIcon /> : <VisibilityIcon />}
				<span className={styles.name}>{whole ? own : t("readBy", captain)}</span>
				<span className={styles.end} />
				{sure ? (
					<Button
						data-access-remove-sure=""
						density="compact"
						hierarchy="secondary"
						onClick={() => void action.run(async (ctx) => void (await can.remove({ reader: id }, ctx)))}
					>
						{t("removeSure")}
					</Button>
				) : (
					<Button data-access-remove="" density="compact" hierarchy="tertiary" onClick={() => setSure(true)}>
						{t("remove")}
					</Button>
				)}
				{ended ? null : (
					<Button
						aria-label={t("cutOf", own)}
						data-access-cut={id}
						density="compact"
						hierarchy="secondary"
						onClick={() => void action.run(async (ctx) => void (await can.cut({ access: id }, ctx)))}
					>
						{t("cut")}
					</Button>
				)}
			</header>
			{whole ? (
				<div className={styles.scopes}>
					{reader.scopes.map(({ source, scope, name, account }) => (
						<span className={styles.chip} key={`${source} ${scope}`}>{`${account} · ${name}`}</span>
					))}
				</div>
			) : null}
			<span className={styles.muted}>
				{(ended
					? [t("ended"), t("lastRead", reader.read)]
					: [
							reader.once ? t("once") : reader.until === 0 ? t("forever") : t("until", reader.until),
							...(reader.daily === "" ? [] : [t("dailyAt", reader.daily)]),
							t("lastRead", reader.read),
						]
				).join(" · ")}
			</span>
			{uncut ? (
				<p className={styles.uncut} data-access-uncut="">
					{t("uncut")}
				</p>
			) : null}
			{reader.full === 0 || ended ? null : (
				<span className={styles.muted} data-access-full="">
					{t("full", reader.full)}
				</span>
			)}
			{from > 0 || all ? (
				<Button
					className={styles.start!}
					data-access-all=""
					density="compact"
					hierarchy="tertiary"
					onClick={() => setAll(!all)}
				>
					{t(all ? "hide" : "seeAll")}
				</Button>
			) : null}
			<ol className={styles.turns}>
				{turns.slice(from).map((turn) => (
					<Said captain={captain} key={turn.id} turn={turn} />
				))}
			</ol>
			{busy ? (
				<div className={styles.line} data-access-busy="">
					<output className={styles.muted}>{t("working")}</output>
					<Button
						data-access-stop=""
						density="compact"
						hierarchy="tertiary"
						onClick={() => void action.run(async (ctx) => void (await can.stop({ reader: id }, ctx)))}
					>
						{t("stop")}
					</Button>
				</div>
			) : null}
			{picks && !ended && !uncut ? <Model access={access} reader={reader} workspace={workspace} /> : null}
			{model === null || ended || uncut ? null : (
				<div className={styles.say}>
					<TextArea
						aria-label={t("say")}
						className={styles.short!}
						data-access-say=""
						onValueChange={setText}
						placeholder={t("say")}
						rows={1}
						value={text}
					/>
					<Button
						data-access-say-go=""
						disabled={text.trim() === ""}
						hierarchy="secondary"
						onClick={say}
						pending={action.pending}
					>
						{t("sayTo")}
					</Button>
				</div>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}

function Said({
	turn: { who, text, at, trouble, reading },
	captain,
}: {
	readonly turn: Turn;
	readonly captain: string;
}) {
	const { t } = useMessages(messages);
	const by = { person: t("you"), reader: t("reader"), captain: t("byCaptain", captain), schedule: t("bySchedule") }[
		who
	];
	return (
		<li className={styles.turn} data-access-turn={who}>
			<span className={styles.muted}>{`${by} · ${t("at", at)}`}</span>
			{who !== "reader" || text === "" ? null : <ReadingLine reading={reading} />}
			{text === "" ? null : <p className={styles.words}>{text}</p>}
			{trouble === undefined ? null : (
				<p className={styles.muted} data-access-trouble={trouble}>
					{t(TROUBLE[trouble])}
				</p>
			)}
		</li>
	);
}

/** What was read for a text, as the server counted it. Always before the text, and never in it. */
export function ReadingLine({ reading }: { readonly reading: Reading | undefined }) {
	const { t } = useMessages(messages);
	return (
		<p className={styles.muted} data-access-reading="">
			{t("readingLine", reading)}
		</p>
	);
}

/** One of 0.1 has no model yet; another's may be gone. */
function Model({
	reader,
	access: { can },
	workspace,
}: {
	readonly reader: Reader;
	readonly access: Held;
	readonly workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { rows, error } = useReaderModels(workspace, can);
	const choose = (model: ModelChoice) =>
		void action.run(async (ctx) => void (await can.choose({ reader: reader.id, model }, ctx)));
	return (
		<div data-access-model="">
			{reader.model === null ? <p className={styles.muted}>{t("chooseModel")}</p> : null}
			<RowList>
				<ModelPicker models={rows} onChange={choose} value={reader.model} variant="rows" />
			</RowList>
			<ErrorLine text={action.error ?? error} />
		</div>
	);
}

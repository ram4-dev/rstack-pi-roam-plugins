// The page: who may use the machine now, as Pi answers it; what was taken back, and what of it still runs.

import { Button } from "@earendil-works/elanor-react";
import type { Context, SessionId } from "@earendil-works/pi-roam/v1";
import {
	CheckRow,
	ConfirmSheet,
	ErrorLine,
	PickRow,
	type PlainAccess,
	RowHeading,
	RowList,
	type ThingViewProps,
	useAction,
	useHeld,
	useLinks,
	useMessages,
	useWatch,
} from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useState } from "react";
import styles from "./access.module.css";
import { Access, type AgentRow, type DeskKind, type Live, type Preview, type View } from "./contract.ts";
import { messages, type T } from "./messages.ts";
import { everyoneWords, stateOf } from "./state.ts";

type Held = PlainAccess<typeof Access>;
type Asked =
	| { readonly kind: "cut"; readonly agent: AgentRow; readonly preview: Preview }
	| { readonly kind: "cutAll"; readonly preview: Preview }
	| { readonly kind: "give" | "lend"; readonly agent: AgentRow }
	| { readonly kind: "restore"; readonly everyone: View["everyone"] }
	| { readonly kind: "giveAll"; readonly admins: readonly string[] }
	| { readonly kind: "end"; readonly live: Live };

const READ = ["view"] as const;
/** How many of each show at first: there may be hundreds. */
const FIRST = 8;

export function Board(_props: ThingViewProps<typeof DeskKind, readonly []>) {
	const { t } = useMessages(messages);
	const hold = useHeld(Access, {}, READ);
	switch (hold.kind) {
		case "loading":
			return <Page t={t}>{t("loading")}</Page>;
		case "unavailable":
			return <Page t={t}>{t("notYours")}</Page>;
		case "failed":
			return (
				<Page t={t}>
					<ErrorLine text={hold.error} />
				</Page>
			);
		case "ready":
			return hold.held.data.view.ready ? (
				<Who held={hold.held.plain} />
			) : (
				<Page t={t}>
					{t("loading")}
					{hold.held.data.view.trouble === "" ? null : <ErrorLine text={hold.held.data.view.trouble} />}
				</Page>
			);
	}
}

const Page = ({ t, children }: { readonly t: T; readonly children: ReactNode }) => (
	<div className={styles.page} data-server-access="">
		<h1 className={styles.title}>{t("title")}</h1>
		{children}
	</div>
);

/** The time, told again often enough for a loan's minutes. */
function useNow(): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 15_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}

function Who({ held }: { readonly held: Held }) {
	const { t } = useMessages(messages);
	const view = useWatch(held.view);
	const action = useAction();
	const now = useNow();
	const [asked, ask] = useState<Asked>();
	const [all, setAll] = useState(false);
	const [allMay, setAllMay] = useState(false);
	if (view === undefined) return null;
	const { agents, everyone, loose, log, newOnes, plugins } = view;
	const may = agents.filter((agent) => agent.may);
	const sure = everyone.at > 0 && may.length === 0 && view.whole;
	const cut = agents
		.filter((agent) => !agent.may)
		// What asks for a look goes first.
		.sort((a, b) => Number(isLoud(b)) - Number(isLoud(a)) || b.since - a.since);
	const shown = all ? cut : cut.filter((agent, at) => at < FIRST || isLoud(agent));
	const first = [...may].sort((a, b) => Number(isFirst(b)) - Number(isFirst(a)));
	const shownMay = allMay ? may : first.filter((agent, at) => at < FIRST || isFirst(agent));
	/** The question waits for what it would stop. */
	const askCut = (agent: AgentRow | undefined) =>
		void action
			.run((ctx) => held.preview({ sessions: agent === undefined ? [] : [agent.session] }, ctx))
			.then((answer) => {
				if (answer.kind !== "done") return;
				ask(
					agent === undefined
						? { kind: "cutAll", preview: answer.value }
						: { kind: "cut", agent, preview: answer.value },
				);
			});
	const row = (agent: AgentRow) => (
		<Agent
			agent={agent}
			busy={action.pending}
			key={agent.session}
			now={now}
			onCut={() => askCut(agent)}
			onEnd={(live) => ask({ kind: "end", live })}
			onGive={() => ask({ kind: "give", agent })}
			onLend={() => ask({ kind: "lend", agent })}
		/>
	);
	return (
		<Page t={t}>
			<p className={styles.words}>{t("intro")}</p>
			{everyone.at === 0 ? null : (
				<section className={styles.everyone} data-server-access-everyone="">
					<output data-server-access-sure={sure ? "" : undefined}>{everyoneWords(view, may.length, t)}</output>
					{everyone.missing.length === 0 ? null : <span>{t("everyoneMissing", everyone.missing)}</span>}
					<span>{t("everyoneNew")}</span>
					{view.mcpOff.length === 0 ? null : <span>{t("mcpOff", view.mcpOff)}</span>}
					<div className={styles.all}>
						<Button
							data-server-access-restore=""
							hierarchy="secondary"
							onClick={() => ask({ kind: "restore", everyone })}
						>
							{t("restore")}
						</Button>
					</div>
					{cut.length === 0 ? null : <span className={styles.faint}>{t("everyoneChoose")}</span>}
				</section>
			)}
			{everyone.at > 0 || view.mcpOff.length === 0 ? null : (
				<p className={styles.words} data-server-access-mcp="">
					{t("mcpOff", view.mcpOff)}
				</p>
			)}
			{sure ? null : (
				<div className={styles.all}>
					<Button
						data-server-access-cut-all=""
						hierarchy="primary"
						onClick={() => askCut(undefined)}
						pending={action.pending}
						semantic="negative"
					>
						{t("cutAll")}
					</Button>
				</div>
			)}
			<ErrorLine text={action.error ?? (view.trouble === "" ? undefined : view.trouble)} />

			{view.whole ? null : (
				<p className={styles.warning} data-server-access-partly="">
					{t("partly", agents.length)}
				</p>
			)}

			<section>
				<RowHeading>{t("mayHeading", may.length)}</RowHeading>
				{may.length === 0 && !view.whole ? null : may.length === 0 ? (
					<p className={styles.words} data-server-access-nobody="">
						{t("mayNone")}
					</p>
				) : (
					<ul className={styles.agents} data-server-access-may="">
						{shownMay.map(row)}
					</ul>
				)}
				{shownMay.length === may.length ? null : (
					<div className={styles.foot}>
						<Button data-server-access-show-may="" hierarchy="secondary" onClick={() => setAllMay(true)}>
							{t("showAll", may.length)}
						</Button>
					</div>
				)}
			</section>

			{loose.length === 0 && view.seesPrograms && view.seesTerminals ? null : (
				<section className={styles.loose} data-server-access-loose="">
					<RowHeading>{t("leftHeading")}</RowHeading>
					{view.seesPrograms ? null : <p className={styles.words}>{t("noPrograms")}</p>}
					{view.seesTerminals ? null : <p className={styles.words}>{t("noTerminals")}</p>}
					{loose.length === 0 ? null : (
						<>
							<p className={styles.words}>{t("looseHint")}</p>
							<Lives lives={loose} onEnd={(live) => ask({ kind: "end", live })} />
						</>
					)}
				</section>
			)}

			{everyone.at > 0 ? null : (
				<section>
					<RowHeading>{t("newHeading")}</RowHeading>
					<RowList>
						<PickRow
							data={{ "data-server-access-new": newOnes }}
							description={t(newOnes === "all" ? "newAllHint" : "newChosenHint")}
							label={t("newLabel")}
							onPick={(value) => void action.run((ctx) => held.setNew({ newOnes: value }, ctx))}
							options={[
								{ value: "all", label: t("newAll") },
								{ value: "chosen", label: t("newChosen") },
							]}
							value={newOnes}
						/>
					</RowList>
				</section>
			)}

			{cut.length === 0 ? null : (
				<section>
					<RowHeading>{t("cutHeading", cut.length)}</RowHeading>
					<ul className={styles.agents} data-server-access-without="">
						{shown.map(row)}
					</ul>
					<div className={styles.foot}>
						{shown.length === cut.length ? null : (
							<Button data-server-access-show-all="" hierarchy="secondary" onClick={() => setAll(true)}>
								{t("showAll", cut.length)}
							</Button>
						)}
						{everyone.at > 0 ? null : (
							<Button
								data-server-access-give-all=""
								hierarchy="secondary"
								onClick={() =>
									ask({
										kind: "giveAll",
										admins: cut.flatMap(({ wasAdmin, name }) => (wasAdmin ? [name] : [])),
									})
								}
							>
								{t("giveAll")}
							</Button>
						)}
					</div>
				</section>
			)}

			<section data-server-access-undo="">
				<RowHeading>{t("undoHeading")}</RowHeading>
				<p className={styles.words}>{t("undo")}</p>
				{plugins.length === 0 ? null : <p className={styles.words}>{t("pluginsAdded", plugins)}</p>}
			</section>

			{log.length === 0 ? null : (
				<section>
					<RowHeading>{t("logHeading")}</RowHeading>
					<ol className={styles.log} data-server-access-log="">
						{log.map(({ id, act, name, who, at }) => (
							<li key={id}>
								<span>{t("act", act, name)}</span>
								<span className={styles.faint}>{t("byWhom", who, at)}</span>
							</li>
						))}
					</ol>
				</section>
			)}

			{asked === undefined ? null : <Question asked={asked} held={held} onClose={() => ask(undefined)} t={t} />}
		</Page>
	);
}

/** Of those with access, what one looks for first. */
const isFirst = ({ admin, working, chosen, trouble }: AgentRow) =>
	admin || working || chosen === "lent" || trouble !== "";
const isLoud = ({ left, trouble, doors }: AgentRow) => left.length > 0 || trouble !== "" || doors.length > 0;

function Agent({
	agent,
	now,
	busy,
	onCut,
	onGive,
	onLend,
	onEnd,
}: {
	readonly agent: AgentRow;
	readonly now: number;
	readonly busy: boolean;
	readonly onCut: () => void;
	readonly onGive: () => void;
	readonly onLend: () => void;
	readonly onEnd: (live: Live) => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { session, name, place, may, chosen, since, until, working, admin, left, trouble } = agent;
	const facts = [
		...(place === "" ? [] : [place]),
		chosen === "lent" && may
			? t("lentLeft", Math.max(1, Math.ceil((until - Math.max(now, since)) / 60_000)))
			: may && chosen === "free"
				? t("sinceMade", since)
				: t(may ? "sinceGiven" : "sinceCut", since),
		...(working ? [t("working")] : []),
	];
	const state = stateOf(agent, t);
	return (
		<li className={styles.agent} data-loud={state.loud ? "" : undefined} data-server-access-agent={session}>
			<div className={styles.agentWords}>
				<a className={styles.agentName} href={links.href({ kind: "workspace", workspace: session as SessionId })}>
					{name}
				</a>
				<span className={styles.faint}>{facts.join(" · ")}</span>
				{admin ? (
					<span className={styles.warning} data-server-access-admin="">
						{t("admin")}. {trouble === "admin" ? null : t("adminHint")}
					</span>
				) : null}
				{state.text === "" ? null : (
					<span className={state.loud ? styles.warning : styles.faint} data-server-access-state="">
						{state.text}
					</span>
				)}
				{left.length === 0 ? null : <Lives lives={left} onEnd={onEnd} />}
			</div>
			<div className={styles.acts}>
				{may ? (
					<Button
						aria-label={t("cutNamed", name)}
						data-server-access-cut=""
						hierarchy="secondary"
						semantic="negative"
						onClick={onCut}
						pending={busy}
					>
						{t("cut")}
					</Button>
				) : (
					<>
						<Button
							aria-label={t("lendNamed", name)}
							data-server-access-lend=""
							hierarchy="secondary"
							onClick={onLend}
						>
							{t("lend")}
						</Button>
						<Button
							aria-label={t("giveNamed", name)}
							data-server-access-give=""
							hierarchy="secondary"
							onClick={onGive}
						>
							{t("give")}
						</Button>
					</>
				)}
			</div>
		</li>
	);
}

function Lives({ lives, onEnd }: { readonly lives: readonly Live[]; readonly onEnd: (live: Live) => void }) {
	const { t } = useMessages(messages);
	return (
		<ul className={styles.lives}>
			{lives.map((live) => (
				<li data-server-access-live={live.kind} key={live.id}>
					<span className={styles.liveWords}>
						<span>
							{t(live.kind, live.name)}
							{live.sure ? null : ` · ${t("unsure")}`}
						</span>
						<span className={styles.faint}>
							{[live.folder, ...(live.since === 0 ? [] : [t("startedAt", live.since)])]
								.filter((each) => each !== "")
								.join(" · ")}
						</span>
					</span>
					<Button
						aria-label={t("endNamed", live.name)}
						data-server-access-end=""
						hierarchy="secondary"
						onClick={() => onEnd(live)}
					>
						{t("end")}
					</Button>
				</li>
			))}
		</ul>
	);
}

function Question({
	asked,
	held,
	onClose,
	t,
}: {
	readonly asked: Asked;
	readonly held: Held;
	readonly onClose: () => void;
	readonly t: T;
}) {
	const [checked, setChecked] = useState(asked.kind === "cut" || asked.kind === "cutAll");
	const [more, setMore] = useState(true);
	const data = { "data-server-access-question": asked.kind };
	const common = { data, onClose };
	switch (asked.kind) {
		case "cut": {
			const { agent, preview } = asked;
			const admin = preview.admins.length > 0;
			return (
				<ConfirmSheet
					{...common}
					act={t("cut")}
					onConfirm={(ctx) =>
						held.cut(
							{
								sessions: [agent.session, ...(more ? preview.opened.map(({ session }) => session) : [])],
								lower: admin && checked,
							},
							ctx,
						)
					}
					text={<Stops one preview={preview} t={t} text={t("cutText")} />}
					title={t("cutTitle", agent.name)}
				>
					{preview.opened.length === 0 ? null : (
						<RowList>
							<CheckRow
								checked={more}
								data={{ "data-server-access-opened": "" }}
								description={t(
									"openedHint",
									preview.opened.map(({ name }) => name),
								)}
								label={t("opened", preview.opened.length)}
								onChange={setMore}
							/>
						</RowList>
					)}
					{admin ? (
						<RowList>
							<CheckRow
								checked={checked}
								data={{ "data-server-access-lower": "" }}
								description={t("lowerOneHint", agent.name)}
								label={t("lower")}
								onChange={setChecked}
							/>
						</RowList>
					) : null}
				</ConfirmSheet>
			);
		}
		case "cutAll": {
			const { preview } = asked;
			return (
				<ConfirmSheet
					{...common}
					act={t("cutAll")}
					onConfirm={(ctx) => held.cutAll({ lower: checked }, ctx)}
					text={<Stops preview={preview} t={t} text={t("cutAllText")} />}
					title={t("cutAllTitle")}
				>
					{preview.admins.length === 0 ? null : (
						<RowList>
							<CheckRow
								checked={checked}
								data={{ "data-server-access-lower": "" }}
								description={t("lowerAllHint", preview.admins)}
								label={t("lower")}
								onChange={setChecked}
							/>
						</RowList>
					)}
				</ConfirmSheet>
			);
		}
		case "give":
		case "lend": {
			const { agent, kind } = asked;
			return (
				<ConfirmSheet
					{...common}
					act={t(kind)}
					danger={false}
					onConfirm={(ctx: Context) =>
						kind === "lend"
							? held.lend({ session: agent.session }, ctx)
							: held.give({ session: agent.session, admin: checked }, ctx)
					}
					text={kind === "lend" ? `${t("giveText")} ${t("lendText")}` : t("giveText")}
					title={t("giveTitle", agent.name)}
				>
					{kind === "give" && agent.wasAdmin ? (
						<RowList>
							<CheckRow
								checked={checked}
								data={{ "data-server-access-admin-back": "" }}
								description={t("adminBackHint")}
								label={t("adminBack")}
								onChange={setChecked}
							/>
						</RowList>
					) : null}
				</ConfirmSheet>
			);
		}
		case "restore": {
			const { at, admins, stay, newOnes, raised } = asked.everyone;
			return (
				<ConfirmSheet
					{...common}
					act={t("restore")}
					danger={false}
					onConfirm={(ctx) => held.restore({}, ctx)}
					text={
						<span className={styles.stops}>
							<span>{t("restoreText", at)}</span>
							{stay.length === 0 ? null : <span>{t("restoreStay", stay)}</span>}
							{admins.length === 0 ? null : <span>{t("restoreAdmins", admins)}</span>}
							<span>{t(newOnes === "all" ? "restoreNewAll" : "restoreNewChosen")}</span>
							{raised ? <span>{t("restoreLent")}</span> : null}
						</span>
					}
					title={t("restoreTitle")}
				/>
			);
		}
		case "giveAll":
			return (
				<ConfirmSheet
					{...common}
					act={t("giveAll")}
					danger={false}
					onConfirm={(ctx) => held.giveAll({}, ctx)}
					text={
						<span className={styles.stops}>
							<span>{t("giveAllText")}</span>
							{asked.admins.length === 0 ? null : <span>{t("restoreAdmins", asked.admins)}</span>}
						</span>
					}
					title={t("giveAllTitle")}
				/>
			);
		case "end":
			return (
				<ConfirmSheet
					{...common}
					act={t("end")}
					onConfirm={(ctx) => held.end({ id: asked.live.id }, ctx)}
					text={t("endText")}
					title={t("endTitle", asked.live.name)}
				/>
			);
	}
}

/** What stops working, before it does. */
function Stops({
	preview,
	text,
	t,
	one = false,
}: {
	readonly preview: Preview;
	readonly text: string;
	readonly t: T;
	readonly one?: boolean;
}) {
	const { here, commands, terminals, programs, mcp } = preview;
	return (
		<span className={styles.stops}>
			<span>{text}</span>
			<strong>{t("stops")}</strong>
			{here.length === 0 ? null : <span>{one ? t("stopsHereOne") : t("stopsHere", here)}</span>}
			{commands + terminals === 0 ? null : <span>{t("stopsRunning", commands, terminals)}</span>}
			{programs.length === 0 ? null : <span>{t("stopsPrograms", programs)}</span>}
			{mcp.length === 0 ? null : <span>{t("stopsMcp", mcp)}</span>}
			<span>{t("stopsPlugins")}</span>
			<span>{t("stopsReviews")}</span>
			<span>{t("stopsNot")}</span>
		</span>
	);
}

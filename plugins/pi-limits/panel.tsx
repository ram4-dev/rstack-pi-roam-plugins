// What the bar opens: each provider's windows, when they renew, and what was consumed.
import { Button, SegmentedControl, Switch } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorIcon,
	ErrorLine,
	type Held,
	SheetFrame,
	useAction,
	useHost,
	useLinks,
	useMessages,
	useTargetNames,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useMemo, useState } from "react";
import { Mark } from "./bar.tsx";
import {
	isEstimated,
	type Limits,
	type LimitWindow,
	type ProviderLimits,
	type Report,
	Shown,
	type Totals,
} from "./contract.ts";
import styles from "./limits.module.css";
import { messages, type Words } from "./messages.ts";
import { add, tokensOf } from "./report.ts";
import { isOver, isStale, levelOf, type Period, startsOf, topOf } from "./view.ts";

type HeldLimits = Held<typeof Limits, readonly ["providers"]>;
export function Panel({
	held,
	lines,
	now,
	onClose,
}: {
	readonly held: HeldLimits | undefined;
	readonly lines: readonly ProviderLimits[] | undefined;
	readonly now: number;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [asked, setAsked] = useState(false);
	// Those that tell a limit first, in their own order.
	const groups = useMemo(() => {
		const all = Object.values(Object.groupBy(lines ?? [], ({ provider }) => provider)) as ProviderLimits[][];
		const tells = (group: readonly ProviderLimits[]) => group.some(({ windows }) => windows.length > 0);
		return [...all.filter(tells), ...all.filter((group) => !tells(group))];
	}, [lines]);
	return (
		<SheetFrame onClose={onClose} title={t("title")}>
			<div className={styles.panel} data-limits-panel="">
				<div className={styles.top}>
					<output className={styles.note}>{asked ? t("refreshing") : ""}</output>
					<Button
						data-limits-refresh=""
						disabled={held === undefined}
						hierarchy="secondary"
						onClick={() => {
							setAsked(true);
							void action.run((ctx) => held?.plain.refresh({}, ctx));
						}}
					>
						{t("refresh")}
					</Button>
				</div>
				<ErrorLine text={action.error} />
				{lines === undefined ? <p className={styles.note}>{t("loading")}</p> : null}
				{lines?.length === 0 ? <p className={styles.note}>{t("noneHere")}</p> : null}
				<ul className={styles.providers}>
					{groups.map((group) => (
						<Provider group={group} key={group[0]!.provider} now={now} t={t} />
					))}
				</ul>
				<Consumed held={held} lines={lines ?? []} t={t} />
			</div>
		</SheetFrame>
	);
}

function Provider({
	group,
	now,
	t,
}: {
	readonly group: readonly ProviderLimits[];
	readonly now: number;
	readonly t: Words;
}) {
	const [shown, set] = usePreference(Shown);
	const action = useAction();
	const { provider, kind, name, documented } = group[0]!;
	const visible = !shown.hidden.includes(provider);
	// A machine without the program says nothing worth a line, unless none has it.
	const installed = group.filter(({ why }) => why !== "notInstalled");
	const told = installed.length > 0 ? installed : group.slice(0, 1);
	const toggle = (next: boolean) =>
		void action.overlap((ctx) =>
			set(
				{ ...shown, hidden: next ? shown.hidden.filter((id) => id !== provider) : [...shown.hidden, provider] },
				ctx,
			),
		);
	return (
		<li className={styles.provider} data-limits-provider={kind}>
			<div className={styles.head}>
				<Mark kind={kind} />
				<h3 className={styles.title}>{name}</h3>
				<span aria-hidden className={styles.note}>
					{t("shown")}
				</span>
				<Switch.Root aria-label={t("showProvider", name)} checked={visible} onCheckedChange={toggle}>
					<Switch.Thumb />
				</Switch.Root>
			</div>
			<ErrorLine text={action.error} />
			{told.map((line) => (
				<Line key={line.id} line={line} now={now} t={t} />
			))}
			{!documented && told.some(({ at }) => at > 0) ? <p className={styles.note}>{t("undocumented")}</p> : null}
		</li>
	);
}

const WHYS = {
	none: "whyNone",
	apiKey: "whyApiKey",
	chatgpt: "whyChatgpt",
	ownAddress: "whyOwnAddress",
	noBudget: "whyNoBudget",
	noReport: "whyNoReport",
	unknown: "whyUnknown",
	signIn: "whySignIn",
	refused: "whyRefused",
	tooMany: "whyTooMany",
	network: "whyNetwork",
	changed: "whyChanged",
	offline: "whyOffline",
	notInstalled: "whyNotInstalled",
} as const;

function Line({ line, now, t }: { readonly line: ProviderLimits; readonly now: number; readonly t: Words }) {
	const { machine, state, why, at, windows } = line;
	const old = isStale(line, now);
	return (
		<div className={styles.line}>
			{machine === "" ? null : <h4 className={styles.machine}>{machine}</h4>}
			{windows.map((window) => (
				<WindowView key={`${window.minutes} ${window.scope}`} now={now} t={t} window={window} />
			))}
			{state === "waiting" ? <p className={styles.note}>{t("waiting")}</p> : null}
			{state === "silent" || state === "failed" ? (
				<p className={styles.note} data-limits-why={why}>
					{t(WHYS[why])}{" "}
					{why === "chatgpt" ? (
						<a href="https://chatgpt.com/settings/usage" rel="noreferrer" target="_blank">
							{t("seeChatgpt")}
						</a>
					) : null}
				</p>
			) : null}
			{at === 0 ? null : (
				<p className={styles.note} data-old={old ? "" : undefined}>
					{old ? t("stale", at) : t("told", at)}
				</p>
			)}
		</div>
	);
}

function WindowView({ window, now, t }: { readonly window: LimitWindow; readonly now: number; readonly t: Words }) {
	const { minutes, scope, percent, resetsAt, money } = window;
	const over = isOver(window, now);
	const level = over ? "calm" : levelOf(percent);
	const name = scope === "" ? t("windowName", minutes) : t("windowOf", t("windowName", minutes), scope);
	const figure = over ? "–" : t("percent", percent);
	return (
		<div className={styles.meterRow} data-level={level}>
			<span className={styles.windowName}>{name}</span>
			<span className={styles.figure}>
				{level === "calm" ? null : level === "near" ? <WarningIcon /> : <ErrorIcon />}
				{level === "calm" ? null : <span className={styles.unseen}>{t(level)}</span>}
				{figure}
			</span>
			<div
				aria-label={name}
				aria-valuemax={100}
				aria-valuemin={0}
				aria-valuenow={over ? undefined : Math.min(100, Math.floor(percent))}
				aria-valuetext={over ? t("renewed") : t("used", name, figure)}
				className={styles.meter}
				role="progressbar"
			>
				<div className={styles.fill} style={{ inlineSize: over ? 0 : `${Math.min(100, Math.max(0, percent))}%` }} />
			</div>
			<span className={styles.reset}>
				{money === undefined ? "" : `${t("money", t("dollars", money.used), t("dollars", money.limit))} · `}
				{over
					? t("renewed")
					: resetsAt === 0
						? t("noReset")
						: t("resets", resetsAt, t("left", (resetsAt - now) / 60_000))}
			</span>
		</div>
	);
}

const PERIODS = ["today", "week", "month"] as const;
type Asked = { readonly starts: readonly number[]; readonly report: Report };

function Consumed({
	held,
	lines,
	t,
}: {
	readonly held: HeldLimits | undefined;
	readonly lines: readonly ProviderLimits[];
	readonly t: Words;
}) {
	const [period, setPeriod] = useState<Period>("today");
	const [asked, setAsked] = useState<Asked>();
	const [tries, setTries] = useState(0);
	const action = useAction();
	const { overlap } = action;
	const report = held?.plain.report;
	const host = useHost();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `tries` asks again; a new hold's `report` is the same question.
	useEffect(() => {
		if (report === undefined) return;
		let gone = false;
		const starts = startsOf(period, Date.now());
		void overlap((ctx) => report({ starts }, ctx)).then((result) => {
			if (!gone && result.kind === "done") setAsked({ starts, report: result.value });
		});
		return () => {
			gone = true;
		};
	}, [period, tries, report === undefined, overlap, host]);
	return (
		<section className={styles.consumed}>
			<div className={styles.head}>
				<h3 className={styles.title}>{t("consumed")}</h3>
				<SegmentedControl.Root
					aria-label={t("period")}
					onValueChange={([next]) => {
						if (next !== undefined) setPeriod(next as Period);
					}}
					value={[period]}
				>
					{PERIODS.map((each) => (
						<SegmentedControl.Item key={each} value={each}>
							{t(each)}
						</SegmentedControl.Item>
					))}
				</SegmentedControl.Root>
			</div>
			{action.error === undefined ? null : (
				<div className={styles.top}>
					<ErrorLine text={action.error} />
					<Button hierarchy="secondary" onClick={() => setTries(tries + 1)}>
						{t("tryAgain")}
					</Button>
				</div>
			)}
			{asked === undefined ? null : <ReportView asked={asked} lines={lines} pending={action.pending} t={t} />}
		</section>
	);
}

const FIGURES = ["input", "output", "cacheRead", "cacheWrite"] as const;

function ReportView({
	asked,
	lines,
	pending,
	t,
}: {
	readonly asked: Asked;
	readonly lines: readonly ProviderLimits[];
	readonly pending: boolean;
	readonly t: Words;
}) {
	const { starts, report } = asked;
	const total = useMemo(() => {
		const sum: Totals = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, cost: 0 };
		for (const bucket of report.buckets) add(sum, bucket);
		return sum;
	}, [report]);
	const empty = tokensOf(total) === 0;
	const estimated = report.models.some(({ type }) =>
		lines.some((line) => line.type === type && isEstimated(line.kind)),
	);
	return (
		<div aria-busy={pending} className={styles.report}>
			<dl className={styles.figures}>
				{FIGURES.map((name) => (
					<div key={name}>
						<dt>{t(name)}</dt>
						<dd data-limits-total={name}>{t("count", total[name])}</dd>
					</div>
				))}
				<div>
					<dt>{t("cost")}</dt>
					<dd>{total.cost > 0 ? t("dollars", total.cost) : t("noCost")}</dd>
				</div>
			</dl>
			{empty ? <p className={styles.note}>{t("nothing")}</p> : <Chart report={report} starts={starts} t={t} />}
			{empty ? null : <Models lines={lines} report={report} t={t} />}
			{empty ? null : <Sessions report={report} t={t} />}
			<p className={styles.note}>
				{t("since", report.since)} {total.cost > 0 ? t("costLine") : ""} {estimated ? t("estimatedLine") : ""}
			</p>
		</div>
	);
}

/** Stacked bars from zero: what came from the cache, what went in anew, what came out. */
const PARTS = [
	{ key: "cache", name: "cacheRead", of: ({ cacheRead }: Totals) => cacheRead },
	{ key: "input", name: "input", of: ({ input, cacheWrite }: Totals) => input + cacheWrite },
	{ key: "output", name: "output", of: ({ output }: Totals) => output },
] as const;

function Chart({
	report,
	starts,
	t,
}: {
	readonly report: Report;
	readonly starts: readonly number[];
	readonly t: Words;
}) {
	const sums = report.buckets.map(tokensOf);
	const most = Math.max(...sums);
	const top = topOf(most);
	const hours = starts.length === 24;
	const nameOf = (at: number) => t(hours ? "hourAt" : "dayAt", at);
	const every = starts.length === 7 ? 1 : 6;
	return (
		<figure className={styles.chart} data-limits-chart="">
			<figcaption className={styles.legend}>
				<span>{t("tokensChart")}</span>
				{PARTS.map(({ key, name }) => (
					<span className={styles.key} data-part={key} key={key}>
						{t(name)}
					</span>
				))}
			</figcaption>
			<div
				aria-label={t(
					"chartLabel",
					t(
						"count",
						sums.reduce((a, b) => a + b, 0),
					),
					t("count", most),
				)}
				className={styles.plot}
				role="img"
			>
				{[top, top / 2, 0].map((value) => (
					<span className={styles.tick} key={value} style={{ insetBlockEnd: `${(value / top) * 100}%` }}>
						{t("count", value)}
					</span>
				))}
				<div className={styles.bars}>
					{report.buckets.map((bucket, i) => (
						<div
							className={styles.column}
							key={starts[i]}
							title={t("barLabel", nameOf(starts[i]!), t("count", sums[i]!))}
						>
							{PARTS.map(({ key, of }) => (
								<div data-part={key} key={key} style={{ blockSize: `${(of(bucket) / top) * 100}%` }} />
							))}
						</div>
					))}
				</div>
			</div>
			<div aria-hidden className={styles.axis}>
				{starts.map((at, i) => (
					<span key={at}>{i % every === 0 ? nameOf(at) : ""}</span>
				))}
			</div>
		</figure>
	);
}

function Models({
	report,
	lines,
	t,
}: {
	readonly report: Report;
	readonly lines: readonly ProviderLimits[];
	readonly t: Words;
}) {
	const groups = Object.entries(Object.groupBy(report.models, ({ type }) => type));
	return (
		<div className={styles.scroll}>
			<table className={styles.table}>
				<caption>{t("byModel")}</caption>
				<thead>
					<tr>
						<th scope="col">{t("model")}</th>
						<th scope="col">{t("input")}</th>
						<th scope="col">{t("output")}</th>
						<th scope="col">{t("cacheRead")}</th>
						<th scope="col">{t("cost")}</th>
					</tr>
				</thead>
				{groups.map(([type, models]) => {
					const names = [...new Set(lines.filter((line) => line.type === type).map(({ name }) => name))];
					const kind = lines.find((line) => line.type === type)?.kind;
					return (
						<tbody key={type}>
							<tr>
								<th className={styles.group} colSpan={5} scope="rowgroup">
									{names.length === 0 ? type : names.join(" + ")}
									{kind !== undefined && isEstimated(kind) ? ` (${t("estimated")})` : ""}
								</th>
							</tr>
							{models!.map(({ model, totals }) => (
								<tr key={model}>
									<th scope="row">{model}</th>
									<td>{t("count", totals.input + totals.cacheWrite)}</td>
									<td>{t("count", totals.output)}</td>
									<td>{t("count", totals.cacheRead)}</td>
									<td>{totals.cost > 0 ? t("dollars", totals.cost) : t("noCost")}</td>
								</tr>
							))}
						</tbody>
					);
				})}
			</table>
		</div>
	);
}

function Sessions({ report, t }: { readonly report: Report; readonly t: Words }) {
	const names = useTargetNames({
		workspaces: report.sessions.map(({ session }) => session as unknown as WorkspaceId),
	});
	const links = useLinks();
	const most = Math.max(...report.sessions.map(({ totals }) => tokensOf(totals)), 1);
	return (
		<section>
			<h4 className={styles.caption}>
				{t("bySession")} <span className={styles.note}>{t("ofSessions", report.sessionCount)}</span>
			</h4>
			<ol className={styles.sessions}>
				{report.sessions.map(({ session, totals }) => {
					const workspace = session as unknown as WorkspaceId;
					const name = names.workspaces.get(workspace)?.name;
					return (
						<li key={session}>
							{name === undefined ? (
								<span>{names.loading ? "…" : t("hiddenSession")}</span>
							) : (
								<a href={links.href({ kind: "workspace", workspace })}>{name}</a>
							)}
							<span className={styles.figure}>
								{t("count", tokensOf(totals))}
								{totals.cost > 0 ? ` · ${t("dollars", totals.cost)}` : ""}
							</span>
							<div aria-hidden className={styles.meter}>
								<div className={styles.fill} style={{ inlineSize: `${(tokensOf(totals) / most) * 100}%` }} />
							</div>
						</li>
					);
				})}
			</ol>
		</section>
	);
}

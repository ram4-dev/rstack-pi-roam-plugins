// One machine: its last hour and what it has now.
import { type Held, SheetFrame, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useMemo, useState } from "react";
import type { Hour, Line, MachineUsage, Usage } from "./contract.ts";
import { figuresOf, pathsOf } from "./line.ts";
import { messages, type Words } from "./messages.ts";
import { lowWords, stateWords } from "./section.tsx";
import styles from "./usage.module.css";

/** How often the sessions at work are counted while this is open. */
const COUNT_MS = 30_000;

export function Detail({
	held,
	machine: row,
	onClose,
}: {
	readonly held: Held<typeof Usage, readonly ["machines"]> | undefined;
	readonly machine: MachineUsage;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const { machine, name, state, now, recent } = row;
	const ask = held?.plain;
	const [hour, setHour] = useState<Hour>();
	const [sessions, setSessions] = useState<number>();
	const { overlap } = useAction();
	// `recent` is a new one once a column: that is when the hour has something new.
	// biome-ignore lint/correctness/useExhaustiveDependencies: see above.
	useEffect(() => {
		if (ask === undefined) return;
		let gone = false;
		void overlap((ctx) => ask.hour({ machine }, ctx)).then((result) => {
			if (!gone && result.kind === "done") setHour(result.value);
		});
		return () => {
			gone = true;
		};
	}, [ask, machine, recent, overlap]);
	useEffect(() => {
		if (ask === undefined) return;
		let gone = false;
		const count = () =>
			void overlap((ctx) => ask.sessions({ machine }, ctx)).then((result) => {
				if (!gone) setSessions(result.kind === "done" ? result.value : undefined);
			});
		count();
		const timer = setInterval(count, COUNT_MS);
		return () => {
			gone = true;
			clearInterval(timer);
		};
	}, [ask, machine, overlap]);
	const words = stateWords(row, t);
	const low = lowWords(row, t);
	return (
		<SheetFrame onClose={onClose} title={name}>
			<div className={styles.detail} data-machine-detail={state}>
				{words === undefined ? null : (
					<p className={styles.off}>
						<strong>{words}</strong>
						{t(state === "off" ? "offWhy" : "cannotWhy")}
					</p>
				)}
				{low.length === 0 ? null : (
					<ul className={styles.lowLines}>
						{low.map((each) => (
							<li key={each}>{each}</li>
						))}
					</ul>
				)}
				<Chart
					line={hour?.cpu}
					name={t("cpu")}
					t={t}
					value={now?.cpu == null ? undefined : t("percent", now.cpu)}
				/>
				<Chart
					line={hour?.memory}
					name={t("memory")}
					t={t}
					value={
						now === null
							? undefined
							: t("of", t("size", now.memoryTotal - now.memoryLeft), t("size", now.memoryTotal))
					}
				/>
				<dl className={styles.facts}>
					{now === null ? null : (
						<>
							<Fact name={t("memoryLeft")}>{t("size", now.memoryLeft)}</Fact>
							<Fact name={t("disk")}>
								{now.disk === null
									? t("unknown")
									: t("of", t("size", now.disk.left), t("size", now.disk.total))}
							</Fact>
							<Fact name={t("swap")}>
								{now.swapTotal === 0 ? t("none") : t("of", t("size", now.swapUsed), t("size", now.swapTotal))}
							</Fact>
							{now.load === null ? (
								<Fact name={t("cores")}>{t("number", now.cores)}</Fact>
							) : (
								<Fact name={t("load")}>{t("loadOn", t("number", now.load), t("number", now.cores))}</Fact>
							)}
							<Fact name={t("up")}>{now.startedAt === null ? t("unknown") : t("upFor", now.startedAt)}</Fact>
						</>
					)}
					<Fact name={t("sessions")}>
						{sessions === undefined ? "–" : sessions === 0 ? t("none") : t("number", sessions)}
					</Fact>
				</dl>
			</div>
		</SheetFrame>
	);
}

const Fact = ({ name, children }: { readonly name: string; readonly children: ReactNode }) => (
	<div>
		<dt>{name}</dt>
		<dd>{children}</dd>
	</div>
);

function Chart({
	name,
	line,
	value,
	t,
}: {
	readonly name: string;
	readonly line: Line | undefined;
	readonly value: string | undefined;
	readonly t: Words;
}) {
	const { paths, figures } = useMemo(() => ({ paths: pathsOf(line ?? []), figures: figuresOf(line ?? []) }), [line]);
	const [average, most] = [figures?.average, figures?.most].map((each) => t("percent", each ?? 0));
	const said =
		figures === undefined
			? `${name}. ${t("chartNone")}`
			: `${t("chart", name, average!, most!)}. ${figures.gaps ? t("chartGaps") : ""}`;
	return (
		<figure className={styles.chart}>
			<figcaption>
				<span className={styles.chartName}>{name}</span>
				{value === undefined ? null : <span className={styles.chartNow}>{t("inUse", value)}</span>}
				{figures === undefined ? null : <span className={styles.quiet}>{t("average", average!, most!)}</span>}
			</figcaption>
			<div aria-label={said} className={styles.plot} role="img">
				<svg aria-hidden="true" preserveAspectRatio="none" viewBox={`0 0 ${Math.max(1, line?.length ?? 1)} 100`}>
					<path className={styles.area} d={paths.area} />
					<path className={styles.line} d={paths.line} />
				</svg>
				<span className={styles.tick}>{t("percent", 100)}</span>
				<span className={styles.tick}>{t("percent", 50)}</span>
				<span className={styles.tick}>{t("percent", 0)}</span>
				{line !== undefined && figures === undefined ? (
					<span className={styles.empty}>{t("chartNone")}</span>
				) : null}
			</div>
			<div aria-hidden="true" className={styles.axis}>
				<span>{t("hourAgo")}</span>
				<span>{t("halfHourAgo")}</span>
				<span>{t("today")}</span>
			</div>
		</figure>
	);
}

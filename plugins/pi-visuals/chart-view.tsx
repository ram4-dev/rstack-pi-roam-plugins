import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { CSSProperties } from "react";
import { messages } from "./messages.ts";
import { type Chart, scaleOf } from "./visual.ts";
import styles from "./visuals.module.css";

/** What a chart says to who can't see it, and the caveats everyone must read. */
function useChart(chart: Chart) {
	const { t } = useMessages(messages);
	const found = chart.series.flatMap((each) =>
		each.values.flatMap((value, at) =>
			value === null
				? []
				: [{ value, name: chart.series.length > 1 ? `${chart.labels[at]}, ${each.name}` : chart.labels[at]! }],
		),
	);
	const low = found.reduce((least, each) => (each.value < least.value ? each : least));
	const high = found.reduce((most, each) => (each.value > most.value ? each : most));
	const of = (each: typeof low) => `${each.name}, ${t("amount", each.value, chart.unit)}`;
	const missing = chart.series.length * chart.labels.length - found.length;
	return { t, scale: scaleOf(chart), summary: t("range", chart.kind, of(low), of(high)), missing };
}

/** The data as a table, for a screen reader: the drawing itself is hidden from it. */
function DataTable({ chart, summary }: { readonly chart: Chart; readonly summary: string }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.hidden}>
			<p>{summary}</p>
			<table>
				<thead>
					<tr>
						<td />
						{chart.series.map((each, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a call's series never change
							<th key={at} scope="col">
								{each.name || chart.title}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{chart.labels.map((label, at) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a call's labels never change
						<tr key={at}>
							<th scope="row">{label}</th>
							{chart.series.map((each, series) => {
								const value = each.values[at]!;
								// biome-ignore lint/suspicious/noArrayIndexKey: a call's series never change
								return <td key={series}>{value === null ? t("missing") : t("amount", value, chart.unit)}</td>;
							})}
						</tr>
					))}
				</tbody>
			</table>
		</div>
	);
}

function Legend({ chart }: { readonly chart: Chart }) {
	if (chart.series.length < 2) return null;
	return (
		<ul aria-hidden="true" className={styles.legend}>
			{chart.series.map((each, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a call's series never change
				<li data-series={at} dir="auto" key={at}>
					{chart.kind === "line" ? (
						<svg aria-hidden="true" className={styles.sample} viewBox="0 0 24 8">
							<path className={styles.stroke} d="M0 4H24" />
						</svg>
					) : (
						<span className={styles.swatch} />
					)}
					{each.name}
				</li>
			))}
		</ul>
	);
}

const percent = (value: number) => `${Number(value.toFixed(3))}%`;

export function BarsView({ chart }: { readonly chart: Chart }) {
	const { t, scale, summary } = useChart(chart);
	const across = (value: number) => ((value - scale.from) / (scale.to - scale.from)) * 100;
	const zero = across(0);
	return (
		<>
			<Legend chart={chart} />
			<div aria-hidden="true" className={styles.bars}>
				{chart.labels.map((label, at) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: a call's labels never change
					<div className={styles.bar} key={at}>
						<span className={styles.barName} dir="auto">
							{label}
						</span>
						<div className={styles.tracks}>
							{chart.series.map((each, series) => {
								const value = each.values[at]!;
								const end = value === null ? zero : across(value);
								return (
									// biome-ignore lint/suspicious/noArrayIndexKey: a call's series never change
									<div className={styles.barLine} data-series={series} key={series}>
										<div className={styles.track} style={{ "--zero": percent(zero) } as CSSProperties}>
											{value === null ? null : (
												<div
													className={styles.fill}
													data-below={value < 0 || undefined}
													data-visual-bar={value}
													style={{
														insetInlineStart: percent(Math.min(zero, end)),
														inlineSize: percent(Math.abs(end - zero)),
													}}
												/>
											)}
										</div>
										<span className={value === null ? styles.missing : styles.value}>
											{value === null ? t("missing") : t("amount", value, chart.unit)}
										</span>
									</div>
								);
							})}
						</div>
					</div>
				))}
			</div>
			<DataTable chart={chart} summary={summary} />
		</>
	);
}

/** A line's stretches between missing values, each a path; a point alone is only its mark. */
function pathsOf(values: Chart["series"][number]["values"], x: (at: number) => number, y: (value: number) => number) {
	let open = false;
	let path = "";
	for (const [at, value] of values.entries()) {
		if (value !== null) path += `${open ? "L" : "M"}${x(at).toFixed(2)} ${y(value).toFixed(2)}`;
		open = value !== null;
	}
	return path;
}

export function LineView({ chart }: { readonly chart: Chart }) {
	const { t, scale, summary, missing } = useChart(chart);
	const x = (at: number) => (at / (chart.labels.length - 1)) * 100;
	const y = (value: number) => 100 - ((value - scale.from) / (scale.to - scale.from)) * 100;
	// The ends always, and as many between as a phone holds.
	const every = Math.ceil((chart.labels.length - 1) / 4);
	const named = chart.labels
		.map((_, at) => at)
		.filter((at) => at % every === 0 && chart.labels.length - 1 - at >= every);
	return (
		<>
			<Legend chart={chart} />
			{chart.unit === "" ? null : <p className={styles.quiet}>{t("unit", chart.unit)}</p>}
			<div aria-hidden="true" className={styles.plot}>
				<div className={styles.scale}>
					{/* Holds the column as wide as its widest number. */}
					{scale.ticks.map((tick) => (
						<span key={tick} style={{ insetBlockStart: percent(y(tick)) }}>
							{t("amount", tick, "")}
						</span>
					))}
					<b>
						{scale.ticks
							.map((tick) => t("amount", tick, ""))
							.reduce((wide, each) => (each.length > wide.length ? each : wide))}
					</b>
				</div>
				<div className={styles.field}>
					{scale.ticks.map((tick) => (
						<i data-zero={tick === 0 || undefined} key={tick} style={{ insetBlockStart: percent(y(tick)) }} />
					))}
					<svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
						{chart.series.map((each, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a call's series never change
							<path className={styles.stroke} d={pathsOf(each.values, x, y)} data-series={at} key={at} />
						))}
					</svg>
					{chart.series.map((each, series) =>
						each.values.map((value, at) =>
							value === null ? null : (
								<span
									className={styles.point}
									data-series={series}
									// biome-ignore lint/suspicious/noArrayIndexKey: a call's points never change
									key={`${series}.${at}`}
									style={{ insetInlineStart: percent(x(at)), insetBlockStart: percent(y(value)) }}
									title={`${chart.labels[at]}: ${t("amount", value, chart.unit)}`}
								/>
							),
						),
					)}
				</div>
				<div className={styles.names}>
					{[...named, chart.labels.length - 1].map((at) => (
						<span
							data-edge={at === 0 ? "start" : at === chart.labels.length - 1 ? "end" : undefined}
							dir="auto"
							key={at}
							style={{ insetInlineStart: percent(x(at)) }}
						>
							{chart.labels[at]}
						</span>
					))}
				</div>
			</div>
			{scale.from > 0 || scale.to < 0 ? (
				<p className={styles.quiet}>{t("startsAt", t("amount", scale.from, chart.unit))}</p>
			) : null}
			{missing > 0 ? <p className={styles.quiet}>{t("gaps", missing)}</p> : null}
			<DataTable chart={chart} summary={summary} />
		</>
	);
}

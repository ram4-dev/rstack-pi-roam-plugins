import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ToolCall } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo, useState } from "react";
import { arriving, keepMoved } from "./arrival.ts";
import { BarsView, LineView } from "./chart-view.tsx";
import { CompareView } from "./compare-view.tsx";
import { FlowView } from "./flow-view.tsx";
import { messages } from "./messages.ts";
import { type Lines, readVisual, type Table, type Visual, type Why } from "./visual.ts";
import styles from "./visuals.module.css";

/** A `show_visual` call in the transcript: its drawing under its title, its caveats in sight. */
export function VisualCard({ call }: { readonly call: ToolCall }) {
	const args = call.args.kind === "object" ? call.args.value : undefined;
	const visual = useMemo(() => readVisual(args), [args]);
	const { toolCall } = call;
	const [moves] = useState(() => arriving(toolCall, (call.details as { at?: unknown } | undefined)?.at));
	useEffect(() => {
		if (moves) keepMoved(toolCall);
	}, [moves, toolCall]);
	return (
		<figure className={styles.visual} data-moves={moves || undefined} data-ram4-visual={visual.kind}>
			{visual.title === "" ? null : (
				<figcaption className={styles.title} dir="auto">
					{visual.title}
				</figcaption>
			)}
			<Drawn visual={visual} />
			{visual.note === undefined ? null : (
				<p className={styles.quiet} dir="auto">
					{visual.note}
				</p>
			)}
		</figure>
	);
}

function Drawn({ visual }: { readonly visual: Visual }) {
	switch (visual.kind) {
		case "bars":
			return <BarsView chart={visual} />;
		case "line":
			return <LineView chart={visual} />;
		case "flow":
			return <FlowView flow={visual} />;
		case "compare":
			return <CompareView compare={visual} />;
		default:
			return <Instead visual={visual} />;
	}
}

const WHY = {
	mismatch: "mismatch",
	"not-numbers": "notNumbers",
	"too-many": "tooMany",
	"bad-steps": "badSteps",
	nothing: "nothing",
} as const satisfies { readonly [why in Why]: string };

/** Data that can't be drawn honestly, as it came, and why it isn't drawn. */
function Instead({ visual }: { readonly visual: Table | Lines }) {
	const { t } = useMessages(messages);
	return (
		<>
			{visual.kind === "text" ? (
				visual.lines.length === 0 ? null : (
					<ol className={styles.lines}>
						{visual.lines.map((line, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a call's lines never change
							<li dir="auto" key={at}>
								{line || t("missing")}
							</li>
						))}
					</ol>
				)
			) : (
				// biome-ignore lint/a11y/noNoninteractiveTabindex: a wide table scrolls by keyboard
				<section aria-label={visual.title} className={styles.scroll} tabIndex={0}>
					<table className={styles.table}>
						<thead>
							<tr>
								{visual.head.map((name, at) => (
									// biome-ignore lint/suspicious/noArrayIndexKey: a call's columns never change
									<th dir="auto" key={at} scope="col">
										{name}
									</th>
								))}
							</tr>
						</thead>
						<tbody>
							{visual.rows.map(([name, ...cells], at) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a call's rows never change
								<tr key={at}>
									<th dir="auto" scope="row">
										{name}
									</th>
									{cells.map((value, column) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: a call's cells never change
										<td dir="auto" key={column}>
											{value ?? <i className={styles.missing}>{t("missing")}</i>}
										</td>
									))}
								</tr>
							))}
						</tbody>
					</table>
				</section>
			)}
			{visual.more > 0 ? <p className={styles.quiet}>{t("more", visual.more)}</p> : null}
			<p className={styles.quiet}>{t(WHY[visual.why])}</p>
		</>
	);
}

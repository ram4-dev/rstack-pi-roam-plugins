import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import type { Compare } from "./visual.ts";
import styles from "./visuals.module.css";

/** One table for everyone: in a narrow chat each criterion becomes a heading over its options (`visuals.module.css`). */
export function CompareView({ compare }: { readonly compare: Compare }) {
	const { t } = useMessages(messages);
	const { options, pick, rows } = compare;
	return (
		<>
			<p className={styles.hidden}>{t("compareOf", options.length)}</p>
			{/* The roles are said: a table laid out as blocks loses its own. */}
			{/* biome-ignore-start lint/a11y/useSemanticElements: see above */}
			{/* biome-ignore-start lint/a11y/noRedundantRoles: see above */}
			<table className={styles.compare} role="table">
				<thead role="rowgroup">
					<tr role="row">
						<td role="cell" />
						{options.map((option, at) => (
							// biome-ignore lint/suspicious/noArrayIndexKey: a call's options never change
							<th data-pick={at === pick || undefined} dir="auto" key={at} role="columnheader" scope="col">
								{option}
								{at === pick ? <em>{t("recommended")}</em> : null}
							</th>
						))}
					</tr>
				</thead>
				<tbody role="rowgroup">
					{rows.map((row, line) => (
						// biome-ignore lint/suspicious/noArrayIndexKey: a call's rows never change
						<tr key={line} role="row">
							<th dir="auto" role="rowheader" scope="row">
								{row.name}
							</th>
							{row.cells.map((value, at) => (
								// biome-ignore lint/suspicious/noArrayIndexKey: a call's cells never change
								<td data-pick={at === pick || undefined} dir="auto" key={at} role="cell">
									<span aria-hidden="true" className={styles.option}>
										{options[at]}
									</span>
									<span>{value ?? <i className={styles.missing}>{t("missing")}</i>}</span>
								</td>
							))}
						</tr>
					))}
				</tbody>
			</table>
			{/* biome-ignore-end lint/a11y/noRedundantRoles: see above */}
			{/* biome-ignore-end lint/a11y/useSemanticElements: see above */}
		</>
	);
}

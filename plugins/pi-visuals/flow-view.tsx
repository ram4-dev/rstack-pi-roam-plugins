import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import { type Flow, layersOf, type Next } from "./visual.ts";
import styles from "./visuals.module.css";

type Edge = Next & { readonly from: number };

/** Steps from top to bottom. An arrow only joins neighboring rows; any other jump is said in its step, so none crosses. */
export function FlowView({ flow }: { readonly flow: Flow }) {
	const { t } = useMessages(messages);
	const layers = layersOf(flow.steps);
	const rowOf = new Map(layers.flatMap((layer, row) => layer.map((step) => [step, row] as const)));
	const joins = (from: number, to: number) => rowOf.get(to) === rowOf.get(from)! + 1;
	const named = (step: number) => `${step + 1}. ${flow.steps[step]!.text}`;
	return (
		<>
			<p className={styles.hidden}>{t("flowOf", flow.steps.length)}</p>
			<div className={styles.flow}>
				{layers.map((layer, row) => {
					const below = layers[row + 1] ?? [];
					const edges = layer.flatMap((from) =>
						flow.steps[from]!.next.filter(({ to }) => joins(from, to)).map((next): Edge => ({ ...next, from })),
					);
					return (
						<div className={styles.stage} key={layer[0]}>
							<ul
								className={styles.layer}
								style={{ gridTemplateColumns: `repeat(${layer.length}, minmax(0, 1fr))` }}
							>
								{layer.map((step) => (
									<li className={styles.step} key={step}>
										<span dir="auto">
											<b>{step + 1}</b> {flow.steps[step]!.text}
										</span>
										{flow.steps[step]!.note === "" ? null : (
											<small dir="auto">{flow.steps[step]!.note}</small>
										)}
										{flow.steps[step]!.next.map(({ to, label }, at) => (
											<small
												className={joins(step, to) ? styles.hidden : styles.jump}
												dir="auto"
												// biome-ignore lint/suspicious/noArrayIndexKey: a call's steps never change
												key={at}
											>
												{label === "" ? "" : `${label}: `}
												{t(to > step ? "leadsTo" : "backTo", named(to))}
											</small>
										))}
									</li>
								))}
							</ul>
							{edges.length === 0 ? null : <Arrows above={layer} below={below} edges={edges} />}
						</div>
					);
				})}
			</div>
		</>
	);
}

/** The arrows between two rows: columns are equal, so each step's middle is known without measuring. */
function Arrows({
	above,
	below,
	edges,
}: {
	readonly above: readonly number[];
	readonly below: readonly number[];
	readonly edges: readonly Edge[];
}) {
	const middle = (row: readonly number[], step: number) => ((row.indexOf(step) + 0.5) / row.length) * 100;
	const labelled = edges.some((edge) => edge.label !== "");
	return (
		<div aria-hidden="true" className={styles.arrows} data-labelled={labelled || undefined}>
			<svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
				{edges.map((edge) => {
					const [from, to] = [middle(above, edge.from), middle(below, edge.to)];
					return <path d={`M${from} 0V${labelled ? 20 : 45}H${to}V100`} key={`${edge.from}.${edge.to}`} />;
				})}
			</svg>
			{edges.map((edge) => {
				const alone = edges.filter((each) => each.from === edge.from).length === 1;
				const at = alone ? middle(above, edge.from) : middle(below, edge.to);
				return (
					<div key={`${edge.from}.${edge.to}`}>
						<i style={{ insetInlineStart: `${middle(below, edge.to)}%` }} />
						{edge.label === "" ? null : (
							<span
								dir="auto"
								style={{
									insetInlineStart: `${at}%`,
									maxInlineSize: `${100 / Math.max(above.length, below.length)}%`,
								}}
							>
								{edge.label}
							</span>
						)}
					</div>
				);
			})}
		</div>
	);
}

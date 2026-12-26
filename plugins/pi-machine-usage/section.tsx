// The sidebar's Machines: a row for each one its reader sees. It holds what it draws, so a figure that changes draws
// its own row again and nothing else of the sidebar; and it asks only while it can be seen.
import { Button } from "@earendil-works/elanor-react";
import { bool, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorIcon,
	ErrorLine,
	KeyboardArrowDownIcon,
	plugin,
	useHeld,
	useMessages,
	usePageSlot,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection } from "@earendil-works/pi-roam/v1/web/coding";
import { useMachines } from "@earendil-works/pi-roam/v1/web/environments";
import { memo, useId, useMemo, useRef } from "react";
import { type MachineUsage, Usage } from "./contract.ts";
import { Detail } from "./detail.tsx";
import { figuresOf, pathsOf } from "./line.ts";
import { messages, type Words } from "./messages.ts";
import { usagePlugin } from "./plugin.ts";
import styles from "./usage.module.css";
import { useOnScreen, usePageVisible } from "./watching.ts";

/** Whether the person folded the section, kept over a reload. */
const Folded = plugin(usagePlugin.name).pageSlot<boolean>("folded", {
	initial: false,
	stored: { version: 1, schema: bool() },
});
const READ = ["machines"] as const;

function MachinesSection({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const [folded, setFolded] = usePageSlot(Folded);
	const machines = useMachines(root);
	const label = useId();
	const body = useId();
	// Whoever sees no machine here, a guest, has no section.
	const seen = machines.kind === "ready" ? machines.rows.filter(({ access }) => access !== "none") : [];
	if (seen.length === 0) return null;
	return (
		<div className={styles.section} data-machine-usage={folded ? "folded" : "open"}>
			<Button
				aria-controls={folded ? undefined : body}
				aria-expanded={!folded}
				className={styles.head}
				hierarchy="tertiary"
				onClick={() => setFolded(!folded)}
			>
				<span className={styles.title} id={label}>
					{t("machines")}
				</span>
				<KeyboardArrowDownIcon aria-hidden="true" className={styles.chevron} />
				{folded ? null : (
					<span aria-hidden="true" className={styles.columns}>
						<span>{t("cpu")}</span>
						<span>{t("memoryShort")}</span>
					</span>
				)}
			</Button>
			{folded ? null : <Rows id={body} label={label} names={seen} root={root} t={t} />}
		</div>
	);
}

type Name = Pick<MachineUsage, "machine" | "name">;
const waiting = ({ machine, name }: Name, recent: MachineUsage["recent"] = []): MachineUsage => ({
	...{ machine, name, state: "waiting", since: 0, now: null, short: [], recent },
});

function Rows({
	root,
	names,
	label,
	id,
	t,
}: {
	readonly root: WorkspaceId;
	readonly names: readonly Name[];
	readonly label: string;
	readonly id: string;
	readonly t: Words;
}) {
	const list = useRef<HTMLUListElement>(null);
	const sheet = useSheet();
	const onScreen = useOnScreen(list);
	const visible = usePageVisible();
	const open = names.find(({ machine }) => sheet.isOpen(machine));
	const looking = visible && (onScreen || open !== undefined);
	const hold = useHeld(Usage, looking ? { workspace: root } : undefined, READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	// Between one answer and the next hold the rows keep their place, without figures: those were of before.
	const rows = held?.data.machines ?? names.map((name) => waiting(name));
	const { open: show } = sheet;
	const detail = open && (rows.find(({ machine }) => machine === open.machine) ?? waiting(open));
	return (
		<>
			{hold.kind === "failed" ? <ErrorLine text={hold.error} /> : null}
			<ul aria-labelledby={label} className={styles.rows} id={id} ref={list}>
				{rows.map((row) => (
					<Row key={row.machine} onOpen={show} row={row} t={t} />
				))}
			</ul>
			{detail === undefined ? null : <Detail held={held} machine={detail} onClose={sheet.close} />}
		</>
	);
}

const Row = memo(function Row({
	row,
	onOpen,
	t,
}: {
	readonly row: MachineUsage;
	readonly onOpen: (machine: string) => void;
	readonly t: Words;
}) {
	const { machine, name, state, now, short } = row;
	const words = stateWords(row, t);
	const low = lowWords(row, t);
	const cpu = now?.cpu == null ? undefined : t("percent", now.cpu);
	const memory = now === null ? undefined : t("percent", inUse(now.memoryTotal, now.memoryLeft));
	const recent = figuresOf(row.recent);
	const said = [
		now === null
			? t("rowOther", name, words ?? t("waiting"))
			: t("row", name, cpu ?? t("unknown"), memory ?? t("unknown")),
		...low,
		...(state === "on" && recent !== undefined
			? [t("recent", t("percent", recent.least), t("percent", recent.most))]
			: []),
	];
	return (
		<li>
			<button
				aria-haspopup="dialog"
				aria-label={said.join(". ")}
				className={styles.row}
				data-machine={machine}
				data-state={state}
				onClick={() => onOpen(machine)}
				type="button"
			>
				<span className={styles.name}>{name}</span>
				{state === "off" || state === "cannot" ? null : <Spark line={row.recent} />}
				{state === "off" || state === "cannot" ? null : (
					<>
						<span className={styles.figure}>{cpu ?? "–"}</span>
						<span className={styles.figure} data-short={short.includes("memory") ? "" : undefined}>
							{memory ?? "–"}
						</span>
					</>
				)}
				{words === undefined ? null : <span className={styles.note}>{words}</span>}
				{low.map((each) => (
					<span className={styles.low} key={each}>
						<ErrorIcon aria-hidden="true" />
						{each}
					</span>
				))}
			</button>
		</li>
	);
});

export const inUse = (total: number, left: number) => Math.round((1 - left / total) * 100);
/** Why there are no figures; `undefined`: there are, or are about to be. */
export const stateWords = ({ state, since }: MachineUsage, t: Words) =>
	state === "off" ? t("off", since) : state === "cannot" ? t("cannot") : undefined;
/** What it is short of, in words: the color alone says nothing to who can't tell it. */
export const lowWords = ({ short, now }: MachineUsage, t: Words): string[] =>
	now === null
		? []
		: short.flatMap((what) =>
				what === "memory"
					? [t("memoryLow", t("size", now.memoryLeft))]
					: now.disk === null
						? []
						: [t("diskLow", t("size", now.disk.left))],
			);

/** The CPU of the last 10 minutes, from 0 to 100 %. It changes once in 10 seconds, not at each figure. */
const Spark = memo(function Spark({ line }: { readonly line: MachineUsage["recent"] }) {
	const paths = useMemo(() => pathsOf(line), [line]);
	return (
		<svg
			aria-hidden="true"
			className={styles.spark}
			preserveAspectRatio="none"
			viewBox={`0 0 ${Math.max(1, line.length)} 100`}
		>
			<path className={styles.area} d={paths.area} />
			<path className={styles.line} d={paths.line} />
		</svg>
	);
});

/** After Collies (20), before the tree (50). */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: usagePlugin.id("machines"),
	order: 25,
	component: MachinesSection,
};

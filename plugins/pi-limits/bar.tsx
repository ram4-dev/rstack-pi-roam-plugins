// The limits in the title bar: one button, one line. It takes at most a share of the bar, and says less when there is
// less room, so the page's own controls, title and tabs keep theirs.
import { Switch } from "@earendil-works/elanor-react";
import { PI_WORKSPACE } from "@earendil-works/pi-roam/v1";
import {
	type Command,
	ErrorIcon,
	ErrorLine,
	useAction,
	useCommand,
	useHeld,
	useMessages,
	useNarrowViewport,
	useSheet,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarItem } from "@earendil-works/pi-roam/v1/web/chrome";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { type PreferenceControlProps, usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { KINDS, Limits, type LimitWindow, type ProviderLimits, Shown } from "./contract.ts";
import styles from "./limits.module.css";
import { messages, type Words } from "./messages.ts";
import { Panel } from "./panel.tsx";
import { limitsPlugin } from "./plugin.ts";
import { useRoom } from "./room.ts";
import { type Chip, chipsOf, fit, fullest, levelOf } from "./view.ts";

export const OpenLimits: Command = { id: limitsPlugin.id("open"), title: messages.message("open") };

const READ = ["providers"] as const;
const SHEET = "limits";

export function LimitsBar() {
	const [shown] = usePreference(Shown);
	const sheet = useSheet();
	const open = sheet.isOpen(SHEET);
	useCommand(OpenLimits, () => sheet.open(SHEET));
	// Nothing is held, so nothing is asked, for whoever hid it.
	return shown.bar || open ? <Bar onClose={sheet.close} onOpen={() => sheet.open(SHEET)} open={open} /> : null;
}

/** The place shown: its providers are those its reader works with there. */
function useHere() {
	const route = useRoute();
	return route.kind === "target" ? (route.path.at(-1) ?? PI_WORKSPACE) : PI_WORKSPACE;
}

function Bar({
	open,
	onOpen,
	onClose,
}: {
	readonly open: boolean;
	readonly onOpen: () => void;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [shown] = usePreference(Shown);
	const hold = useHeld(Limits, { workspace: useHere() }, READ);
	const ready = hold.kind === "ready" ? hold.held : undefined;
	// Going from one place to another keeps what was shown until the new one answers.
	const last = useRef<readonly ProviderLimits[] | undefined>(undefined);
	// Someone who isn't let in here, a guest at Home, has no limits to see.
	const none = hold.kind === "unavailable" || hold.kind === "failed";
	const lines = ready?.data.providers ?? (none ? [] : last.current);
	useEffect(() => {
		if (ready !== undefined) last.current = ready.data.providers;
	}, [ready]);
	const now = useMinute();
	const narrow = useNarrowViewport();
	const room = useRoom(narrow);
	const chips = useMemo(() => chipsOf(lines ?? [], shown.hidden, now), [lines, shown.hidden, now]);
	const text = (chip: Chip, both: boolean) =>
		windowsOf(chip, both)
			.map((window) => `${t("windowShort", window.minutes)} ${t("percent", window.percent)}`)
			.join(" ") || emptyText(chip, both, t);
	const { chips: fitted, rest } = fit(chips, room, text);
	const worst = chips.reduce(
		(level, chip) => (rank(chip) > rank({ level }) ? chip.level : level),
		"calm" as Chip["level"],
	);
	return (
		<>
			{shown.bar && !none ? (
				<TitleBarItem id={limitsPlugin.id("bar")}>
					<button
						aria-expanded={open}
						aria-haspopup="dialog"
						aria-label={[t("title"), ...chips.map((chip) => chipWords(chip, t))].join(". ")}
						className={styles.bar}
						data-limits-bar={worst}
						onClick={onOpen}
						style={{ maxInlineSize: room }}
						type="button"
					>
						{fitted.map(({ chip, both }) => (
							<ChipView both={both} chip={chip} key={chip.line.provider} t={t} />
						))}
						{rest > 0 ? <span className={styles.rest}>{t("more", rest)}</span> : null}
						{chips.length === 0 ? (
							<span className={styles.rest}>{t(lines === undefined ? "loading" : "none")}</span>
						) : null}
					</button>
					<output className={styles.unseen}>{worst === "calm" ? "" : t(worst)}</output>
				</TitleBarItem>
			) : null}
			{open ? <Panel held={ready} lines={lines} now={now} onClose={onClose} /> : null}
		</>
	);
}
const rank = ({ level }: { readonly level: Chip["level"] }) => ["calm", "near", "reached"].indexOf(level);
const windowsOf = (chip: Chip, both: boolean): readonly LimitWindow[] => {
	const one = fullest(chip);
	return both || one === undefined ? chip.windows : [one];
};
/** What a chip with no window to show says. */
function emptyText({ line }: Chip, both: boolean, t: Words): string {
	if (line.state === "waiting" || line.state === "ok") return "…";
	return both ? t("noLimit") : "–";
}

function ChipView({ chip, both, t }: { readonly chip: Chip; readonly both: boolean; readonly t: Words }) {
	const { line, level, stale } = chip;
	const windows = windowsOf(chip, both);
	return (
		<span className={styles.chip} data-level={level} data-stale={stale ? "" : undefined} title={chipWords(chip, t)}>
			<Mark kind={line.kind} />
			{windows.map((window) => (
				<span className={styles.window} data-level={levelOf(window.percent)} key={window.minutes}>
					<span className={styles.name}>{t("windowShort", window.minutes)}</span>
					<span className={styles.percent}>{t("percent", window.percent)}</span>
				</span>
			))}
			{windows.length === 0 ? <span className={styles.name}>{emptyText(chip, both, t)}</span> : null}
			{level === "calm" ? null : level === "near" ? <WarningIcon /> : <ErrorIcon />}
			{stale || line.state === "failed" ? <span className={styles.old}>?</span> : null}
		</span>
	);
}

/** A chip in words, for who hears it or rests on it. */
function chipWords({ line, windows, level, stale }: Chip, t: Words): string {
	const name = line.machine === "" ? line.name : t("onMachine", line.name, line.machine);
	const said =
		windows.length > 0
			? windows.map(({ minutes, percent }) => t("used", t("windowName", minutes), t("percent", percent)))
			: [line.state === "waiting" ? t("waiting") : line.state === "ok" ? t("renewed") : t("noLimit")];
	const warned = level === "calm" ? [] : [t(level)];
	return `${name}: ${[...said, ...warned, ...(stale ? [t("stale", line.at)] : [])].join(", ")}`;
}

/** Pi's own mark of the company; a harness wears its maker's. */
const MAKERS: Readonly<Record<string, string>> = {
	[KINDS.claudeCode]: KINDS.anthropic,
	[KINDS.codex]: KINDS.openai,
	[KINDS.antigravity]: "pi.providers.google",
	[KINDS.openCode]: "pi.providers.opencode",
};
export function Mark({ kind }: { readonly kind: ProviderLimits["kind"] }) {
	return <ProviderMark kind={(MAKERS[kind] ?? kind) as ProviderLimits["kind"]} size="16px" />;
}

/** The time, a minute at a time. */
function useMinute(): number {
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 60_000);
		return () => clearInterval(timer);
	}, []);
	return now;
}
/** The bar's switch among the person's preferences: the way back for whoever hid it. */
export function ShowBar({ label, description }: PreferenceControlProps) {
	const [shown, set] = usePreference(Shown);
	const action = useAction();
	const id = useId();
	return (
		<li className={styles.preference}>
			<div>
				<label htmlFor={id}>{label}</label>
				{description === undefined ? null : <p className={styles.note}>{description}</p>}
				<ErrorLine text={action.error} />
			</div>
			<Switch.Root
				checked={shown.bar}
				data-limits-show=""
				id={id}
				onCheckedChange={(bar) => void action.overlap((ctx) => set({ ...shown, bar }, ctx))}
			>
				<Switch.Thumb />
			</Switch.Root>
		</li>
	);
}

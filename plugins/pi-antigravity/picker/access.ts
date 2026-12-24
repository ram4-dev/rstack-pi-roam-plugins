// What a session's agent may do, as the picker's access modes. Pi asks nobody before a command: what it has is which
// tools the agents get, switched per place. A mode is a set of those switches in the session: the coding tools', and the
// terminal tools that would run a command all the same. Codex, Claude Code and the others take theirs from the coding
// tools too (`cli/`). Nothing else is stored, so a change made in Settings shows here.
import { idOf, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { TerminalToolsKind } from "@earendil-works/pi-roam/v1/terminals";
import { CODING_TOOLS, CodingToolsKind } from "@earendil-works/pi-roam/v1/tools";
import { useAction, useThing, useThings, useWatch, useWorkspace } from "@earendil-works/pi-roam/v1/web";

/** The modes, from the least to the most. */
export const MODES = ["read", "edit", "full"] as const;
export type Mode = (typeof MODES)[number];

/** The coding tools each mode switches off. */
const OFF = { read: ["write", "edit", "bash"], edit: ["bash"], full: [] } as const satisfies Record<
	Mode,
	readonly string[]
>;

/** The terminal tools that run something or end it. */
const RUNS = ["open", "send", "close"] as const;

/** The mode the switches amount to; `custom` for any other combination. */
export function modeOf(coding: readonly string[], terminal: readonly string[] | undefined): Mode | "custom" {
	const off = CODING_TOOLS.filter((tool) => coding.includes(tool));
	const terminals = terminal !== undefined && RUNS.some((tool) => !terminal.includes(tool));
	return (
		MODES.find((mode) => {
			const wanted: readonly string[] = OFF[mode];
			return (
				(mode === "full" || !terminals) &&
				wanted.length === off.length &&
				off.every((tool) => wanted.includes(tool))
			);
		}) ?? "custom"
	);
}

export type Access = {
	readonly mode: Mode | "custom";
	/** Sets the session's mode; undefined where it can't be changed: `why`. */
	readonly choose: ((mode: Mode) => void) | undefined;
	/** `place`: no session yet, only what one starts with here; `role`: the person may not, or a policy fixes it. */
	readonly why: "place" | "role" | undefined;
	readonly pending: boolean;
	readonly error: string | undefined;
};

const CODING = ["disabled", "maxLines", "maxBytes"] as const;
const TERMINAL = ["disabled"] as const;
const INFO = ["info"] as const;

/** The access of `workspace`'s agents; undefined while it isn't known, or not the reader's to see. */
export function useAccess(workspace: WorkspaceId): Access | undefined {
	const place = useWorkspace(workspace, INFO);
	const held = place.kind === "ready" ? place.held : undefined;
	const inSession = held?.data.info.kind === SessionWorkspace.name;
	const makes = useWatch(held?.can.present?.makes);
	const make = held?.can.make;
	// The nearest one shown applies, and it is the last (`useThings`).
	const codingRows = useThings(workspace, { kind: CodingToolsKind });
	const terminalRows = useThings(workspace, { kind: TerminalToolsKind });
	const codingRow = codingRows.kind === "ready" ? codingRows.rows.findLast((row) => !row.hidden) : undefined;
	const terminalRow = terminalRows.kind === "ready" ? terminalRows.rows.findLast((row) => !row.hidden) : undefined;
	const coding = useThing(CodingToolsKind, workspace, codingRow && idOf(CodingToolsKind, codingRow), CODING);
	const terminal = useThing(
		TerminalToolsKind,
		workspace,
		terminalRow && idOf(TerminalToolsKind, terminalRow),
		TERMINAL,
	);
	const action = useAction(held);
	if (held === undefined || codingRow === undefined || coding.kind !== "ready") return undefined;
	// With the terminals not known, a mode shown could promise less than what the agents may do.
	if (terminalRows.kind !== "ready" || (terminalRow !== undefined && terminal.kind !== "ready")) return undefined;
	const tools = coding.held;
	const terminals = terminal.kind === "ready" ? terminal.held : undefined;
	const mode = modeOf(tools.data.disabled, terminals?.data.disabled);

	// One of the session's own is switched; one from above is never touched: the session gets its own, starting from it.
	const mine = codingRow.from === null;
	const terminalMine = terminalRow?.from === null;
	const may = (own: boolean, edit: unknown, kind: typeof CodingToolsKind | typeof TerminalToolsKind) =>
		own ? edit !== undefined : make !== undefined && makes !== undefined && mayMake(makes, kind);
	const allowed =
		may(mine, tools.can.edit, CodingToolsKind) &&
		(terminals === undefined || may(terminalMine, terminals.can.edit, TerminalToolsKind));

	const choose = (next: Mode) => {
		if (next === mode) return;
		void action.run(async (ctx) => {
			const off: readonly string[] = OFF[next];
			const { disabled, maxLines, maxBytes } = tools.data;
			if (mine) {
				for (const tool of CODING_TOOLS)
					if (disabled.includes(tool) !== off.includes(tool))
						await tools.can.edit?.switchTool({ tool, on: !off.includes(tool) }, ctx);
			} else {
				const kept = disabled.filter((each) => !(CODING_TOOLS as readonly string[]).includes(each));
				const input = { disabled: [...kept, ...off], maxLines, maxBytes };
				await make?.makeThing({ kind: CodingToolsKind.name, name: codingRow.name, input }, ctx);
			}
			if (terminals === undefined || terminalRow === undefined) return;
			const runs = next === "full";
			const there: readonly string[] = terminals.data.disabled;
			if (terminalMine) {
				for (const tool of RUNS)
					if (there.includes(tool) === runs) await terminals.can.edit?.switchTool({ tool, on: runs }, ctx);
			} else if (!runs && RUNS.some((tool) => !there.includes(tool))) {
				const input = { disabled: [...new Set([...there, ...RUNS])] };
				await make?.makeThing({ kind: TerminalToolsKind.name, name: terminalRow.name, input }, ctx);
			}
		});
	};
	const why = !inSession ? "place" : allowed ? undefined : "role";
	return { mode, choose: why === undefined ? choose : undefined, why, pending: action.pending, error: action.error };
}

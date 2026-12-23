// The panes of a session's area as Pi's pane grid draws them, read from the page. Pi has the act itself, "Zoom pane":
// the pane alone, the others kept mounted out of sight, stored with the area. It offers it only as a command (a key, the
// command menu), and hands no plugin a place in a pane's header, so this is where the button's place is found.

/** One group beside the chat: its band of tabs, the pane it shows, and whether it has the whole area. */
export type SideGroup = {
	readonly id: string;
	readonly section: HTMLElement;
	readonly band: HTMLElement;
	readonly body: HTMLElement;
	readonly pane: string;
	readonly full: boolean;
};

/** The chat's own pane. */
const CHAT = "transcript";

/** The groups of `frame`'s own area, those of a grid inside a pane left out; the chat's among them, unless `side`. */
export function groupsIn(frame: Element): SideGroup[] {
	const found: SideGroup[] = [];
	for (const section of frame.querySelectorAll<HTMLElement>("[data-pane-group]")) {
		const around = section.parentElement?.closest("[data-pane-body]") ?? null;
		if (around !== null && frame.contains(around)) continue;
		const band = section.querySelector<HTMLElement>(":scope > [data-pane-tabs]");
		const body = section.querySelector<HTMLElement>(":scope > [data-pane-body]");
		const pane = body?.dataset.pane;
		if (band === null || body === null || pane === undefined || pane === CHAT) continue;
		const id = section.dataset.paneGroup ?? "";
		found.push({ id, section, band, body, pane, full: section.hasAttribute("data-zoomed") });
	}
	return found;
}

/** The pane the area says has the focus: the one the act is on. */
export const focusedIn = (frame: Element) => frame.querySelector<HTMLElement>("[data-coding-area]")?.dataset.codingArea;

/** The tab of the pane `group` shows. */
export const tabOf = ({ band, pane }: SideGroup) =>
	band.querySelector<HTMLElement>(`[data-pane-tab="${CSS.escape(pane)}"] [role="tab"]`);

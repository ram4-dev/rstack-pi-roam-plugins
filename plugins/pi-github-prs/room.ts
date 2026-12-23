// How the dock and the page share the window.

/** The least width of the dock and of the chat beside it: without room for both, the dock covers the page. */
const DOCK_MIN = 384;
const CHAT_MIN = 352;
const DOCK_MAX = 672;
/** What a page keeps beside the dock when it shows no chat. */
const PAGE_MIN = 480;

/** How wide the dock is, and how much narrower the page is for it. */
export type Room = { readonly dock: number; readonly page: number };

/**
 * The room for a dock at the window's end; `null` when it has to cover the page. What stands after the chat (a captain's logbook) stays in sight when
 * everything fits, else it is what the dock covers: the chat never is.
 */
export function roomFor(
	width: number,
	chat: { readonly left: number; readonly after: number } | undefined,
): Room | null {
	const dock = Math.round(Math.min(DOCK_MAX, Math.max(DOCK_MIN, width * 0.36)));
	if (chat === undefined) return width - dock >= PAGE_MIN ? { dock, page: dock } : null;
	const free = width - chat.left;
	if (free - chat.after - dock >= CHAT_MIN) return { dock, page: dock };
	if (free - DOCK_MIN < CHAT_MIN) return null;
	// At least as wide as what it covers.
	const over = Math.max(Math.min(dock, free - CHAT_MIN), chat.after);
	return free - over < CHAT_MIN ? null : { dock: over, page: over - chat.after };
}

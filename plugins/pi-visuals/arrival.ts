// Whether a drawing is arriving now, so it moves once. The card's own `arrived` isn't told of a call this quick (it
// ends before the transcript saw it run), so: its result is from a moment ago, and this tab hasn't moved it yet. The
// tab's storage outlives a reload, which would otherwise move it again.

const KEY = "ram4.visuals.moved";
const FRESH_MS = 15_000;

export function arriving(id: string, at: unknown, now = Date.now()): boolean {
	return typeof at === "number" && Math.abs(now - at) < FRESH_MS && !moved().includes(id);
}

export function moved(): readonly string[] {
	try {
		const kept: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? "[]");
		return Array.isArray(kept) ? kept : [];
	} catch {
		return [];
	}
}

/** Only the newest matter: an older one is no longer fresh. */
export function keepMoved(id: string): void {
	try {
		sessionStorage.setItem(KEY, JSON.stringify([...moved().filter((each) => each !== id), id].slice(-20)));
	} catch {
		// Without storage it may move again after a reload, and nothing else is lost.
	}
}

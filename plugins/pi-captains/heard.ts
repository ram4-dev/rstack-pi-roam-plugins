// What a person hears of a collie and its flock outside their section. Plain data, decided in one place.

import { type SelectionRow, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { markOf } from "@earendil-works/pi-roam/v1/web/sessions";

/** A collie is told at once that a session of its flock failed: for so long it is its matter. */
export const LET_BE_MS = 30 * 60_000;
/** What failed longer ago than this was let be by everybody. */
const LATE_MS = 7 * 86_400_000;

type Session = SelectionRow<WorkspaceId>;
export type Heard = {
	readonly session: string;
	readonly collie: string;
	readonly name: string;
	/** Its own session `failed` or `answered`; one of its flock failed and the collie did nothing since (`letBe`). */
	readonly what: "failed" | "answered" | "letBe";
	readonly at: number;
	readonly row: Session;
};

export function heardOf(collie: string, captain: string, rows: readonly Session[], now: number): Heard[] {
	const own = rows.find(({ row }) => sessionOf(row) === captain);
	const answered = Number(own?.summary?.answeredAt ?? 0);
	return rows.flatMap((row): Heard[] => {
		const session = sessionOf(row.row);
		const status = markOf(row);
		const one = { session, collie, name: row.name, row };
		const recent = (at: number) => now - at < LATE_MS;
		if (row === own) {
			if (status === "failed" && recent(row.touchedAt)) return [{ ...one, what: "failed", at: row.touchedAt }];
			return status === "unread" && recent(answered) ? [{ ...one, what: "answered", at: answered }] : [];
		}
		if (status !== "failed" || !recent(row.touchedAt) || now - row.touchedAt < LET_BE_MS) return [];
		// It answered something since, or is at it now: it knows.
		if (answered > row.touchedAt || own?.attention === "working") return [];
		return [{ ...one, what: "letBe", at: row.touchedAt + LET_BE_MS }];
	});
}

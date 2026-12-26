import { SeenAt } from "./contract.ts";
import { type Row, summaryOf } from "./rows.tsx";

/** A failure the person has seen asks for nothing more; a pause or a wait does while it lasts. */
export function asks(row: Row): boolean {
	if (row.attention === "needs-you" || summaryOf(row)?.state === "stopped") return true;
	const seen = row.marks[SeenAt.name];
	return row.touchedAt > (typeof seen === "number" ? seen : 0);
}

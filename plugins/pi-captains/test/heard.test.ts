// What a person hears of a collie and its flock in the Inbox.
import assert from "node:assert/strict";
import { it } from "node:test";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { heardOf, LET_BE_MS } from "../heard.ts";

type Session = Parameters<typeof heardOf>[2][number];
const NOW = 1_800_000_000_000;
const session = (row: string, attention: string, touchedAt: number, answeredAt = 0, read?: number) =>
	({
		...{ row, name: row, attention, touchedAt, summary: { answeredAt } },
		marks: read === undefined ? {} : { [ReadAt.name]: read },
	}) as unknown as Session;
const heard = (own: Session, ...flock: Session[]) =>
	heardOf("Web", "collie", [...flock, own], NOW).map(({ session, what }) => `${session} ${what}`);

it("a collie's own session: failed, or answered and not read", () => {
	assert.deepEqual(heard(session("collie", "none", NOW, NOW - 5, NOW - 9)), ["collie answered"]);
	assert.deepEqual(heard(session("collie", "none", NOW, NOW - 5, NOW - 5)), []);
	assert.deepEqual(heard(session("collie", "failed", NOW - 5)), ["collie failed"]);
	assert.deepEqual(heard(session("collie", "failed", NOW - 8 * 86_400_000)), [], "long ago");
});

it("of its flock, only one that failed and it let be for half an hour", () => {
	const late = NOW - LET_BE_MS - 1;
	const quiet = session("collie", "none", late - 9, late - 9, late - 9);
	assert.deepEqual(heard(quiet, session("a", "failed", late), session("b", "failed", NOW - 60_000)), ["a letBe"]);
	assert.deepEqual(heard(quiet, session("a", "none", NOW, NOW, 1)), [], "that it answered is its collie's matter");
	assert.deepEqual(heard(session("collie", "none", NOW, late + 1, late + 1), session("a", "failed", late)), []);
	assert.deepEqual(heard(session("collie", "working", NOW), session("a", "failed", late)), []);
});

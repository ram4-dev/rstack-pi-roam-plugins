import assert from "node:assert/strict";
import { it } from "node:test";
import { type PaneId, panesOf } from "@earendil-works/pi-roam/v1/web/layout";
import type { BoardRoute } from "../board-route.ts";
import { plain } from "../plain.ts";
import { ALL, arranged, NEW, NO_TABS, OpenTabs, routeOf, saved, without, withRoute } from "../tabs.ts";

const one = (thing: string): BoardRoute => ({ kind: "one", place: "p" as never, thing: thing as never, edit: false });
const panes = (tabs: typeof NO_TABS) => panesOf(tabs.tree).join(",");

it("opens each once, and shows what the address says", () => {
	const tabs = [one("a"), one("b"), one("a"), { kind: "new" } as const].reduce(withRoute, NO_TABS);
	assert.equal(panes(tabs), "all,a,b,new");
	assert.equal(tabs.tree.kind === "group" ? tabs.tree.active : undefined, NEW);
	assert.equal(withRoute(tabs, { kind: "new" }), tabs, "nothing changes, nothing is written");
	assert.deepEqual(routeOf("b" as PaneId, tabs, true), { ...one("b"), edit: true });
});

it("closes to the next one, never the list", () => {
	const tabs = [one("a"), one("b")].reduce(withRoute, NO_TABS);
	const left = without(tabs, ["b" as PaneId, ALL], "b" as PaneId);
	assert.deepEqual([panes(left.tabs), left.shown, Object.keys(left.tabs.places)], ["all,a", "a", ["a"]]);
	assert.equal(without(left.tabs, ["a" as PaneId], "a" as PaneId).shown, ALL);
});

it("makes a new one's tab that automation's, in its place", () => {
	const tabs = [{ kind: "new" } as const, one("a")].reduce(withRoute, NO_TABS);
	assert.equal(panes(saved(tabs, "n" as never, "p" as never)), "all,n,a");
});

it("keeps the list first", () => {
	const tabs = [one("a"), one("b")].reduce(withRoute, NO_TABS);
	const group = tabs.tree.kind === "group" ? tabs.tree.paneGroup : undefined;
	const move = (pane: string, before: PaneId | null) =>
		panes(arranged(tabs, { kind: "move", pane: pane as PaneId, paneGroup: group!, before }));
	assert.equal(move("b", "a" as PaneId), "all,b,a");
	assert.equal(move("b", ALL), "all,a,b");
	assert.equal(move("all", null), "all,a,b");
});

it("reads back only tabs it wrote", () => {
	const { parse } = OpenTabs.stored as { parse: (value: unknown) => unknown };
	const tabs = withRoute(NO_TABS, one("a"));
	assert.deepEqual(parse(JSON.parse(JSON.stringify(tabs))), tabs);
	for (const wrong of [null, {}, { tree: 1, places: {} }, { ...tabs, places: { a: 1 } }])
		assert.equal(parse(wrong), undefined);
});

it("takes Markdown's marks off a line", () => {
	assert.equal(
		plain(
			"## Listo\n\n**3 PR** abiertas, `main` verde y _ninguna_ trabada:\n- [#57](https://x.y/z)\n- 2 * 3 = 6 en snake_case_name",
		),
		"Listo 3 PR abiertas, main verde y ninguna trabada: #57 2 * 3 = 6 en snake_case_name",
	);
	assert.equal(plain("```ts\nconst a = 1;\n```"), "const a = 1;");
});

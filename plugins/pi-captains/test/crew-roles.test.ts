// The roles the panel reads: live, of the sessions of that captain alone, and for whoever is present there.
import assert from "node:assert/strict";
import { afterEach, beforeEach, it } from "node:test";
import { BACKGROUND_CONTEXT as context, until } from "@earendil-works/pi-roam/v1";
import { within } from "@earendil-works/pi-roam/v1/testing";
import { CrewRoles } from "../contract.ts";
import { captain, close, one, open, owner, release, restart, start, t } from "./world.ts";

beforeEach(() => open());
afterEach(close);

const rolesWhen = (workspace: typeof one.home, many: number) =>
	t.host.root(
		async (ctx) => {
			const { roles } = await ctx.get(CrewRoles, { workspace });
			return until(roles, (all) => all.length === many, within("the roles", ctx));
		},
		context,
		{ principal: owner },
	);

it("gives a captain's place the roles of its own sessions, as they come and go", async () => {
	const two = await captain("Two");
	assert.deepEqual(await rolesWhen(one.home, 0), []);
	const session = await start(one, { role: "architect" });
	await start(one);
	const other = await start(two, { role: "verifier" });
	assert.deepEqual(await rolesWhen(one.home, 1), [{ session, role: "architect" }]);
	assert.deepEqual(await rolesWhen(two.home, 1), [{ session: other, role: "verifier" }]);
	await restart();
	assert.deepEqual(await rolesWhen(one.home, 1), [{ session, role: "architect" }]);
	await release(one, session);
	assert.deepEqual(await rolesWhen(one.home, 0), []);
});

it("is refused to who isn't there", async () => {
	await assert.rejects(
		t.host.root(async (ctx) => ctx.get(CrewRoles, { workspace: one.home }), context, {
			principal: { kind: "person", person: "somebody-else" as never, name: "Somebody else" },
		}),
	);
});

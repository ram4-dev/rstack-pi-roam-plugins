// The plugins that look at the whole Pi, with their sessions inside spaces: the balancer goes on counting them and
// placing a captain's crew, and Mobile goes on telling a phone. From clones beside this one (BALANCER_DIR, MOBILE_DIR).
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, sessionOf } from "@earendil-works/pi-roam/v1";
import { setRowFacts, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { MySignIns } from "@earendil-works/pi-roam/v1/sign-in";
import { owner, TEST_MODEL_PROVIDER, testServer } from "@earendil-works/pi-roam/v1/testing";
import { beside, CAPTAINS, NO_REAL, pi, ROOT } from "./real.ts";

const BALANCER = process.env.BALANCER_DIR ?? beside("pi-balancer");
const MOBILE = process.env.MOBILE_DIR ?? beside("pi-roam-mobile");
const without = (folder: string, file: string) => (existsSync(join(folder, file)) ? false : `not there: ${folder}`);

const soon = async (what: string, ready: () => Promise<boolean> | boolean) => {
	for (const end = Date.now() + 20_000; !(await ready()); await new Promise((done) => setTimeout(done, 100)))
		if (Date.now() > end) throw new Error(`still waiting for ${what}`);
};

it(
	"keeps the balancer's limit over sessions in spaces, for agents and captains",
	{
		skip: NO_REAL || without(BALANCER, "test/world.ts"),
	},
	async () => {
		const world = await import(pathToFileURL(join(BALANCER, "test/world.ts")).href);
		try {
			await world.start([CAPTAINS, ROOT]);
			const w = await pi(() => world.t, world.owner, context);
			const [casa, trabajo] = [await w.space("Casa"), await w.space("Trabajo")];
			// The place whose agents open sessions goes into one space, a captain is in the other.
			await w.move(w.root, world.home, casa);
			const plot = await w.captain(trabajo, "Plot Manager");
			const start = (call: string, asked: object = {}) =>
				plot.lead((work, ctx) =>
					work.start({ name: call, brief: "Trabaja.", call, role: "worker", model: w.plain, ...asked }, ctx),
				);

			await world.allow(await world.machine("taller"), { maxSessions: 1 });
			const first = await world.opened();
			assert.equal((await w.path(first.session))[2], casa);
			await world.tell(first.session);
			await soon("the session in Casa counted at work", async () => (await world.sessionsOn("taller")) === 1);
			// One nobody opened through the balancer counts as well, where it works.
			await world.allow(
				(await w.machines(casa)).find((row: { name: string }) => row.name === "This device")!.machine,
				{ maxSessions: 1 },
			);
			await world.tell(world.asker);
			await soon("the asker counted at work", async () => (await world.sessionsOn("This device")) === 1);

			// Full, for an agent in Casa and for the captain in Trabajo alike; and nothing is left made.
			const refused = await world.open();
			assert.equal(refused.opened, "no");
			await assert.rejects(start("1"), /taller: full: 1 of 1 sessions/);
			assert.equal((await plot.lead((work, ctx) => work.listCrew({}, ctx))).length, 0);

			await world.finish();
			await soon("the place free again", async () => (await world.sessionsOn("taller")) === 0);
			await soon("the asker's too", async () => (await world.sessionsOn("This device")) === 0);
			const placed = (await start("2", { machine: "taller" })) as never as {
				readonly session: never;
				readonly placed?: { readonly machine: string };
			};
			assert.equal(placed.placed?.machine, "taller");
			assert.deepEqual((await w.path(placed.session)).slice(2, 4), [trabajo, plot.home]);
		} finally {
			await world.close();
		}
	},
);

it(
	"keeps Mobile telling a phone when a session in a space answers or fails",
	{
		skip: NO_REAL || without(MOBILE, "plugin/plugin.json"),
	},
	async () => {
		type Push = {
			readonly to: string;
			readonly title: string;
			readonly body: string;
			readonly data: { session: string };
		};
		const pushes: Push[] = [];
		const expo = createServer((request, response) => {
			let body = "";
			request.on("data", (chunk) => {
				body += chunk;
			});
			request.on("end", () => {
				const sent = JSON.parse(body) as Push[];
				pushes.push(...sent);
				response.setHeader("content-type", "application/json");
				response.end(JSON.stringify({ data: sent.map(() => ({ status: "ok", id: "r1" })) }));
			});
		});
		await new Promise<void>((done) => expo.listen(0, "127.0.0.1", done));
		process.env.PI_MOBILE_EXPO_ORIGIN = `http://127.0.0.1:${(expo.address() as AddressInfo).port}`;
		process.env.PI_MOBILE_PUSH_DELAY_MS = "50";
		const installed = await mkdtemp(join(tmpdir(), "pi-workspaces-mobile-"));
		for (const part of ["package.json", "plugin"])
			await cp(join(MOBILE, part), join(installed, part), { recursive: true });
		const t = await testServer({ plugins: [installed, ROOT, CAPTAINS, TEST_MODEL_PROVIDER] }, context);
		try {
			const me = await owner(t, context);
			const w = await pi(() => t, me, context);
			const session = await w.session(w.root, "Receta de pan");
			const casa = await w.space("Casa");

			// A phone signed in as the app does it, asking for both kinds of notice.
			const origin = `http://127.0.0.1:${t.port}`;
			const link = await (await t.client(me, context)).root(
				async (ctx) => new URL((await (await ctx.get(MySignIns, {})).linkDevice({ origin }, ctx)).url),
				context,
			);
			const json = { "content-type": "application/json" };
			const redeemed = await fetch(link.origin + link.pathname, {
				method: "POST",
				headers: json,
				body: JSON.stringify({ token: link.hash.slice(1) }),
			});
			const { token } = (await redeemed.json()) as { token: string };
			const api = (method: string, path: string, body?: unknown) =>
				fetch(`${origin}/x/ram4.mobile/v1/${path}`, {
					method,
					headers: { ...json, authorization: `Bearer ${token}` },
					...(body === undefined ? {} : { body: JSON.stringify(body) }),
				});
			const device = {
				token: "ExponentPushToken[casa]",
				platform: "ios",
				answers: true,
				failures: true,
				quietWhileActive: false,
				preview: false,
			};
			assert.equal((await api("PUT", "device", device)).status, 200);

			await w.move(w.root, session as never, casa);
			await w.say(session, "¿Cuánta harina?");
			await soon("the answer's notice", () => pushes.length === 1);
			assert.deepEqual([pushes[0]!.title, pushes[0]!.data.session], ["Receta de pan", session]);
			await w.asServer(async (ctx: Ctx<PiRoamPrincipal>) =>
				setRowFacts(
					await ctx.get(Things, {}),
					SessionWorkspace,
					{ row: session as never, attention: "failed" },
					ctx,
				),
			);
			await soon("the failure's notice", () => pushes.length === 2);
			assert.match(pushes[1]!.body, /error/);

			// One made there after, too; and the app lists it with its place.
			const later = await w.session(casa, "Otra");
			await w.say(later, "Hola");
			await soon("the new one's notice", () => pushes.some((push) => push.data.session === later));
			const listed = (await (await api("GET", "sessions")).json()) as {
				readonly sessions: readonly { readonly session: string; readonly place: string | null }[];
			};
			assert.equal(listed.sessions.find((row) => sessionOf(row.session as never) === later)?.place, "Casa");
		} finally {
			await t.close(context);
			await rm(installed, { recursive: true, force: true });
			await new Promise((done) => expo.close(done));
		}
	},
);

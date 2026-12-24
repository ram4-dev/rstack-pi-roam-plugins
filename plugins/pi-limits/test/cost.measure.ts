// What it costs a Pi of 500 sessions with a month of use. Not a test: `node --import … test/cost.measure.ts`.
import { stat } from "node:fs/promises";
import { join } from "node:path";
import { BACKGROUND_CONTEXT as context, type SessionId } from "@earendil-works/pi-roam/v1";
import { owner, testServer } from "@earendil-works/pi-roam/v1/testing";
import { Store } from "../store.ts";
import { startsOf } from "../view.ts";
import { asPerson, asServer, makeSession, piOf, ROOT } from "./world.ts";

const SESSIONS = 500;
const HOUR = 3_600_000;
const middle = (all: number[]) => all.sort((a, b) => a - b)[Math.floor(all.length / 2)]!;
const ms = (value: number) => `${value.toFixed(1)} ms`;
async function timed<T>(work: () => Promise<T>) {
	const [from, cpu] = [performance.now(), process.cpuUsage()];
	const value = await work();
	const { user, system } = process.cpuUsage(cpu);
	return { value, took: performance.now() - from, cpu: (user + system) / 1000 };
}

const look: Parameters<typeof asPerson>[3] = async (ref, ctx) => {
	const watch = await ref.providers.watch(ctx);
	watch.start(async () => undefined);
};
const t = await testServer({ plugins: [ROOT] }, context);
try {
	const [who, pi] = [await owner(t, context), await piOf(t)];
	const sessions: SessionId[] = [];
	for (let i = 0; i < SESSIONS; i++) sessions.push(await makeSession(t, who, pi, `Sesión ${i}`));
	const now = Date.now();
	const size = async () => {
		const files = ["", "-wal"].map((end) =>
			stat(join(t.dataDir, "server", `store.sqlite${end}`)).then((file) => file.size),
		);
		return (await Promise.all(files.map((file) => file.catch(() => 0)))).reduce((a, b) => a + b, 0);
	};
	const before = await size();
	const tells: number[] = [];
	await asServer(t, async (ctx) => {
		const store = await ctx.get(Store, {});
		for (const [i, session] of sessions.entries())
			for (let turn = 1; turn <= 15; turn++) {
				const at = {
					input: turn * 900,
					output: turn * 300,
					cacheRead: turn * 9000,
					cacheWrite: 0,
					cost: turn * 0.02,
				};
				const spent = [{ provider: "anthropic", model: `m${i % 4}`, ...at }];
				const back = (((i * 7) % 29) * 24 + 15 - turn) * HOUR;
				tells.push((await timed(() => store.tell({ session, madeAt: now, now: now - back, spent }, ctx))).took);
			}
	});
	console.log(`guardar lo que gastó una sesión: ${ms(middle(tells))} (${tells.length} veces)`);
	console.log(`la base creció ${((await size()) - before) / 1024} KB`);
	for (const period of ["today", "week", "month"] as const) {
		const runs = [];
		for (let i = 0; i < 7; i++)
			runs.push(
				await timed(() => asPerson(t, who, pi, (ref, ctx) => ref.report({ starts: startsOf(period, now) }, ctx))),
			);
		const { value } = runs[0]!;
		console.log(
			`informe ${period}: primero ${ms(runs[0]!.took)}, después ${ms(middle(runs.slice(1).map(({ took }) => took)))}, ` +
				`CPU ${ms(middle(runs.map(({ cpu }) => cpu)))}, ${value.sessionCount} sesiones, ${JSON.stringify(value).length} bytes`,
		);
	}
	const hours = await asServer(t, async (ctx) => (await ctx.get(Store, {})).hours({ from: 0 }, ctx));
	console.log(`filas por hora: ${hours.length}`);
	const bar = await timed(() => asPerson(t, who, pi, look));
	console.log(`abrir la barra: ${ms(bar.took)}, CPU ${ms(bar.cpu)}`);
	const held = asPerson(t, who, pi, async (ref, ctx) => {
		await look(ref, ctx);
		await new Promise((done) => setTimeout(done, 20_000));
	});
	const idle = await timed(() => held);
	console.log(`20 s con la barra a la vista: CPU ${ms(idle.cpu)}`);
	const without = await timed(() => new Promise((done) => setTimeout(done, 20_000)));
	console.log(`20 s sin la barra: CPU ${ms(without.cpu)}`);
} finally {
	await t.close(context);
}
process.exit(0);

// Two Pis, each with its person and its browser, and the referee in Cloudflare's own local runtime (`wrangler dev`):
// npm install in referee/, then npm run test:browser. Nothing goes out of this machine: PokéAPI is a stand-in too.
import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { type AddressInfo, connect, createServer, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, LocaleChoice } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE, SHOTS } from "@earendil-works/pi-roam/v1/testing";
import { api } from "./api.ts";
import { fits, type Hands, hands, pause, q } from "./hands.ts";
import { BATTLE, LIMITS, LOOK, piOf, session, used } from "./world.ts";

// Said when Pi is started: a referee on this machine is only for trying it.
process.env.PI_BATTLE_LOCAL_REFEREE = "1";
const REFEREE = fileURLToPath(new URL("../referee/", import.meta.url));
const WRANGLER = join(REFEREE, "node_modules/wrangler/bin/wrangler.js");
const SKIP = BROWSER_SKIP || (existsSync(WRANGLER) ? false : "npm install in referee/ first");

/** The referee as Cloudflare runs it, on a free port. */
async function referee(): Promise<{ port: number; stop: () => Promise<void> }> {
	const free = createServer().listen(0, "127.0.0.1");
	await new Promise((done) => free.once("listening", done));
	const { port } = free.address() as AddressInfo;
	await new Promise((done) => free.close(done));
	const kept = await mkdtemp(join(tmpdir(), "referee-"));
	const args = ["dev", "--ip", "127.0.0.1", "--port", `${port}`, "--inspector-port", "0", "--persist-to", kept];
	const child: ChildProcess = spawn(process.execPath, [WRANGLER, ...args, "--show-interactive-dev-session=false"], {
		cwd: REFEREE,
		detached: true,
		env: { PATH: process.env.PATH, HOME: kept, TMPDIR: kept, WRANGLER_SEND_METRICS: "false", CI: "1" },
		stdio: ["ignore", "pipe", "pipe"],
	});
	const said: string[] = [];
	for (const stream of [child.stdout, child.stderr]) stream?.on("data", (data) => said.push(`${data}`));
	const stop = async () => {
		const ended = new Promise((done) => child.once("exit", done));
		// Its runtime is a process of its own.
		if (child.pid !== undefined && child.exitCode === null) process.kill(-child.pid, "SIGKILL");
		await Promise.race([ended, pause(3000)]);
		await rm(kept, { recursive: true, force: true });
		await rm(join(REFEREE, ".wrangler"), { recursive: true, force: true });
	};
	for (let tries = 0; tries < 120; tries++) {
		const up = await fetch(`http://127.0.0.1:${port}/`).then(
			(answer) => answer.ok,
			() => false,
		);
		if (up) return { port, stop };
		await pause(500);
	}
	await stop();
	throw new Error(said.join(""));
}

/** The road between the Pis and the referee: how many lines, what the Pis said on them, and a way to cut them. */
async function road(to: number) {
	const open = new Set<Socket>();
	const heard: Buffer[][] = [];
	let closed = false;
	const server = createServer((from) => {
		if (closed) return from.destroy();
		const said: Buffer[] = [];
		heard.push(said);
		const on = connect(to, "127.0.0.1");
		open.add(from);
		from.on("data", (data) => said.push(data));
		from.pipe(on).pipe(from);
		for (const each of [from, on])
			each
				.on("error", () => undefined)
				.on("close", () => {
					open.delete(from);
					from.destroy();
					on.destroy();
				});
	}).listen(0, "127.0.0.1");
	await new Promise((done) => server.once("listening", done));
	const cut = () => {
		for (const each of open) each.destroy();
	};
	return {
		address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		lines: () => heard.length,
		open: () => open.size,
		/** What the Pis said, as text: the request, and each message without its mask (RFC 6455). */
		said: () =>
			heard.map((parts) => {
				const all = Buffer.concat(parts);
				let at = all.indexOf("\r\n\r\n") + 4;
				let text = all.subarray(0, at).toString();
				while (at + 6 <= all.length) {
					const short = all[at + 1]! & 0x7f;
					const length = short === 126 ? all.readUInt16BE(at + 2) : short;
					const mask = at + (short === 126 ? 4 : 2);
					const body = all.subarray(mask + 4, mask + 4 + length);
					text += `${Buffer.from(body.map((byte, n) => byte ^ all[mask + (n % 4)]!)).toString()}\n`;
					at = mask + 4 + length;
				}
				return text;
			}),
		cut,
		/** Nobody gets through until it is opened again. */
		close: (is: boolean) => {
			closed = is;
			if (is) cut();
		},
		stop: () => {
			cut();
			server.close();
		},
	};
}

/** Attacks until it ends, or `turns` times. */
async function attack({ browser }: Hands, turns = 100): Promise<void> {
	for (let times = 0; times < turns; times++) {
		await browser.wait(
			`${q("[data-battle-move]:not([aria-disabled=true])")} !== null || ${q("[data-battle-end]")} !== null`,
		);
		if (await browser.evaluate(`${q("[data-battle-end]")} !== null`)) return;
		await browser.evaluate(`${q("[data-battle-move]:not([aria-disabled=true])")}?.click()`);
		await pause(50);
	}
}

it(
	"two Pis: off, nobody is called; on, they find each other, play, are cut off and go on",
	{
		skip: SKIP,
		timeout: 560_000,
	},
	async () => {
		await mkdir(SHOTS, { recursive: true });
		const fake = api();
		const theirs = await referee();
		const way = await road(theirs.port);
		const pis: Awaited<ReturnType<typeof openPage>>[] = [];
		const all: Hands[] = [];
		try {
			for (const viewport of [DESKTOP, PHONE])
				pis.push(
					await openPage(
						{
							...{ plugins: [BATTLE, LIMITS, LOOK], as: owner, viewport },
							colorScheme: viewport === DESKTOP ? "dark" : "light",
						},
						context,
					),
				);
			for (const [n, page] of pis.entries()) {
				const { server: t, as } = page;
				await (await t.client(as, context)).root(
					async (ctx) => (await ctx.get(LocaleChoice, {})).choose(n === 0 ? "es" : "en", ctx),
					context,
				);
				const pi = await piOf(t);
				await used(
					t,
					await session(t, pi, { kind: "person", person: as.person }, "Trabajo"),
					n === 0 ? 987_654_321 : 0,
				);
				await page.open(`/at/w/${pi}?app=${CodingApp}`);
				const hand = hands(page.browser);
				all.push(hand);
				await hand.open();
				await hand.has("[data-battle-team]");
			}
			const [one, two] = all as [Hands, Hands];
			const type = async (hand: Hands, field: string, text: string, save: string) => {
				await hand.has(`${field} input, input${field}`);
				await hand.browser.evaluate(`(() => {
				const input = ${q(`${field} input, input${field}`)};
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, ${JSON.stringify(text)});
				input.dispatchEvent(new Event("input", { bubbles: true }));
			})()`);
				if (save !== "") await hand.press(save);
			};

			// Without an address there is nothing to turn on.
			await one.gone("[data-battle-far]");
			await type(one, "[data-battle-referee]", "ftp://no", "[data-battle-referee-save]");
			await one.browser.wait(`document.body.innerText.includes("Esa no es la dirección de un árbitro")`);
			for (const hand of [one, two]) {
				await type(hand, "[data-battle-referee]", way.address, "[data-battle-referee-save]");
				await hand.has("[data-battle-far=no]");
			}
			// Known, and off: not one line, also while looking for a battle here.
			await one.press("[data-battle-seek]");
			await one.has("[data-battle-seeking]");
			await pause(1500);
			assert.equal(way.lines(), 0);
			await one.press("[data-battle-seeking] button");
			await one.browser.evaluate(`${q("[data-battle-far]")}.scrollIntoView({ block: "center" })`);
			await one.shot("lejos-apagado");

			await type(one, "[data-battle-far-name]", "Collie <b>veloz</b>", "");
			await one.press("[data-battle-far] [role=switch]");
			await one.has("[data-battle-far=on]");
			await type(two, "[data-battle-far-name]", "Sheep", "");
			await two.press("[data-battle-far] [role=switch]");
			await two.has("[data-battle-far=on]");
			assert.equal(way.open(), 2);

			// By the name they chose, cleaned; and with the same level.
			await one.press("[data-battle-seek]");
			await two.has("[data-battle-seeker]");
			assert.match(await two.text("[data-battle-seeker]"), /Collie b veloz b/);
			assert.match(await two.text("[data-battle-seeker]"), /same level/);
			await two.shot("lejos-lista");
			await two.press("[data-battle-seeker] button");
			await one.has("[data-battle-asked=Sheep]");
			await one.shot("lejos-desafio");
			await one.press("[data-battle-accept]");
			for (const hand of all) {
				await hand.has("[data-battle-fight=on]");
				await hand.has("[data-battle-theirs]");
				await hand.browser.wait(
					`[...document.querySelectorAll("[data-battle-stage] img[data-battle-art]")].filter((each) => each.naturalWidth > 0).length === 2`,
				);
				assert.ok(await hand.browser.evaluate(fits));
				// Told in each one's language, from what each Pi has.
				assert.match(await hand.text("[data-battle-box=rival]"), hand === one ? /Criatura \d+/ : /Creature \d+/);
				assert.match(await hand.text("[data-battle-box=rival]"), /30/);
			}
			await Promise.all([attack(one, 1), attack(two, 1)]);
			for (const hand of all) {
				await hand.browser.wait(`${q("[data-battle-fight]")}.dataset.battleTurn === "2"`);
				await hand.has("[data-battle-move]:not([aria-disabled=true])");
			}
			const health = ({ browser }: Hands, who: string) =>
				browser.evaluate<string>(`${q(`[data-battle-box=${who}] [data-battle-hp]`)}.dataset.battleHp`);
			assert.deepEqual(
				[await health(one, "you"), await health(one, "rival")],
				[await health(two, "rival"), await health(two, "you")],
			);
			await one.shot("lejos-batalla-a");
			await two.shot("lejos-batalla-b");

			// Cut: said, tried again, and it goes on where it was.
			way.close(true);
			await one.has("[data-battle-lost]");
			await one.shot("lejos-sin-linea");
			assert.equal(
				await one.browser.evaluate(`${q("[data-battle-move]:not([aria-disabled=true])")} === null`),
				true,
			);
			way.close(false);
			await one.gone("[data-battle-lost]");
			await two.gone("[data-battle-lost]");
			assert.equal(await two.browser.evaluate(`${q("[data-battle-end]")}`), null);
			await Promise.all([attack(one), attack(two)]);
			const ends = await Promise.all(
				all.map(({ browser }) => browser.evaluate<string>(`${q("[data-battle-end]")}.dataset.battleEnd`)),
			);
			assert.deepEqual([...ends].sort(), ["lost", "won"]);

			// Again; and one gives up.
			await one.press("[data-battle-again]");
			await two.has("[data-battle-wants]");
			await two.press("[data-battle-again]");
			await one.has("[data-battle-fight=on]");
			await two.has("[data-battle-fight=on]");
			// Of one in which nothing was played, nothing is told.
			await Promise.all([attack(one, 1), attack(two, 1)]);
			for (const hand of all) await hand.browser.wait(`${q("[data-battle-fight]")}.dataset.battleTurn === "2"`);
			await two.press("[data-battle-give-up]");
			await two.press("[data-battle-give-up-yes]");
			await one.has("[data-battle-end=won]");
			for (const hand of all) {
				await hand.press("[data-battle-back]");
				await hand.has("[data-battle-past] li:nth-child(2)");
			}
			assert.match(await one.text("[data-battle-past]"), /Sheep/);

			await one.press("[data-battle-seek]");
			await two.press("[data-battle-seek]");
			await one.has("[data-battle-fight=on]");
			await two.has("[data-battle-fight=on]");
			// What an ability is comes from this Pi, in its language, and not by the referee.
			await two.press("[data-battle-about=ability]");
			await two.browser.wait(`/gift \\d+/.test(${q("[data-battle-about-open]")}?.innerText)`);
			await two.shot("lejos-habilidad");

			// The Pi of one of them goes: the other is told, and in a minute they won.
			await two.browser.open("about:blank");
			await one.has("[data-battle-gone]");
			const lines = way.lines();
			await one.browser.wait(`${q("[data-battle-end=won]")} !== null`);
			assert.equal(way.lines(), lines, "a quiet line stays: the referee answers that it is there");
			await one.press("[data-battle-back]");

			// Off in the middle of another: out at once, and the rival is told.
			await two.browser.open(`${pis[1]!.origin}/at/w/${await piOf(pis[1]!.server)}?app=${CodingApp}`);
			await two.open();
			await two.has("[data-battle-far=on]");
			await one.press("[data-battle-seek]");
			await two.press("[data-battle-seek]");
			await one.has("[data-battle-fight=on]");
			await two.has("[data-battle-fight=on]");
			// Past the first turn, or they wouldn't meet again so soon.
			await Promise.all([attack(one, 1), attack(two, 1)]);
			for (const hand of all) await hand.browser.wait(`${q("[data-battle-fight]")}.dataset.battleTurn === "2"`);
			await one.shot("lejos-interruptor");
			await one.press("[data-battle-far-switch] [role=switch]");
			await one.has("[data-battle-far=no]");
			assert.equal(way.open(), 1);
			// Turning it off is giving up.
			await two.has("[data-battle-end=won]");

			// Nobody can have the creatures: there is no battle, and nobody lost.
			for (const hand of all) await hand.press("[data-battle-back]").catch(() => undefined);
			await one.press("[data-battle-far] [role=switch]");
			await one.has("[data-battle-far=on]");
			const lost = await one.text("[data-battle-past] p");
			fake.down(true);
			await one.press("[data-battle-seek]");
			await two.press("[data-battle-seek]");
			for (const hand of all) await hand.has("[data-battle-refused=unready]");
			assert.equal(await one.text("[data-battle-past] p"), lost);
			await one.shot("lejos-sin-criaturas");
			fake.down(false);

			// All that ever left both Pis.
			const said = way.said().join("\n");
			const names = pis.map(({ as }) => as.name);
			for (const secret of [
				...names,
				...pis.map(({ as }) => as.person),
				"987654321",
				"987",
				"Trabajo",
				"Criatura",
				"Golpe",
			])
				assert.ok(!said.includes(secret), `it said ${secret}`);
			assert.match(said, /"name":"Collie b veloz b"/);
			assert.equal(new Set(fake.asked).size * 2 >= fake.asked.length, true, "each Pi asks once for each");
			for (const { browser, server } of pis) assert.deepEqual([browser.errors, server.errors], [[], []]);
		} catch (error) {
			for (const [n, hand] of all.entries()) {
				await hand.shot(`fallo-lejos-${n}`).catch(() => undefined);
				console.log(hand.browser.errors, await hand.text("[data-battle-page]").catch(() => ""));
			}
			console.log(
				way.lines(),
				way.said().map((each) => each.slice(0, 1500)),
			);
			throw error;
		} finally {
			fake.stop();
			for (const page of pis) await page.close(context).catch(() => undefined);
			way.stop();
			await theirs.stop();
		}
	},
);

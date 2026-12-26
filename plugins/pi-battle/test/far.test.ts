// A referee is somebody else's: whatever it says, or doesn't, Pi goes on.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { afterEach, beforeEach, it } from "node:test";
import { Cancelled, Unreachable } from "../dex.ts";
import { dicer } from "../engine.ts";
import { Far, refereeAddress } from "../far.ts";
import { OWN_CHART, OWN_TYPES, ownTeam } from "../own.ts";
import { type FarEvent, type FarMatch, type FarState, MOST_TO_PI } from "../wire.ts";

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** A WebSocket server that says what it is told to, whatever it is (RFC 6455, a frame for each). */
async function liar() {
	const lines: Socket[] = [];
	const server = createServer((line) => {
		line.on("error", () => undefined);
		line.once("data", (data) => {
			const key = /sec-websocket-key: (.+)\r\n/i.exec(data.toString())?.[1];
			const accept = createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
			line.write(
				`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
			);
			lines.push(line);
		});
	}).listen(0, "127.0.0.1");
	await new Promise((done) => server.once("listening", done));
	const say = (what: string | Buffer, opcode = 1) => {
		const body = Buffer.from(what);
		const head = body.length < 126 ? Buffer.from([0x80 | opcode, body.length]) : Buffer.alloc(4);
		if (body.length >= 126) {
			head.writeUInt8(0x80 | opcode, 0);
			head.writeUInt8(126, 1);
			head.writeUInt16BE(body.length, 2);
		}
		lines.at(-1)?.write(Buffer.concat([head, body]));
	};
	return {
		address: `ws://127.0.0.1:${(server.address() as AddressInfo).port}`,
		lines,
		say,
		stop: () => {
			for (const line of lines) line.destroy();
			server.close();
		},
	};
}

let them: Awaited<ReturnType<typeof liar>>;
let far: Far;
let failed: unknown[];
let draws: (seed: number) => Promise<never>;
const uncaught: unknown[] = [];
const note = (error: unknown) => void uncaught.push(error);
beforeEach(async () => {
	process.on("unhandledRejection", note);
	process.on("uncaughtException", note);
	uncaught.length = 0;
	failed = [];
	draws = async () => {
		throw new Unreachable("no");
	};
	them = await liar();
	far = new Far({
		draw: (seed) => draws(seed),
		api: () => true,
		referee: () => them.address,
		save: () => undefined,
		paired: () => undefined,
		ended: () => undefined,
		changed: () => undefined,
		failed: (error) => void failed.push(error),
	});
});
afterEach(async () => {
	far.stop();
	them.stop();
	await pause(50);
	process.off("unhandledRejection", note);
	process.off("uncaughtException", note);
	assert.deepEqual(uncaught, []);
});
const NONCE = JSON.stringify({ t: "nonce", v: 1, nonce: "abc" });
const join = async (kept?: { id: string; secret: string }) => {
	far.here(new Map([["ana", { on: true, name: "Ana", ...(kept === undefined ? {} : { match: kept }) }]]));
	const before = them.lines.length;
	while (them.lines.length === before) await pause(5);
	them.say(NONCE);
	while (far.of("ana")!.line !== "on") await pause(5);
};
const state = (more: Partial<FarState> = {}): string =>
	JSON.stringify({
		...{ t: "state", now: Date.now(), seeking: 0, seekers: [], asked: [], asking: null, refused: "" },
		...{ prepare: null, match: null, ...more },
	});
const match = (more: Partial<FarMatch> = {}): FarMatch => {
	const side = (name: string) => ({ name, active: 0, hp: [10, 10], most: [10, 10] });
	return {
		...{ id: "m", seat: 0, set: "own", seeds: [1, 2], turn: 1, sides: [side("Ana"), side("Otro")], happened: [] },
		...{ at: 1, endsAt: 2, chose: false, goneAt: 0, end: null, again: { you: false, rival: false, there: true } },
		...more,
	};
};

it("whatever it says, and however it hangs up", async () => {
	const random = dicer(8);
	const any = [
		NONCE,
		"",
		"{",
		"null",
		'{"t":"state"}',
		state({ seekers: [{ key: "x", name: "y" }] }),
		"x".repeat(5000),
	];
	for (let times = 0; times < 12; times++) {
		await join();
		them.say(any[Math.floor(random() * any.length)]!, random() < 0.3 ? 2 : 1);
		await pause(10);
		if (random() < 0.5) them.lines.at(-1)!.destroy();
		else them.lines.at(-1)!.write(Buffer.from([0xff, 0xff, 0xff, 0xff]));
		await pause(10);
		far.of("ana")!.view();
		far.of("ana")!.stop();
		far.here(new Map());
	}
	await join();
	them.say(Buffer.alloc(MOST_TO_PI + 1, 97));
	while (far.of("ana")!.line === "on") await pause(5);
	assert.equal(far.of("ana")!.line, "down");
});

it("a battle whose creatures can't be had, or is told in absurd numbers, is shown or not, and nothing breaks", async () => {
	await join();
	const event = {
		kind: "attack",
		seat: 1,
		slot: 1,
		move: 3,
		hit: true,
		effect: 4,
		critical: true,
		hp: [0, 2000],
	} satisfies FarEvent;
	for (const each of [
		match({ set: "api" }),
		match({ happened: [event, { ...event, kind: "in" }, { ...event, kind: "faint" }, event] }),
		match({ turn: 900, end: { winner: 1, why: "left" } }),
	]) {
		them.say(state({ match: each }));
		while (JSON.stringify(far.of("ana")!.state?.match) !== JSON.stringify(each)) await pause(5);
		const view = far.of("ana")!.view();
		assert.equal(view.match === null, each.set === "api");
		await pause(20);
		far.of("ana")!.view();
	}
	assert.deepEqual(failed, []);
});

it("creatures that were being looked up when the page went are looked up again when it is back", async () => {
	let asked = 0;
	let isOff = true;
	draws = async (seed) => {
		asked++;
		if (isOff) throw new Cancelled("nobody wants it");
		return { creatures: ownTeam(seed), types: { ...OWN_TYPES }, chart: OWN_CHART } as never;
	};
	await join();
	them.say(state({ prepare: { id: "p", name: "Otro", seeds: [1, 2], sheet: true } }));
	while (asked < 2) await pause(5);
	far.here(new Map());
	isOff = false;
	const line = them.lines.at(-1)!;
	const said = new Promise<Buffer>((done) => line.once("data", done));
	far.here(new Map([["ana", undefined]]));
	assert.ok((await said).length > 100, "what they are, and not that they can't be had");
	assert.equal(asked, 4);
});

it("a key that was kept and can't be read loses that battle, and nothing else", async () => {
	await join({ id: "m", secret: "{" });
	assert.equal(far.of("ana")!.far.match, undefined);
	assert.equal(far.of("ana")!.line, "on");
});

it("a referee's address: with a lock, or on this machine", () => {
	assert.deepEqual(
		[
			"https://a.example/",
			" https://a.example/x ",
			"http://a.example",
			"http://localhost:8787",
			"ftp://a",
			"x",
			"",
		].map(refereeAddress),
		["wss://a.example", "wss://a.example", undefined, "ws://localhost:8787", undefined, undefined, undefined],
	);
	for (const bad of ["https://u:p@a.example", "https://a.example/?x=1"]) assert.equal(refereeAddress(bad), undefined);
});

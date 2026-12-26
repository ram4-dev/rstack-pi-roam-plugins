// The other end of a Pi's line: a WebSocket server (RFC 6455, a frame for each word) that says whatever a test wants,
// or lets the real referee speak.
import { createHash } from "node:crypto";
import { type AddressInfo, createServer, type Socket } from "node:net";
import { dicer } from "../engine.ts";
import { Referee } from "../referee/referee.ts";

export type End = {
	readonly said: string[];
	readonly at: number;
	isOpen: boolean;
	say(what: string | Buffer, opcode?: number): void;
	/** Without a word of goodbye. */
	drop(): void;
	/** Of what the Pi says from now on. */
	hear(on: (text: string) => void): void;
};
export async function otherEnd(greet: (end: End) => void = () => undefined) {
	const ends: End[] = [];
	const server = createServer((socket: Socket) => {
		let isUp = false;
		let rest = Buffer.alloc(0);
		let on: (text: string) => void = () => undefined;
		const end: End = {
			...{ said: [], at: Date.now(), isOpen: true },
			say: (what, opcode = 1) => {
				const body = Buffer.from(what);
				const head = Buffer.alloc(body.length < 126 ? 2 : body.length < 65_536 ? 4 : 10);
				head.writeUInt8(0x80 | opcode, 0);
				if (body.length < 126) head.writeUInt8(body.length, 1);
				else if (body.length < 65_536) {
					head.writeUInt8(126, 1);
					head.writeUInt16BE(body.length, 2);
				} else {
					head.writeUInt8(127, 1);
					head.writeBigUInt64BE(BigInt(body.length), 2);
				}
				if (!socket.destroyed) socket.write(Buffer.concat([head, body]));
			},
			drop: () => void socket.destroy(),
			hear: (listener) => {
				on = listener;
			},
		};
		socket.on("error", () => undefined);
		socket.on("close", () => {
			end.isOpen = false;
		});
		socket.on("data", (data) => {
			rest = Buffer.concat([rest, data]);
			if (!isUp) {
				const at = rest.indexOf("\r\n\r\n");
				if (at < 0) return;
				const key = /sec-websocket-key: (.+)\r\n/i.exec(rest.toString("latin1"))?.[1];
				const accept = createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
				socket.write(
					`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`,
				);
				rest = rest.subarray(at + 4);
				isUp = true;
				ends.push(end);
				greet(end);
			}
			while (rest.length >= 6) {
				const short = rest[1]! & 0x7f;
				const length = short === 126 ? rest.readUInt16BE(2) : short;
				const mask = short === 126 ? 4 : 2;
				if (rest.length < mask + 4 + length) return;
				const key = rest.subarray(mask, mask + 4);
				const text = Buffer.from(
					rest.subarray(mask + 4, mask + 4 + length).map((byte, n) => byte ^ key[n % 4]!),
				).toString();
				const opcode = rest[0]! & 0x0f;
				rest = rest.subarray(mask + 4 + length);
				if (opcode === 9) end.say("", 10);
				if (opcode !== 1) continue;
				end.said.push(text);
				on(text);
			}
		});
	}).listen(0, "127.0.0.1");
	await new Promise((done) => server.once("listening", done));
	return {
		address: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
		ends,
		stop: () => {
			for (const end of ends) end.drop();
			server.close();
		},
	};
}

/** The real one, on this machine. */
export async function realReferee() {
	const referee = new Referee(
		{
			...{ now: Date.now, random: dicer(Date.now()) },
			...{ put: () => undefined, drop: () => undefined, putDay: () => undefined, putAddress: () => undefined },
			limits: { battles: 1000, connections: 50, perAddress: 50, battlesPerAddress: 1000, perSecond: 100 },
		},
		{ battles: [], day: undefined, addresses: [] },
	);
	const line = await otherEnd((end) => {
		const spoken = referee.connect(
			{ send: (text) => end.say(text), close: () => end.drop() },
			"127.0.0.1",
			new URL(line.address).host,
		);
		end.hear((text) => spoken?.message(text));
		const watch = setInterval(() => {
			if (end.isOpen) return;
			clearInterval(watch);
			spoken?.closed();
		}, 5);
	});
	return {
		...line,
		stop: () => {
			line.stop();
			referee.close();
		},
	};
}

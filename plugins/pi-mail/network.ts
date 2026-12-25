// The one way out. The mail servers are fixed; a mail names its pictures, and none may lead Pi into the network it
// stands in. The name is resolved here, every address it has must be public, and the connection goes to the
// address that was checked, so a second answer from the DNS changes nothing. TLS is always verified, for the name.

import { lookup } from "node:dns/promises";
import { request } from "node:https";
import { BlockList, isIP } from "node:net";
import { MailError } from "./trouble.ts";

/** What tests put in place of the world: only code already inside the server's process can. */
export type World = {
	/** Where a name leads, by `name:port`; it skips the public check. */
	readonly route?: Readonly<Record<string, { readonly address: string; readonly port: number }>>;
	/** The authority of the tests' own certificates. */
	readonly ca?: string;
	/** Hears what went wrong, whole: outside tests only the word for it is kept. */
	readonly heard?: (error: unknown) => void;
	/** Other times than a person's for what is sent (`letters.ts`), and who hears each step of it. */
	readonly pace?: Readonly<Record<string, number | readonly number[]>>;
	readonly step?: (step: string) => void;
};
const TEST = Symbol.for("ram4.mail.test-world");
export const world = (): World => ((globalThis as Record<symbol, unknown>)[TEST] as World | undefined) ?? {};
export const setWorld = (to: World | undefined): void => {
	(globalThis as Record<symbol, unknown>)[TEST] = to;
};

const PRIVATE = new BlockList();
for (const [net, bits] of [
	["0.0.0.0", 8],
	["10.0.0.0", 8],
	["100.64.0.0", 10],
	["127.0.0.0", 8],
	["169.254.0.0", 16],
	["172.16.0.0", 12],
	["192.0.0.0", 24],
	["192.0.2.0", 24],
	["192.88.99.0", 24],
	["192.168.0.0", 16],
	["198.18.0.0", 15],
	["198.51.100.0", 24],
	["203.0.113.0", 24],
	["224.0.0.0", 3],
] as const)
	PRIVATE.addSubnet(net, bits, "ipv4");
/** Of IPv6 only global unicast is public, and not what carries an IPv4 inside or is for documents. */
const GLOBAL = new BlockList();
GLOBAL.addSubnet("2000::", 3, "ipv6");
const NOT_GLOBAL = new BlockList();
for (const [net, bits] of [
	["2001::", 23],
	["2001:db8::", 32],
	["2002::", 16],
	["3fff::", 20],
] as const)
	NOT_GLOBAL.addSubnet(net, bits, "ipv6");

export function isPublic(address: string): boolean {
	const family = isIP(address);
	if (family === 4) return !PRIVATE.check(address, "ipv4");
	return family === 6 && GLOBAL.check(address, "ipv6") && !NOT_GLOBAL.check(address, "ipv6");
}

const NAME = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/;
/** A name of the public DNS: no address, no `localhost`, no port or path. */
export const isHostName = (name: string): boolean =>
	NAME.test(name) && !/\.(local|localhost|internal|lan|home|arpa|onion)$/.test(name);

/** The checked address `host` leads to. */
export async function placeOf(
	host: string,
	port: number,
): Promise<{ readonly address: string; readonly port: number }> {
	const test = world().route;
	if (test !== undefined) {
		const found = test[`${host}:${port}`];
		if (found === undefined) throw new MailError("host");
		return found;
	}
	if (!isHostName(host)) throw new MailError("host");
	const all = await lookup(host, { all: true }).catch((error: { code?: string }) => {
		throw new MailError(error.code === "ENOTFOUND" || error.code === "ENODATA" ? "host" : "network");
	});
	if (all.length === 0) throw new MailError("host");
	if (!all.every(({ address }) => isPublic(address))) throw new MailError("notPublic");
	return { address: (all.find(({ family }) => family === 4) ?? all[0]!).address, port };
}

type Asked = {
	readonly url: URL;
	readonly method?: "GET" | "POST";
	readonly body?: string;
	readonly headers?: Readonly<Record<string, string>>;
	readonly max: number;
	readonly timeout: number;
};
export type Answered = {
	readonly status: number;
	readonly type: string;
	readonly location: string | undefined;
	readonly body: Buffer;
};
/** One HTTPS request, to the address checked for its name; redirects are the caller's. */
export async function ask({ url, method = "GET", body, headers = {}, max, timeout }: Asked): Promise<Answered> {
	if (url.protocol !== "https:" || url.username !== "" || url.password !== "") throw new MailError("host");
	const { address, port } = await placeOf(url.hostname, url.port === "" ? 443 : Number(url.port));
	const { ca } = world();
	return new Promise((resolve, reject) => {
		const sent = request(
			{
				...{ host: address, port, servername: url.hostname, path: `${url.pathname}${url.search}`, method },
				...{ headers: { ...headers, host: url.host }, agent: false, signal: AbortSignal.timeout(timeout) },
				...(ca === undefined ? {} : { ca }),
			},
			(answer) => {
				const parts: Buffer[] = [];
				let size = 0;
				answer.on("data", (part: Buffer) => {
					size += part.length;
					if (size > max) answer.destroy(new MailError("server"));
					else parts.push(part);
				});
				answer.on("error", reject);
				answer.on("end", () =>
					resolve({
						status: answer.statusCode ?? 0,
						type: (answer.headers["content-type"] ?? "").split(";")[0]!.trim().toLowerCase(),
						location: answer.headers.location,
						body: Buffer.concat(parts),
					}),
				);
			},
		);
		sent.on("error", reject);
		sent.end(body);
	});
}

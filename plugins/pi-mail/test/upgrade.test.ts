// 0.1.1 with an account of each kind, updated in place as `pi-roam apply` does. Needs this repository's history.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { testServer } from "@earendil-works/pi-roam/v1/testing";
import { mail } from "./imap-server.ts";
import { fromOld, OLD as LAST, oldPlugin } from "./old.ts";
import { APP_PASSWORD, CLIENT, GOOGLE_PASSWORD, inside, outside, ROOT } from "./world.ts";

const OLD = "5f2b268";
type Said = { readonly kind: string; readonly url: string; readonly attempt: string };
type Old = Record<"icloud" | "google" | "googleBack", (args: object, ctx: object) => Promise<Said>>;

it("keeps the accounts of 0.1.1, by password and by Google, without asking again", { timeout: 120_000 }, async () => {
	const work = mkdtempSync(join(tmpdir(), "mail-upgrade-"));
	const folder = join(work, "pi-mail");
	mkdirSync(folder);
	execSync(`git -C "${ROOT}" archive ${OLD} | tar x -C "${folder}"`);
	const out = await outside();
	let server = await testServer({ plugins: [folder] }, context);
	try {
		out.icloud.arrive(mail("Ana <ana@x.example>", "Uno"));
		out.gmail.arrive(mail("Ana <ana@x.example>", "Dos"));
		let w = await inside(server);
		// Its own contract: what a page of then called.
		execSync(`ln -s "${join(ROOT, "node_modules")}" "${join(work, "node_modules")}"`);
		const { DeskKind } = await import(pathToFileURL(join(folder, "contract.ts")).href);
		await (await server.client(w.owner, context)).root(async (ctx) => {
			const held = await ctx.get(DeskKind.contract, { workspace: w.pi, thing: w.desk } as never);
			const connect = withTicks(held as never, "connect" as never) as never as Old;
			const own = { others: [], from: w.pi };
			const icloud = { ...own, name: "iCloud", address: "nadie.de.prueba@icloud.com", password: APP_PASSWORD };
			assert.equal((await connect.icloud(icloud, ctx)).kind, "done");
			const { url, attempt } = await connect.google(
				{
					...own,
					name: "Personal",
					address: "nadie.de.prueba@gmail.com",
					clientId: CLIENT.id,
					clientSecret: CLIENT.secret,
				},
				ctx,
			);
			assert.equal((await connect.googleBack({ attempt, address: out.allow(url) }, ctx)).kind, "done");
		}, context);
		const { sessions } = out.icloud.state;
		execSync(
			`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
		);
		await until(server.plugins, ({ dirty }) => dirty.length > 0, context);
		await server.apply(context);
		for (let tries = 0; tries < 200 && out.icloud.state.sessions === sessions; tries += 1)
			await new Promise((resolve) => setTimeout(resolve, 50));
		const both = () =>
			w.mine((all) => all.length === 2 && all.every(({ state, unread }) => state === "on" && unread === 1), "both");
		const { accounts } = await both();
		assert.deepEqual(
			accounts.map(({ kind }) => kind),
			["icloud", "gmail"],
		);
		server = await server.restart(context);
		w = await inside(server);
		await both();
		assert.deepEqual(out.google.revoked, []);
	} finally {
		await server.close(context);
		await out.close();
		rmSync(work, { recursive: true, force: true });
	}
});

it("from 0.4.1 and back, signs in by itself and brings no mail twice", { timeout: 120_000 }, async () => {
	const { work, folder } = oldPlugin();
	const { DeskKind: OldKind } = await fromOld<typeof import("../contract.ts")>(folder, "contract.ts");
	const out = await outside();
	let server = await testServer({ plugins: [folder] }, context);
	try {
		const to = { To: "nadie.de.prueba@icloud.com" };
		out.icloud.arrive(mail("Ana <ana@x.example>", "Pregunta", "¿Sí?", to));
		out.icloud.arrive(mail("Ana <ana@x.example>", "Leído antes", "x", to), "INBOX", ["\\Seen"]);
		out.gmail.arrive(mail("Tienda <t@x.example>", "Oferta", "x", { "List-Unsubscribe": "<https://x.example>" }));
		/** As a page of 0.4.1, also once the server is another. */
		let w = await inside(server, OldKind);
		for (const [kind, name, address, password] of [
			["icloud", "iCloud", "nadie.de.prueba@icloud.com", APP_PASSWORD],
			["gmail", "Gmail", "nadie.de.prueba@gmail.com", GOOGLE_PASSWORD],
		] as const)
			await w.connect((connect, ctx) =>
				connect.password({ kind, name, address, password, others: [], from: w.pi }, ctx),
			);
		const both = () =>
			w.mine(
				(all) =>
					all.length === 2 &&
					all.every(({ state, unread, filling }) => state === "on" && unread === 1 && !filling),
				"both",
			);
		await both();
		const logs = [out.icloud.log, out.gmail.log];
		const put = async (how: string) => {
			// Every folder is there: what is cut off halfway is asked for again, and rightly.
			for (let last = -1, now = 0; last !== now; ) {
				last = now;
				await new Promise((resolve) => setTimeout(resolve, 1_000));
				now = logs.reduce((sum, log) => sum + log.length, 0);
			}
			const sessions = out.icloud.state.sessions + out.gmail.state.sessions;
			const from = logs.map((log) => log.length);
			execSync(how);
			await until(server.plugins, ({ dirty }) => dirty.length > 0, context);
			await server.apply(context);
			for (
				let tries = 0;
				tries < 400 && out.icloud.state.sessions + out.gmail.state.sessions < sessions + 2;
				tries += 1
			)
				await new Promise((resolve) => setTimeout(resolve, 25));
			await both();
			const list = await w.read((read, ctx) =>
				read.list({ account: "", place: "inbox", got: "", words: "", limit: 50 }, ctx),
			);
			assert.equal(list.rows.length, 3);
			assert.deepEqual(
				logs.flatMap((log, at) => log.slice(from[at]).filter((each) => /BODYSTRUCTURE/.test(each))),
				[],
				"no mail is brought again",
			);
		};
		await put(
			`git -C "${ROOT}" ls-files -co --exclude-standard -z | tar c -C "${ROOT}" --null -T - | tar x -C "${folder}"`,
		);
		const now = await inside(server);
		const waiting = async (count: number) => {
			for (let tries = 0; tries < 200; tries += 1) {
				const { rows } = await now.read((read, ctx) =>
					read.rows({ account: "", view: "waits", words: "", people: [], limit: 50 }, ctx),
				);
				if (rows.length === count) return rows.map(({ subject }) => subject);
				await new Promise((resolve) => setTimeout(resolve, 25));
			}
			return assert.fail("never");
		};
		assert.deepEqual(await waiting(1), ["Pregunta"]);
		await put(`git -C "${ROOT}" archive ${LAST} | tar x -C "${folder}"`);
		server = await server.restart(context);
		w = await inside(server, OldKind);
		await both();
	} finally {
		await server.close(context);
		await out.close();
		rmSync(work, { recursive: true, force: true });
	}
});

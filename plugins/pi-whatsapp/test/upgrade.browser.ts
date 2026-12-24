// 0.1.2 updated in place, as `pi-roam apply` does, with its page and a session open; and back. Nobody links again.
import assert from "node:assert/strict";
import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT as context, until, withTicks } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
} from "@earendil-works/pi-roam/v1/testing";
import { naming, newFiles, OLD, oldPlugin } from "./old.ts";
import { ANA, BRUNO, HISTORY, inside, message, outside, ROOT } from "./world.ts";

type OldReader = {
	list: (args: object, ctx: object) => Promise<{ chats: { name: string }[] }>;
	seen: (args: object, ctx: object) => Promise<null>;
	mine: { value: { line: { state: string; unread: number } } };
};

it("updates with a page and a session open, and goes back", { skip: BROWSER_SKIP }, async () => {
	await mkdir(SHOTS, { recursive: true });
	const { work, folder } = oldPlugin();
	const out = outside();
	const page = await openPage({ plugins: [folder, TEST_MODEL_PROVIDER], as: owner, viewport: DESKTOP }, context);
	const { browser, server } = page;
	const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
	const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
	const press = (selector: string) => browser.evaluate(`${q(selector)}.click()`);
	try {
		const { DeskKind: OldKind } = await import(pathToFileURL(join(folder, "contract.ts")).href);
		const w = await inside(server, OldKind);
		/** As a page that hasn't been loaded again: with the contract of 0.1.2. */
		const asOld = async <T>(fn: (read: OldReader, ctx: object) => Promise<T>): Promise<T> =>
			(await server.client(w.owner, context)).root(async (ctx) => {
				const held = await ctx.get(OldKind.contract, { workspace: w.pi, thing: w.desk } as never);
				return fn(withTicks(held as never, "read" as never) as never, ctx);
			}, context);
		await w.connect((connect, ctx) => connect.link({}, ctx));
		await w.mine((line) => line.qr !== undefined, "the QR");
		await out.scan();
		await out.emit("messaging-history.set", HISTORY());
		await out.arrive(naming("@Nadie ¿venís?", BRUNO, { id: "N1" }));

		// A session at work, and the section with a draft half written.
		const provider = await testModelProvider(
			server,
			{ workspace: w.pi, by: w.owner, script: ["uno", "dos"] },
			context,
		);
		const session = await w.asServer(async (ctx) => {
			const { SessionWorkspace } = await import("@earendil-works/pi-roam/v1/sessions");
			const input = { model: { provider, model: ids.model("faux-1"), thinking: "off" } };
			const by = { kind: "person", person: w.owner.person } as const;
			const made = { workspace: w.pi, name: "Trabajo", input, by } as never;
			return (await makeWorkspace(await ctx.get(Things, {}), SessionWorkspace, made, ctx)).workspace;
		});
		const FIELD = "[data-composer-field] [contenteditable]";
		const ask = async (words: string, answer: string) => {
			await page.open(`/at/w/${session}?app=${CodingApp}`);
			await has(FIELD);
			await browser.click(FIELD);
			await browser.call("Input.insertText", { text: words });
			const key = { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 };
			await browser.call("Input.dispatchKeyEvent", { ...key, type: "keyDown", text: "\r" });
			await browser.call("Input.dispatchKeyEvent", { ...key, type: "keyUp" });
			await browser.wait(`document.body.innerText.includes(${JSON.stringify(answer)})`);
		};
		await ask("primero", "uno");
		await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
		await has("[data-wa-unread]");
		await has("[data-wa-open]");
		await press("[data-wa-open]");
		await has("[data-wa-row='Ana Ríos']");
		await browser.evaluate("window.sinRecargar = true");

		const apply = async () => {
			const { sockets } = out.state;
			await until(server.plugins, ({ dirty }) => dirty.length > 0, context);
			await server.apply(context);
			for (let tries = 0; tries < 200 && out.state.sockets === sockets; tries += 1)
				await new Promise((resolve) => setTimeout(resolve, 50));
			await w.mine((line) => line.state === "on", "on, by itself");
		};
		newFiles(folder);
		await apply();
		// The page of before, or what Pi puts in its place without loading it again: either way it goes on.
		await has("[data-wa-row='Ana Ríos']");
		await out.arrive(message(ANA, "Después de actualizar", { id: "D1" }));
		await browser.wait(`document.body.innerText.includes("Después de actualizar")`);
		assert.equal(await browser.evaluate("window.sinRecargar"), true);
		await browser.screenshot(join(SHOTS, "actualizado-sin-recargar.png"));
		await asOld(async (read, ctx) => {
			const { chats } = await read.list({ view: "all", words: "", limit: 50 }, ctx);
			assert.deepEqual(chats.map(({ name }) => name).sort(), ["Ana Ríos", "Asado del sábado"]);
			assert.equal(read.mine.value.line.state, "on");
			await read.seen({ chat: ANA }, ctx);
		});
		await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
		await browser.wait(`${q("[data-wa-waits]")}?.dataset.waWaits === "2"`);
		await ask("segundo", "dos");

		// Back to 0.1.2.
		execSync(`git -C "${ROOT}" archive ${OLD} | tar x -C "${folder}"`);
		await apply();
		await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
		await has("[data-wa-open]");
		await press("[data-wa-open]");
		await has("[data-wa-row='Ana Ríos']");
		const { chats } = await asOld((read, ctx) => read.list({ view: "all", words: "", limit: 50 }, ctx));
		assert.equal(chats.length, 2);
		assert.equal(out.state.loggedOut, 0);
		assert.deepEqual(browser.errors, []);
	} catch (error) {
		await browser.screenshot(join(SHOTS, "actualizar-fallo.png")).catch(() => undefined);
		console.log(browser.errors, out.heard.slice(-3).join("\n"));
		throw error;
	} finally {
		await page.close(context);
		out.end();
		rmSync(work, { recursive: true, force: true });
	}
});

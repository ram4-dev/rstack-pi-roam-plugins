// What sends a mail stays under the finger while something is told at the foot; and what a tab has not kept yet goes
// with the sign-in. As `mail.browser.ts`.
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE, SIGN_OUT_PATH } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner, PHONE } from "@earendil-works/pi-roam/v1/testing";
import { setWorld, world } from "../network.ts";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, inside, outside, ROOT } from "./world.ts";

const INBOX = fileURLToPath(new URL("../../pi-inbox/", import.meta.url));
const ADDRESS = "nadie.de.prueba@icloud.com";
for (const [size, where] of [
	["escritorio", "mail"],
	["telefono", "mail"],
	["telefono", "inbox"],
	["escritorio", "inbox"],
] as const)
	it(
		`keeps «Send» where it is, and nothing after signing out (${size}, ${where})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const out = await outside();
			setWorld({ ...world(), pace: { ...world().pace, undo: 1_500 } });
			out.icloud.arrive(
				mail("Ana <ana@cliente.example>", "Contrato", `${"Un párrafo.\n\n".repeat(12)}Ana`, { To: ADDRESS }),
			);
			const page = await openPage(
				{
					plugins: [ROOT, ...(where === "inbox" ? [INBOX] : [])],
					...{ as: owner, viewport: size === "telefono" ? PHONE : DESKTOP },
				},
				context,
			);
			const { browser, server } = page;
			try {
				const w = await inside(server);
				await w.connect((connect, ctx) =>
					connect.password(
						{ kind: "icloud", name: "iCloud", address: ADDRESS, others: [], password: APP_PASSWORD, from: w.pi },
						ctx,
					),
				);
				await w.mine((all) => all[0]?.unread === 1 && !all[0].filling, "the mail");
				const q = (selector: string) => `document.querySelector(${JSON.stringify(selector)})`;
				const has = (selector: string) => browser.wait(`${q(selector)} !== null`);
				await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
				const entry = where === "mail" ? "[data-mail-open]" : "[data-inbox-open]";
				await has(entry);
				await browser.evaluate(`${q(entry)}.click()`);
				const row = `[...document.querySelectorAll("[data-mail-row], [data-inbox-row]")].find((each) => each.innerText.includes("Contrato"))`;
				await browser.wait(`${row} !== undefined`);
				await browser.evaluate(`${row}.click()`);
				await has("[data-mail-answer=answer]");
				await browser.click("[data-mail-answer=answer]");
				await has("[data-mail-writing]");
				await browser.click("[data-mail-writing]");
				await browser.call("Input.insertText", { text: "Una respuesta. " });
				await browser.wait(`${q("[data-mail-saving]")}.dataset.mailSaving === "saved"`);

				// At the foot of it all, in the middle, and with it out of reach below: another one goes meanwhile.
				for (const [round, at] of (["end", "center", "start"] as const).entries()) {
					await browser.evaluate(
						`${q(at === "start" ? "[data-mail-composer]" : "[data-mail-send]")}.scrollIntoView({ block: ${JSON.stringify(at)} })`,
					);
					await new Promise((resolve) => setTimeout(resolve, 300));
					await browser.evaluate(`(() => {
					const button = ${q("[data-mail-send]")};
					const { x, y, width, height } = button.getBoundingClientRect();
					const spot = [x + width / 2, y + height / 2];
					window.moved = [];
					window.told = [];
					window.watching = true;
					const look = () => {
						const now = button.getBoundingClientRect();
						const hit = document.elementFromPoint(...spot);
						if (Math.abs(now.y - y) > 0.5 || !button.contains(hit)) window.moved.push([now.y - y, hit?.outerHTML.slice(0, 80)]);
						const note = ${q("[data-mail-out]")}?.dataset.mailOut ?? "";
						if (window.told.at(-1) !== note) window.told.push(note);
						if (window.watching) requestAnimationFrame(look);
					};
					look();
				})()`);
					await w.write(async (write, ctx) => {
						const letter = await write.begin({ account: "", how: "new", lang: "es", zone: "UTC" }, ctx);
						assert.ok(!("kind" in letter));
						const { id, rev, account, from, cc, bcc } = letter;
						const to = [{ name: "", address: `una.persona.de.nombre.muy.largo${round}@otra.example` }];
						const seen = { id, account, from: from.address, to, cc, bcc, subject: "Otro" };
						const kept = await write.keep({ ...seen, rev, body: "x", quoted: false }, ctx);
						assert.ok(kept.kind === "kept");
						const said = await write.send({ ...seen, rev: kept.rev, files: [], again: false, sure: true }, ctx);
						assert.equal(said.kind, "queued");
					});
					await browser.wait(
						`window.told.includes("queued") && window.told.includes("sent") && window.told.at(-1) === ""`,
					);
					await browser.evaluate("window.watching = false");
					assert.deepEqual(await browser.evaluate("window.moved.slice(0, 3)"), [], at);
				}

				// Written in from elsewhere: what is here is only this tab's, until the person says.
				const [line] = await w.letters((all) => all.some(({ state }) => state === "draft"), "the draft");
				const draft =
					line!.state === "draft"
						? line!
						: (await w.letters(() => true, "all")).find(({ state }) => state === "draft")!;
				await browser.call("Input.insertText", { text: "SECRETO " });
				await w.write(async (write, ctx) => {
					const letter = await write.letter({ id: draft.id }, ctx);
					assert.ok(!("kind" in letter));
					const { id, rev, account, from, to, cc, bcc, subject } = letter;
					await write.keep(
						{ id, rev, account, from: from.address, to, cc, bcc, subject, body: "y", quoted: false },
						ctx,
					);
				});
				await browser.call("Input.insertText", { text: "MÁS " });
				await has("[data-mail-clash]");
				const stashed = `Object.entries(sessionStorage).filter(([, value]) => value.includes("SECRETO")).map(([key]) => key)`;
				const [key] = (await browser.evaluate(stashed)) as string[];
				assert.match(key ?? "", new RegExp(`^ram4\\.mail\\.letter\\.[^.]+\\.${draft.id}$`), "apart, by sign-in");
				// As Pi's own page signs out.
				await browser.evaluate(`(async () => {
				const token = localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)});
				await fetch(${JSON.stringify(SIGN_OUT_PATH)}, { method: "POST", headers: { Authorization: "Bearer " + token } });
				localStorage.removeItem(${JSON.stringify(SIGN_IN_STORAGE)});
				location.reload();
			})()`);
				await browser.wait(
					`document.readyState === "complete" && ${q("[data-mail-composer]")} === null && localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)}) === null`,
				);
				await browser.wait(`Object.keys(sessionStorage).every((key) => !key.startsWith("ram4.mail"))`);
			} finally {
				await page.close(context);
				await out.close();
			}
		},
	);

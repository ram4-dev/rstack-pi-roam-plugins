// «Reply», pressed as soon as it shows, opens the editor every time: neither what opening a mail does nor its words
// coming in swallow it. As `mail.browser.ts`.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { BROWSER_SKIP, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { mail } from "./imap-server.ts";
import { APP_PASSWORD, inside, outside, ROOT } from "./world.ts";

const TIMES = 24;
const ADDRESS = "nadie.de.prueba@icloud.com";
const PICTURE = '<img src="https://tienda.example/a.png" style="width:120px">';
/** Each is of its own height, and comes to it in its own way. */
const KINDS = {
	/** Shorter than the room kept for it. */
	Corto: "Dale.",
	Largo: `<p>${"Muchas palabras. ".repeat(40)}</p>`,
	/** Wider than there is room for: drawn smaller once it is known. */
	Ancho: `<table width="1400"><tr><td>${"Una columna. ".repeat(60)}</td><td>${"Otra. ".repeat(60)}</td></tr></table>`,
	/** Its pictures come after its words. */
	Fotos: `<p>Mirá:</p>${PICTURE}<p>Y otra:</p>${PICTURE.replace("a.png", "b.png")}<p>Chau.</p>`,
} as const;
const NAMES = Object.keys(KINDS) as (keyof typeof KINDS)[];

/** `slow`: how many times slower the page's processor is; `late`: what its pictures take. */
for (const [slow, late] of [
	[1, 0],
	[1, 5_000],
	[4, 300],
	[6, 300],
] as const)
	it(
		`opens the editor at each press, ${slow} times slower and with pictures ${late} ms late`,
		{ skip: BROWSER_SKIP },
		async () => {
			const out = await outside();
			out.pictures.late = late;
			for (let n = 0; n < TIMES; n += 1) {
				const name = NAMES[n % NAMES.length]!;
				const type: Record<string, string> = name === "Corto" ? {} : { "Content-Type": "text/html; charset=utf-8" };
				out.icloud.arrive(mail("Ana <ana@x.example>", `${name} ${n}.`, KINDS[name], { To: ADDRESS, ...type }));
			}
			const page = await openPage({ plugins: [ROOT], as: owner, viewport: DESKTOP }, context);
			const { browser, server } = page;
			try {
				const w = await inside(server);
				await w.connect((connect, ctx) =>
					connect.password(
						{ kind: "icloud", name: "iCloud", address: ADDRESS, others: [], password: APP_PASSWORD, from: w.pi },
						ctx,
					),
				);
				await w.mine((all) => all[0]?.unread === TIMES && !all[0].filling, "the mail");
				await page.open(`/at/w/${w.pi}?app=${CodingApp}`);
				await browser.wait(`document.querySelector("[data-mail-open]") !== null`);
				await browser.evaluate(`document.querySelector("[data-mail-open]").click()`);
				await browser.wait(`document.querySelectorAll("[data-mail-row]").length === ${TIMES}`);
				await browser.call("Emulation.setCPUThrottlingRate", { rate: slow });
				const missed: string[] = [];
				for (let n = 0; n < TIMES; n += 1) {
					const subject = `${NAMES[n % NAMES.length]} ${n}.`;
					await browser.wait(`document.querySelector('[data-mail-row="${subject}"]')?.checkVisibility() === true`);
					// Where it is in the first frame that shows it, and whether it is ever anywhere else.
					await browser.evaluate(`(() => {
					window.spots = [];
					const look = () => {
						const thread = document.querySelector('[data-mail-thread="${subject}"]');
						const button = thread?.querySelector("[data-mail-answer=answer]");
						const written = thread?.querySelector("[data-mail-composer]") != null;
						if (!written && button?.checkVisibility({ visibilityProperty: true })) {
							const { x, y, width, height } = button.getBoundingClientRect();
							const last = window.spots.at(-1);
							if (last?.y !== y + height / 2) window.spots.push({ x: x + width / 2, y: y + height / 2 });
						}
						if (!written) requestAnimationFrame(look);
					};
					document.querySelector('[data-mail-row="${subject}"]').click();
					look();
				})()`);
					await browser.wait("window.spots.length > 0");
					const [spot] = (await browser.evaluate("window.spots")) as { x: number; y: number }[];
					await new Promise((resolve) => setTimeout(resolve, (n % 5) * 20));
					for (const type of ["mousePressed", "mouseReleased"])
						await browser.call("Input.dispatchMouseEvent", { type, ...spot!, button: "left", clickCount: 1 });
					let opened = false;
					for (let tries = 0; tries < 60 && !opened; tries += 1) {
						await new Promise((resolve) => setTimeout(resolve, 50));
						opened = (await browser.evaluate(
							`document.querySelector('[data-mail-thread="${subject}"] [data-mail-composer]') !== null`,
						)) as boolean;
					}
					const spots = (await browser.evaluate("window.spots")) as { y: number }[];
					// Its pictures came in by themselves before it was shown, or wait to be asked for.
					const waits = await browser.evaluate(
						`document.querySelector('[data-mail-thread="${subject}"] [data-mail-blocked]') !== null`,
					);
					if (waits !== (subject.startsWith("Fotos") && late > 3_000)) missed.push(`${subject} pictures`);
					if (!opened || spots.length > 1) missed.push(`${subject} ${opened} ${spots.map(({ y }) => y)}`);
					if (waits && n < NAMES.length) {
						// Too late to come in by themselves: they come when they are asked for.
						const images = `[data-mail-thread="${subject}"] [data-mail-images]`;
						await browser.wait(`document.querySelector('${images}') !== null`);
						await browser.click(images);
						await browser.wait(
							`document.querySelector('[data-mail-thread="${subject}"] [data-mail-blocked]') === null`,
						);
					}
					await browser.click("[data-mail-board] [data-pane-tab] [role=tab]");
				}
				assert.deepEqual(missed, []);
			} finally {
				await page.close(context);
				await out.close();
			}
		},
	);

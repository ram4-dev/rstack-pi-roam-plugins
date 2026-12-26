// What looking costs: the server's CPU and memory, and each tab's messages and work, folded and open, with 1 and 3
// tabs over 5 machines. Not a test: `node --expose-gc --import … test/cost.measure.ts`.
import { BACKGROUND_CONTEXT as context, SIGN_IN_STORAGE } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { Browser, DESKTOP, openPage, owner } from "@earendil-works/pi-roam/v1/testing";
import { MACHINES, machine, piOf, ROOT } from "./world.ts";

const SECONDS = 30;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));
/** Counts what each page receives. */
const COUNT = `(() => {
	window.got = { messages: 0, bytes: 0 };
	const Real = window.WebSocket;
	window.WebSocket = class extends Real {
		constructor(...args) {
			super(...args);
			this.addEventListener("message", ({ data }) => {
				window.got.messages++;
				window.got.bytes += data.byteLength ?? data.size ?? data.length;
			});
		}
	};
})()`;
const FOLD = `document.querySelector("[data-machine-usage] [aria-expanded]").click()`;
const isOpen = `document.querySelector("[data-machine-usage]")?.dataset.machineUsage === "open"`;

const page = await openPage({ plugins: [ROOT, MACHINES], as: owner, viewport: DESKTOP }, context);
try {
	const pi = await piOf(page.server);
	for (const name of ["a", "b", "c", "d"]) await machine(page.server, page.as, pi, name, "real");
	const url = `${page.origin}/?app=${CodingApp}`;
	const token = await page.browser.evaluate<string>(`localStorage.getItem(${JSON.stringify(SIGN_IN_STORAGE)})`);
	const tabs: Browser[] = [];
	const addTab = async (browser: Browser) => {
		await browser.call("Page.addScriptToEvaluateOnNewDocument", { source: COUNT });
		await browser.call("Performance.enable");
		await browser.open(url);
		await browser.wait(isOpen);
		await browser.evaluate(FOLD);
		tabs.push(browser);
	};
	await addTab(page.browser);
	const work = async (tab: Browser) => {
		const { metrics } = (await tab.call("Performance.getMetrics")) as { metrics: { name: string; value: number }[] };
		return metrics.find(({ name }) => name === "TaskDuration")!.value * 1000;
	};
	const measure = async (what: string) => {
		await pause(12_000);
		const got = () =>
			Promise.all(tabs.map((tab) => tab.evaluate<{ messages: number; bytes: number }>("({ ...window.got })")));
		const [from, works] = [await got(), await Promise.all(tabs.map(work))];
		const cpu = process.cpuUsage();
		await pause(SECONDS * 1000);
		const { user, system } = process.cpuUsage(cpu);
		const [to, after] = [await got(), await Promise.all(tabs.map(work))];
		globalThis.gc?.();
		const each = (of: (at: number) => number) => (of(0) / SECONDS).toFixed(2);
		console.log(
			`${what}: server ${((user + system) / 1000 / SECONDS).toFixed(1)} ms of CPU a second, heap ` +
				`${(process.memoryUsage().heapUsed / 1024 ** 2).toFixed(1)} MB; a tab: ` +
				`${each((at) => to[at]!.messages - from[at]!.messages)} messages, ` +
				`${each((at) => to[at]!.bytes - from[at]!.bytes)} bytes and ${each((at) => after[at]! - works[at]!)} ms of work a second`,
		);
	};
	const toggle = () => Promise.all(tabs.map((tab) => tab.evaluate(FOLD)));
	await measure("folded, 1 tab");
	await toggle();
	await measure("open, 1 tab");
	await toggle();
	for (let more = 0; more < 2; more++) {
		const browser = await Browser.start();
		await browser.size(DESKTOP);
		await browser.open(`${page.origin}/_pi-roam/signed-in`);
		await browser.evaluate(`localStorage.setItem(${JSON.stringify(SIGN_IN_STORAGE)}, ${JSON.stringify(token)})`);
		await addTab(browser);
	}
	await measure("folded, 3 tabs");
	await toggle();
	await measure("open, 3 tabs");
	for (const tab of tabs.slice(1)) await tab.close();
} finally {
	await page.close(context);
}
process.exit(0);

// The map of a captain's issues in a real browser, with a `gh` that never leaves the machine: where they are, played,
// dragged through time, one followed; news of GitHub; a phone. Run: npm run test:browser
import assert from "node:assert/strict";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, type Viewport } from "@earendil-works/pi-roam/v1/testing";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { captainPage } from "./issue-page.ts";

const APP = "ram4-dev/app";
const LOOK = fileURLToPath(new URL("../../pi-ram4-look/", import.meta.url));
const time = (hour: number, minute = 0) =>
	`2026-12-20T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00Z`;
const pull = (number: number, more: object = {}) => ({
	number,
	state: "OPEN",
	isDraft: false,
	title: "",
	url: `https://github.com/${APP}/pull/${number}`,
	createdAt: time(12),
	headRefOid: "a".repeat(40),
	...more,
});
const turns = (...all: [string, "ReadyForReviewEvent" | "ConvertToDraftEvent"][]) => ({
	timelineItems: { nodes: all.map(([createdAt, __typename]) => ({ createdAt, __typename })) },
});
const TAKEN: [string, string][] = [
	[time(9), "agent:ready"],
	[time(10), "agent:running"],
];
const unpaid = {
	__typename: "CheckRun",
	name: "macOS",
	conclusion: "FAILURE",
	annotations: { nodes: [{ message: "The job was not started because recent account payments have failed" }] },
};
const ISSUES = [
	fakeIssue(APP, 1, { title: "An idea nobody took yet", createdAt: time(8) }),
	fakeIssue(APP, 2, {
		title: "Ready, and behind another",
		createdAt: time(8),
		labels: ["agent:ready"],
		labelled: [[time(9), "agent:ready"]],
		blockedBy: [{ number: 4, state: "OPEN" }],
	}),
	fakeIssue(APP, 3, {
		title: "A question for the owner",
		createdAt: time(8, 30),
		labels: ["agent:question"],
		labelled: [...TAKEN, [time(11), "agent:question"]],
	}),
	fakeIssue(APP, 4, {
		title: "Its checks never ran",
		createdAt: time(8),
		labels: ["agent:review"],
		labelled: TAKEN,
		pulls: [pull(40, { checks: [unpaid] })],
	}),
	fakeIssue(APP, 5, {
		title: "Back and forth, and in at last",
		state: "CLOSED",
		createdAt: time(8),
		closedAt: time(18),
		labelled: TAKEN,
		pulls: [
			pull(50, {
				state: "MERGED",
				mergedAt: time(18),
				files: [".rstack/ael/accept.json", "src/a.ts"],
				...turns(
					[time(14), "ReadyForReviewEvent"],
					[time(15), "ConvertToDraftEvent"],
					[time(17), "ReadyForReviewEvent"],
				),
			}),
		],
	}),
];
const issue = (number: number) => `[data-captain-map-issue="${APP}#${number}"]`;
const inside = (stage: string, number: number) => `[data-stage="${stage}"] ${issue(number)}`;
const there = (selector: string) => `document.querySelector(${JSON.stringify(selector)}) !== null`;
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "")`;
const counts = `Object.fromEntries([...document.querySelectorAll("[data-stage]")].map((each) => [each.dataset.stage, each.querySelector("[data-captain-map-count]").dataset.captainMapCount]))`;
const still = there('[data-captain-map="still"]');
/** What reaches past the map's end: by name, none where all fits. */
const wider = `(() => {
	const map = document.querySelector("[data-captain-map]");
	const end = map.getBoundingClientRect().right;
	return [...map.querySelectorAll("*")].filter((each) => each.getBoundingClientRect().right > end + 1).map((each) => each.tagName + " " + (each.textContent ?? "").slice(0, 40));
})()`;
const drag = (to: number) => `(() => {
	const input = document.querySelector("[data-captain-map-moment]");
	Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "${to}");
	input.dispatchEvent(new Event("input", { bubbles: true }));
})()`;

/** Waits until `selector` stays where it is: played to its end, the last issue still slides into its place. */
const rests = (selector: string) => `(async () => {
	const at = () => JSON.stringify(document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect());
	for (let still = 0, before = at(); still < 20; ) {
		await new Promise(requestAnimationFrame);
		const now = at();
		still = now === before ? still + 1 : 0;
		before = now;
	}
	return true;
})()`;

async function shows(viewport: Viewport, name: string, beside: readonly string[]) {
	const github = fakeGithub({ [APP]: { visibility: "PUBLIC", issues: structuredClone(ISSUES) } });
	const page = await captainPage(viewport, ["ok"], { repos: [APP] }, beside);
	const { browser } = page;
	/** `browser.wait` for what takes longer: a story played to its end, a request to GitHub. */
	const patient = async (ready: string) => {
		for (let tries = 0; tries < 4; tries++)
			if (
				await browser.wait(ready).then(
					() => true,
					() => false,
				)
			)
				return;
		await browser.wait(ready);
	};
	try {
		await page.show();
		await browser.wait(there('[data-captain-view="map"]'));
		await browser.click('[data-captain-view="map"]');
		await patient(there(inside("verify", 4)));
		assert.deepEqual(await browser.evaluate(counts), {
			idea: "1",
			ready: "1",
			work: "1",
			design: "0",
			verify: "1",
			merge: "0",
			done: "1",
		});
		assert.deepEqual(await browser.evaluate(wider), [], "the map fits");
		await new Promise((resolve) => setTimeout(resolve, 600));
		await page.shot(`map-${name}`);

		// What waits for a person, and which.
		assert.ok(
			await browser.evaluate(
				`${there('[data-captain-waiting="billing"]')} && ${there('[data-captain-waiting="question"]')}`,
			),
		);

		// Back in time: all where it was, and now again.
		await browser.evaluate(drag(0));
		await browser.wait(`${counts}.done === "0"`);
		assert.match(await browser.evaluate(text("[data-captain-map-when]")), /12/);
		await browser.evaluate(drag(99));
		await browser.wait(`${counts}.done === "1"`);

		// Played: it moves, a pause stops it where it is, and it goes on to now.
		await browser.click("[data-captain-map-play]");
		await browser.wait(there('[data-captain-map="playing"]'));
		await patient(`${counts}.ready !== "0" && ${counts}.done === "0"`);
		await page.shot(`map-playing-${name}`);
		await browser.click("[data-captain-map-play]");
		await browser.wait(still);
		await browser.click("[data-captain-map-play]");
		await patient(`${still} && ${counts}.done === "1"`);

		// One alone, with its story: twice listed, once back, its design signed.
		await browser.evaluate(
			`document.querySelector(${JSON.stringify(issue(5))}).scrollIntoView({ block: "nearest" })`,
		);
		await browser.evaluate(rests(issue(5)));
		await browser.click(issue(5));
		await browser.wait(there(`[data-captain-map-followed="${APP}#5"]`));
		await browser.wait(there('[data-captain-map="playing"]'));
		await patient(`${still} && ${text("[data-captain-map]")}.includes("Its design was signed")`);
		assert.match(await browser.evaluate(text("[data-captain-map-followed]")), /went back once/);
		assert.deepEqual(await browser.evaluate(wider), [], "the followed one fits");
		await page.shot(`map-followed-${name}`);
		await browser.click("[data-captain-map-close]");
		await browser.wait(`!${there("[data-captain-map-followed]")}`);

		// In the address: a reload shows it again.
		await browser.reload();
		await patient(there(inside("verify", 4)));

		// News of GitHub goes its way by itself.
		github.change((state) => {
			const first = state.repos[APP]!.issues[0]!;
			first.labels = ["agent:ready"];
			first.labelled = [[time(19), "agent:ready"]];
		});
		// A reading this young is not repeated.
		await new Promise((resolve) => setTimeout(resolve, 15_500));
		await browser.evaluate(`document.dispatchEvent(new Event("visibilitychange"))`);
		await patient(`${there(inside("ready", 1))} && ${counts}.ready === "2"`);

		// GitHub gone: the last known stays, and says so.
		github.mode("offline");
		await new Promise((resolve) => setTimeout(resolve, 15_500));
		await browser.evaluate(`document.dispatchEvent(new Event("visibilitychange"))`);
		await patient(there('[data-captain-map-problem="offline"]'));
		assert.ok(await browser.evaluate(there(inside("verify", 4))));
		assert.deepEqual(github.writes(), []);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		github.close();
	}
}

it("maps the issues, plays them and follows one", { skip: BROWSER_SKIP }, () => shows(DESKTOP, "desktop", []));
it("does it on a phone, in RAM4's look", { skip: BROWSER_SKIP }, () => shows(PHONE, "phone", [LOOK]));

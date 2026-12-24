// Issues of GitHub on a captain's screen, in a real browser, with a `gh` that never leaves the machine: the list and an
// issue, on a desktop and a phone; GitHub gone; a repository linked and a local issue moved there. Run: npm run test:browser
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { BROWSER_SKIP, DESKTOP, PHONE, type Viewport } from "@earendil-works/pi-roam/v1/testing";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import { captainPage } from "./issue-page.ts";

const APP = "ram4-dev/app";
const BODY = `## What for\n\nPeople sign in with **passkeys**.\n\n- [x] Design\n- [ ] Code\n\n<script>document.title = "taken"</script>\n\n<img src="https://example.com/spy.png" onerror="document.title='taken'">\n\n![A picture](https://example.com/spy.png) [bad](javascript:alert(1))\n\n\`\`\`ts\nconst line = "${"long ".repeat(60)}";\n\`\`\``;
const ISSUES = [
	fakeIssue(APP, 57, {
		title: "Sign in with passkeys, on every device the person has",
		body: BODY,
		labels: ["enhancement", "agent:question", `a-label-as-long-as-github-lets-it-be-${"x".repeat(14)}`],
		comments: [
			{ author: { login: "ana" }, body: "Which **browsers**?", createdAt: "2026-12-20T11:00:00Z" },
			{ author: { login: "octocat" }, body: "All of them.", createdAt: "2026-12-20T12:00:00Z" },
		],
		blockedBy: [
			{ number: 41, title: "Keys in the vault", state: "OPEN", url: `https://github.com/${APP}/issues/41` },
		],
		pulls: [
			{ number: 60, title: "Passkeys", state: "OPEN", isDraft: true, url: `https://github.com/${APP}/pull/60` },
		],
	}),
	fakeIssue(APP, 41, { title: "Keys in the vault", labels: ["agent:running"] }),
	fakeIssue(APP, 12, { title: "First screen", state: "CLOSED" }),
];
const row = (id: string) => `[data-captain-issue-row="${id}"]`;
const text = (selector: string) => `(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "")`;
const shows = (selector: string) => `document.querySelector(${JSON.stringify(selector)})?.checkVisibility() === true`;
const fits = `document.documentElement.scrollWidth <= innerWidth && (() => { const p = document.querySelector("[data-captain-logbook], [data-captain-issue]").closest("aside"); return p.scrollWidth <= p.clientWidth; })()`;

async function reads(viewport: Viewport, name: string) {
	const github = fakeGithub({ [APP]: { visibility: "PUBLIC", issues: ISSUES } });
	const page = await captainPage(viewport, ["Half done: the **form** works."], { repos: [APP] });
	const { browser } = page;
	try {
		await page.lead(async (book, ctx) => {
			const { session } = await book.start({ name: "Passkeys crew", brief: "Go.", call: "1" }, ctx);
			await book.assign({ ref: `${APP}#57`, session }, ctx);
		});
		await page.bookWhen(({ reports }) => reports.length > 0);
		await page.show();
		if (viewport.phone) {
			await browser.wait(shows("[data-captain-panel=plan]"));
			await browser.click("[data-captain-panel=plan]");
		}
		await browser.wait(shows(row(`${APP}#57`)));
		assert.ok(await browser.evaluate(fits), "the list fits");
		await page.shot(`github-list-${name}`);
		// What needs a person comes first, what ended waits behind its heading.
		const groups = await browser.evaluate<string[]>(
			`[...document.querySelectorAll("[data-captain-group]")].map((each) => each.dataset.captainGroup)`,
		);
		assert.deepEqual(groups, ["attention", "underway", "closed"]);
		assert.equal(await browser.evaluate(shows(row(`${APP}#12`))), false);
		await browser.click("[data-captain-ended]");
		await browser.wait(shows(row(`${APP}#12`)));
		await browser.click(row(`${APP}#57`));
		await browser.wait(`${text("[data-captain-issue]")}.includes("All of them.")`);
		await browser.wait(`${text("[data-captain-issue-session]")}.includes("Passkeys crew")`);
		const shown = await browser.evaluate<string>(text("[data-captain-issue]"));
		for (const words of [
			`${APP}#57`,
			"Blocked",
			"Public",
			"enhancement",
			"octocat",
			"What for",
			"<script>",
			"Which browsers?",
			"Keys in the vault",
			"Passkeys",
			"Draft",
			"Half done",
			"Read from GitHub",
		])
			assert.ok(shown.includes(words), words);
		// Its HTML does nothing, and no picture is fetched.
		const inside = (tag: string) => `document.querySelector("[data-captain-issue] ${tag}")`;
		assert.equal(
			await browser.evaluate(`${inside("script")} ?? ${inside("img")} ?? ${inside("a[href^=javascript]")}`),
			null,
		);
		assert.notEqual(await browser.evaluate("document.title"), "taken");
		assert.equal(
			await browser.evaluate(`document.querySelector('[data-captain-issue] a[target="_blank"]').href`),
			`https://github.com/${APP}/issues/57`,
		);
		assert.ok(await browser.evaluate(fits), "the issue fits");
		await page.shot(`github-issue-${name}`);
		if (!viewport.phone) {
			await browser.click("[data-captain-issue-full]");
			await browser.wait(shows('[data-captain-issue-full="on"]'));
			await page.shot("github-issue-full");
			await browser.reload();
			await browser.wait(`${text("[data-captain-issue]")}.includes("All of them.")`);
			await browser.click("[data-captain-issue-full]");
		}
		// GitHub gone: the last known, since when, and why.
		github.mode("offline");
		await browser.click("[data-captain-issue-refresh]");
		await browser.wait(shows('[data-captain-issue] [data-captain-problem="offline"]'));
		assert.match(
			await browser.evaluate(text("[data-captain-issue]")),
			/could not be reached.*last known.*All of them/s,
		);
		await page.shot(`github-offline-${name}`);
		assert.deepEqual(github.writes(), []);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		github.close();
	}
}

it("shows a repository's issues and one of them", { skip: BROWSER_SKIP }, () => reads(DESKTOP, "desktop"));
it("shows them on a phone", { skip: BROWSER_SKIP }, () => reads(PHONE, "phone"));

it("links a repository and moves one local issue there, said to be public", { skip: BROWSER_SKIP }, async () => {
	const github = fakeGithub({ [APP]: { visibility: "PUBLIC" } });
	const page = await captainPage(DESKTOP, ["ok"]);
	const { browser } = page;
	try {
		await page.lead((book, ctx) => book.track({ title: "Login", description: "Only for us.", call: "1" }, ctx));
		await page.lead((book, ctx) => book.track({ title: "Private one", call: "2" }, ctx));
		await page.show();
		await browser.wait(shows(row("1")));
		assert.match(await browser.evaluate(text(row("1"))), /Local/);
		await page.shot("local-list");
		await browser.click("[data-captain-repos-open]");
		await browser.wait(shows("[data-captain-repo]"));
		await browser.type("[data-captain-repo]", "ram4-dev/nope");
		await browser.click("[data-captain-link]");
		await browser.wait(`${text("[data-captain-repos]")}.includes("no such repository")`);
		await browser.escape();
		await browser.wait(`document.querySelector("[data-captain-repos]") === null`);
		await browser.click("[data-captain-repos-open]");
		await browser.wait(shows("[data-captain-repo]"));
		await browser.type("[data-captain-repo]", `https://github.com/${APP}`);
		await browser.click("[data-captain-link]");
		await browser.wait(`${text("[data-captain-repos] li")}.includes("Public")`);
		await browser.settled("[data-captain-repos]");
		await page.shot("link-repo");
		await browser.escape();
		await browser.wait(`document.querySelector("[data-captain-repos]") === null`);
		await browser.click(row("1"));
		await browser.click("[data-captain-publish-open]");
		await browser.wait(shows('[data-captain-warning="public"]'));
		await browser.settled("[data-captain-publish]");
		await page.shot("publish");
		assert.deepEqual(github.writes(), []);
		await browser.click("[data-captain-publish-go]");
		await browser.wait(shows(`[data-captain-issue="${APP}#1"]`));
		await browser.wait(`document.querySelector("[data-captain-publish]") === null`);
		await browser.wait(`${text("[data-captain-issue]")}.includes("Only for us.")`);
		assert.deepEqual(
			github.repo(APP).issues.map(({ title }) => title),
			["Login"],
		);
		await browser.click("[data-captain-issue-back]");
		await browser.wait(shows(row("2")));
		await browser.wait(shows(row(`${APP}#1`)));
		await page.shot("mixed-list");
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close(context);
		github.close();
	}
});

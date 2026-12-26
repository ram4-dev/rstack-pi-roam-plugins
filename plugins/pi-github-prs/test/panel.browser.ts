// The panel in a real browser, on a Pi of its own whose `gh` answers for a fake GitHub: reviewing, merging and what a
// phone shows. Run: npm run test:browser (needs a Chromium); PI_ROAM_SHOTS says where the pictures go.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";
import {
	type Ctx,
	BACKGROUND_CONTEXT as context,
	type PiRoamPrincipal,
	type SessionId,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	BROWSER_SKIP,
	DESKTOP,
	ids,
	openPage,
	owner,
	PHONE,
	SHOTS,
	TEST_MODEL_PROVIDER,
	testModelProvider,
	type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { prKey, reviews } from "../reviews.ts";
import { ReviewStore } from "../store.ts";
import { fakeGh, fakeGithub, NEXT, PATCH, REF, SHA } from "./fake-github.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const PANEL = "section[aria-labelledby]";

/** A session whose answer links the PR, with the panel open beside it. */
/** Beside this one: whoever has it has one way to ask an agent. */
const INBOX = fileURLToPath(new URL("../../pi-inbox/", import.meta.url));
async function panel(viewport: Viewport, colorScheme: "light" | "dark" = "light", beside: readonly string[] = []) {
	await mkdir(SHOTS, { recursive: true });
	const github = fakeGithub();
	const restore = await fakeGh(github);
	const page = await openPage(
		{ plugins: [ROOT, TEST_MODEL_PROVIDER, ...beside], as: owner, viewport, colorScheme },
		context,
	);
	const { browser } = page;
	const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => page.server.host.root(fn, context);
	const close = async () => {
		try {
			await page.close(context);
		} finally {
			await restore();
		}
	};
	try {
		const { session, other } = await asServer(async (ctx) => {
			const things = await ctx.get(Things, {});
			const pi = await things.pi({}, ctx);
			const script = [`Here it is: https://github.com/${REF.owner}/${REF.repo}/pull/${REF.number}`];
			const provider = await testModelProvider(page.server, { workspace: pi, by: page.as, script }, context);
			const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const by = { kind: "person", person: page.as.person } as const;
			const make = async (name: string) =>
				(await makeWorkspace(things, SessionWorkspace, { workspace: pi, name, input: { model }, by }, ctx))
					.workspace;
			const other = (await make("Fix the door")) as unknown as SessionId;
			return { other, session: (await make("Look at the PR")) as unknown as SessionId };
		});
		const say = (text: string) =>
			asServer(async (ctx) =>
				(await ctx.get(SessionControl, { session })).send(
					{ text, author: { kind: "person", person: page.as.person, name: page.as.name }, requestId: uuidv7() },
					ctx,
				),
			);
		await say("Which PR?");
		await page.open(`/at/w/${session}?app=${CodingApp}`);
		const link = `[data-transcript-markdown] a[href$="/pull/${REF.number}"]`;
		await browser.wait(`document.querySelector('${link}') !== null`);
		await browser.click(link);
		const text = (selector = PANEL) =>
			browser.evaluate<string>(`document.querySelector(${JSON.stringify(selector)})?.innerText ?? ""`);
		const shows = (words: string, selector = "body") =>
			browser.wait(
				`(document.querySelector(${JSON.stringify(selector)})?.innerText ?? "").includes(${JSON.stringify(words)})`,
			);
		/** Presses the visible button that says `label`. */
		const press = async (label: string) => {
			const found = `[...document.querySelectorAll("button")].filter((b) => (b.innerText.trim() === ${JSON.stringify(label)} || b.ariaLabel === ${JSON.stringify(label)}) && b.checkVisibility() && !b.disabled).at(-1)`;
			await browser.wait(`${found} !== undefined`);
			await browser.evaluate(
				`document.querySelectorAll("[data-press]").forEach((e) => e.removeAttribute("data-press")); ${found}.setAttribute("data-press", ""); ${found}.scrollIntoView({ block: "center" })`,
			);
			await browser.click("[data-press]");
		};
		await shows("Knock three times");
		return {
			...page,
			github,
			session,
			other,
			asServer,
			close,
			text,
			shows,
			press,
			shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
			/** Nothing makes the panel or the page scroll sideways. */
			fits: () =>
				browser.evaluate<boolean>(
					`document.documentElement.scrollWidth <= innerWidth && document.querySelector("${PANEL}").scrollWidth <= document.querySelector("${PANEL}").clientWidth + 1`,
				),
		};
	} catch (error) {
		await close();
		throw error;
	}
}

/** Tab, Shift+Tab or Space, which the driver has no name for. */
const key = async (
	browser: Awaited<ReturnType<typeof panel>>["browser"],
	name: "Tab" | "Space" | "ArrowDown",
	shift = false,
) => {
	const code = { Tab: 9, Space: 32, ArrowDown: 40 }[name];
	const each = {
		key: name === "Space" ? " " : name,
		code: name,
		windowsVirtualKeyCode: code,
		modifiers: shift ? 8 : 0,
		...(name === "Space" ? { text: " " } : {}),
	};
	await browser.call("Input.dispatchKeyEvent", { type: "keyDown", ...each });
	await browser.call("Input.dispatchKeyEvent", { type: "keyUp", ...each });
};

for (const inbox of [false, true])
	it(
		`reviews on a desktop: a range, drafts that stay, an agent's beside them, one review, a session asked (${inbox ? "with the Inbox" : "alone"})`,
		{ skip: BROWSER_SKIP },
		async () => {
			const page = await panel(DESKTOP, undefined, inbox ? [INBOX] : []);
			const { browser, github, press, shows, shot, text } = page;
			try {
				await press("Files\n2");
				await shows("Why three?");
				await shows("Open", "table article");
				// With the keyboard alone: a line, Shift for the lines up to another, the words, and Enter on the button.
				await press("Comment on new line 2 of src/knock.ts");
				await browser.wait(`document.activeElement?.tagName === "TEXTAREA"`);
				await browser.evaluate(
					`document.querySelector('[aria-label="Comment on new line 4 of src/knock.ts"]').focus()`,
				);
				await browser.call("Input.dispatchKeyEvent", {
					type: "keyDown",
					key: "Enter",
					code: "Enter",
					windowsVirtualKeyCode: 13,
					text: "\r",
					modifiers: 8,
				});
				await browser.call("Input.dispatchKeyEvent", {
					type: "keyUp",
					key: "Enter",
					code: "Enter",
					windowsVirtualKeyCode: 13,
					modifiers: 8,
				});
				await shows("src/knock.ts:2–4 (new)");
				await browser.wait(`document.activeElement?.tagName === "TEXTAREA"`);
				await browser.call("Input.insertText", { text: "These three belong in the config." });
				await shot("escritorio-1-comentar-rango");
				await key(browser, "Tab");
				await browser.enter();
				await shows("1 pending comment");

				await press("Comment on old line 2 of src/knock.ts");
				await browser.type("form textarea", "Why did this go?");
				await press("Add to review");
				await shows("2 pending comments");
				assert.deepEqual(github.at.writes, [], "nothing goes to GitHub yet");

				// An agent's own, shown as such the moment it writes it.
				await page.asServer(async (ctx) => {
					const conversation = ids.conversation("1");
					const who = { kind: "agent", session: page.session, conversation, name: "Reviewer" } as const;
					const range = { path: "src/knock.ts", side: "RIGHT", startLine: 22, line: 22 } as const;
					const store = await ctx.get(ReviewStore, {});
					await reviews(github.request).add({ store, ref: REF, ctx }, who, {
						range,
						sha: SHA,
						body: "Log it as a debug line.",
					});
				});
				await shows("Agent · Reviewer");
				await shows("1 from agents");

				await browser.reload();
				await shows("2 pending comments");
				await press("Files\n2");
				await shows("These three belong in the config.");
				await press("Edit");
				await browser.wait(`document.activeElement?.tagName === "TEXTAREA"`);
				await browser.call("Input.insertText", { text: "Please: " });
				await press("Save");
				await shows("Please: These three");
				assert.ok(await page.fits());
				await shot("escritorio-2-borradores");

				await press("Finish review…");
				await shows("Request changes", "[data-finish-review]");
				await browser.type("[data-finish-review] textarea", "Nearly there.");
				await browser.click('[data-finish-review] input[value="REQUEST_CHANGES"]');
				await browser.settled("[data-finish-review]");
				await shot("escritorio-3-enviar-review");
				await press("Send review with 2 comments");
				await shows("Review sent with 2 comments.");
				assert.equal(github.at.writes.length, 1);
				assert.deepEqual([github.at.reviews[0]?.event, github.at.threads.length], ["REQUEST_CHANGES", 3]);
				await shows("No pending comments");
				await shows("1 from agents");

				await press("Ask a session for changes…");
				if (inbox) {
					// The Inbox's way to ask, the same as everywhere: with the review in sight before it goes.
					await shows("These three belong in the config.", "[data-inbox-given]");
					await shows("Make the changes the review asks for", "[data-inbox-errand]");
					await browser.evaluate(`document.querySelector("[data-inbox-who='Fix the door']").click()`);
					await browser.settled("[data-inbox-errand]");
					await shot("escritorio-4-pedir-a-un-agente");
					await press("Send to Fix the door");
					await shows("Sent to Fix the door.");
				} else {
					await shows("Fix the door", "[data-ask-session]");
					await browser.evaluate(
						`[...document.querySelectorAll("[data-ask-session] label")].find((each) => each.innerText.includes("Fix the door")).setAttribute("data-door", "")`,
					);
					await browser.click("[data-door]");
					await browser.settled("[data-ask-session]");
					await shot("escritorio-4-elegir-sesion");
					await press("Ask “Fix the door”");
					await shows("Asked “Fix the door” for the changes.");
				}
				// Its agent took it as the person's message.
				await page.asServer(async (ctx) => {
					const door = await ctx.get(SessionControl, { session: page.other });
					for (;;) {
						const { answers } = await door.answer({}, ctx);
						if (answers.length > 0) return assert.equal(answers[0]!.author?.kind, "person");
						await new Promise((done) => setTimeout(done, 200));
					}
				});
				await press("Overview");
				await shows("requested changes on aaaaaaa");
				assert.match(await text(), /Reviews sent from Pi/);
				assert.deepEqual(browser.errors, []);
			} finally {
				await page.close();
			}
		},
	);

it("after new commits it keeps the outdated comments and says so", { skip: BROWSER_SKIP }, async () => {
	const page = await panel(DESKTOP, "dark");
	const { browser, github, press, shows, shot } = page;
	try {
		await press("Files\n2");
		for (const [line, words] of [
			["new line 3", "Name this one."],
			["old line 2", "Why did this go?"],
		] as const) {
			await press(`Comment on ${line} of src/knock.ts`);
			await browser.type("form textarea", words);
			await press("Add to review");
			await shows(words);
		}
		github.at.sha = NEXT;
		github.at.files[0]!.patch = PATCH.replace("-const wait = 10;", "-const wait = 11;");
		await press("Refresh");
		await shows("2 outdated");
		await shows("The pull request has new commits since 2 pending comments");
		await shot("escritorio-5-desactualizados");
		await press("Finish review…");
		await press("Move the ones whose lines are the same");
		await shows("1 moved to the current commit; 1 on lines that changed.");
		await browser.escape();
		await browser.wait(`document.querySelector("[data-finish-review]") === null`);
		await press("Choose its line");
		await press("Comment on old line 3 of src/knock.ts");
		await shows("Comment moved to that line.");
		await browser.wait(`!document.body.innerText.includes("outdated")`);
		assert.deepEqual(github.at.writes, []);
		assert.deepEqual(browser.errors, []);
	} finally {
		await page.close();
	}
});

it(
	"merges only after a confirmation that says it all, and only what was confirmed",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await panel(DESKTOP);
		const { browser, github, press, shows, shot, text } = page;
		try {
			await shows("Merge…");
			await shot("escritorio-6-merge");
			await press("Merge…");
			await browser.settled("[data-merge-confirm]");
			const asked = await text("[data-merge-confirm]");
			for (const words of [
				"octocat/example",
				"#127 · Knock three times",
				"main",
				SHA.slice(0, 12),
				"Merge commit",
				"Squash and merge",
			])
				assert.ok(asked.includes(words), words);
			assert.doesNotMatch(asked, /Rebase/);
			await browser.click('[data-merge-confirm] input[value="squash"]');
			await shot("escritorio-7-confirmar-merge");
			github.at.sha = NEXT;
			await press("Squash and merge into main");
			await shows("Not merged: the pull request has new commits.");
			assert.deepEqual(github.at.writes, []);
			await press("Check how it stands");
			await shows("It has new commits: its head is bbbbbbb");
			await browser.wait(`document.querySelector("[data-merge-open]") === null`);
			await browser.wait(`document.querySelector("[data-merge-confirm]") === null`);
			await shot("escritorio-8-head-cambiado");
			await press("Refresh");
			await browser.wait(`document.querySelector("[data-merge-open]") !== null`);
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-merge-confirm]")`),
				null,
				"asks only when told",
			);
			await press("Merge…");
			await browser.click('[data-merge-confirm] input[value="squash"]');
			await press("Squash and merge into main");
			await shows("Merged into main.");
			await shows("It is already merged.");
			assert.equal(github.at.writes.length, 1);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close();
		}
	},
);

it(
	"on a phone: blocked says why, the queue is a queue, and one's own PR takes only comments",
	{ skip: BROWSER_SKIP },
	async () => {
		const page = await panel(PHONE);
		const { browser, github, press, shows, shot, text } = page;
		try {
			await shows("Merge…");
			Object.assign(github.at, { draft: true, merge: "DRAFT", viewer: "alice" });
			await press("Refresh");
			await press("Check again");
			await shows("It is a draft");
			assert.equal(await browser.evaluate(`document.querySelector("[data-merge-open]")`), null);
			assert.ok(await page.fits());
			await shot("celular-1-bloqueada");
			await press("Mark ready for review");
			await shows("It is no longer a draft");
			await browser.wait(`document.querySelector("[data-merge-open]") !== null`);
			assert.equal(await browser.evaluate(`document.querySelector("[data-mark-ready]")`), null);
			assert.deepEqual([github.at.draft, github.at.writes.length], [false, 1]);
			await shot("celular-1b-lista");
			Object.assign(github.at, { queue: true });
			await press("Check again");
			await press("Add to merge queue…");
			await browser.settled("[data-merge-confirm]");
			await shot("celular-2-merge-queue");
			await press("Add to main’s merge queue");
			await shows("Added to main’s merge queue. It is not merged yet.");
			assert.doesNotMatch(await text(), /Merged into/);

			await press("Files\n2");
			await press("Comment on new line 4 of src/knock.ts");
			// No Shift on a phone: the first line is chosen here.
			await browser.click("[data-from-line]");
			await browser.click("[data-from='3']");
			await shows("src/knock.ts:3–4 (new)");
			await browser.type("form textarea", "Both in the config.");
			await shot("celular-3-comentar");
			await press("Add to review");
			await shows("1 pending comment");
			assert.ok(await page.fits());
			await shot("celular-4-borrador");
			await press("Finish review…");
			await shows("This is your own pull request", "[data-finish-review]");
			assert.equal(
				await browser.evaluate(`document.querySelectorAll("[data-finish-review] input[type=radio]").length`),
				1,
			);
			await browser.settled("[data-finish-review]");
			await shot("celular-5-pr-propia");
			await press("Send review with 1 comment");
			await shows("Review sent with 1 comment.");
			assert.equal(
				(await page.asServer(async (ctx) => (await ctx.get(ReviewStore, {})).listDrafts({ pr: prKey(REF) }, ctx)))
					.length,
				0,
			);
			assert.deepEqual(browser.errors, []);
		} finally {
			await page.close();
		}
	},
);

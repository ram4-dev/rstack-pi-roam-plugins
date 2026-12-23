import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { openPrOnClick, wordAt } from "../links.ts";
import { type PrRef, prName, prsIn } from "../pr-route.ts";
import { roomFor } from "../room.ts";

const PR = "https://github.com/ram4-dev/r4code/pull/127";

test("a press on a PR's link opens the panel wherever the link is; other presses and links keep theirs", () => {
	const { window } = new JSDOM(`
		<article data-transcript-answer><p><a id="answer" href="${PR}">PR</a></p></article>
		<aside><a id="log" href="${PR}/files"><span id="inner">a log's</span></a></aside>
		<a id="issue" href="https://github.com/ram4-dev/r4code/issues/119">issue</a>
		<a id="download" download href="${PR}">patch</a>
		<div contenteditable="true"><a id="writing" href="${PR}">being written</a></div>
		<div data-github-prs><a id="own" href="${PR}">Open on GitHub</a></div>`);
	const { document, MouseEvent } = window;
	const opened: string[] = [];
	const stop = openPrOnClick(document, (ref: PrRef) => opened.push(prName(ref)));
	/** Whether the press got to the browser. */
	const press = (id: string, how: MouseEventInit = {}) => {
		let went = false;
		const page = (event: Event) => {
			went = true;
			event.preventDefault();
		};
		window.addEventListener("click", page);
		document.getElementById(id)!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...how }));
		window.removeEventListener("click", page);
		return went;
	};
	for (const id of ["answer", "log", "inner"]) assert.equal(press(id), false, id);
	assert.deepEqual(opened, Array(3).fill("ram4-dev/r4code#127"));
	for (const id of ["issue", "download", "writing", "own"]) assert.equal(press(id), true, id);
	for (const how of [{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])
		assert.equal(press("answer", how), true, JSON.stringify(how));
	stop();
	assert.equal(press("answer"), true);
	assert.equal(opened.length, 3);
});

test("a name cut in several elements is read whole, and never past its line", () => {
	const { window } = new JSDOM(
		`<pre id="code"><span>$ gh </span><span>https://github.com/</span><b>ram4-dev/r4code</b><i>/pull/127</i><br>a/b#1</pre>`,
	);
	const code = window.document.getElementById("code")!;
	const node = code.querySelector("b")!.firstChild as Text;
	const word = wordAt(code, node, 4);
	assert.equal(word.text, PR);
	assert.equal(word.text.slice(0, word.at), "https://github.com/ram4");
	const [found] = prsIn(word.text);
	assert.equal(word.place(found!.end).node.data, "/pull/127");
	assert.deepEqual(word.place(0).offset, 0);
});

test("the dock leaves the chat its room, and what is after the chat too when it fits", () => {
	// A captain's: the sidebar's 304 px, the chat, the logbook's 352.
	const captain = (width: number) => roomFor(width, { left: 304, after: 352 });
	assert.deepEqual(captain(1920), { dock: 672, page: 672 }, "all of it in sight");
	for (const width of [1100, 1280, 1440]) {
		const { dock, page } = captain(width)!;
		assert.ok(dock >= 384 && page === dock - 352, `over the logbook at ${width}`);
		assert.ok(width - page - 352 - 304 >= 352, `the chat keeps its room at ${width}`);
	}
	assert.equal(captain(1000), null, "over the page");
	assert.equal(roomFor(390, { left: 0, after: 0 }), null);
	assert.deepEqual(roomFor(1280, undefined), { dock: 461, page: 461 });
	assert.equal(roomFor(800, undefined), null);
});

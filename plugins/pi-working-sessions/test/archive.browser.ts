// Archiving from a row's button, on a phone over a slow network and on a desktop: the session on screen and another one,
// from every list; what a tap too many, a change of mind and a refusal do.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, MyMarks, Workspace, type WorkspaceId, withTicks } from "@earendil-works/pi-roam/v1";
import { CodingApp, Project } from "@earendil-works/pi-roam/v1/coding";
import {
  BROWSER_SKIP,
  DESKTOP,
  openPage,
  owner,
  PHONE,
  SHOTS,
  TEST_MODEL_PROVIDER,
  type Viewport,
} from "@earendil-works/pi-roam/v1/testing";
import { Sleeping, SleepUntil } from "../contract.ts";
import { plugin, ROW_BUTTONS, type World, world } from "./world.ts";

const skip = BROWSER_SKIP || (ROW_BUTTONS ? false : "this Pi Roam draws no buttons on the rows");
/** Other plugins on the page too: `BESIDE=../pi-ram4-look,../pi-captains`. */
const beside = (process.env.BESIDE ?? "").split(",").filter((each) => each !== "").map((each) => join(process.cwd(), each));

const BUTTON = "[data-session-archive-button]";
const SHEET = "[data-things-confirm]";
const GO = "[data-things-confirm-go]";
const gone = (selector: string) => `document.querySelector(${JSON.stringify(selector)}) === null`;

async function start(viewport: Viewport, delay: number) {
  await mkdir(SHOTS, { recursive: true });
  const own = await plugin();
  let w!: World;
  const page = await openPage(
    {
      plugins: [own.folder, ...beside, TEST_MODEL_PROVIDER],
      as: async (server) => {
        const me = await owner(server, context);
        w = await world(server, me);
        return me;
      },
      viewport,
    },
    context,
  );
  const { browser } = page;
  await browser.call("Emulation.setUserAgentOverride", { userAgent: "Mozilla/5.0 Chrome/140", acceptLanguage: "es" });
  // The page's messages leave `networkDelay` late, in order, and its calls to archive are counted.
  await browser.call("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => {
      window.networkDelay = ${delay};
      window.archiveCalls = 0;
      const send = WebSocket.prototype.send;
      WebSocket.prototype.send = function (data) {
        const text = typeof data === "string" ? data : new TextDecoder().decode(data);
        window.archiveCalls += text.split('"archived":true').length - 1;
        setTimeout(() => { if (this.readyState === WebSocket.OPEN) send.call(this, data); }, window.networkDelay);
      };
    })()`,
  });
  const quiet = await w.session(w.root, "Quieta");
  const address = () => browser.evaluate<string>("location.pathname");
  /** Presses what `selector` finds: a finger on a phone, else the mouse. */
  const press = async (selector: string, times = 1) => {
    if (!viewport.phone) return browser.click(selector);
    await browser.evaluate(`document.querySelector(${JSON.stringify(selector)})?.scrollIntoView({ block: "nearest" })`);
    await browser.settled(selector);
    const { x, y, width, height } = await browser.box(selector);
    const touchPoints = [{ x: x + width / 2, y: y + height / 2 }];
    for (let time = 0; time < times; time++) {
      await browser.call("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
      await browser.call("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    }
  };
  return {
    browser,
    w,
    quiet,
    address,
    press,
    calls: () => browser.evaluate<number>("window.archiveCalls"),
    /** The page on the quiet session, then on `session`, its rail in reach. */
    show: async (session: WorkspaceId = quiet) => {
      for (const each of session === quiet ? [quiet] : [quiet, session]) {
        await page.open(`/at/w/${each}?app=${CodingApp}`);
        await browser.wait(`location.pathname.endsWith("/${each}") && document.querySelector("[data-coding-rail]") !== null`);
      }
      if (viewport.phone) {
        await press("[data-coding-rail-open]");
        // Pi takes no press while the drawer slides in.
        await new Promise((done) => setTimeout(done, 1_000));
      }
    },
    /** Presses the archive button on `session`'s row in the list `section`. */
    ask: async (session: WorkspaceId, section = "[data-coding-places]") => {
      const row = `${section} li:not([data-sleeping-hidden]) > div:has([data-coding-row="${session}"])`;
      await browser.wait(`document.querySelector('${row} ${BUTTON}') !== null`);
      if (!viewport.phone) {
        const { x, y } = await browser.box(row);
        await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: x + 20, y: y + 5 });
      }
      await press(`${row} ${BUTTON}`);
      await browser.settled(SHEET);
    },
    /** Waits until the server says `session` is archived. */
    archived: async (session: WorkspaceId) => {
      for (const end = Date.now() + 10_000; !(await w.isArchived(session)); await new Promise((d) => setTimeout(d, 50)))
        if (Date.now() > end) throw new Error("not archived");
    },
    /** Waits past what was sent and its answer. */
    settle: () => new Promise((done) => setTimeout(done, 2 * delay + 700)),
    shot: (name: string) => browser.screenshot(join(SHOTS, `${name}.png`)),
    mark: (session: WorkspaceId, mark: string, value: boolean | number) =>
      w.asOwner(async (ctx) => (await ctx.get(MyMarks, {})).set({ workspace: session, row: session, mark, value }, ctx)),
    end: async () => {
      await page.close(context);
      await own.remove();
    },
  };
}
type Page = Awaited<ReturnType<typeof start>>;

/** Each list a session shows in: how one gets there, and what opens the list. */
const LISTS = {
  inicio: { section: "[data-coding-places]", make: (p: Page) => p.w.session(p.w.root, "Pan") },
  proyecto: {
    section: "[data-coding-places]",
    make: async (p: Page) => p.w.session(await p.w.make(Project, p.w.root, "Huerta", { folder: tmpdir() }), "Tomates"),
  },
  pinned: {
    section: "[data-coding-pinned]",
    make: async (p: Page) => {
      const session = await p.w.session(p.w.root, "Fijada");
      await p.mark(session, "pi.coding.pinned", true);
      return session;
    },
  },
  working: { section: "[data-working-sessions]", make: (p: Page) => p.w.working(p.w.root, "Obrera") },
  sleep: {
    section: "[data-sleeping-sessions]",
    make: async (p: Page) => {
      const session = await p.w.session(p.w.root, "Dormida");
      await p.mark(session, SleepUntil.name, Date.now() + 3_600_000);
      await p.mark(session, Sleeping.name, true);
      return session;
    },
  },
} as const;

for (const [list, { section, make }] of Object.entries(LISTS))
  it(`phone, slow network: archives the session on screen, from ${list}`, { skip }, async () => {
    const p = await start(PHONE, 300);
    const { browser } = p;
    try {
      const session = await make(p);
      await p.show(session);
      await p.ask(session, section);
      if (list === "inicio") await p.shot("archivar-celular");
      await p.press(GO);
      await browser.wait(`${gone(SHEET)} && ${gone("[data-coding-drawer]")} && !location.pathname.includes("${session}")`);
      await p.archived(session);
      await p.settle();
      assert.equal(await browser.evaluate(gone(SHEET)), true);
      assert.equal(await p.calls(), 1);
      // Back goes to where the person was before the session, never to it.
      await browser.back();
      await browser.wait(`location.pathname.endsWith("/${p.quiet}")`);
      assert.deepEqual(browser.errors, []);
    } finally {
      await p.end();
    }
  });

it("phone, slow network: archives another session and restores it from Archive", { skip }, async () => {
  const p = await start(PHONE, 300);
  const { browser } = p;
  try {
    const other = await p.w.session(p.w.root, "Otra");
    await p.show();
    const before = await p.address();
    // Confirmed at once, before the page knows what the person may do there, and with a tap too many.
    await p.ask(other);
    await p.press(GO, 2);
    await p.archived(other);
    await browser.wait(gone(SHEET));
    await p.settle();
    assert.equal(await p.calls(), 1);
    assert.equal(await p.address(), before);
    assert.equal(await browser.evaluate(gone("[data-coding-drawer]")), false, "the drawer stays open");
    await p.press("[data-coding-archive-fold]");
    await browser.wait(`document.querySelector('[data-coding-archived-row="${other}"]') !== null`);
    await p.shot("archivar-restaurar");
    await p.press(`[data-coding-archived-row="${other}"] [data-coding-more]`);
    await browser.wait(`document.querySelector('[data-coding-action$="restore"]') !== null`);
    await p.press('[data-coding-action$="restore"]');
    await browser.wait(`document.querySelector('[data-coding-places] [data-coding-row="${other}"]') !== null`);
    assert.equal(await p.w.isArchived(other), false);
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

it("phone, slow network: Cancel and Back before confirming archive nothing", { skip }, async () => {
  const p = await start(PHONE, 300);
  const { browser } = p;
  try {
    const session = await p.w.session(p.w.root, "Pan");
    await p.show(session);
    await p.ask(session);
    await p.press("[data-things-confirm-cancel]");
    await browser.wait(gone(SHEET));
    await p.ask(session);
    await browser.back();
    await browser.wait(gone(SHEET));
    await p.settle();
    assert.equal(await p.calls(), 0);
    assert.equal(await p.w.isArchived(session), false);
    assert.ok((await p.address()).endsWith(session));
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

it("phone, slow network: a refusal opens the question again and says why", { skip }, async () => {
  const p = await start(PHONE, 1_500);
  const { browser } = p;
  try {
    const session = await p.w.session(p.w.root, "Pan");
    await p.show(session);
    await p.ask(session);
    // What its menu reads has arrived.
    await p.settle();
    await p.press(GO);
    await browser.wait(gone(SHEET));
    // Deleted from somewhere else while the request travels.
    await p.w.asOwner(async (ctx) =>
      withTicks(await ctx.get(Workspace, { workspace: p.w.root }), "move")!.removeWorkspace({ workspace: session }, ctx),
    );
    await browser.settled(`${SHEET} [data-error-line]`);
    await p.shot("archivar-rechazo");
    assert.notEqual(await browser.text(`${SHEET} [data-error-line]`), "");
    await p.press("[data-things-confirm-cancel]");
    await browser.wait(gone(SHEET));
    assert.equal(await p.calls(), 1);
  } finally {
    await p.end();
  }
});

it("desktop: archives the session on screen and another one", { skip }, async () => {
  const p = await start(DESKTOP, 300);
  const { browser } = p;
  try {
    const other = await p.w.session(p.w.root, "Otra");
    const session = await p.w.session(p.w.root, "Pan");
    await p.show(session);
    await p.ask(other);
    await p.shot("archivar-escritorio");
    await p.press(GO);
    await p.archived(other);
    await browser.wait(gone(SHEET));
    assert.ok((await p.address()).endsWith(session));
    await p.ask(session);
    await p.press(GO);
    await p.archived(session);
    await browser.wait(`${gone(SHEET)} && location.pathname.endsWith("/${p.w.root}")`);
    await p.settle();
    assert.equal(await p.calls(), 2);
    await browser.back();
    await browser.wait(`location.pathname.endsWith("/${p.quiet}")`);
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

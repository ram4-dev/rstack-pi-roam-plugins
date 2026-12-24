// Pi's Archive row beside Working and Sleep, in a browser: as they look, how it reads, and Pi's own row left alone when it
// isn't built as expected.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { it } from "node:test";
import { pathToFileURL } from "node:url";
import { BACKGROUND_CONTEXT as context, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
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
import { plugin, type World, world } from "./world.ts";

const FOLD = "[data-coding-archive-fold]";
/** Another plugin on the page too: `BESIDE=../pi-ram4-look`. */
const beside = process.env.BESIDE === undefined ? [] : [join(process.cwd(), process.env.BESIDE)];

async function start(
  { viewport = DESKTOP, language = "es", dark = false }: { viewport?: Viewport; language?: string; dark?: boolean },
  prepare: (w: World) => Promise<unknown>,
  edits?: Parameters<typeof plugin>[0],
  also: readonly string[] = [],
) {
  await mkdir(SHOTS, { recursive: true });
  const own = await plugin(edits);
  let w: World | undefined;
  const page = await openPage(
    {
      plugins: [own.folder, ...beside, ...also, TEST_MODEL_PROVIDER],
      as: async (server) => {
        const me = await owner(server, context);
        w = await world(server, me);
        await prepare(w);
        return me;
      },
      viewport,
      colorScheme: dark ? "dark" : "light",
    },
    context,
  );
  const { browser } = page;
  await browser.call("Emulation.setUserAgentOverride", {
    userAgent: "Mozilla/5.0 Chrome/140",
    acceptLanguage: language,
  });
  await page.open(`/?app=${CodingApp}`);
  if (viewport.phone) {
    await browser.click("[data-coding-rail-open]");
    // Pi takes no press while the drawer slides in.
    await new Promise((done) => setTimeout(done, 1_000));
  }
  await browser.wait(`document.querySelector("${FOLD}")?.checkVisibility() === true`);
  return {
    browser,
    w: w!,
    says: (label: string) =>
      browser.wait(`document.querySelector("${FOLD}").getAttribute("aria-label") === ${JSON.stringify(label)}`),
    shows: (words: string) =>
      browser.wait(`document.querySelector("${FOLD}").innerText.replace(/\\s+/g, " ").trim() === "${words}"`),
    icon: () => browser.evaluate<boolean>(`document.querySelector("${FOLD}").firstElementChild.checkVisibility()`),
    shot: async (name: string) => {
      await new Promise((done) => setTimeout(done, 500));
      await browser.screenshot(join(SHOTS, `${name}.png`));
    },
    end: async () => {
      await page.close(context);
      await own.remove();
    },
  };
}

/** Where a heading's parts are and how they are written, its top aside. */
const look = (button: string, name: string, number: string) => `(() => {
  const button = document.querySelector('${button}');
  const box = (e) => { const { left, right, height } = e.getBoundingClientRect(); return { left, right, height }; };
  const text = (e) => { const s = getComputedStyle(e); return [s.fontFamily, s.fontSize, s.fontWeight, s.lineHeight, s.color, s.fontVariantNumeric, s.letterSpacing].join(" | "); };
  const middle = (e) => { const r = e.getBoundingClientRect(), b = button.getBoundingClientRect(); return Math.round(r.top + r.height / 2 - b.top); };
  const range = document.createRange();
  range.selectNodeContents(button.querySelector('${name}'));
  const number = button.querySelector('${number}'), arrow = [...button.querySelectorAll("svg")].at(-1);
  return {
    height: box(button).height, left: range.getBoundingClientRect().left, name: text(button.querySelector('${name}')),
    number: text(number), numberRight: box(number).right, numberMiddle: middle(number),
    arrow: box(arrow), arrowMiddle: middle(arrow), arrowColor: getComputedStyle(arrow).color,
  };
})()`;

for (const [name, viewport, language, dark, label, words] of [
  ["escritorio-es", DESKTOP, "es", false, "Archivar, 12 sesiones", "Archivar 12"],
  ["escritorio-en", DESKTOP, "en", true, "Archive, 12 sessions", "Archive 12"],
  ["celular-es", PHONE, "es", true, "Archivar, 12 sesiones", "Archivar 12"],
  ["celular-en", PHONE, "en", false, "Archive, 12 sessions", "Archive 12"],
] as const)
  it(`looks as Working and Sleep do, ${name}`, { skip: BROWSER_SKIP }, async () => {
    const p = await start({ viewport, language, dark }, async (w) => {
      await w.session(w.root, "Receta de pan");
      await w.archived(w.root, 12);
    });
    const { browser } = p;
    try {
      await p.says(label);
      await p.shows(words);
      assert.equal(await p.icon(), false);
      await p.shot(`${name}-plegado`);
      const sleep = `${look("[data-sleeping-sessions] button[aria-expanded]", ":scope > span", "[data-sleeping-sessions-heading] > span")}`;
      const archive = look(FOLD, "[data-coding-archive-name]", "[data-archived-sessions] > span");
      const [theirs, ours] = [await browser.evaluate<object>(sleep), await browser.evaluate<object>(archive)];
      assert.deepEqual(ours, theirs);
      // Still Pi's button: it opens its list, and keeps its name and number.
      await browser.click(FOLD);
      await browser.wait(`document.querySelectorAll("[data-coding-archived-row]").length === 12`);
      await p.says(label);
      await p.shot(`${name}-abierto`);
      assert.deepEqual(browser.errors, []);
    } finally {
      await p.end();
    }
  });

it("follows an archive and a restore, and never says 0 before it knows", { skip: BROWSER_SKIP }, async () => {
  const p = await start({}, (w) => w.archived(w.root, 2));
  const { browser, w } = p;
  try {
    await p.says("Archivar, 2 sesiones");
    const [one] = await w.archived(w.root, 1, "Otra");
    await p.says("Archivar, 3 sesiones");
    await w.archive(w.root, one!, false);
    await p.says("Archivar, 2 sesiones");
    // Every number the row shows from the moment the page starts.
    await browser.call("Page.addScriptToEvaluateOnNewDocument", {
      source: `window.numbers = new Set(); new MutationObserver(() => {
        const at = document.querySelector("[data-archived-sessions]");
        if (at) window.numbers.add(at.textContent);
      }).observe(document, { childList: true, subtree: true, characterData: true });`,
    });
    await browser.reload();
    await p.says("Archivar, 2 sesiones");
    assert.deepEqual(await browser.evaluate(`[...window.numbers].filter((each) => each !== "")`), ["2"]);
    await browser.click(FOLD);
    await browser.wait(`document.querySelector("[data-coding-archived]") !== null`);
    const rows = await ids(browser);
    assert.equal(rows.length, 2);
    await w.archive(w.root, rows[0]!, false);
    await p.says("Archivar, 1 sesión");
    await w.archive(w.root, rows[1]!, false);
    await p.says("Archivar, 0 sesiones");
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

const ids = (browser: { evaluate<T>(code: string): Promise<T> }) =>
  browser.evaluate<WorkspaceId[]>(
    `[...document.querySelectorAll("[data-coding-archived-row]")].map((row) => row.dataset.codingArchivedRow)`,
  );

it("counts what the main workspace lists, with Workspaces", { skip: BROWSER_SKIP }, async () => {
  const workspaces = join(process.cwd(), "../pi-workspaces");
  const { Spaces } = await import(pathToFileURL(join(workspaces, "contract.ts")).href);
  const p = await start({}, (w) => w.archived(w.root, 3), undefined, [workspaces]);
  const { browser, w } = p;
  try {
    await p.says("Archivar, 3 sesiones");
    const casa = await w.asOwner(
      async (ctx) =>
        (await ((await ctx.get(Spaces, {})) as never as Maker).create({ name: "Casa", icon: "home", color: "green" }, ctx))
          .space,
    );
    await w.archived(casa, 2, "De Casa");
    await browser.wait(`document.querySelector('[data-space="${casa}"]') !== null`);
    await browser.reload();
    await p.says("Archivar, 3 sesiones");
    await browser.click(`[data-space="${casa}"]`);
    await p.says("Archivar, 2 sesiones");
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

type Maker = { create(args: object, ctx: unknown): Promise<{ readonly space: WorkspaceId }> };

it("shows no number on a Pi that doesn't tell it, and the row works", { skip: BROWSER_SKIP }, async () => {
  const p = await start({}, (w) => w.archived(w.root, 2), {
    "archived.ts": (text) => text.replace('"archived-rows"', '"archived-rows-of-another-pi"'),
  });
  const { browser } = p;
  try {
    await browser.wait(`document.querySelector("[data-sleeping-sessions-heading]") !== null`);
    await new Promise((done) => setTimeout(done, 1_500));
    await p.shows("Archivar");
    assert.equal(await browser.evaluate(`document.querySelector("${FOLD}").getAttribute("aria-label")`), null);
    await browser.click(FOLD);
    await browser.wait(`document.querySelectorAll("[data-coding-archived-row]").length === 2`);
    await p.shot("sin-numero");
  } finally {
    await p.end();
  }
});

it("leaves alone a row built another way", { skip: BROWSER_SKIP }, async () => {
  const p = await start({}, (w) => w.archived(w.root, 2));
  const { browser } = p;
  try {
    await p.says("Archivar, 2 sesiones");
    // As a Pi that says a number itself would draw it.
    await browser.evaluate(
      `(() => { const n = document.createElement("span"); n.textContent = "7"; document.querySelector("${FOLD}").lastElementChild.prepend(n); })()`,
    );
    await p.shows("Archivar 7");
    await browser.wait(`document.querySelector("${FOLD}").getAttribute("aria-label") === null`);
    assert.equal(await p.icon(), true);
    assert.deepEqual(browser.errors, []);
  } finally {
    await p.end();
  }
});

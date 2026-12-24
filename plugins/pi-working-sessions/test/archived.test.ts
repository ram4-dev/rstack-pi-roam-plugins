// The number of archived sessions, on a real server: whose it is, what it counts, and when it changes.
import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { after, before, it } from "node:test";
import { type Ctx, BACKGROUND_CONTEXT as context, type PiRoamPrincipal, until } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
  owner,
  type PagePerson,
  person,
  TEST_MODEL_PROVIDER,
  type TestServer,
  testServer,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import { ArchivedSessions } from "../contract.ts";
import { plugin, type World, world } from "./world.ts";

let own: Awaited<ReturnType<typeof plugin>>;
let t: TestServer;
let me: PagePerson;
let w: World;

before(async () => {
  own = await plugin();
  t = await testServer({ plugins: [own.folder, TEST_MODEL_PROVIDER], recording: "recorded" }, context);
  me = await owner(t, context);
  w = await world(t, me);
});
after(async () => {
  await t.close(context);
  await own.remove();
});

const FOLDER = { folder: tmpdir() };

const as = <T>(who: PiRoamPrincipal, fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
  t.host.root(fn, context, { principal: who });
/** Waits until `who` is told `count` archived sessions below `workspace`. */
const told = (who: PiRoamPrincipal, workspace: World["root"], count: number) =>
  as(who, async (ctx) => {
    const held = await ctx.get(ArchivedSessions, { workspace });
    let last: number | undefined;
    try {
      await until(
        held.sessions,
        (now) => {
          last = now;
          return now === count;
        },
        within(`${count} archived`, ctx),
      );
    } catch (error) {
      throw new Error(`told ${last}, not ${count}`, { cause: error });
    }
  });

it("counts them all, past a page, and follows an archive and a restore", async () => {
  await told(me, w.root, 0);
  const [first] = await w.archived(w.root, 53);
  await told(me, w.root, 53);
  await w.archive(w.root, first!, false);
  await told(me, w.root, 52);
});

it("counts sessions alone: neither an archived project nor what is inside it", async () => {
  const project = await w.make(Project, w.root, "Proyecto", FOLDER);
  await w.session(project, "Adentro");
  await w.archived(project, 1, "Archivada adentro");
  await told(me, w.root, 53);
  await told(me, project, 1);
  await w.archive(w.root, project);
  await told(me, w.root, 52);
  await w.archive(w.root, project, false);
  await told(me, w.root, 53);
});

it("tells each person only what they can see, and nothing to an agent", async () => {
  const shared = await w.make(Project, w.root, "De Ana", FOLDER);
  await w.archived(shared, 2, "De Ana");
  const ana = await person(t, { name: "Ana", in: [shared] }, context);
  const nobody = await person(t, { name: "Nadie" }, context);
  await told(ana, shared, 2);
  await told(ana, w.root, 2);
  await told(nobody, w.root, 0);
  await told(nobody, shared, 0);
  await told(me, w.root, 55);
  const session = await w.session(shared, "Agente");
  await assert.rejects(told({ kind: "worker", session } as never, shared, 2));
});

it("reads the archive once for a person's pages", async () => {
  const seeks = () => t.count("pi.things.archived-seeks");
  await told(me, w.root, 55);
  // Another person who sees as much of it, and nobody asked for yet.
  const fresh = await person(t, { name: "Otra", in: [w.root] }, context);
  const start = seeks();
  await told(fresh, w.root, 55);
  assert.equal(seeks() - start, 1);
  for (let page = 0; page < 5; page++) await told(fresh, w.root, 55);
  assert.equal(seeks() - start, 1, "loaded again: no read");
});

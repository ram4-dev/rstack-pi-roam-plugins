// A Pi with this plugin, for its tests: the plugin's copy to install, and sessions made, archived and restored in it.
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ArchivedList,
  type Ctx,
  BACKGROUND_CONTEXT as context,
  type PiRoamPrincipal,
  Workspace,
  sessionOf,
  until,
  type WorkspaceId,
  withTicks,
} from "@earendil-works/pi-roam/v1";
import { makeWorkspace, Things } from "@earendil-works/pi-roam/v1/server";
import { SessionControl, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
  callAnswer,
  ids,
  type PagePerson,
  type TestServer,
  testModelProvider,
  within,
} from "@earendil-works/pi-roam/v1/testing";
import { workingSessions } from "../contract.ts";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

const coding = await readFile(join(ROOT, "node_modules/@earendil-works/pi-roam/plugins/coding/contract.web.ts"), "utf8");
/** Whether this Pi Roam draws the buttons on each row: they need a registry not every one has. */
export const ROW_BUTTONS = coding.includes("CodingRailRowControls");

/** The plugin in a folder of its own, each of `edits` made to it. */
export async function plugin(edits: Readonly<Record<string, (text: string) => string>> = {}) {
  const at = await mkdtemp(join(tmpdir(), "pi-working-sessions-"));
  const folder = join(at, "plugin");
  await cp(ROOT, folder, { recursive: true, filter: (from) => !/\/(node_modules|test)$/.test(from) });
  const all = { ...edits };
  // Without them, only those go.
  if (!ROW_BUTTONS)
    all["web.tsx"] = (text) =>
      text
        .replace("  CodingRailRowControls,\n", "")
        .replace(/ {2}self\.contribute\(CodingRailRowControls, \[[\s\S]*?\n {2}\]\);\n/, "");
  for (const [file, edit] of Object.entries(all)) {
    const text = await readFile(join(folder, file), "utf8");
    const edited = edit(text);
    if (edited === text) throw new Error(`${file}: the edit changed nothing`);
    await writeFile(join(folder, file), edited);
  }
  return { folder, remove: () => rm(at, { recursive: true, force: true }) };
}

/** What a test does in `server`, as its owner `as`. */
export async function world(server: TestServer, as: PagePerson) {
  const asServer = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) => server.host.root(fn, context);
  const asOwner = <T>(fn: (ctx: Ctx<PiRoamPrincipal>) => Promise<T>) =>
    server.host.root(fn, context, { principal: as });
  const root = await asServer(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx));
  const provider = await testModelProvider(server, { workspace: root, by: as, script: [] }, context);
  const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
  const by = { kind: "person", person: as.person } as const;
  const make = (kind: object, workspace: WorkspaceId, name: string, input: object) =>
    asServer(
      async (ctx) =>
        (await makeWorkspace(await ctx.get(Things, {}), kind as never, { workspace, name, input, by } as never, ctx))
          .workspace,
    );
  const session = (workspace: WorkspaceId, name: string) => make(SessionWorkspace, workspace, name, { model });
  const archive = async (parent: WorkspaceId, workspace: WorkspaceId, archived = true) => {
    // Pi refuses while a place just made is still being set up.
    for (let tries = 0; ; tries++) {
      try {
        await asOwner(async (ctx) =>
          withTicks(await ctx.get(Workspace, { workspace: parent }), "move")!.archiveWorkspace(
            { workspace, archived },
            ctx,
          ),
        );
        return;
      } catch (error) {
        if (tries > 50 || !String(error).includes("still being")) throw error;
        await new Promise((done) => setTimeout(done, 100));
      }
    }
  };
  return {
    root,
    asOwner,
    make,
    session,
    archive,
    /** A session in `workspace` busy for longer than any test. */
    working: async (workspace: WorkspaceId, name: string) => {
      const script = [callAnswer("bash", { command: "sleep 300" })];
      const provider = await testModelProvider(server, { workspace: root, by: as, script, name: "Lento" }, context);
      const made = await make(SessionWorkspace, workspace, name, { model: { ...model, provider } });
      await asServer(async (ctx) =>
        (await ctx.get(SessionControl, { session: sessionOf(made) })).send(
          { text: "Trabaja.", author: { kind: "plugin", plugin: workingSessions.name, name: "Test" }, requestId: "1" },
          ctx,
        ),
      );
      return made;
    },
    /** Whether the owner's Archive lists `workspace`. */
    isArchived: (workspace: WorkspaceId) =>
      asOwner(async (ctx) => {
        const held = await ctx.get(ArchivedList, { workspace: root, screen: "test" });
        const { rows } = await until(held.list, () => true, within("the Archive", ctx));
        return rows.some((row) => row.workspace === workspace);
      }),
    /** `count` sessions in `workspace`, archived. */
    archived: async (workspace: WorkspaceId, count: number, name = "Vieja") => {
      const made: WorkspaceId[] = [];
      for (let at = 1; at <= count; at++) {
        const one = await session(workspace, `${name} ${at}`);
        await archive(workspace, one);
        made.push(one);
      }
      return made;
    },
  };
}
export type World = Awaited<ReturnType<typeof world>>;

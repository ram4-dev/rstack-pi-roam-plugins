// The CLIs of whoever runs the tests are signed in with a real account: they must never be found, nor asked. Before any
// server starts, this process has a home of its own and none of their folders in its path.
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export const HOME = mkdtempSync(join(tmpdir(), "limits-home-"));
process.env.HOME = HOME;
process.env.PATH = `${dirname(process.execPath)}:/usr/bin:/bin`;
process.once("exit", () => rmSync(HOME, { recursive: true, force: true }));

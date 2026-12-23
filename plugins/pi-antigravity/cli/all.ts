import type { HarnessId } from "../harnesses.ts";
import { antigravity } from "./antigravity.ts";
import { claude } from "./claude.ts";
import { codex } from "./codex.ts";
import type { Cli } from "./harness.ts";
import { opencode } from "./opencode.ts";

export const CLIS: Readonly<Record<HarnessId, Cli>> = { "claude-code": claude, codex, opencode, antigravity };

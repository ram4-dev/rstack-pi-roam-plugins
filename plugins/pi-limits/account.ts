// Whose a provider's limits are: by the ids its own API or CLI tells, never by how alike the figures are. What leaves
// here is a digest of them and two letters; the ids and the mail are dropped where they are read.
import { createHash } from "node:crypto";
import { KINDS } from "./contract.ts";

/** `key`: the same wherever the account is signed in. `letters`: to tell two apart, `""` where nothing says who it is. */
export type Account = { readonly key: string; readonly letters: string };

/** Who keeps the accounts of a kind: a harness and Pi's own provider of one company can be of one account. */
const FAMILIES: Readonly<Record<string, string>> = {
	[KINDS.anthropic]: "anthropic",
	[KINDS.claudeCode]: "anthropic",
	[KINDS.openaiCodex]: "chatgpt",
	[KINDS.codex]: "chatgpt",
	[KINDS.radius]: "radius",
	// Asked only how it is signed in: it tells no limit either way.
	[KINDS.openai]: "openai",
};
export const familyOf = (kind: string): string | null => (Object.hasOwn(FAMILIES, kind) ? FAMILIES[kind]! : null);

const text = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

/** The account of all of `ids`, the organization's and the person's: a team's members have a limit each. One missing: unknown. */
function accountOf(family: string, ids: readonly unknown[], mail: unknown): Account | undefined {
	const all = ids.map(text);
	if (all.includes("")) return undefined;
	const digest = createHash("sha256")
		.update(["pi-limits", family, ...all].join("\n"))
		.digest("hex")
		.slice(0, 16);
	const [name = ""] = text(mail).toLowerCase().split("@");
	return { key: `${family}:${digest}`, letters: name === "" ? "" : `${[...name].slice(0, 2).join("")}…` };
}

/** Claude's: the organization's id and the person's mail, which both `claude auth status` and its profile address tell. */
export const claudeAccount = (organization: unknown, mail: unknown): Account | undefined =>
	accountOf("anthropic", [organization, text(mail).toLowerCase()], mail);
/** ChatGPT's: the workspace's id and the user's, in its token's claims and in `account/read` of `codex app-server`. */
export const chatgptAccount = (workspace: unknown, user: unknown, mail: unknown): Account | undefined =>
	accountOf("chatgpt", [workspace, user], mail);
export const radiusAccount = (organization: unknown, principal: unknown): Account | undefined =>
	accountOf("radius", [organization, principal], "");

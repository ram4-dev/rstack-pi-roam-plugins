// Which plugins the Inbox looks for. Another one, Slack say, is one more here.
import { sourceOf } from "./source.web.ts";

/** `desk`: the kind of its own section, to open it, and to know that the plugin is there though it gives nothing yet. */
const service = (name: "mail" | "whatsapp") =>
	({ id: name, name, desk: `ram4.${name}.desk`, Registry: sourceOf(`ram4.${name}`) }) as const;
export type Known = ReturnType<typeof service>;
export const MAIL = service("mail");
export const WHATSAPP = service("whatsapp");
/** Those that only tell things, in the order in which one of them says what several would. Not there: nobody notices. */
const teller = (id: "captains" | "automations" | "limits" | "access" | "prs", plugin: string) =>
	({ id, name: id, Registry: sourceOf(plugin) }) as const;
export const CAPTAINS = teller("captains", "ram4.captains");
export const AUTOMATIONS = teller("automations", "ram4.automations");
export const LIMITS = teller("limits", "ram4.limits");
export const ACCESS = teller("access", "ram4.agent-access");
export const PRS = teller("prs", "ram4.github-prs");
export const AGENTS = "agents";
export const SESSIONS = "sessions";
/** Of what is about the same, the first of these that waits is the one that shows. */
export const FIRST = [AGENTS, CAPTAINS.id, SESSIONS, AUTOMATIONS.id] as const;
export const VIEWS = ["all", "waits", "unread"] as const;
export type View = (typeof VIEWS)[number];

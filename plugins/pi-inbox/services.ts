// Which plugins the Inbox looks for. Another one, Slack say, is one more here, and in `useServices`.
import { sourceOf } from "./source.web.ts";

/** `desk`: the kind of its own section, to open it, and to know that the plugin is there though it gives nothing yet. */
const service = (name: "mail" | "whatsapp") =>
	({ id: name, name, desk: `ram4.${name}.desk`, Registry: sourceOf(`ram4.${name}`) }) as const;
export type Known = ReturnType<typeof service>;
export const MAIL = service("mail");
export const WHATSAPP = service("whatsapp");
export const AGENTS = "agents";
export const VIEWS = ["all", "waits", "unread"] as const;
export type View = (typeof VIEWS)[number];

// A captain's tools for its own automations. The server knows whose they are by the session that calls.

import { arr, bool, lit, obj, oneOf, opt, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, type HarnessTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { CaptainAct, Captaincy, Listed } from "./contract.ts";
import { When } from "./schedule.ts";

export const ABOUT = "Wake yourself or your flock at a time, once or again and again (automations).";
export const PROMPT =
	"To be woken at a time, or again and again (check the CI every 2 hours, report on Fridays), save an automation with " +
	"`save_automation`; `list_automations` shows them with their next and last runs. It wakes only you or your flock. " +
	"Remove those no longer needed.";

const FROM = "`automation` from `list_automations`";

export function captainTools(named: (verb: string) => string): readonly HarnessTool[] {
	return [
		defineTool({
			name: named("list-automations"),
			scope: "main",
			description:
				"Lists the automations of your place, each with its next runs and its last ones. `mine: false`: a person made " +
				"it, and only a person changes it.",
			parameters: obj({}),
			structuredOutputSchema: arr(Listed),
			replay: "safe",
			execute: async (_args, _api, context) =>
				answered(await chord(async (ctx) => [...(await (await ctx.get(Captaincy, {})).list({}, ctx))], context)),
		}),
		defineTool({
			name: named("save-automation"),
			scope: "main",
			description:
				"Makes an automation of yours, or changes the fields given of one " +
				`(${FROM}). \`when\`: \`{ kind: "once", at: "2026-12-24T18:00", zone }\`, \`{ kind: "every", minutes, from: 0, ` +
				'zone }`, `{ kind: "weekly", days: [1, 5], time: "09:00", zone }` (1 is Monday) or `{ kind: "cron", ' +
				"expression, zone }`; `zone` is your owner's, as `America/Argentina/Buenos_Aires`: ask when you don't know it. At " +
				"least 5 minutes between two runs. `act`: a message to you, or to a session of your flock with `to`, or a new flock " +
				"session on `brief`, which must stand alone. The message comes as from the automation. `missed`: when Pi was off at " +
				"its time, run once later (`once`, the default) or not (`skip`). `overlap`: while the run before goes on, `skip` " +
				"(the default) or `wait`. `on: false` pauses it, `on: true` resumes it. Answers it as it is then: check `next`.",
			parameters: obj({
				automation: opt(str()),
				name: opt(str({ min: 1, max: 200 })),
				when: opt(When),
				act: opt(CaptainAct),
				missed: opt(oneOf("once", "skip")),
				overlap: opt(oneOf("skip", "wait")),
				on: opt(bool()),
			}),
			structuredOutputSchema: Listed,
			execute: async (args, _api, context) =>
				answered(await chord(async (ctx) => (await ctx.get(Captaincy, {})).save(args, ctx), context)),
		}),
		defineTool({
			name: named("remove-automation"),
			scope: "main",
			description: `Removes an automation of yours, with its history (${FROM}).`,
			parameters: obj({ automation: str() }),
			structuredOutputSchema: obj({ done: lit(true) }),
			execute: async (args, _api, context) => {
				await chord(async (ctx) => (await ctx.get(Captaincy, {})).remove(args, ctx), context);
				return answered({ done: true });
			},
		}),
	];
}

import {
	agentKind,
	agentTool,
	contribute,
	defineFacet,
	epochNow,
	type FacetSelf,
	type RegistryValue,
	sessionOf,
} from "@earendil-works/pi-roam/v1";
import { conversationKey } from "@earendil-works/pi-roam/v1/harness";
import { againAll, againWhen, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { boardHooks } from "./board-hooks.ts";
import { LogbookKind } from "./contract.ts";
import { type CaptainToolSet, CaptainToolSets } from "./contract.worker.ts";
import { serveEar } from "./ear.ts";
import { captainMakeTool } from "./make-tool.ts";
import { captainsPlugin } from "./plugin.ts";
import { captainPrompt, crewPrompt, githubPrompt } from "./prompt.ts";
import { ReportTask, reportHooks } from "./reports.ts";
import { captainTools } from "./tools.ts";
import { issuesPrompt } from "./wiki-marks.ts";
import { fileText, memoryPrompt, pinnedPrompt, revOf, rulesPrompt, usedPrompt } from "./wiki-prompt.ts";
import { wikiTools } from "./wiki-tools.ts";

const TASKS = [ReportTask];
const USED = "captain_pages_before";
const NAMESPACE = agentKind(LogbookKind.name);

export default defineFacet((host, self) => {
	captainMakeTool(self);
	serveEar(host);
	host.serve(CaptainToolSets, { compose: (table) => table.map(({ value }) => value) });
	contribute(host, captainsPlugin.id("harness"), (self) => serveHarness(self, self.registry(CaptainToolSets)));
});

function serveHarness(self: FacetSelf, given: RegistryValue<readonly CaptainToolSet[]>): void {
	// The version of its rules the collie got with its newest request.
	let rulesSeen: number | undefined;
	thingHarness(self, LogbookKind, (things, { agent }) => {
		// The nearest logbook is this session's captain's.
		const held = things.at(-1);
		const book = held?.ref.book;
		if (held === undefined || book === undefined) return { tasks: TASKS };
		const session = sessionOf(held.workspace);
		const { captain } = book.value;
		// The captain is known a moment after its session is made: the part is given again then.
		const again = againWhen([book], (value) => value.captain);
		if (captain === null) return { tasks: TASKS, again };
		if (captain === session) {
			const named = (verb: string) => agentTool(LogbookKind.name, verb);
			const sets = given.value ?? [];
			return {
				description: [
					"Lead your flock: start sessions, read and answer them, keep issues and your logbook.",
					...sets.map(({ about }) => about),
				].join(" "),
				tools: [
					...captainTools(held.thing, named, () => rulesSeen),
					...wikiTools(held.thing, named),
					...sets.flatMap(({ tools }) => tools(named)),
				],
				tasks: TASKS,
				hooks: boardHooks(held.thing),
				// Another plugin's tools come and go with it.
				again: againAll(
					again,
					againWhen([given], (value) => value),
				),
				prompt: [
					{ key: "captain", render: () => captainPrompt(book.value, NAMESPACE) },
					{
						key: "captain_mission",
						render: () =>
							fileText(
								book.value.mission,
								"None yet: ask your owner what you are for, then write it into the rules.",
							),
					},
					{
						key: "captain_rules",
						render: ({ conversationId }) => {
							const wiki = held.ref.wiki?.value;
							if (agent.main.value === conversationKey(conversationId)) rulesSeen = revOf(wiki, "rules");
							return rulesPrompt(book.value, wiki);
						},
					},
					{
						key: "captain_index",
						render: () => {
							const wiki = held.ref.wiki?.value;
							// None yet where the server is still on the version before: the notes whole, as it gives them.
							return wiki === undefined
								? fileText(book.value.notes, "Empty.")
								: memoryPrompt(book.value, wiki, epochNow());
						},
					},
					{
						key: "captain_pinned",
						render: () => {
							const wiki = held.ref.wiki?.value;
							return wiki === undefined ? undefined : pinnedPrompt(book.value, wiki, epochNow());
						},
					},
					{ key: "captain_issues", render: () => issuesPrompt(book.value) },
					{
						key: "captain_github",
						render: () => githubPrompt(held.ref.tracker?.value, held.ref.board?.value.on === true),
					},
					{
						key: "captain_more",
						render: () => (sets.length === 0 ? undefined : sets.map(({ prompt }) => prompt).join("\n")),
					},
					{
						key: USED,
						render: ({ shown }) => {
							const wiki = held.ref.wiki?.value;
							return wiki === undefined ? undefined : usedPrompt(USED, wiki, shown);
						},
					},
				],
			};
		}
		return {
			tasks: TASKS,
			again,
			hooks: [
				...reportHooks(session, held.thing, (conversation) => agent.main.value === conversation),
				...boardHooks(held.thing),
			],
			prompt: [{ key: "crew", render: () => crewPrompt(book.value) }],
		};
	});
}

import { arr, defineFacet, described, int, nul, num, obj, oneOf, opt, str, union } from "@earendil-works/pi-roam/v1";
import { defineExtension } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { VISUAL_TOOL } from "./contract.ts";
import { visualsPlugin } from "./plugin.ts";
import { inWords, readVisual } from "./visual.ts";

/** The rule and the tool in one text: it is sent with every request, so each word of it is paid for each time. */
export const DESCRIPTION = `Draws a small visual in the chat from your data.
Use it when seeing beats reading: 3+ numbers to compare (bars), a trend (line), steps that branch or loop (flow), 2-4 options on the same criteria (compare).
Not for a yes/no, a confirmation, one or two numbers, code, a plain list or a straight sequence. At most one per answer.
Never invent or fill in data: null is missing, 0 is zero.
The drawing replaces the explanation: don't retell it. After it write at most three short sentences, no lists: the conclusion, the risk, what the person must decide. They must stand without it.`;

const text = str();

export const visualTool = defineTool({
	name: VISUAL_TOOL,
	// The model's alone: a script's calls are kept cut, and a cut one can't be drawn.
	direct: true,
	callers: ["model"],
	// A subagent's transcript is rarely read, and its report travels as text.
	scope: "main",
	description: DESCRIPTION,
	// Loose on purpose: what doesn't fit is shown as a table or text (`readVisual`), not refused.
	parameters: obj({
		// First: with the plugin off, Pi names the call by its first text.
		title: text,
		kind: oneOf("bars", "line", "flow", "compare"),
		note: opt(described(text, "Source or caveat")),
		unit: opt(described(text, "bars, line: one for all values")),
		labels: opt(described(arr(text), "bars, line; a line's evenly spaced")),
		series: opt(arr(obj({ name: text, values: arr(union([num(), text, nul()])) }))),
		steps: opt(
			arr(
				obj({
					text,
					note: opt(text),
					next: opt(
						described(arr(obj({ to: int(), label: opt(text) })), "Step numbers from 1; default the following"),
					),
				}),
			),
		),
		options: opt(arr(text)),
		rows: opt(described(arr(obj({ name: text, cells: arr(union([text, nul()])) })), "compare: a cell per option")),
		pick: opt(described(int(), "Recommended option, from 1")),
	}),
	replay: "safe",
	execute: async (args) => ({
		output: [{ type: "text", text: inWords(readVisual(args)) }],
		// When it was drawn: the page moves a drawing only as it arrives (`arrival.ts`).
		details: { at: Date.now() },
	}),
});

export default defineFacet((_host, self) => {
	self.contribute(HarnessPlugins, [defineExtension({ name: visualsPlugin.id("agent"), tools: [visualTool] })]);
});

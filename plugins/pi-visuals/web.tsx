import { defineFacet, type MessageData, Translations } from "@earendil-works/pi-roam/v1";
import { type CardCall, type Label, type ToolCall, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { VISUAL_TOOL } from "./contract.ts";
import { messages } from "./messages.ts";
import { LIMITS, plain } from "./visual.ts";
import { VisualCard } from "./visual-card.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	toolCard(self, VISUAL_TOOL, {
		describe: words,
		summary: (count, place) => ({ message: messages.message("drewCount", count, place), count }),
		hasResult: (call: ToolCall) => call.status === "done" && call.args.kind === "object",
		result: VisualCard,
	});
});

function words(call: CardCall): Label {
	const title = call.args.kind === "object" ? plain(call.args.value.title, LIMITS.title) : "";
	const verb: MessageData = title === "" ? messages.message("drewPlain") : messages.message("drew", title);
	return title === "" ? { kind: "tool", verb } : { kind: "tool", verb, object: title };
}

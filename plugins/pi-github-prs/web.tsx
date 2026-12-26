import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, CheckRow, command, pageHold, plugin } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import {
	SessionParts,
	type SideCommandsProps,
	type SidePartProps,
	sidePart,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { addArea } from "./areas.ts";
import { PR_SWITCHES, ReviewToolsKind } from "./contract.ts";
import { OpenPr, PrHold } from "./Dock.tsx";
import { messages } from "./messages.ts";
import { type PrPlace, type PrRef, prRoute } from "./pr-route.ts";
import { SOURCE } from "./source.tsx";
import { PrsSource } from "./source.web.ts";
import { Viewer } from "./Viewer.tsx";

const web = plugin("ram4.github-prs");
const token = web.sidePart<PrPlace>("viewer");

const prOf = (at: PrPlace): PrRef | undefined => (at === "start" ? undefined : at);

/** The panel as a tab of a session's area. */
function SideViewer({ session, conversation, route }: SidePartProps<PrPlace>) {
	const { go } = route;
	const onPr = useCallback((pr: PrRef | undefined) => go(pr ?? "start"), [go]);
	const beside = useMemo(() => ({ session, conversation }), [session, conversation]);
	return <Viewer pr={prOf(route.value)} onPr={onPr} beside={beside} />;
}

/** Says where a session's area is and opens the panel in it; mounted wherever a session shows with one. */
function AreaHere({ session, conversation, open }: SideCommandsProps<PrPlace>) {
	const mark = useRef<HTMLSpanElement>(null);
	const latest = useRef(open);
	useLayoutEffect(() => {
		latest.current = open;
	});
	useLayoutEffect(
		() =>
			mark.current === null
				? undefined
				: addArea({
						mark: mark.current,
						beside: { session, conversation },
						open: (pr) => latest.current(pr ?? "start"),
					}),
		[session, conversation],
	);
	return <span ref={mark} hidden data-github-prs-area="" />;
}

export default defineFacet((host, self) => {
	host.serve(PrsSource, { compose: ([first]) => first?.value });
	self.contribute(PrsSource, SOURCE);
	self.contribute(Translations, messages.translations);
	switchesPage(self, ReviewToolsKind, {
		makeRow: CheckRow,
		title: messages.message("toolsTitle"),
		icon: CallSplitIcon,
		switches: PR_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			read: { label: messages.message("toolRead") },
			drafts: { label: messages.message("toolDrafts") },
			comment: { label: messages.message("toolComment"), line: messages.message("toolCommentLine") },
			edit: { label: messages.message("toolEdit") },
			remove: { label: messages.message("toolRemove") },
			submit: { label: messages.message("toolSubmit"), line: messages.message("toolSubmitLine") },
		},
	});
	command(self, OpenPr);
	pageHold(self, PrHold);
	self.contribute(SessionParts, [
		sidePart({
			token,
			title: messages.message("pane"),
			icon: CallSplitIcon,
			component: SideViewer,
			commands: AreaHere,
			route: prRoute,
			tabTitle: (at) => {
				const pr = prOf(at);
				return pr && `#${pr.number} · ${pr.repo}`;
			},
		}),
	]);
});

// Another list, in the bar, with only its own copy of `source.web.ts` (the test puts it beside this file): what the Inbox will do.
import { defineFacet, plugin, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useRegistry } from "@earendil-works/pi-roam/v1/web";
import { CodingRailSections } from "@earendil-works/pi-roam/v1/web/coding";
import { useState } from "react";
import { type Source, type SourceAnswer, WhatsappSource } from "../../source.web.ts";

const ASK = { view: "all", words: "", people: [], limit: 50 } as const;

function Otra({ root }: { readonly root: WorkspaceId }) {
	const source = useRegistry(WhatsappSource);
	return source === undefined ? <p data-otra="none" /> : <With root={root} source={source} />;
}
function With({ root, source: { Feed, View } }: { readonly root: WorkspaceId; readonly source: Source }) {
	const [answer, setAnswer] = useState<SourceAnswer>();
	const [open, setOpen] = useState<string>();
	return (
		<div data-otra={answer?.state} data-otra-from={answer?.account.address} data-otra-waits={answer?.waits}>
			<Feed ask={ASK} instead onAnswer={setAnswer} workspace={root} />
			{answer?.rows.map((row) => (
				<p key={row.id}>
					<button data-otra-row={row.who} data-waits={row.waits} onClick={() => setOpen(row.id)} type="button">
						{`${row.who}: ${row.start}`}
					</button>
					{row.acts.map((act) => (
						<button
							data-otra-act={`${row.who} ${act}`}
							key={act}
							onClick={() => void answer.act(row.id, act)}
							type="button"
						>
							{act}
						</button>
					))}
				</p>
			))}
			{open === undefined ? null : <View id={open} workspace={root} />}
		</div>
	);
}
export default defineFacet((_host, self) => {
	self.contribute(CodingRailSections, [
		{ slot: "body", part: plugin("prueba.otra").id("otra"), order: 1, component: Otra },
	]);
});

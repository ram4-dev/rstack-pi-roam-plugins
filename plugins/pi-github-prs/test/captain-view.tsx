// What a captain's view looks like to this plugin: a whole conversation from the transcript's own parts, with no
// session area (`useSessionSide()` is undefined there) and a log at its side that is nobody's transcript. Captains
// itself is another repository.
import { defineFacet, type SessionId } from "@earendil-works/pi-roam/v1";
import type { ConversationKey } from "@earendil-works/pi-roam/v1/harness";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import {
	type AppProps,
	appView,
	GroupIcon,
	plugin,
	SheetFrame,
	useHeld,
	useNarrowViewport,
	useSheet,
} from "@earendil-works/pi-roam/v1/web";
import { MainConversationOf, type MainConversationTold, NOT_TOLD } from "@earendil-works/pi-roam/v1/web/sessions";
import { SessionComposer, Transcript, TranscriptDock } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";

const own = plugin("ram4-test.captainview");
const PR = "https://github.com/octocat/example/pull/127";
const NO_READ = [] as const;

export default defineFacet((_host, self) => {
	appView(self, {
		id: own.app("app"),
		title: own.messages({ en: { app: "Captain" } }).message("app"),
		icon: GroupIcon,
		component: Captain,
	});
});

function Captain({ path }: AppProps) {
	const session = path.at(-1)?.workspace as unknown as SessionId;
	const [{ main }, setTold] = useState<MainConversationTold>(NOT_TOLD);
	const narrow = useNarrowViewport();
	return (
		<div style={{ display: "flex", flexDirection: narrow ? "column" : "row", blockSize: "100%", minInlineSize: 0 }}>
			<MainConversationOf onTold={setTold} session={session} />
			<div
				style={{ flex: 1, minInlineSize: 0, minBlockSize: 0, display: "flex", flexDirection: "column" }}
				data-chat=""
			>
				{main && <Chat session={session} main={main} />}
			</div>
			<Log />
		</div>
	);
}

function Chat({ session, main }: { session: SessionId; main: ConversationKey }) {
	const feed = useHeld(AgentConversation, { session, conversation: main }, NO_READ);
	return (
		<>
			<Transcript session={session} conversation={main} onShown={() => {}} />
			<TranscriptDock>
				{feed.kind === "ready" && <SessionComposer session={session} conversation={main} />}
			</TranscriptDock>
		</>
	);
}

function Log() {
	const sheet = useSheet();
	return (
		<aside
			data-log=""
			style={{ inlineSize: "min(100%, 18rem)", overflow: "auto", padding: 12, borderInlineStart: "1px solid #8884" }}
		>
			<h2>Bitácora</h2>
			<p>
				Worker 3: <a href={PR}>PR lista</a>
			</p>
			<p data-log-text="">Revisar octocat/example#127 antes de cerrar.</p>
			<pre>
				<code data-log-code="">{`$ gh pr create\n${PR}`}</code>
			</pre>
			<button type="button" data-log-issue="" onClick={() => sheet.open("issue")}>
				Issue 12
			</button>
			{sheet.isOpen("issue") && (
				<SheetFrame title="Issue 12" onClose={sheet.close}>
					<p>
						Lo cierra{" "}
						<a href={PR} data-issue-link="">
							octocat/example#127
						</a>
					</p>
				</SheetFrame>
			)}
		</aside>
	);
}

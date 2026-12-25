// The sessions that wait for whoever looks: Pi's own requests (a question, a permission) they can answer now.

import { BACKGROUND_CONTEXT, type RequestId, RequestInbox } from "@earendil-works/pi-roam/v1";
import { useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";

const REVISION = ["revision"] as const;
/** The most Pi gives at once. */
const PAGE = 100;
const NONE: ReadonlySet<string> = new Set();

export function useAsking(): ReadonlySet<string> {
	const host = useHost();
	const hold = useHeld(RequestInbox, {}, REVISION);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const revision = held?.data.revision;
	const [asking, setAsking] = useState(NONE);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `revision`: something was asked or answered.
	useEffect(() => {
		if (held === undefined) return;
		let old = false;
		host
			.root(async (ctx) => {
				const sessions = new Set<string>();
				for (let after: RequestId | undefined; ; ) {
					const { rows, next } = await held.plain.actionablePage(
						{ limit: PAGE, ...(after === undefined ? {} : { after }) },
						ctx,
					);
					for (const { workspace, conversation } of rows) {
						// Asked at the session, or from it about a place above.
						sessions.add(workspace);
						if (conversation !== undefined) sessions.add(conversation.session);
					}
					if (next === undefined || old) return sessions;
					after = next;
				}
			}, BACKGROUND_CONTEXT)
			.then(
				(sessions) => {
					// The same ones again: nobody who shows them is drawn again.
					if (!old)
						setAsking((before) =>
							before.size === sessions.size && [...sessions].every((each) => before.has(each))
								? before
								: sessions,
						);
				},
				// What was known stays: Pi's own Inbox says what went wrong, and the next change reads it again.
				() => undefined,
			);
		return () => {
			old = true;
		};
	}, [host, held, revision]);
	return asking;
}

// The pull requests that need their owner, for the Inbox. GitHub is asked by the server, and only while this is drawn;
// opened, one is the same panel as anywhere.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { CallSplitIcon, useHeld, useHost } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { useT } from "./calls.ts";
import { type Needs, PrNeeds } from "./contract.ts";
import { messages } from "./messages.ts";
import { type PrRef, parsePr, prName, prUrl } from "./pr-route.ts";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";
import { Viewer } from "./Viewer.tsx";

const NO_READ = [] as const;
/** Pi itself didn't answer: it is asked again. */
const RETRY_MS = 60_000;

function useNeeds(): { readonly needs: Needs | undefined; readonly starting: boolean } {
	const host = useHost();
	const hold = useHeld(PrNeeds, {}, NO_READ);
	const remote = hold.kind === "ready" ? hold.held.plain : undefined;
	const [needs, setNeeds] = useState<Needs>();
	useEffect(() => {
		if (remote === undefined) return;
		let over = false;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const ask = async () => {
			let wait = RETRY_MS;
			try {
				const now = await host.root((ctx) => remote.now({}, ctx), BACKGROUND_CONTEXT);
				wait = now.again;
				if (!over) setNeeds(now);
			} catch {
				// What was known stays.
			}
			if (!over) timer = setTimeout(ask, wait);
		};
		void ask();
		return () => {
			over = true;
			clearTimeout(timer);
		};
	}, [host, remote]);
	return { needs, starting: hold.kind === "loading" };
}

const Feed: Source["Feed"] = ({ ask, onAnswer }) => {
	const t = useT();
	const { needs, starting } = useNeeds();
	const sought = ask.words.trim().toLowerCase();
	const rows = (needs?.prs ?? [])
		.map((pr): SourceRow => {
			const [first, ...rest] = pr.why.map((why) => t(`need_${why}`));
			const ideas = pr.why.map((why) => ({ id: why, says: messages.message(`idea_${why}`) }));
			return {
				...{ id: prName(pr), who: `${pr.repo} #${pr.number}`, person: "", group: false, at: pr.at, unread: 1 },
				...{ waits: true, muted: false, why: "agent", acts: ["done"] },
				...{ subject: pr.title, start: "", reason: [first, ...rest].join(" · "), ideas },
			};
		})
		.filter(({ id, subject }) => ask.people.length === 0 && `${id} ${subject}`.toLowerCase().includes(sought));
	const answer: SourceAnswer = {
		// The rest of the list doesn't wait for GitHub.
		state: starting ? "starting" : needs?.late ? "late" : "on",
		...{ rows, more: false, waits: rows.length, account: { name: "", address: "" } },
		act: async () => async () => undefined,
		give: async (id) => {
			const row = rows.find((each) => each.id === id);
			const pr = parsePr(id);
			const text = [row?.who ?? id, row?.subject, row?.reason].filter(Boolean).join("\n");
			return { text, ...(pr === undefined ? {} : { link: prUrl(pr) }) };
		},
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
	return null;
};

const View: Source["View"] = ({ id }) => {
	const [pr, setPr] = useState<PrRef | undefined>(() => parsePr(id));
	return <Viewer onPr={setPr} pr={pr} />;
};
export const SOURCE: Source = {
	...{ id: "prs", name: messages.message("needTitle"), Icon: CallSplitIcon, asides: true, Feed, View },
	ideas: [{ id: "sum", says: messages.message("idea_sum") }],
};

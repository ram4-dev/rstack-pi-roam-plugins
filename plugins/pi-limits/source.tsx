// A limit about to run out, for the Inbox: once for each time it is renewed. Nobody is told by a figure that is old.

import { useHeld, useMessages, WarningIcon } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef } from "react";
import { Limits } from "./contract.ts";
import { messages } from "./messages.ts";
import type { Source, SourceAnswer, SourceRow } from "./source.web.ts";
import { runningOut } from "./view.ts";

const READ = ["providers"] as const;

const Feed: Source["Feed"] = ({ workspace, ask, onAnswer }) => {
	const { t } = useMessages(messages);
	const hold = useHeld(Limits, { workspace }, READ);
	const lines = hold.kind === "ready" ? hold.held.data.providers : [];
	const words = ask.words.trim().toLowerCase();
	const rows = runningOut(lines, Date.now())
		.map(({ line, window, mark }): SourceRow => {
			const name = line.machine === "" ? line.name : t("onMachine", line.name, line.machine);
			const left = Math.max(1, Math.round((window.resetsAt - Date.now()) / 60_000));
			const of = t("windowName", window.minutes);
			return {
				id: `${line.id} ${window.minutes} ${window.scope}`,
				...{ who: name, person: "", group: false, at: line.at, unread: 1, waits: true, muted: false },
				subject: t(
					"used",
					window.scope === "" ? of : t("windowOf", of, window.scope),
					t("percent", window.percent),
				),
				start: window.resetsAt === 0 ? t("noReset") : t("resets", window.resetsAt, t("left", left)),
				...{ why: "agent", reason: t("near"), acts: ["done"], mark },
			};
		})
		.filter(({ who, subject }) => ask.people.length === 0 && `${who} ${subject}`.toLowerCase().includes(words));
	const answer: SourceAnswer = {
		// Its own place says when a limit can't be had: here it is no news.
		...{ state: "on", rows, more: false, waits: rows.length, account: { name: "", address: "" } },
		act: async () => async () => undefined,
	};
	const latest = useRef({ answer, onAnswer });
	latest.current = { answer, onAnswer };
	const said = JSON.stringify(answer);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `said`: it changed.
	useEffect(() => latest.current.onAnswer(latest.current.answer), [said]);
	return null;
};

const View: Source["View"] = ({ workspace, id }) => {
	const { t } = useMessages(messages);
	const hold = useHeld(Limits, { workspace }, READ);
	const line =
		hold.kind === "ready" ? hold.held.data.providers.find((each) => id.startsWith(`${each.id} `)) : undefined;
	if (line === undefined) return null;
	return (
		<div data-limits-notice={line.name} style={{ padding: "var(--semantic-dimension-space-padding-large)" }}>
			<h3>{line.name}</h3>
			<ul>
				{line.windows.map((window) => (
					<li key={`${window.minutes} ${window.scope}`}>
						{t("used", t("windowName", window.minutes), t("percent", window.percent))}
						{window.resetsAt === 0
							? null
							: `. ${t("resets", window.resetsAt, t("left", Math.max(1, Math.round((window.resetsAt - Date.now()) / 60_000))))}`}
					</li>
				))}
			</ul>
		</div>
	);
};
export const SOURCE: Source = {
	...{ id: "limits", name: messages.message("title"), Icon: WarningIcon, asides: true, Feed, View },
};

// What a collie's owner reads in the Inbox when it doesn't see to its flock's reports.

import { Button, Stack } from "@earendil-works/elanor-react";
import type { EpochMs, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	type RequestFormProps,
	RowList,
	RowNote,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { messages } from "./messages.ts";
import { useLogbook } from "./use-logbook.ts";

type Input = {
	readonly home: WorkspaceId;
	readonly collie: SessionId;
	readonly name: string;
	readonly doing: "working" | "idle" | "stopped" | "failed" | "down" | "away";
	readonly since: EpochMs;
	readonly reports: readonly {
		readonly run: string;
		readonly session: SessionId;
		readonly name: string;
		readonly at: EpochMs;
	}[];
};
const OWED = ["owed"] as const;
/** The most it lists: the flock's tab has them all. */
const MOST = 10;

export function UnattendedLine({ input }: { readonly input: Input }) {
	const { t } = useMessages(messages);
	return t("unattendedLine", input.name, input.reports.length);
}

export function UnattendedForm({ input, canAnswer, pending, answer }: RequestFormProps<Input, { seen: true }>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const book = useLogbook(input.home, OWED);
	const open = book.kind === "ready" ? book.held.data.owed.rows.filter(({ state }) => state === "open") : undefined;
	const left = input.reports.filter(({ run }) => open === undefined || open.some((each) => each.run === run));
	return (
		<Stack align="stretch" data-captain-unattended="" gap="small">
			<span>
				{left.length === 0
					? t("unattendedOver")
					: input.doing === "stopped"
						? t("unattended_stopped", left.length)
						: t(`unattended_${input.doing}`)}
			</span>
			{left.length === 0 ? null : (
				<RowList>
					{left.slice(0, MOST).map(({ run, session, name, at }) => (
						<ValueRow
							key={run}
							label={<a href={links.href({ kind: "workspace", workspace: session })}>{name}</a>}
							value={<TimeAgo at={at} />}
						/>
					))}
				</RowList>
			)}
			<RowNote>
				<a href={links.href({ kind: "workspace", workspace: input.collie })}>{t("openChat")}</a>
			</RowNote>
			{canAnswer ? (
				<Button hierarchy="secondary" onClick={() => void answer({ seen: true })} pending={pending}>
					{t("seen")}
				</Button>
			) : null}
		</Stack>
	);
}

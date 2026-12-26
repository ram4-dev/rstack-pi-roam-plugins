// What Pi's owner reads in the Inbox of a machine past its limits.

import { Button, Stack } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	type RequestFormProps,
	RowHeading,
	RowList,
	RowNote,
	useLinks,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";

type Input = {
	readonly name: string;
	readonly why: string;
	readonly sessions: number;
	readonly who: readonly {
		readonly what: string;
		readonly ramGb: number;
		readonly session: SessionId | null;
		readonly of: string;
	}[];
};

export function StrainedLine({ input }: { readonly input: Input }) {
	const { t } = useMessages(messages);
	return t("strainedNow", input.name);
}

export function StrainedForm({ input, canAnswer, pending, answer }: RequestFormProps<Input, { seen: true }>) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const { why, sessions, who } = input;
	return (
		<Stack align="stretch" data-balancer-strained="" gap="small">
			<span>{t("reason", why)}</span>
			<span>{t("strainedSessions", sessions)}</span>
			{who.length === 0 ? null : (
				<>
					<RowHeading>{t("strainedWho")}</RowHeading>
					<RowList>
						{who.map(({ what, ramGb, session, of }) => (
							<ValueRow
								description={
									session === null ? (
										t("strainedUnknown")
									) : (
										<a href={links.href({ kind: "workspace", workspace: session })}>{t("strainedOf", of)}</a>
									)
								}
								key={`${session} ${what}`}
								label={what}
								value={t("gb", ramGb)}
							/>
						))}
					</RowList>
				</>
			)}
			<RowNote>{t("strainedNote")}</RowNote>
			{canAnswer ? (
				<Button
					data-balancer-seen=""
					hierarchy="secondary"
					onClick={() => void answer({ seen: true })}
					pending={pending}
				>
					{t("seen")}
				</Button>
			) : null}
		</Stack>
	);
}

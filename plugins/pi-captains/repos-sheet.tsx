// The repositories of GitHub a captain's issues live in, and the move of one local issue there. Both are a person's:
// what goes to GitHub is on the screen as it will be there, and a public repository is said before the button.

import { Button, Field, Input, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	PickRow,
	RowList,
	SheetFrame,
	useAction,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import styles from "./captains.module.css";
import type { Issue } from "./contract.ts";
import { type RepoCopy, repoOf, sameRepo } from "./github-contract.ts";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { messages } from "./messages.ts";

type Edit = NonNullable<LogbookHeld["can"]["edit"]>;

export function ReposSheet({
	repos,
	edit,
	onClose,
}: {
	readonly repos: readonly RepoCopy[];
	readonly edit: Edit | undefined;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	const [typed, setTyped] = useState("");
	const repo = repoOf(typed);
	const link = async () => {
		if (edit === undefined || repo === undefined) return;
		const linked = await action.run((ctx) => edit.linkRepo({ repo }, ctx));
		if (linked.kind === "done") setTyped("");
	};
	return (
		<SheetFrame onClose={onClose} title={t("repos")}>
			<Stack align="stretch" data-captain-repos="" gap="medium">
				{repos.length === 0 ? <Text className={styles.muted}>{t("noRepos")}</Text> : null}
				<RowList>
					{repos.map((each) => (
						<RepoRow copy={each} edit={edit} key={each.repo} />
					))}
				</RowList>
				{edit === undefined ? null : (
					<form
						onSubmit={(event) => {
							event.preventDefault();
							void link();
						}}
					>
						<Stack align="stretch" gap="small">
							<Field.Root className={styles.field}>
								<Field.Label>{t("linkRepo")}</Field.Label>
								<Input
									autoCapitalize="off"
									autoComplete="off"
									data-captain-repo=""
									onValueChange={(value: string) => setTyped(value)}
									placeholder={t("repoExample")}
									spellCheck={false}
									value={typed}
								/>
								<Field.Description>
									{typed.trim() !== "" && repo === undefined ? t("repoInvalid", typed) : t("unlinkHint")}
								</Field.Description>
							</Field.Root>
							<ErrorLine text={action.error} />
							<Button data-captain-link="" disabled={repo === undefined} pending={action.pending} type="submit">
								{t("link")}
							</Button>
						</Stack>
					</form>
				)}
			</Stack>
		</SheetFrame>
	);
}

function RepoRow({ copy, edit }: { readonly copy: RepoCopy; readonly edit: Edit | undefined }) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	return (
		<ValueRow
			control={
				edit === undefined ? undefined : (
					<Button
						density="compact"
						hierarchy="tertiary"
						onClick={() => action.run((ctx) => edit.unlinkRepo({ repo: copy.repo }, ctx))}
						pending={action.pending}
					>
						{t("unlink")}
					</Button>
				)
			}
			description={
				action.error ?? (copy.problem === null ? t(copy.visibility) : t("githubProblem", copy.problem.kind))
			}
			label={copy.repo}
		/>
	);
}

/** One local issue on its way to GitHub: where to, and exactly what goes. */
export function PublishSheet({
	issue,
	description,
	repos,
	edit,
	onClose,
	onMoved,
}: {
	readonly issue: Issue;
	readonly description: string;
	readonly repos: readonly RepoCopy[];
	readonly edit: Edit;
	readonly onClose: () => void;
	readonly onMoved: (ref: string) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	// With several, a person says which.
	const [repo, setRepo] = useState(repos.length === 1 ? repos[0]!.repo : "");
	const [title, setTitle] = useState(issue.title);
	const [body, setBody] = useState(description);
	const chosen = repos.find((each) => sameRepo(each.repo, repo));
	const open = chosen?.visibility === "public";
	const publish = async () => {
		if (chosen === undefined) return;
		const input = { id: issue.id, repo: chosen.repo, title: title.trim(), description: body };
		const moved = await action.run((ctx) => edit.publish(open ? { ...input, public: true } : input, ctx));
		if (moved.kind === "done") onMoved(moved.value.ref);
	};
	return (
		<SheetFrame onClose={onClose} title={t("publish")}>
			<Stack align="stretch" data-captain-publish="" gap="medium">
				<RowList>
					<PickRow
						label={t("repoField")}
						onPick={setRepo}
						options={repos.map((each) => ({ value: each.repo, label: each.repo }))}
						placeholder={t("repoExample")}
						value={repo}
					/>
				</RowList>
				<Text className={styles.muted}>{t("publishHint")}</Text>
				<Field.Root className={styles.field}>
					<Field.Label>{t("titleField")}</Field.Label>
					<Input maxLength={256} onValueChange={(value: string) => setTitle(value)} value={title} />
				</Field.Root>
				<Field.Root className={styles.field}>
					<Field.Label>{t("description")}</Field.Label>
					<TextArea onValueChange={(value: string) => setBody(value)} rows={8} value={body} />
				</Field.Root>
				{chosen === undefined || (chosen.visibility !== "public" && chosen.visibility !== "unknown") ? null : (
					<output className={styles.problem} data-captain-warning={chosen.visibility}>
						{t(open ? "publicWarning" : "unknownWarning", chosen.repo)}
					</output>
				)}
				<ErrorLine text={action.error} />
				<div className={styles.chips}>
					<Button
						data-captain-publish-go=""
						disabled={chosen === undefined || title.trim() === ""}
						onClick={publish}
						pending={action.pending}
					>
						{chosen === undefined ? t("publish") : t(open ? "publishPublic" : "publishIn", chosen.repo)}
					</Button>
					<Button hierarchy="tertiary" onClick={onClose}>
						{t("cancel")}
					</Button>
				</div>
			</Stack>
		</SheetFrame>
	);
}

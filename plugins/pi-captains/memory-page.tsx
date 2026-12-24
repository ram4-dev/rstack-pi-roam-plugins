// One page of the captain's memory in the panel: read, written and its history. What is saved is checked against what
// was read, so neither the person nor the captain writes over the other without seeing it.

import { Button, Field, IconButton, Input, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { EpochMs, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ArrowBackIcon, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { type ReactNode, useEffect, useState } from "react";
import styles from "./captains.module.css";
import { Prose } from "./issue-parts.tsx";
import { lineDiff } from "./line-diff.ts";
import type { LogbookHeld } from "./logbook-panel.tsx";
import { Marks, Writer } from "./memory-list.tsx";
import { messages } from "./messages.ts";
import type { Page, PageVersion } from "./wiki-contract.ts";

type Edit = NonNullable<LogbookHeld["can"]["edit"]>;
type Mode = "read" | "write" | "history";

/** The page of `key`, or a new one (`null`). */
export function MemoryPage({
	id,
	held,
	home,
	readOnly,
	onBack,
	onMade,
}: {
	readonly id: string | null;
	readonly held: LogbookHeld;
	readonly home: WorkspaceId;
	readonly readOnly: boolean;
	readonly onBack: () => void;
	readonly onMade: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	const edit = readOnly ? undefined : held.can.edit;
	const line = held.data.wiki.pages.find(({ key }) => key === id);
	const [mode, setMode] = useState<Mode>(id === null ? "write" : "read");
	const page = usePage(held, line?.name, line?.rev);
	const label = line?.name ?? (id === null ? t("newPage") : "");
	return (
		<section aria-label={label} className={styles.issue} data-captain-page={line?.name ?? ""}>
			<div className={styles.issueBar}>
				<IconButton
					aria-label={t("backToMemory")}
					data-captain-page-back-to-list=""
					hierarchy="tertiary"
					onClick={mode === "read" || id === null ? onBack : () => setMode("read")}
					title={t("backToMemory")}
				>
					<ArrowBackIcon />
				</IconButton>
				<span className={styles.number}>{label}</span>
				{mode !== "read" || line === undefined ? null : (
					<span className={styles.issueActs}>
						<Button
							data-captain-page-history=""
							density="compact"
							hierarchy="tertiary"
							onClick={() => setMode("history")}
						>
							{t("history")}
						</Button>
						{edit === undefined || page.page === undefined ? null : (
							<Button
								data-captain-page-edit=""
								density="compact"
								hierarchy="secondary"
								onClick={() => setMode("write")}
							>
								{t("edit")}
							</Button>
						)}
					</span>
				)}
			</div>
			<div className={styles.issueBody}>
				{id !== null && line === undefined ? (
					<Text className={styles.muted}>{t("pageGone")}</Text>
				) : mode === "history" && line !== undefined ? (
					<History edit={edit} held={held} home={home} id={line.key} rev={line.rev} />
				) : mode === "write" && edit !== undefined ? (
					<PageForm
						edit={edit}
						onDeleted={onBack}
						onSaved={(key) => (id === null ? onMade(key) : setMode("read"))}
						page={page.page}
					/>
				) : line === undefined ? null : (
					<Stack align="stretch" gap="small">
						<div className={styles.facts}>
							<Writer by={line.by} home={home} />
							{line.at === 0 ? null : <TimeAgo at={line.at as EpochMs} />}
							<Marks page={line} />
						</div>
						{line.described ? <Fact name={t("aboutField")}>{line.about}</Fact> : null}
						{line.when === "" ? null : <Fact name={t("whenField")}>{line.when}</Fact>}
						{line.sources.length === 0 ? null : (
							<p className={styles.callout} data-tone="neutral">
								{t("sources", line.sources.join(", "))}
							</p>
						)}
						<ErrorLine text={page.error} />
						{page.page === undefined ? (
							<Text className={styles.muted}>{t("loading")}</Text>
						) : page.page.text.trim() === "" ? (
							<Text className={styles.muted}>{t("emptyFile")}</Text>
						) : (
							<Prose text={page.page.text} />
						)}
					</Stack>
				)}
			</div>
		</section>
	);
}

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
	return (
		<p className={styles.pageFact}>
			<span>{name}</span> {children}
		</p>
	);
}

/** A page whole, read again when it changes; meanwhile the one before. */
function usePage(held: LogbookHeld, name: string | undefined, rev: number | undefined) {
	const read = held.can.read;
	const { overlap, error } = useAction(read);
	const [page, setPage] = useState<Page>();
	useEffect(() => {
		if (read === undefined || name === undefined || rev === undefined) return;
		let gone = false;
		overlap((ctx) => read.readPages({ pages: [name] }, ctx)).then((answer) => {
			if (!gone && answer.kind === "done") setPage(answer.value.pages[0]);
		});
		return () => {
			gone = true;
		};
	}, [read, name, rev, overlap]);
	return { page, error };
}

function PageForm({
	page,
	edit,
	onSaved,
	onDeleted,
}: {
	readonly page: Page | undefined;
	readonly edit: Edit;
	readonly onSaved: (key: string) => void;
	readonly onDeleted: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(edit);
	// What the person began from: a change meanwhile doesn't move the text under them, and is told as they save.
	const [base, setBase] = useState(page);
	const [name, setName] = useState(page?.name ?? "");
	const [about, setAbout] = useState(page?.about ?? "");
	const [when, setWhen] = useState(page?.when ?? "");
	const [text, setText] = useState(page?.text ?? "");
	const [now, setNow] = useState<Page | null>();
	const isSame =
		base !== undefined && name === base.name && about === base.about && when === base.when && text === base.text;
	const save = async (over: Page | undefined) => {
		const saved = await action.run((ctx) => {
			if (over === undefined) return edit.putPage({ page: name, text, about, when }, ctx);
			const changes = {
				...(name === over.name ? {} : { rename: name }),
				...(about === over.about ? {} : { about }),
				...(when === over.when ? {} : { when }),
				...(text === over.text
					? {}
					: over.text === ""
						? { append: text }
						: { edits: [{ old: over.text, new: text }] }),
			};
			// All of it in one act, also a new name with a new text.
			return edit.editPage({ page: over.name, rev: over.rev, checked: true, ...changes }, ctx);
		});
		if (saved.kind !== "done") return;
		if (saved.value.kind === "changed") setNow(saved.value.now);
		else if (saved.value.page !== null) onSaved(saved.value.page.key);
	};
	const remove = async (over: Page) => {
		const gone = await action.run((ctx) => edit.dropPage({ page: over.name, rev: over.rev }, ctx));
		if (gone.kind !== "done") return;
		if (gone.value.kind === "changed") setNow(gone.value.now);
		else onDeleted();
	};
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				void save(base);
			}}
		>
			<Stack align="stretch" gap="small">
				<Field.Root className={styles.field}>
					<Field.Label>{t("nameField")}</Field.Label>
					<Input
						data-captain-page-name=""
						maxLength={60}
						onValueChange={(value: string) => setName(value)}
						value={name}
					/>
				</Field.Root>
				<Field.Root className={styles.field}>
					<Field.Label>{t("aboutField")}</Field.Label>
					<Input
						data-captain-page-about=""
						maxLength={300}
						onValueChange={(value: string) => setAbout(value)}
						value={about}
					/>
				</Field.Root>
				<Field.Root className={styles.field}>
					<Field.Label>{t("whenField")}</Field.Label>
					<Input
						data-captain-page-when=""
						maxLength={300}
						onValueChange={(value: string) => setWhen(value)}
						value={when}
					/>
					<Field.Description>{t("lineHint")}</Field.Description>
				</Field.Root>
				<Field.Root className={styles.field}>
					<Field.Label>{t("textField")}</Field.Label>
					<TextArea
						data-captain-page-text=""
						onValueChange={(value: string) => setText(value)}
						rows={16}
						value={text}
					/>
				</Field.Root>
				{now === undefined ? null : (
					<section className={styles.callout} data-captain-page-changed="" data-tone="warning">
						<strong>
							{t(now === null ? "pageGone" : base === undefined ? "pageExists" : "changedMeanwhile")}
						</strong>
						{now === null || base === undefined ? null : (
							<>
								<Diff after={now.text} before={base.text} />
								<div className={styles.chips}>
									<Button
										data-captain-page-over=""
										density="compact"
										hierarchy="secondary"
										onClick={() => {
											setBase(now);
											setNow(undefined);
											void save(now);
										}}
									>
										{t("saveMine")}
									</Button>
									<Button density="compact" hierarchy="tertiary" onClick={() => onSaved(now.key)}>
										{t("keepTheirs")}
									</Button>
								</div>
							</>
						)}
					</section>
				)}
				<ErrorLine text={action.error} />
				<div className={styles.chips}>
					<Button
						data-captain-page-save=""
						disabled={name.trim() === "" || isSame}
						pending={action.pending}
						type="submit"
					>
						{t("save")}
					</Button>
					{base === undefined ? null : (
						<Button data-captain-page-delete="" hierarchy="tertiary" onClick={() => remove(base)}>
							{t("deletePage")}
						</Button>
					)}
				</div>
			</Stack>
		</form>
	);
}

/** Every version kept of page or file `id`, the one there is first; `rev` tells when to read it again. */
export function History({
	id,
	rev,
	held,
	edit,
	home,
}: {
	readonly id: string;
	readonly rev: number | string;
	readonly held: LogbookHeld;
	readonly edit: Edit | undefined;
	readonly home: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const read = held.can.read;
	const { overlap, error } = useAction(read);
	const action = useAction(edit);
	const [versions, setVersions] = useState<readonly PageVersion[]>();
	const [open, setOpen] = useState<number>();
	// biome-ignore lint/correctness/useExhaustiveDependencies: `rev` is what makes it read again.
	useEffect(() => {
		if (read === undefined) return;
		let gone = false;
		overlap((ctx) => read.pageHistory({ key: id }, ctx)).then((answer) => {
			if (!gone && answer.kind === "done") setVersions(answer.value);
		});
		return () => {
			gone = true;
		};
	}, [read, id, rev, overlap]);
	if (versions === undefined) return error === undefined ? null : <ErrorLine text={error} />;
	return (
		<>
			<ul className={styles.rows} data-captain-versions={versions.length}>
				{versions.map((version, at) => {
					const before = versions[at + 1];
					const isOpen = open === version.rev;
					return (
						<li className={styles.version} key={version.rev}>
							<button
								aria-expanded={isOpen}
								className={styles.versionHead}
								data-captain-version={at}
								onClick={() => setOpen(isOpen ? undefined : version.rev)}
								type="button"
							>
								<strong>{t(ACTS[version.act])}</strong>
								<span>
									<Writer by={version.by} home={home} />
								</span>
								{version.at === 0 ? null : <TimeAgo at={version.at as EpochMs} />}
							</button>
							{isOpen ? (
								<>
									{before === undefined || before.name === version.name ? null : (
										<Text className={styles.muted}>{t("wasNamed", before.name)}</Text>
									)}
									<Diff after={version.text} before={before?.text ?? ""} />
									{at === 0 || edit === undefined ? null : (
										<Button
											data-captain-version-back={at}
											density="compact"
											hierarchy="secondary"
											onClick={async () => {
												const back = await action.run((ctx) =>
													edit.restorePage({ key: id, rev: version.rev }, ctx),
												);
												if (back.kind === "done") setOpen(undefined);
											}}
											pending={action.pending}
										>
											{t("restoreVersion")}
										</Button>
									)}
								</>
							) : null}
						</li>
					);
				})}
			</ul>
			<Text className={styles.muted}>{t("historyHint")}</Text>
			<ErrorLine text={action.error} />
		</>
	);
}
const ACTS = {
	made: "actMade",
	changed: "actChanged",
	renamed: "actRenamed",
	deleted: "actDeleted",
	restored: "actRestored",
} as const;

/** How many lines around a change are shown. */
const AROUND = 2;

function Diff({ before, after }: { readonly before: string; readonly after: string }) {
	const { t } = useMessages(messages);
	const lines = lineDiff(before, after);
	const near = new Set<number>();
	for (const [at, { kind }] of lines.entries())
		if (kind !== "same") for (let each = at - AROUND; each <= at + AROUND; each++) near.add(each);
	if (near.size === 0) return <Text className={styles.muted}>{t("sameText")}</Text>;
	return (
		<div className={styles.diff} data-captain-diff="">
			{lines.map(({ kind, text }, at) => {
				const Line = kind === "in" ? "ins" : kind === "out" ? "del" : "span";
				return near.has(at) ? (
					// biome-ignore lint/suspicious/noArrayIndexKey: a line has no other name, and the list never reorders.
					<Line data-kind={kind} data-skips={near.has(at - 1) || at === 0 ? undefined : ""} key={at}>
						{`${kind === "in" ? "+" : kind === "out" ? "−" : " "} ${text}`}
					</Line>
				) : null;
			})}
		</div>
	);
}

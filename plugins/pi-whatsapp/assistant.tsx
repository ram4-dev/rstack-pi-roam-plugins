// The AI, beside what it is about: it answers words. Its answer goes nowhere until the person takes it.

import { Button, IconButton, Input } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CloseIcon, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { firstOffered, ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import type { ASKS } from "./contract.ts";
import { messages } from "./messages.ts";
import { type Held, useTrouble } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

type What = (typeof ASKS)[number];

export function Assistant({
	chat,
	held,
	workspace,
	onClose,
	onDraft,
}: {
	/** `""`: all of them. */
	readonly chat: string;
	readonly held: Held;
	readonly workspace: WorkspaceId;
	readonly onClose: () => void;
	/** Takes a draft to the message box. */
	readonly onDraft?: (text: string) => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [words, setWords] = useState("");
	const [failed, setFailed] = useState<string>();
	const [said, setSaid] = useState<{ readonly what: What; readonly text: string }>();
	const offered = useSessionModels(workspace, "new");
	const rows = offered.kind === "ready" ? offered.rows : undefined;
	const kept = held.data.mine.model;
	const there = rows?.some(
		({ provider, models }) => provider === kept?.provider && models.some(({ model }) => model === kept.model),
	);
	const model = kept !== null && there === true ? kept : firstOffered(rows);
	const read = held.can.read;
	const ask = (what: What) => {
		if (model === null) return;
		setFailed(undefined);
		setSaid(undefined);
		void action.run(async (ctx) => {
			const answer = await read!.ask({ chat, what, words: words.trim(), model }, ctx);
			if (answer.kind === "trouble") return setFailed(say(answer.trouble));
			setSaid({ what, text: answer.text });
			if (what === "question") setWords("");
		});
	};
	const button = (what: What, name: string) => (
		<Button
			data-wa-ask={what}
			density="compact"
			disabled={model === null || action.pending}
			hierarchy="secondary"
			onClick={() => ask(what)}
		>
			{name}
		</Button>
	);
	return (
		<section aria-label={t("ai")} className={styles.ai} data-wa-assistant={chat === "" ? "all" : "chat"}>
			<div className={styles.bar}>
				{chat === "" ? (
					button("pending", t("aiPending"))
				) : (
					<>
						{button("summary", t("aiSummary"))}
						{onDraft === undefined ? null : button("reply", t("aiReply"))}
					</>
				)}
				<span className={styles.end}>
					<IconButton
						aria-label={t("aiClose")}
						data-wa-ai-close=""
						hierarchy="tertiary"
						onClick={onClose}
						title={t("aiClose")}
					>
						<CloseIcon />
					</IconButton>
				</span>
			</div>
			<form
				className={styles.bar}
				onSubmit={(event) => {
					event.preventDefault();
					if (words.trim() !== "") ask("question");
				}}
			>
				<span className={styles.search}>
					<Input
						aria-label={t(chat === "" ? "aiAskAll" : "aiAsk")}
						data-wa-question=""
						maxLength={2_000}
						onValueChange={(value: string) => setWords(value)}
						placeholder={t(chat === "" ? "aiAskAll" : "aiAsk")}
						value={words}
					/>
				</span>
				<Button
					data-wa-ask="question"
					density="compact"
					disabled={model === null || words.trim() === "" || action.pending}
					hierarchy="secondary"
					type="submit"
				>
					{t("aiGo")}
				</Button>
			</form>
			{action.pending ? <output className={styles.muted}>{t("aiThinking")}</output> : null}
			<ErrorLine
				text={failed ?? action.error ?? (rows !== undefined && model === null ? t("aiNoModel") : undefined)}
			/>
			{said === undefined ? null : (
				<div className={styles.answer} data-wa-answer={said.what}>
					<p className={styles.text}>{said.text}</p>
					{said.what === "reply" && onDraft !== undefined ? (
						<div className={styles.actions}>
							<Button
								data-wa-use=""
								density="compact"
								onClick={() => {
									onDraft(said.text);
									onClose();
								}}
							>
								{t("aiUse")}
							</Button>
						</div>
					) : null}
				</div>
			)}
			<div className={styles.bar}>
				<ModelPicker
					models={rows}
					onChange={(choice) => void action.run((ctx) => read!.choose({ model: choice }, ctx))}
					value={model}
					variant="ghost"
				/>
			</div>
			<p className={styles.tiny}>{t("aiGoes")}</p>
		</section>
	);
}

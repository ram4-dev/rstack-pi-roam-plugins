// The choice of a Pi session to ask for a sent review's changes: nothing goes until the person presses Send.
import { matchesWords, PI_WORKSPACE, type SessionId, uuidv7, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, SearchField, useAction, useSelection } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { useCall, useT } from "./calls.ts";
import { PrSessions } from "./contract.ts";
import styles from "./panel.module.css";

export function AskSession({
	current,
	onAsk,
}: {
	/** The session the panel is beside, offered first; none where it is beside none. */
	current: SessionId | undefined;
	onAsk: (session: SessionId, name: string, requestId: string) => Promise<void>;
}) {
	const t = useT();
	const list = useSelection(PrSessions, { workspace: PI_WORKSPACE });
	const more = useAction();
	const { busy, error, run } = useCall();
	// One id per opening: a press sent twice asks once.
	const [requestId] = useState(() => uuidv7());
	const [query, setQuery] = useState("");
	const [chosen, setChosen] = useState<WorkspaceId | undefined>(current);
	if (list.kind === "loading") return <p>{t("askLoading")}</p>;
	if (list.kind === "unavailable") return <ErrorLine text={list.why ?? t("askUnavailable")} />;
	if (list.kind === "failed") return <ErrorLine text={list.error} />;
	const first = list.rows.filter(({ row }) => row === current);
	const rows = [...first, ...list.rows.filter(({ row }) => row !== current)].filter(({ name }) =>
		matchesWords(name, query),
	);
	const picked = rows.find(({ row }) => row === chosen);
	return (
		<form
			className={styles.sheet}
			data-ask-session=""
			onSubmit={(event) => {
				event.preventDefault();
				// The Selection lists only workspaces of the session kind: a row's id is a session's.
				if (picked !== undefined) void run(() => onAsk(picked.row as SessionId, picked.name, requestId));
			}}
		>
			<p>{t("askLine")}</p>
			<SearchField placeholder={t("askSearch")} value={query} onChange={setQuery} autoFocus={false} />
			<fieldset className={styles.verdict}>
				<legend>{t("session")}</legend>
				{rows.map(({ row, name }) => (
					<label key={row}>
						<input
							type="radio"
							name="ask-session"
							value={row}
							checked={chosen === row}
							onChange={() => setChosen(row)}
						/>
						<span>
							<strong>{name || t("untitled")}</strong>
							{row === current && <small>{t("askBeside")}</small>}
						</span>
					</label>
				))}
				{rows.length === 0 && <small>{t("askNone")}</small>}
			</fieldset>
			{list.moreAfter && (
				<button
					type="button"
					className={styles.button}
					disabled={more.pending}
					onClick={() => void more.run((ctx) => list.more(ctx))}
				>
					{t("showMore")}
				</button>
			)}
			{error && (
				<p role="alert" className={styles.notice}>
					{error}
				</p>
			)}
			<button type="submit" className={styles.action} disabled={busy || picked === undefined}>
				{busy ? t("sending") : picked === undefined ? t("askChoose") : t("ask", picked.name || t("untitled"))}
			</button>
		</form>
	);
}

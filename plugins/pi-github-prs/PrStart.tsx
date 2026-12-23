// The panel with no pull request yet: one written or pasted, one seen lately, or one open now.
import { usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useId, useState } from "react";
import { useT, wordsOf } from "./calls.ts";
import type { Recent, Ref } from "./contract.ts";
import { keyOf, SeenPrs } from "./kept.ts";
import styles from "./panel.module.css";
import { type PrRef, parsePr, prName } from "./pr-route.ts";

export function PrStart({ recent, onOpen }: { recent: () => Promise<Recent>; onOpen: (pr: PrRef) => void }) {
	const t = useT();
	const field = useId();
	const heading = useId();
	const [typed, setTyped] = useState("");
	const [bad, setBad] = useState(false);
	const [seen] = usePageSlot(SeenPrs);
	const [open, setOpen] = useState<
		{ kind: "loading" } | { kind: "ready"; prs: Recent["prs"] } | { kind: "failed"; why: string }
	>({ kind: "loading" });
	const [look, setLook] = useState(0);
	const ask = useCallback(() => {
		setOpen({ kind: "loading" });
		setLook((count) => count + 1);
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `look` asks again on purpose.
	useEffect(() => {
		let gone = false;
		recent().then(
			({ prs }) => {
				if (!gone) setOpen({ kind: "ready", prs });
			},
			(reason) => {
				if (!gone) setOpen({ kind: "failed", why: wordsOf(reason, t("ghFailed")) });
			},
		);
		return () => {
			gone = true;
		};
	}, [recent, look]);
	return (
		<section className={styles.panel} aria-labelledby={heading} data-pr-start="">
			<h2 id={heading}>{t("openTitle")}</h2>
			<form
				className={styles.openForm}
				onSubmit={(event) => {
					event.preventDefault();
					const ref = parsePr(typed);
					setBad(ref === undefined);
					if (ref !== undefined) onOpen(ref);
				}}
			>
				<label htmlFor={field}>{t("openLabel")}</label>
				<div className={styles.openRow}>
					<input
						id={field}
						type="text"
						inputMode="url"
						autoCapitalize="none"
						autoComplete="off"
						autoCorrect="off"
						spellCheck={false}
						enterKeyHint="go"
						placeholder="owner/repo#12"
						value={typed}
						aria-invalid={bad}
						onChange={(event) => {
							setBad(false);
							setTyped(event.target.value);
						}}
					/>
					<button type="submit" className={styles.action} disabled={!typed.trim()}>
						{t("openGo")}
					</button>
				</div>
				{bad ? (
					<p role="alert" className={styles.notice}>
						{t("openBad")}
					</p>
				) : (
					<small>{t("openHint")}</small>
				)}
			</form>
			{seen.length > 0 && (
				<section className={styles.stack} aria-label={t("recentSeen")}>
					<h3>{t("recentSeen")}</h3>
					<ul className={styles.prs}>
						{seen.map((pr) => (
							<Row key={keyOf(pr)} pr={pr} title={pr.title} onOpen={onOpen} />
						))}
					</ul>
				</section>
			)}
			<section className={styles.stack} aria-label={t("recentOpen")} data-open-prs={open.kind}>
				<div className={styles.row}>
					<h3>{t("recentOpen")}</h3>
					<button type="button" className={styles.subtleButton} disabled={open.kind === "loading"} onClick={ask}>
						{t("refreshList")}
					</button>
				</div>
				{open.kind === "loading" && <output className={styles.empty}>{t("recentLoading")}</output>}
				{open.kind === "failed" && (
					<div role="alert" className={styles.notice}>
						<p>{t("recentFailed", open.why)}</p>
						<button type="button" className={styles.button} onClick={ask}>
							{t("retry")}
						</button>
					</div>
				)}
				{open.kind === "ready" && open.prs.length === 0 && <p className={styles.empty}>{t("recentNone")}</p>}
				{open.kind === "ready" && open.prs.length > 0 && (
					<ul className={styles.prs}>
						{open.prs.map((pr) => (
							<Row key={keyOf(pr)} pr={pr} title={pr.title} draft={pr.draft} onOpen={onOpen} />
						))}
					</ul>
				)}
			</section>
		</section>
	);
}

function Row({
	pr: { owner, repo, number },
	title,
	draft = false,
	onOpen,
}: {
	pr: Ref;
	title: string;
	draft?: boolean;
	onOpen: (pr: PrRef) => void;
}) {
	const t = useT();
	const ref = { owner, repo, number };
	return (
		<li>
			<button type="button" onClick={() => onOpen(ref)} data-pr={prName(ref)}>
				<strong>{title}</strong>
				<span className={styles.location}>
					{prName(ref)}
					{draft && ` · ${t("draft")}`}
				</span>
			</button>
		</li>
	);
}

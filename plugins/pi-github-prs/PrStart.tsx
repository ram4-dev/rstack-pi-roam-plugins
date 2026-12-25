// The panel with no pull request yet: one written or pasted, one seen lately, or one open now.
import { IconButton } from "@earendil-works/elanor-react";
import { RefreshIcon, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useId, useState } from "react";
import { useT, wordsOf } from "./calls.ts";
import type { Recent, Ref } from "./contract.ts";
import { keptRecent, keyOf, SeenPrs } from "./kept.ts";
import styles from "./panel.module.css";
import { Act, StateIcon } from "./parts.tsx";
import { type PrRef, parsePr, prName } from "./pr-route.ts";

type Prs = Recent["prs"];
type Props = {
	recent: () => Promise<Prs>;
	/** What the server listed last, if anything: shown while `recent` goes on. */
	last: () => Promise<Prs | undefined>;
	onOpen: (pr: PrRef) => void;
};

export function PrStart({ recent, last, onOpen }: Props) {
	const t = useT();
	const field = useId();
	const heading = useId();
	const [typed, setTyped] = useState("");
	const [bad, setBad] = useState(false);
	const [seen] = usePageSlot(SeenPrs);
	const [open, setOpen] = useState<{ kind: "loading" | "ready" } | { kind: "failed"; why: string }>({
		kind: "loading",
	});
	const [prs, setPrs] = useState(keptRecent);
	const [look, setLook] = useState(0);
	const ask = useCallback(() => {
		setOpen({ kind: "loading" });
		setLook((count) => count + 1);
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: `look` asks again on purpose.
	useEffect(() => {
		let gone = false;
		let listed = false;
		if (keptRecent() === undefined)
			last().then(
				(before) => {
					if (!gone && !listed && before !== undefined) setPrs(before);
				},
				// `recent` says what is wrong.
				() => {},
			);
		recent().then(
			(now) => {
				if (gone) return;
				listed = true;
				setPrs(now);
				setOpen({ kind: "ready" });
			},
			(reason) => {
				if (!gone) setOpen({ kind: "failed", why: wordsOf(reason, t("ghFailed")) });
			},
		);
		return () => {
			gone = true;
		};
	}, [recent, last, look]);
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
					<Act type="submit" act="main" disabled={!typed.trim()}>
						{t("openGo")}
					</Act>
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
					<IconButton
						aria-label={t("refreshList")}
						title={t("refreshList")}
						disabled={open.kind === "loading"}
						onClick={ask}
					>
						<RefreshIcon />
					</IconButton>
				</div>
				{open.kind === "loading" && prs === undefined && (
					<output className={styles.quiet}>{t("recentLoading")}</output>
				)}
				{open.kind === "failed" && (
					<div role="alert" className={styles.notice}>
						<p>{t("recentFailed", open.why)}</p>
						<Act act="plain" onClick={ask}>
							{t("retry")}
						</Act>
					</div>
				)}
				{open.kind === "ready" && prs?.length === 0 && <p className={styles.quiet}>{t("recentNone")}</p>}
				{prs !== undefined && prs.length > 0 && (
					<ul className={styles.prs}>
						{prs.map((pr) => (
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
				<StateIcon state={draft ? "draft" : "open"} tone={draft ? "neutral" : "good"} />
				<span className={styles.prWords}>
					<strong>{title}</strong>
					<span className={styles.location}>
						{prName(ref)}
						{draft && ` · ${t("draft")}`}
					</span>
				</span>
			</button>
		</li>
	);
}

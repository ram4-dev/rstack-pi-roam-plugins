// The Lobby's collies in a row at the field's foot: each one's face, its name, and how many of its sheep wait for
// whoever looks. All the field says of a flock is here and in the card a press opens, in words.

import { Button } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type RefCallback, useEffect, useRef } from "react";
import { collieOf } from "./avatar.ts";
import { CollieFace, Face } from "./icon.tsx";
import styles from "./lobby.module.css";
import { doing, type LobbyFlock } from "./lobby-feeds.tsx";
import { messages } from "./messages.ts";

type Props = {
	readonly flocks: readonly LobbyFlock[];
	readonly chosen: string | undefined;
	readonly onChoose: (id: WorkspaceId | undefined) => void;
	/** Gets more collies; `undefined`: these are all. */
	readonly more: ((context: Context) => Promise<unknown>) | undefined;
	readonly ref: RefCallback<HTMLElement>;
};

export function LobbyStrip({ flocks, chosen, onChoose, more, ref }: Props) {
	const { t } = useMessages(messages);
	const action = useAction();
	const list = useRef<HTMLUListElement>(null);
	// Chosen in the field, its button may be past the row's end.
	useEffect(() => {
		if (chosen === undefined) return;
		list.current
			?.querySelector(`[data-lobby-collie="${CSS.escape(chosen)}"]`)
			?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [chosen]);
	return (
		<div className={styles.strip} ref={ref}>
			<ul aria-label={t("captains")} className={styles.collies} ref={list}>
				{flocks.map((flock) => {
					const is = flock.id === chosen;
					return (
						<li key={flock.id}>
							<button
								aria-pressed={is}
								className={styles.collie}
								data-lobby-collie={flock.id}
								onClick={() => onChoose(is ? undefined : flock.id)}
								type="button"
							>
								<FlockFace flock={flock} />
								<span className={styles.collieBody}>
									<span className={styles.collieName}>{flock.name}</span>
									<FlockState flock={flock} />
								</span>
								{flock.status === "unread" ? <Unread /> : null}
							</button>
						</li>
					);
				})}
				{more === undefined ? null : (
					<li>
						<Button
							className={styles.more}
							hierarchy="secondary"
							onClick={() => action.run(more)}
							pending={action.pending}
						>
							{t("more")}
						</Button>
					</li>
				)}
			</ul>
			<ErrorLine text={action.error} />
		</div>
	);
}

export function FlockFace({ flock: { id, icon } }: { readonly flock: LobbyFlock }) {
	return (
		<span className={styles.face}>{icon === null ? <CollieFace {...collieOf(id)} /> : <Face icon={icon} />}</span>
	);
}

/** A dot, and what it says for who can't see it. */
export function Unread() {
	const { t } = useMessages(messages);
	return (
		<span className={styles.unread} title={t("notRead")}>
			<span className={styles.unseen}>{t("notRead")}</span>
		</span>
	);
}

/** What goes on in a flock, in words: that it waits, itself or its sheep; or what failed and is at work; or neither. */
export function FlockState({ flock }: { readonly flock: LobbyFlock }) {
	const { t } = useMessages(messages);
	const { asks, status, reason, more } = flock;
	const [wait, fail, work] = [doing(flock, "front"), doing(flock, "apart"), doing(flock, "herded")];
	const waits = [asks ? t("sheep_campana") : "", wait > 0 ? t("sheepWait", wait, more !== undefined) : ""];
	const own = { failed: t("sheep_negra"), working: t("sheep_clasica"), unread: "", idle: "" }[status ?? "idle"];
	const goes = [
		status === "failed" && reason !== undefined ? `${own}: ${reason}` : own,
		fail > 0 ? t("sheepFail", fail) : "",
		work > 0 ? t("sheepWork", work) : "",
	];
	const tone = waits.some(Boolean) ? "waits" : status === "failed" || fail > 0 ? "failed" : undefined;
	const said = (tone === "waits" ? waits : goes).filter(Boolean).join(" · ");
	const words = said || t(status === undefined ? "notKnown" : "collieQuiet");
	return (
		<span className={styles.state} data-tone={tone} title={words}>
			{words}
		</span>
	);
}

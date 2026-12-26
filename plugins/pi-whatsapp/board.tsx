// The section: the chats at one side and the one open at the other; on a phone, one or the other.

import { IconButton } from "@earendil-works/elanor-react";
import { ArrowBackIcon, type ThingViewProps, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useRef, useState } from "react";
import { ChatView } from "./chat.tsx";
import type { DeskKind } from "./contract.ts";
import { FIRST, type Filter, List } from "./list.tsx";
import { messages } from "./messages.ts";
import { Phone } from "./phone.tsx";
import type { ChatRoute } from "./route.ts";
import { useRowRoom } from "./row-room.ts";
import { useConnect } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

/** `/` searches; `j` and `k` go through the chats. */
function pressed(event: KeyboardEvent<HTMLElement>): void {
	const { key, currentTarget, target } = event;
	if (event.ctrlKey || event.metaKey || event.altKey) return;
	if (target instanceof Element && target.closest("input, textarea, [role=combobox], [role=listbox], [role=dialog]"))
		return;
	if (key === "/") {
		event.preventDefault();
		currentTarget.querySelector<HTMLElement>("[data-wa-search]")?.focus();
	}
	if (key !== "j" && key !== "k") return;
	const rows = [...currentTarget.querySelectorAll<HTMLElement>("[data-wa-row]")];
	const at = rows.indexOf(document.activeElement as HTMLElement);
	rows[Math.min(Math.max(at + (key === "j" ? 1 : -1), 0), rows.length - 1)]?.focus();
}

export function Board({ held, workspace, route }: ThingViewProps<typeof DeskKind, readonly ["mine"], ChatRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const connect = useConnect(workspace);
	const [filter, setFilter] = useState<Filter>(FIRST);
	/** What was being written in each chat, while the section is open. */
	const drafts = useRef(new Map<string, string>());
	const [bar, room] = useRowRoom();
	const { ready, line } = held.data.mine;
	const at = route.value;
	const linked = ["on", "waiting"].includes(line.state) || (line.state === "connecting" && line.phone !== "");
	const phone = <Phone connect={connect} held={held} />;
	const list = (
		<List
			filter={filter}
			held={held}
			onFilter={setFilter}
			onOpen={(id, reach) => route.go({ kind: "chat", id, ...(reach === undefined ? {} : { reach }) })}
			onPhone={() => route.go({ kind: "phone" })}
			open={at.kind === "chat" ? at.id : ""}
			workspace={workspace}
		/>
	);
	const chat =
		at.kind === "chat" ? (
			<ChatView
				drafts={drafts.current}
				held={held}
				id={at.id}
				key={`${at.id} ${at.reach ?? ""}`}
				look={1}
				reach={at.reach}
				workspace={workspace}
			/>
		) : null;
	if (narrow)
		return (
			// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
			<div className={styles.phone} data-wa-board="phone" onKeyDown={pressed}>
				{at.kind === "list" || !linked ? null : (
					<div className={styles.back}>
						<IconButton
							aria-label={t("backToList")}
							data-wa-back=""
							hierarchy="tertiary"
							onClick={() => route.go({ kind: "list" })}
							title={t("backToList")}
						>
							<ArrowBackIcon />
						</IconButton>
						<span className={styles.muted}>{t("chats")}</span>
					</div>
				)}
				{!ready ? null : !linked || at.kind === "phone" ? phone : (chat ?? list)}
			</div>
		);
	return (
		// biome-ignore lint/a11y/noStaticElementInteractions: its keys are short ways to the buttons in it.
		<div className={styles.board} data-wa-board="desktop" onKeyDown={pressed}>
			<header
				className={styles.head1}
				ref={bar}
				style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
			>
				<h2 className={styles.heading}>{t("whatsapp")}</h2>
			</header>
			{!ready ? null : !linked ? (
				<div className={styles.alone}>{phone}</div>
			) : (
				<div className={styles.sides}>
					<div className={styles.side}>{list}</div>
					<div className={styles.open}>
						{at.kind === "phone" ? (
							<div className={styles.alone}>{phone}</div>
						) : (
							(chat ?? (
								<p className={styles.pick} data-wa-pick="">
									{t("pick")}
								</p>
							))
						)}
					</div>
				</div>
			)}
		</div>
	);
}

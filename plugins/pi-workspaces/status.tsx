// What a space asks for, never by colour alone: "!" failed, a number of things that wait for the person, a turning
// ring while something works; and the same in words, for a tooltip, the menu and a screen reader.
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { messages } from "./messages.ts";
import type { Status } from "./spaces.ts";
import { statusOf } from "./spaces.ts";
import styles from "./workspaces.module.css";

export function StatusMark({ status }: { readonly status: Status }) {
	const name = statusOf(status);
	if (name === "quiet") return null;
	return (
		<span aria-hidden="true" className={styles.status} data-status={name}>
			{name === "failed" ? "!" : name === "waiting" ? (status.waiting > 9 ? "9+" : status.waiting) : null}
		</span>
	);
}

export function useWords(): (status: Status) => string {
	const { t } = useMessages(messages);
	return ({ failed, waiting, working }) =>
		[
			failed > 0 ? t("failed", failed) : "",
			waiting > 0 ? t("waiting", waiting) : "",
			working > 0 ? t("working", working) : "",
		]
			.filter((each) => each !== "")
			.join(" · ");
}

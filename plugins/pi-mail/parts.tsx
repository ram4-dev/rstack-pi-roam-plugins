import { Tooltip } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import type { ReactElement } from "react";
import type { Account, Reason } from "./contract.ts";
import { EnvelopeIcon } from "./icons.tsx";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import type { SendTrouble } from "./send-troubles.ts";
import { TROUBLES, type Trouble } from "./trouble.ts";

export const MailIcon = () => <EnvelopeIcon data-mail-icon="" />;

/** What an icon alone does, in a few words, and the key that does it too. */
export function Hint({
	text,
	keys,
	children,
}: {
	readonly text: string;
	readonly keys?: string;
	readonly children: ReactElement;
}) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={children} />
			<Tooltip.Portal>
				<Tooltip.Positioner>
					<Tooltip.Popup>{keys === undefined ? text : `${text} · ${keys}`}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

/** An account, the same everywhere: its letter, its colour and always its name. */
export function AccountMark({ account, address }: { readonly account: Account; readonly address?: string }) {
	return (
		<span className={styles.account} data-hue={account.hue} data-mail-account={account.name}>
			<span aria-hidden="true" className={styles.letter}>
				{[...account.name][0]?.toUpperCase()}
			</span>
			<span className={styles.accountName}>{account.name}</span>
			{address === undefined ? null : <span className={styles.accountAddress}>{address}</span>}
		</span>
	);
}

/** What a row says of why it needs attention. */
export const REASON_WORDS = {
	always: "whyAlways",
	reply: "whyReply",
	written: "whyPerson",
	person: "whyPerson",
	gmail: "whyGmail",
} as const satisfies Record<Reason, string>;

const WORDS = {
	password: "tPassword",
	appPassword: "tAppPassword",
	web: "tWeb",
	tooMany: "tTooMany",
	unavailable: "tUnavailable",
	imapOff: "tImapOff",
	expired: "tExpired",
	client: "tClient",
	denied: "tDenied",
	state: "tState",
	network: "tNetwork",
	host: "tHost",
	notPublic: "tNotPublic",
	certificate: "tCertificate",
	refused: "tRefused",
	server: "tServer",
	vault: "tVault",
} as const;
export function useTrouble(): (trouble: Trouble, kind?: Account["kind"]) => string {
	const { t } = useMessages(messages);
	return (trouble, kind) =>
		t(
			trouble === "password" && kind !== undefined
				? kind === "icloud"
					? "tPasswordIcloud"
					: "tPasswordGmail"
				: WORDS[trouble],
		);
}

const SEND_WORDS = {
	from: "sFrom",
	big: "sBig",
	limit: "sLimit",
	content: "sContent",
	stopped: "sStopped",
	store: "sStore",
	account: "sAccount",
	files: "sFiles",
} as const;
/** Why a mail didn't go. */
export function useSendTrouble(): (trouble: SendTrouble, people?: readonly string[]) => string {
	const { t } = useMessages(messages);
	const say = useTrouble();
	return (trouble, people = []) => {
		if (trouble === "state") return t("sState");
		if (trouble === "people") return t("sPeople", people.join(", "));
		const known = TROUBLES.find((each) => each === trouble);
		return known === undefined ? t(SEND_WORDS[trouble as keyof typeof SEND_WORDS]) : say(known);
	};
}

// The person's accounts: how each one is, signing in to one, what it is called, and taking it away.

import { Button, Field, Input, TextArea } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmSheet, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, type ReactNode, useState } from "react";
import type { Account } from "./contract.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { AccountMark, useTrouble } from "./parts.tsx";
import { APPLE, type Kind } from "./provider-kinds.ts";
import type { Held, useConnect } from "./use-mail.ts";

const APPLE_PAGE = "https://account.apple.com/account/manage";
const GOOGLE_PAGE = "https://console.cloud.google.com/auth/overview/personal";
type Connect = ReturnType<typeof useConnect>["connect"];
/** Which form is open: a new one of a kind, or an account's, to sign in again or to edit. */
type Form =
	| { readonly kind: "sign-in"; readonly of: Kind; readonly account?: Account }
	| { readonly kind: "edit"; readonly account: Account };

export function Accounts({
	held,
	workspace,
	connect,
	isRoot,
	onConnected,
}: {
	readonly held: Held;
	readonly workspace: WorkspaceId;
	readonly connect: Connect;
	readonly isRoot: boolean;
	readonly onConnected: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const { accounts, elsewhere } = held.data.mine;
	const action = useAction();
	const [form, setForm] = useState<Form>();
	const [removing, setRemoving] = useState<Account>();
	const close = () => setForm(undefined);
	if (form?.kind === "sign-in" && connect !== undefined)
		return (
			<SignIn
				account={form.account}
				connect={connect}
				key={form.of}
				kind={form.of}
				onCancel={close}
				onDone={() => {
					close();
					onConnected();
				}}
				workspace={workspace}
			/>
		);
	if (form?.kind === "edit")
		return <Edit account={form.account} held={held} isRoot={isRoot} key={form.account.id} onDone={close} />;
	return (
		<div className={styles.form} data-mail-accounts-page="">
			<h3 className={styles.title}>{t("accounts")}</h3>
			{accounts.map((account) => {
				const { id, kind, address, state, trouble } = account;
				return (
					<section className={styles.card} data-mail-card={account.name} key={id}>
						<AccountMark account={account} address={address} />
						<p className={trouble === undefined ? styles.muted : styles.bad} data-mail-state={trouble ?? state}>
							{trouble !== undefined
								? `${say(trouble, kind)}${state === "stopped" ? "" : ` ${t("retrying")}`}`
								: t(state === "on" ? "upToDate" : "connecting")}
						</p>
						<div className={styles.actions}>
							{connect === undefined ? null : (
								<Button
									data-mail-again=""
									hierarchy={state === "stopped" ? "primary" : "secondary"}
									onClick={() => setForm({ kind: "sign-in", of: kind, account })}
								>
									{t("again")}
								</Button>
							)}
							<Button data-mail-edit="" hierarchy="secondary" onClick={() => setForm({ kind: "edit", account })}>
								{t("edit")}
							</Button>
							<Button data-mail-remove="" hierarchy="tertiary" onClick={() => setRemoving(account)}>
								{t("remove")}
							</Button>
						</div>
					</section>
				);
			})}
			{elsewhere.length === 0 ? null : <h4 className={styles.name}>{t("elsewhere")}</h4>}
			{elsewhere.map(({ id, name, address }) => (
				<section className={styles.card} data-mail-elsewhere={name} key={id}>
					<span>
						{name} <span className={styles.muted}>{address}</span>
					</span>
					<div className={styles.actions}>
						<Button
							hierarchy="secondary"
							onClick={() => void action.run((ctx) => held.can.read!.show({ account: id }, ctx))}
						>
							{t("showHere")}
						</Button>
					</div>
				</section>
			))}
			<ErrorLine text={action.error} />
			{accounts.length === 0 && connect !== undefined ? (
				<p className={styles.muted}>{t(isRoot ? "noAccounts" : "noAccountsHere")}</p>
			) : null}
			{connect === undefined ? (
				<p className={styles.muted}>{t("notAdmin")}</p>
			) : (
				<>
					<h4 className={styles.name}>{t("add")}</h4>
					<div className={styles.actions}>
						<Button
							data-mail-add-gmail=""
							hierarchy="secondary"
							onClick={() => setForm({ kind: "sign-in", of: "gmail" })}
						>
							{t("addGmail")}
						</Button>
						<Button
							data-mail-add-icloud=""
							hierarchy="secondary"
							onClick={() => setForm({ kind: "sign-in", of: "icloud" })}
						>
							{t("addIcloud")}
						</Button>
					</div>
				</>
			)}
			{removing === undefined ? null : (
				<ConfirmSheet
					act={t("remove")}
					danger
					onClose={() => setRemoving(undefined)}
					onConfirm={(ctx) => held.can.read!.remove({ account: removing.id }, ctx)}
					text={t("removeText")}
					title={t("removeTitle", removing.name)}
				/>
			)}
		</div>
	);
}

const lines = (text: string): string[] =>
	text
		.split(/[\s,;]+/)
		.map((each) => each.trim())
		.filter((each) => each !== "");
const isAddress = (text: string): boolean => /^[^@\s<>"]+@[^@\s<>"]+\.[^@\s<>"]+$/.test(text);

function Labelled({
	label,
	hint,
	children,
}: {
	readonly label: string;
	readonly hint?: ReactNode;
	readonly children: ReactNode;
}) {
	return (
		<Field.Root className={styles.field!}>
			<Field.Label>{label}</Field.Label>
			{children}
			{hint === undefined ? null : <Field.Description>{hint}</Field.Description>}
		</Field.Root>
	);
}
function Away({ href, children }: { readonly href: string; readonly children: ReactNode }) {
	return (
		<a className={styles.link} href={href} rel="noopener noreferrer" target="_blank">
			{children}
		</a>
	);
}

function SignIn({
	kind,
	account,
	connect,
	workspace,
	onDone,
	onCancel,
}: {
	readonly kind: Kind;
	readonly account: Account | undefined;
	readonly connect: NonNullable<Connect>;
	readonly workspace: WorkspaceId;
	readonly onDone: () => void;
	readonly onCancel: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [name, setName] = useState(account?.name ?? (kind === "gmail" ? "Gmail" : "iCloud"));
	const [address, setAddress] = useState(account?.address ?? "");
	const [others, setOthers] = useState(account?.others.join("\n") ?? "");
	const [secret, setSecret] = useState("");
	const [client, setClient] = useState("");
	const [going, setGoing] = useState<{ readonly url: string; readonly attempt: string }>();
	const [pasted, setPasted] = useState("");
	const [refused, setRefused] = useState<string>();
	const also = lines(others);
	const good =
		name.trim() !== "" &&
		isAddress(address.trim()) &&
		also.every(isAddress) &&
		(kind === "icloud"
			? APPLE.test(address.trim()) && secret.trim() !== ""
			: (client.trim() !== "" && secret.trim() !== "") || (account !== undefined && client === "" && secret === ""));
	const run = (fn: (ctx: Context) => Promise<{ kind: string; trouble?: Parameters<typeof say>[0] }>) => {
		setRefused(undefined);
		void action.run(async (ctx) => {
			const answer = await fn(ctx);
			if (answer.trouble !== undefined) setRefused(say(answer.trouble, kind));
			else if (answer.kind === "done") onDone();
		});
	};
	const submit = (event: FormEvent) => {
		event.preventDefault();
		const who = {
			...(account === undefined ? {} : { account: account.id }),
			...{ name: name.trim(), address: address.trim(), others: also, from: workspace },
		};
		if (going !== undefined)
			run(async (ctx) => {
				const answer = await connect.googleBack({ attempt: going.attempt, address: pasted }, ctx);
				// Its code is good once: whatever went wrong, it starts at Google again.
				if (answer.kind === "trouble" && answer.trouble !== "state") {
					setGoing(undefined);
					setPasted("");
				}
				return answer;
			});
		else if (kind === "icloud") run((ctx) => connect.icloud({ ...who, password: secret }, ctx));
		else
			run(async (ctx) => {
				const answer = await connect.google({ ...who, clientId: client, clientSecret: secret }, ctx);
				if (answer.kind === "go") setGoing({ url: answer.url, attempt: answer.attempt });
				return answer;
			});
	};
	const icloud = kind === "icloud";
	return (
		<form className={styles.form} data-mail-sign-in={kind} onSubmit={submit}>
			<h3 className={styles.title}>{t(icloud ? "addIcloud" : "addGmail")}</h3>
			{going === undefined ? (
				<>
					<Labelled hint={t("nameHint")} label={t("name")}>
						<Input data-mail-name="" maxLength={60} onValueChange={setName} value={name} />
					</Labelled>
					<Labelled
						hint={
							icloud
								? address !== "" && isAddress(address.trim()) && !APPLE.test(address.trim())
									? t("icloudOnly")
									: t("icloudAddressHint")
								: undefined
						}
						label={t(icloud ? "icloudAddress" : "gmailAddress")}
					>
						<Input
							autoComplete="off"
							data-mail-address=""
							onValueChange={setAddress}
							readOnly={account !== undefined}
							type="email"
							value={address}
						/>
					</Labelled>
					{icloud ? null : (
						<Labelled
							hint={
								<>
									{t("clientHint")} {account === undefined ? null : `${t("sameClient")} `}
									<Away href={GOOGLE_PAGE}>{t("openPersonal")}</Away>
								</>
							}
							label={t("clientId")}
						>
							<Input autoComplete="off" data-mail-client="" onValueChange={setClient} value={client} />
						</Labelled>
					)}
					<Labelled
						hint={
							icloud ? (
								<>
									{t("passwordHint")} <Away href={APPLE_PAGE}>{t("openApple")}</Away>
								</>
							) : undefined
						}
						label={t(icloud ? "password" : "clientSecret")}
					>
						<Input
							autoComplete="new-password"
							data-mail-secret=""
							onValueChange={setSecret}
							type="password"
							value={secret}
						/>
					</Labelled>
					<Labelled hint={also.every(isAddress) ? t("othersHint") : t("badAddress")} label={t("others")}>
						<TextArea data-mail-others="" onValueChange={setOthers} rows={3} value={others} />
					</Labelled>
				</>
			) : (
				<>
					<p className={styles.step}>{t("googleOne")}</p>
					<div className={styles.actions}>
						<Button
							data-mail-go={going.url}
							hierarchy="secondary"
							onClick={() => window.open(going.url, "_blank", "noopener,noreferrer")}
						>
							{t("googleOpen")}
						</Button>
					</div>
					<p className={styles.step}>{t("googleTwo")}</p>
					<Labelled label={t("googlePaste")}>
						<Input
							autoComplete="off"
							data-mail-pasted=""
							onValueChange={setPasted}
							placeholder="http://127.0.0.1:…"
							type="password"
							value={pasted}
						/>
					</Labelled>
				</>
			)}
			<ErrorLine text={refused ?? action.error} />
			<div className={styles.actions}>
				<Button
					data-mail-connect=""
					disabled={going === undefined ? !good : pasted.trim() === ""}
					pending={action.pending}
					type="submit"
				>
					{t(icloud || going !== undefined ? "connect" : "next")}
				</Button>
				<Button hierarchy="tertiary" onClick={onCancel}>
					{t("cancel")}
				</Button>
			</div>
		</form>
	);
}

function Edit({
	account,
	held,
	isRoot,
	onDone,
}: {
	readonly account: Account;
	readonly held: Held;
	readonly isRoot: boolean;
	readonly onDone: () => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction();
	const [name, setName] = useState(account.name);
	const [others, setOthers] = useState(account.others.join("\n"));
	const [here, setHere] = useState(account.here);
	const also = lines(others);
	return (
		<form
			className={styles.form}
			data-mail-edit-page=""
			onSubmit={(event) => {
				event.preventDefault();
				void action.run(async (ctx) => {
					await held.can.read!.change(
						{ account: account.id, name: name.trim(), others: also, ...(isRoot ? {} : { here }) },
						ctx,
					);
					onDone();
				});
			}}
		>
			<AccountMark account={account} address={account.address} />
			<Labelled hint={t("nameHint")} label={t("name")}>
				<Input data-mail-name="" maxLength={60} onValueChange={setName} value={name} />
			</Labelled>
			<Labelled hint={also.every(isAddress) ? t("othersHint") : t("badAddress")} label={t("others")}>
				<TextArea data-mail-others="" onValueChange={setOthers} rows={4} value={others} />
			</Labelled>
			{isRoot ? null : (
				<label className={styles.choice}>
					<input checked={here} onChange={({ currentTarget }) => setHere(currentTarget.checked)} type="checkbox" />
					{t("here")}
				</label>
			)}
			<ErrorLine text={action.error} />
			<div className={styles.actions}>
				<Button
					data-mail-save=""
					disabled={name.trim() === "" || !also.every(isAddress)}
					pending={action.pending}
					type="submit"
				>
					{t("save")}
				</Button>
				<Button hierarchy="tertiary" onClick={onDone}>
					{t("cancel")}
				</Button>
			</div>
		</form>
	);
}

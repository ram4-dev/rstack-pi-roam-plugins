// The person's accounts: how each one is, signing in to one, what it is called, and taking it away.

import { Button, CopyButton, Field, Input, TextArea } from "@earendil-works/elanor-react";
import type { Context, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ConfirmSheet, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type FormEvent, type ReactNode, useState } from "react";
import { cleanAddress, looksRight } from "./app-password.ts";
import type { Account } from "./contract.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { AccountMark, useTrouble } from "./parts.tsx";
import { APPLE, type Kind } from "./provider-kinds.ts";
import type { Trouble, Try } from "./trouble.ts";
import type { Held, useConnect } from "./use-mail.ts";

/** Where each one makes a password for an app, and what it says of them. */
const PAGES = {
	gmail: {
		make: "https://myaccount.google.com/apppasswords",
		help: "https://support.google.com/accounts/answer/185833",
	},
	icloud: { make: "https://account.apple.com/account/manage", help: "https://support.apple.com/102654" },
} as const;
const GOOGLE_APP = "https://console.cloud.google.com/auth/overview/personal";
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
	adding,
	again,
	onConnected,
}: {
	readonly held: Held;
	readonly workspace: WorkspaceId;
	readonly connect: Connect;
	readonly isRoot: boolean;
	/** The kind the person chose on the way here. */
	readonly adding: Kind | undefined;
	/** The account they came to sign in to again, by its id. */
	readonly again: string | undefined;
	readonly onConnected: () => void;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const { accounts, elsewhere } = held.data.mine;
	const action = useAction();
	const stopped = accounts.find(({ id }) => id === again);
	const [form, setForm] = useState<Form | undefined>(
		stopped !== undefined
			? { kind: "sign-in", of: stopped.kind, account: stopped }
			: adding === undefined
				? undefined
				: { kind: "sign-in", of: adding },
	);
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
				const { id, kind, address, state, trouble, tries } = account;
				return (
					<section className={styles.card} data-mail-card={account.name} key={id}>
						<AccountMark account={account} address={address} />
						<p className={trouble === undefined ? styles.muted : styles.bad} data-mail-state={trouble ?? state}>
							{trouble !== undefined
								? `${say(trouble, kind)}${state === "stopped" ? "" : ` ${t("retrying")}`}`
								: t(state === "on" ? "upToDate" : "connecting")}
						</p>
						{trouble === undefined ? null : <Details kind={kind} tries={tries} trouble={trouble} />}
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
					{accounts.length === 0 ? null : <h4 className={styles.name}>{t("add")}</h4>}
					<AddButtons onAdd={(of) => setForm({ kind: "sign-in", of })} />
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

/** The two kinds of account there are. */
export function AddButtons({ onAdd }: { readonly onAdd: (kind: Kind) => void }) {
	const { t } = useMessages(messages);
	return (
		<div className={styles.actions}>
			<Button data-mail-add-gmail="" hierarchy="secondary" onClick={() => onAdd("gmail")}>
				{t("addGmail")}
			</Button>
			<Button data-mail-add-icloud="" hierarchy="secondary" onClick={() => onAdd("icloud")}>
				{t("addIcloud")}
			</Button>
		</div>
	);
}

/** What went wrong in a few codes of ours, to copy to whoever helps: nothing in it is anyone's. */
function Details({
	kind,
	trouble,
	tries,
	shape,
}: {
	readonly kind: Kind;
	readonly trouble: Trouble;
	readonly tries: readonly Try[];
	/** Whether the password had the shape of one made for an app, when it was just typed. */
	readonly shape?: boolean | undefined;
}) {
	const { t } = useMessages(messages);
	const text = [
		`mail ${kind} ${trouble}`,
		...tries.map(({ as, code }) => `${t(as === "short" ? "asShort" : "asFull")}: ${code}`),
		...(shape === undefined ? [] : [t(shape ? "shapeRight" : "shapeWrong")]),
	].join(" · ");
	return (
		<details className={styles.fold} data-mail-details="">
			<summary>{t("details")}</summary>
			<div className={styles.code}>
				<code>{text}</code>
				<CopyButton aria-label={t("copyDetails")} data-mail-copy="" title={t("copyDetails")} value={text} />
			</div>
		</details>
	);
}

type Failure = { readonly trouble: Trouble; readonly tries: readonly Try[]; readonly shape?: boolean };
type FormProps = {
	readonly account: Account | undefined;
	readonly connect: NonNullable<Connect>;
	readonly workspace: WorkspaceId;
	readonly onDone: () => void;
	readonly onCancel: () => void;
};

/** What an account has besides how it signs in, and running a sign-in. */
function useSignIn(kind: Kind, { account, workspace, onDone }: FormProps) {
	const action = useAction();
	const [name, setName] = useState(account?.name ?? (kind === "gmail" ? "Gmail" : "iCloud"));
	const [address, setAddress] = useState(account?.address ?? "");
	const [others, setOthers] = useState(account?.others.join("\n") ?? "");
	const [failure, setFailure] = useState<Failure>();
	const also = lines(others);
	const clean = cleanAddress(address);
	return {
		...{ action, name, setName, address, setAddress, others, setOthers, failure, setFailure, also, clean },
		who: {
			...(account === undefined ? {} : { account: account.id }),
			...{ name: name.trim(), address: clean, others: also, from: workspace },
		},
		good: name.trim() !== "" && isAddress(clean) && also.every(isAddress),
		run: (fn: (ctx: Context) => Promise<{ kind: string } & Partial<Failure>>, shape?: boolean) => {
			setFailure(undefined);
			void action.run(async (ctx) => {
				const { kind: how, trouble, tries = [] } = await fn(ctx);
				if (trouble !== undefined) setFailure({ trouble, tries, ...(shape === undefined ? {} : { shape }) });
				else if (how === "done") onDone();
			});
		},
	};
}
type SignInState = ReturnType<typeof useSignIn>;

function Refused({ kind, form }: { readonly kind: Kind; readonly form: SignInState }) {
	const say = useTrouble();
	const { failure, action } = form;
	return (
		<>
			<ErrorLine text={failure === undefined ? action.error : say(failure.trouble, kind)} />
			{failure === undefined ? null : <Details kind={kind} {...failure} />}
		</>
	);
}
function AddressField({
	kind,
	form,
	account,
}: {
	readonly kind: Kind;
	readonly form: SignInState;
	readonly account: Account | undefined;
}) {
	const { t } = useMessages(messages);
	const { address, setAddress, clean } = form;
	const wrong = kind === "icloud" && isAddress(clean) && !APPLE.test(clean);
	return (
		<Labelled
			hint={kind === "icloud" ? t(wrong ? "icloudOnly" : "icloudAddressHint") : undefined}
			label={t(kind === "icloud" ? "icloudAddress" : "gmailAddress")}
		>
			<Input
				autoComplete="off"
				data-mail-address=""
				inputMode="email"
				onValueChange={setAddress}
				readOnly={account !== undefined}
				spellCheck={false}
				value={address}
			/>
		</Labelled>
	);
}
function MoreFields({ kind, form }: { readonly kind: Kind; readonly form: SignInState }) {
	const { t } = useMessages(messages);
	const { name, setName, others, setOthers, also } = form;
	return (
		<details className={styles.fold} data-mail-more-fields="">
			<summary>{t(kind === "icloud" ? "moreIcloud" : "moreGmail")}</summary>
			<div className={styles.folded}>
				<Labelled hint={t("nameHint")} label={t("name")}>
					<Input data-mail-name="" maxLength={60} onValueChange={setName} value={name} />
				</Labelled>
				<Labelled hint={also.every(isAddress) ? t("othersHint") : t("badAddress")} label={t("others")}>
					<TextArea data-mail-others="" onValueChange={setOthers} rows={3} value={others} />
				</Labelled>
			</div>
		</details>
	);
}

function SignIn({ kind, ...props }: FormProps & { readonly kind: Kind }) {
	// Google's own way, for who has an app of theirs there.
	const [own, setOwn] = useState(false);
	return own ? (
		<GoogleApp {...props} onBack={() => setOwn(false)} />
	) : (
		<WithPassword {...props} kind={kind} onOwnApp={kind === "gmail" ? () => setOwn(true) : undefined} />
	);
}

/** Three steps: make a password there, say which address, paste it here. */
function WithPassword({
	kind,
	onOwnApp,
	...props
}: FormProps & { readonly kind: Kind; readonly onOwnApp: (() => void) | undefined }) {
	const { t } = useMessages(messages);
	const form = useSignIn(kind, props);
	const { account, connect, onCancel } = props;
	const [password, setPassword] = useState("");
	const [shown, setShown] = useState(false);
	/** The password the person was told looks wrong: pressed again, it goes as it is. */
	const [warned, setWarned] = useState<string>();
	const shape = looksRight(kind, password);
	const doubt = !shape && warned === password;
	const good = form.good && password.trim() !== "" && (kind === "gmail" || APPLE.test(form.clean));
	const icloud = kind === "icloud";
	return (
		<form
			className={styles.form}
			data-mail-sign-in={kind}
			onSubmit={(event) => {
				event.preventDefault();
				if (!shape && !doubt) {
					form.setFailure(undefined);
					return setWarned(password);
				}
				form.run((ctx) => connect.password({ ...form.who, kind, password }, ctx), shape);
			}}
		>
			<h3 className={styles.title}>{t(icloud ? "addIcloud" : "addGmail")}</h3>
			<ol className={styles.steps}>
				<li>
					<p className={styles.step}>{t(icloud ? "icloudOne" : "gmailOne")}</p>
					<Away href={PAGES[kind].make}>{t(icloud ? "openApple" : "openGoogle")}</Away>
					<p className={styles.muted}>{t(icloud ? "icloudNeeds" : "gmailNeeds")}</p>
					<details className={styles.fold} data-mail-missing="">
						<summary>{t("missing")}</summary>
						<p className={styles.muted}>
							{t(icloud ? "icloudMissing" : "gmailMissing")} <Away href={PAGES[kind].help}>{t("readMore")}</Away>
						</p>
					</details>
				</li>
				<li>
					<AddressField account={account} form={form} kind={kind} />
				</li>
				<li>
					<Labelled
						hint={t(icloud ? "icloudShape" : "gmailShape")}
						label={t(icloud ? "icloudPaste" : "gmailPaste")}
					>
						<div className={styles.secret}>
							<Input
								autoCapitalize="none"
								autoComplete="off"
								data-1p-ignore=""
								data-mail-secret=""
								data-sensitive=""
								onValueChange={setPassword}
								spellCheck={false}
								type={shown ? "text" : "password"}
								value={password}
							/>
							<Button
								aria-pressed={shown}
								data-mail-show=""
								hierarchy="tertiary"
								onClick={() => setShown(!shown)}
							>
								{t(shown ? "hide" : "show")}
							</Button>
						</div>
					</Labelled>
				</li>
			</ol>
			<MoreFields form={form} kind={kind} />
			{doubt && form.failure === undefined ? (
				<output className={styles.doubt} data-mail-doubt="">
					{t(icloud ? "icloudDoubt" : "gmailDoubt")}
				</output>
			) : null}
			<Refused form={form} kind={kind} />
			<div className={styles.actions}>
				<Button data-mail-connect="" disabled={!good} pending={form.action.pending} type="submit">
					{t(doubt ? "connectAnyway" : "connect")}
				</Button>
				<Button data-mail-cancel="" hierarchy="tertiary" onClick={onCancel}>
					{t("cancel")}
				</Button>
			</div>
			{onOwnApp === undefined ? null : (
				<details className={styles.fold} data-mail-own-app="">
					<summary>{t("ownApp")}</summary>
					<div className={styles.folded}>
						<p className={styles.muted}>{t("ownAppHint")}</p>
						<div className={styles.actions}>
							<Button data-mail-own-app-go="" hierarchy="secondary" onClick={onOwnApp}>
								{t("ownAppGo")}
							</Button>
						</div>
					</div>
				</details>
			)}
		</form>
	);
}

function GoogleApp({ onBack, ...props }: FormProps & { readonly onBack: () => void }) {
	const { t } = useMessages(messages);
	const form = useSignIn("gmail", props);
	const { account, connect } = props;
	const [client, setClient] = useState("");
	const [secret, setSecret] = useState("");
	const [going, setGoing] = useState<{ readonly url: string; readonly attempt: string }>();
	const [pasted, setPasted] = useState("");
	const good =
		form.good &&
		((client.trim() !== "" && secret.trim() !== "") || (account !== undefined && client === "" && secret === ""));
	const submit = (event: FormEvent) => {
		event.preventDefault();
		form.run(async (ctx) => {
			if (going === undefined) {
				const answer = await connect.google({ ...form.who, clientId: client, clientSecret: secret }, ctx);
				if (answer.kind === "go") setGoing({ url: answer.url, attempt: answer.attempt });
				return answer;
			}
			const answer = await connect.googleBack({ attempt: going.attempt, address: pasted }, ctx);
			// Its code is good once: whatever went wrong, it starts at Google again.
			if (answer.kind === "trouble" && answer.trouble !== "state") {
				setGoing(undefined);
				setPasted("");
			}
			return answer;
		});
	};
	return (
		<form className={styles.form} data-mail-sign-in="google-app" onSubmit={submit}>
			<h3 className={styles.title}>{t("ownApp")}</h3>
			{going === undefined ? (
				<>
					<AddressField account={account} form={form} kind="gmail" />
					<Labelled
						hint={
							<>
								{t("clientHint")} {account === undefined ? null : `${t("sameClient")} `}
								<Away href={GOOGLE_APP}>{t("openPersonal")}</Away>
							</>
						}
						label={t("clientId")}
					>
						<Input autoComplete="off" data-mail-client="" onValueChange={setClient} value={client} />
					</Labelled>
					<Labelled label={t("clientSecret")}>
						<Input
							autoComplete="off"
							data-mail-secret=""
							onValueChange={setSecret}
							type="password"
							value={secret}
						/>
					</Labelled>
					<MoreFields form={form} kind="gmail" />
				</>
			) : (
				<ol className={styles.steps}>
					<li>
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
					</li>
					<li>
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
					</li>
				</ol>
			)}
			<Refused form={form} kind="gmail" />
			<div className={styles.actions}>
				<Button
					data-mail-connect=""
					disabled={going === undefined ? !good : pasted.trim() === ""}
					pending={form.action.pending}
					type="submit"
				>
					{t(going === undefined ? "next" : "connect")}
				</Button>
				<Button hierarchy="tertiary" onClick={onBack}>
					{t("back")}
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

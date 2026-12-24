// The linked phone: linking it by a QR or a code, how it is, and letting go of it.

import { Button, CopyButton, Field, Input, SegmentedControl } from "@earendil-works/elanor-react";
import { ConfirmSheet, ErrorLine, useAction, useMessages, useNarrowViewport } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { Line } from "./contract.ts";
import { messages } from "./messages.ts";
import { phoneIn, shown } from "./phone-number.ts";
import { type Held, type useConnect, useTrouble } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

export function Phone({ held, connect }: { readonly held: Held; readonly connect: ReturnType<typeof useConnect> }) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [failed, setFailed] = useState<string>();
	const narrow = useNarrowViewport();
	const [leaving, setLeaving] = useState(false);
	const { line } = held.data.mine;
	const { state, trouble, qr, code, details, name, phone } = line;
	const read = held.can.read;
	const link = () => {
		setFailed(undefined);
		void action.run(async (ctx) => {
			const answer = await connect!.link({}, ctx);
			if (answer.kind === "trouble") setFailed(say(answer.trouble));
		});
	};
	const askCode = (digits: string) => {
		setFailed(undefined);
		void action.run(async (ctx) => {
			const answer = await connect!.code({ phone: digits }, ctx);
			// What stopped the line is told by the line itself, with its details.
			if (answer.kind === "trouble" && answer.trouble === "busy") setFailed(say(answer.trouble));
		});
	};
	const cancel = (
		<Button
			data-wa-cancel=""
			hierarchy="tertiary"
			onClick={() => void action.run((ctx) => read!.unlink({}, ctx))}
			pending={action.pending}
		>
			{t("linkCancel")}
		</Button>
	);
	const problem = <ErrorLine text={failed ?? action.error} />;
	if (state === "on" || state === "waiting" || (state === "connecting" && phone !== ""))
		return (
			<div className={styles.form} data-wa-phone={state}>
				<h3 className={styles.title}>{t("settings")}</h3>
				<p className={styles.said}>{t("linkedAs", name, phone)}</p>
				{state === "waiting" ? <p className={styles.muted}>{t("tNetwork")}</p> : null}
				<p className={styles.muted}>{t("linkRisk")}</p>
				<p className={styles.muted}>{t("linkCopy")}</p>
				{problem}
				<div className={styles.actions}>
					<Button data-wa-unlink="" hierarchy="secondary" onClick={() => setLeaving(true)}>
						{t("unlink")}
					</Button>
				</div>
				{leaving ? (
					<ConfirmSheet
						act={t("unlink")}
						danger
						onClose={() => setLeaving(false)}
						onConfirm={async (ctx) => {
							await read!.unlink({}, ctx);
						}}
						text={t("unlinkText")}
						title={t("unlinkTitle")}
					/>
				) : null}
			</div>
		);
	if (connect === undefined)
		return (
			<p className={styles.muted} data-wa-phone="not-admin">
				{t("notAdmin")}
			</p>
		);
	const byCode = <NumberForm line={line} onAsk={askCode} pending={action.pending} />;
	if (state === "linking" && code !== undefined)
		return (
			<div className={styles.form} data-wa-phone="code">
				<Code code={code} onAsk={askCode} pending={action.pending} />
				{problem}
				<div className={styles.actions}>{cancel}</div>
			</div>
		);
	if (state === "linking" || state === "connecting")
		return (
			<div className={styles.form} data-wa-phone={state}>
				<h3 className={styles.title}>{t("linkTitle")}</h3>
				{qr === undefined ? (
					<output className={styles.muted}>{t("connecting")}</output>
				) : (
					<>
						<ol className={styles.steps}>
							<li>{t("linkStep1")}</li>
							<li>{t("linkStep2")}</li>
							<li>{t("linkStep3")}</li>
						</ol>
						<svg
							aria-label={t("linkQr")}
							className={styles.qr}
							data-wa-qr=""
							role="img"
							shapeRendering="crispEdges"
							viewBox={`-4 -4 ${qr.size + 8} ${qr.size + 8}`}
						>
							<rect fill="#fff" height={qr.size + 8} width={qr.size + 8} x={-4} y={-4} />
							<path d={qr.path} fill="#000" />
						</svg>
						<details className={styles.fold}>
							<summary data-wa-by-code="">{t("linkPhone")}</summary>
							{byCode}
						</details>
					</>
				)}
				{problem}
				<div className={styles.actions}>{cancel}</div>
			</div>
		);
	const again = state === "stopped";
	const waits = trouble === "replaced" || trouble === "outdated" || trouble === "vault";
	const showQr = (
		<Button
			data-wa-link=""
			hierarchy={waits || narrow ? "secondary" : "primary"}
			onClick={link}
			pending={action.pending}
		>
			{t("linkGo")}
		</Button>
	);
	return (
		<div className={styles.form} data-wa-phone={trouble ?? state}>
			<h3 className={styles.title}>{t("linkTitle")}</h3>
			{trouble === undefined ? null : (
				<div data-wa-stopped={trouble}>
					<p className={styles.bad}>{say(trouble)}</p>
					{details === undefined ? null : (
						<details className={styles.fold} data-wa-details="">
							<summary>{t("details")}</summary>
							<div className={styles.told}>
								<code>{details}</code>
								<CopyButton aria-label={t("copyDetails")} title={t("copyDetails")} value={details} />
							</div>
						</details>
					)}
				</div>
			)}
			{problem}
			{waits ? (
				<div className={styles.actions}>
					<Button
						data-wa-retry=""
						onClick={() => void action.run((ctx) => read!.again({}, ctx))}
						pending={action.pending}
					>
						{t("retry")}
					</Button>
				</div>
			) : null}
			{narrow ? (
				<>
					{/* The phone with WhatsApp is the one in the hand: it can't scan itself. */}
					<p className={styles.said}>{t("linkHere")}</p>
					{byCode}
					<details className={styles.fold}>
						<summary data-wa-by-qr="">{t("linkByQr")}</summary>
						<div className={styles.folded}>
							<div className={styles.actions}>{showQr}</div>
						</div>
					</details>
				</>
			) : (
				<>
					<div className={styles.actions}>{showQr}</div>
					<details className={styles.fold}>
						<summary data-wa-by-code="">{t("linkPhone")}</summary>
						<div className={styles.folded}>
							<p className={styles.said}>{t("linkHere")}</p>
							{byCode}
						</div>
					</details>
				</>
			)}
			<p className={styles.muted}>{t("linkWhat")}</p>
			<p className={styles.muted}>{t("linkRisk")}</p>
			<p className={styles.muted}>{t("linkCopy")}</p>
			{again ? <div className={styles.actions}>{cancel}</div> : null}
		</div>
	);
}

/** The number, shown whole as it will be used before anything is asked with it. */
function NumberForm({
	line,
	pending,
	onAsk,
}: {
	readonly line: Line;
	readonly pending: boolean;
	readonly onAsk: (digits: string) => void;
}) {
	const { t } = useMessages(messages);
	const [typed, setTyped] = useState("");
	const now = useNow(line.rest !== undefined);
	const phone = phoneIn(typed);
	const rests = line.rest !== undefined && line.rest > now;
	const enough = typed.replace(/\D/g, "").length >= 8;
	return (
		<form
			className={styles.folded}
			onSubmit={(event) => {
				event.preventDefault();
				if (phone !== undefined && !rests && !pending) onAsk(phone.digits);
			}}
		>
			<Field.Root>
				<Field.Label>{t("linkNumber")}</Field.Label>
				<Input
					autoComplete="tel"
					data-wa-number=""
					inputMode="tel"
					onValueChange={(value: string) => setTyped(value)}
					placeholder="+54 9 11 1234 5678"
					value={typed}
				/>
			</Field.Root>
			<output className={phone === undefined && enough ? styles.bad : styles.said} data-wa-will={phone?.digits}>
				{phone !== undefined ? t("linkWill", shown(phone.digits)) : t(enough ? "linkWrong" : "linkNumberHelp")}
			</output>
			{rests ? <p className={styles.bad}>{t("linkRest", t("hour", line.rest!))}</p> : null}
			<div className={styles.actions}>
				<Button data-wa-get-code="" disabled={phone === undefined || rests} pending={pending} type="submit">
					{t("linkCode")}
				</Button>
			</div>
		</form>
	);
}

function Code({
	code,
	pending,
	onAsk,
}: {
	readonly code: NonNullable<Line["code"]>;
	readonly pending: boolean;
	readonly onAsk: (digits: string) => void;
}) {
	const { t } = useMessages(messages);
	const [system, setSystem] = useState(/iPhone|iPad/.test(navigator.userAgent) ? "iphone" : "android");
	const { text, phone, until, cut } = code;
	const left = Math.max(0, Math.ceil((until - useNow(true)) / 1_000));
	// Where an account may be written in two ways, the one not used now.
	const written = phoneIn(`+${phone}`);
	const other = [written?.digits, written?.other].find((each) => each !== undefined && each !== phone);
	const twoWays = written?.other === undefined ? undefined : other;
	return (
		<>
			<h3 className={styles.title}>{t("linkFor", shown(phone))}</h3>
			<div className={styles.told}>
				<output className={styles.code} data-wa-code="">
					{`${text.slice(0, 4)}-${text.slice(4)}`}
				</output>
				<CopyButton aria-label={t("linkCopyCode")} data-wa-copy-code="" title={t("linkCopyCode")} value={text} />
			</div>
			<p className={left === 0 ? styles.bad : styles.said} data-wa-left={left}>
				{left === 0
					? t("linkOver")
					: t("linkLeft", `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`)}
			</p>
			{cut ? <output className={styles.muted}>{t("linkCut")}</output> : null}
			<p className={styles.said}>{t("linkHere")}</p>
			<SegmentedControl.Root
				aria-label={t("linkPhone")}
				onValueChange={([value]) => {
					if (value !== undefined) setSystem(value);
				}}
				value={[system]}
			>
				<SegmentedControl.Item value="android">{t("linkAndroid")}</SegmentedControl.Item>
				<SegmentedControl.Item value="iphone">{t("linkIphone")}</SegmentedControl.Item>
			</SegmentedControl.Root>
			<ol className={styles.steps}>
				{t(system === "iphone" ? "linkStepsIphone" : "linkStepsAndroid")
					.split("|")
					.map((step) => (
						<li key={step}>{step}</li>
					))}
			</ol>
			<p className={styles.muted}>{t("linkSwitch")}</p>
			<div className={styles.actions}>
				<Button
					data-wa-another=""
					hierarchy={left === 0 ? "primary" : "secondary"}
					onClick={() => onAsk(phone)}
					pending={pending}
				>
					{t("linkAnother")}
				</Button>
				{twoWays === undefined ? null : (
					<Button data-wa-other="" hierarchy="tertiary" onClick={() => onAsk(twoWays)} pending={pending}>
						{t("linkOther", shown(twoWays))}
					</Button>
				)}
			</div>
		</>
	);
}

/** The time, each second while `runs`. */
function useNow(runs: boolean): number {
	const [now, setNow] = useState(Date.now());
	useEffect(() => {
		if (!runs) return;
		const tick = () => setNow(Date.now());
		tick();
		const timer = setInterval(tick, 1_000);
		return () => clearInterval(timer);
	}, [runs]);
	return now;
}

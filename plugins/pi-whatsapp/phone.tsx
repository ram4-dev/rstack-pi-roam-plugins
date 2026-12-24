// The linked phone: linking it by a QR or a code, how it is, and letting go of it.

import { Button, Field, Input } from "@earendil-works/elanor-react";
import { ConfirmSheet, ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { messages } from "./messages.ts";
import { type Held, type useConnect, useTrouble } from "./use-desk.ts";
import styles from "./whatsapp.module.css";

export function Phone({ held, connect }: { readonly held: Held; readonly connect: ReturnType<typeof useConnect> }) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const action = useAction();
	const [failed, setFailed] = useState<string>();
	const [number, setNumber] = useState("");
	const [leaving, setLeaving] = useState(false);
	const { line } = held.data.mine;
	const { state, trouble, qr, code, name, phone } = line;
	const read = held.can.read;
	const link = () => {
		setFailed(undefined);
		void action.run(async (ctx) => {
			const answer = await connect!.link({}, ctx);
			if (answer.kind === "trouble") setFailed(say(answer.trouble));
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
	if (state === "linking" || state === "connecting")
		return (
			<div className={styles.form} data-wa-phone={state}>
				<h3 className={styles.title}>{t("linkTitle")}</h3>
				{qr === undefined ? <p className={styles.muted}>{t("connecting")}</p> : null}
				{qr === undefined || code !== undefined ? null : (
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
							<form
								className={styles.folded}
								onSubmit={(event) => {
									event.preventDefault();
									setFailed(undefined);
									void action.run(async (ctx) => {
										const answer = await connect.code({ phone: number }, ctx);
										if (answer.kind === "trouble") setFailed(say(answer.trouble));
									});
								}}
							>
								<Field.Root>
									<Field.Label>{t("linkNumber")}</Field.Label>
									<Input
										autoComplete="tel"
										data-wa-number=""
										inputMode="tel"
										onValueChange={(value: string) => setNumber(value)}
										placeholder="+54 9 11 …"
										value={number}
									/>
								</Field.Root>
								<div className={styles.actions}>
									<Button
										data-wa-get-code=""
										disabled={number.replace(/\D/g, "").length < 8}
										pending={action.pending}
										type="submit"
									>
										{t("linkCode")}
									</Button>
								</div>
							</form>
						</details>
					</>
				)}
				{code === undefined ? null : (
					<>
						<p className={styles.said}>{t("linkType")}</p>
						<output className={styles.code} data-wa-code="">
							{`${code.slice(0, 4)}-${code.slice(4)}`}
						</output>
					</>
				)}
				{problem}
				<div className={styles.actions}>{cancel}</div>
			</div>
		);
	const again = state === "stopped";
	const waits = trouble === "replaced" || trouble === "outdated" || trouble === "vault";
	return (
		<div className={styles.form} data-wa-phone={trouble ?? state}>
			<h3 className={styles.title}>{t("linkTitle")}</h3>
			{trouble === undefined ? null : <p className={styles.bad}>{say(trouble)}</p>}
			<p className={styles.said}>{t("linkWhat")}</p>
			<p className={styles.said}>{t("linkRisk")}</p>
			<p className={styles.said}>{t("linkCopy")}</p>
			{problem}
			<div className={styles.actions}>
				{waits ? (
					<Button
						data-wa-retry=""
						onClick={() => void action.run((ctx) => read!.again({}, ctx))}
						pending={action.pending}
					>
						{t("retry")}
					</Button>
				) : null}
				<Button data-wa-link="" hierarchy={waits ? "secondary" : "primary"} onClick={link} pending={action.pending}>
					{t(again && trouble !== "qrOver" ? "linkAgain" : "linkGo")}
				</Button>
				{again ? cancel : null}
			</div>
		</div>
	);
}

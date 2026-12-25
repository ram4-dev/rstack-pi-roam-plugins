// A message's body. Plain text is the page's own; HTML goes in a frame of an origin of its own, which tells only its
// height and the link pressed.

import { Button } from "@earendil-works/elanor-react";
import type { Context } from "@earendil-works/pi-roam/v1";
import { ConfirmSheet, ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { deceives } from "./deceives.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { useTrouble } from "./parts.tsx";
import { type Held, useAnswer } from "./use-mail.ts";

const isWeb = (url: string) => /^(https?|mailto):/i.test(url);
const openAway = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

/** Plain text with its addresses to press. Each says where it goes: it is its own words. */
function Words({ text }: { readonly text: string }) {
	const pieces = text.split(/(https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?()[\]{}*_])/i);
	return pieces.map((piece, at) =>
		at % 2 === 0 ? (
			piece
		) : (
			// biome-ignore lint/suspicious/noArrayIndexKey: a text's pieces never move.
			<a className={styles.link} href={piece} key={at} rel="noopener noreferrer" target="_blank">
				{piece}
			</a>
		),
	);
}

/** `pictures`: whether the remote ones come by themselves, or when the person asks. */
export function Body({
	held,
	message,
	pictures,
}: {
	readonly held: Held;
	readonly message: number;
	readonly pictures: boolean;
}) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const read = held.can.read;
	const [wanted, setWanted] = useState(false);
	const [asked, setAsked] = useState(0);
	const [failed, setFailed] = useState(false);
	// What failed is tried again when something changes, a connection for one.
	const beat = asked + (failed ? held.data.mine.beat : 0);
	const ask = (images: boolean) => (ctx: Context) => read!.body({ message, images }, ctx);
	const { value: first, error } = useAnswer(`${message} first`, beat, read === undefined ? undefined : ask(false));
	// Its words at once, and again with its pictures once they are here.
	const missing = first?.kind === "html" ? first.blocked : 0;
	const bringing = missing > 0 && (pictures || wanted);
	const whole = useAnswer(`${message} whole`, beat, read === undefined || !bringing ? undefined : ask(true));
	const isWhole = whole.value?.kind === "html";
	const shown = isWhole ? whole.value : first;
	const isTrouble = first?.kind === "trouble";
	useEffect(() => setFailed(isTrouble), [isTrouble]);
	const [height, setHeight] = useState(120);
	/** Its frame said once how tall it is: until then what is under it is about to move. */
	const [measured, setMeasured] = useState(false);
	const [link, setLink] = useState<{ readonly url: string; readonly says: string }>();
	const frame = useRef<HTMLIFrameElement>(null);
	const loads = useRef(0);
	const url = shown?.kind === "html" ? shown.url : undefined;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a new address has loaded no time.
	useEffect(() => {
		loads.current = 0;
	}, [url]);
	useEffect(() => {
		const heard = ({ source, data }: MessageEvent) => {
			if (source === null || source !== frame.current?.contentWindow || typeof data !== "object" || data === null)
				return;
			if (data.kind === "height" && Number.isFinite(data.height)) {
				setHeight(Math.min(Math.max(data.height, 40), 20_000));
				setMeasured(true);
			}
			if (data.kind !== "link" || typeof data.url !== "string" || !isWeb(data.url)) return;
			const says = String(data.says);
			if (deceives(says, data.url)) setLink({ url: data.url, says });
			else openAway(data.url);
		};
		window.addEventListener("message", heard);
		return () => window.removeEventListener("message", heard);
	}, []);
	if (error !== undefined) return <ErrorLine text={error} />;
	if (shown === undefined) return <div className={styles.waiting} data-mail-body="waiting" />;
	if (shown.kind === "trouble") return <ErrorLine text={say(shown.trouble)} />;
	if (shown.kind === "text")
		return (
			<p className={shown.text.trim() === "" ? styles.muted : styles.text} data-mail-body="text">
				{shown.text.trim() === "" ? t("noText") : <Words text={shown.text} />}
			</p>
		);
	return (
		<>
			{missing === 0 || isWhole || whole.error !== undefined ? null : (
				<div className={styles.blocked} data-mail-blocked={missing}>
					{t(bringing ? "bringing" : "blocked", missing)}
					{bringing ? null : (
						<Button data-mail-images="" density="compact" hierarchy="tertiary" onClick={() => setWanted(true)}>
							{t("showImages")}
						</Button>
					)}
				</div>
			)}
			{url === undefined ? null : (
				<iframe
					className={styles.frame}
					data-mail-frame={message}
					data-mail-moving={measured ? undefined : ""}
					key={url}
					onLoad={() => {
						loads.current += 1;
						// Loaded again (its tab moved): its address is used up.
						if (loads.current > 1) setAsked((times) => times + 1);
					}}
					ref={frame}
					referrerPolicy="no-referrer"
					sandbox="allow-scripts"
					src={url}
					style={{ blockSize: height }}
					title={t("bodyTitle")}
				/>
			)}
			{link === undefined ? null : (
				<ConfirmSheet
					act={t("linkOpen")}
					danger
					onClose={() => setLink(undefined)}
					onConfirm={async () => {
						openAway(link.url);
					}}
					text={t("linkText", link.says, link.url)}
					title={t("linkTitle")}
				/>
			)}
		</>
	);
}

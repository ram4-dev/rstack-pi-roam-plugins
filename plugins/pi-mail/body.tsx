// A message's body. Plain text is the page's own; HTML goes in a frame of an origin of its own, which tells only its
// height and the link pressed.

import { Button } from "@earendil-works/elanor-react";
import { ConfirmSheet, ErrorLine, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useRef, useState } from "react";
import { deceives } from "./deceives.ts";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { useTrouble } from "./parts.tsx";
import { type Held, useAnswer } from "./use-mail.ts";

const isWeb = (url: string) => /^(https?|mailto):/i.test(url);
const openAway = (url: string) => window.open(url, "_blank", "noopener,noreferrer");

/** `beat`: asked again as it moves, while there is nothing to show. */
export function Body({ held, message }: { readonly held: Held; readonly message: number }) {
	const { t } = useMessages(messages);
	const say = useTrouble();
	const read = held.can.read;
	const [images, setImages] = useState(false);
	const [asked, setAsked] = useState(0);
	const [failed, setFailed] = useState(false);
	const { value: shown, error } = useAnswer(
		`${message} ${images}`,
		// What failed is tried again when something changes, a connection for one.
		asked + (failed ? held.data.mine.beat : 0),
		read === undefined ? undefined : (ctx) => read.body({ message, images }, ctx),
	);
	const isTrouble = shown?.kind === "trouble";
	useEffect(() => setFailed(isTrouble), [isTrouble]);
	const [height, setHeight] = useState(120);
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
			if (data.kind === "height" && Number.isFinite(data.height))
				setHeight(Math.min(Math.max(data.height, 40), 20_000));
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
				{shown.text.trim() === "" ? t("noText") : shown.text}
			</p>
		);
	return (
		<>
			{shown.blocked === 0 ? null : (
				<div className={styles.blocked} data-mail-blocked={shown.blocked}>
					{t("blocked", shown.blocked)}
					<Button data-mail-images="" density="compact" hierarchy="tertiary" onClick={() => setImages(true)}>
						{t("showImages")}
					</Button>
				</div>
			)}
			{url === undefined ? null : (
				<iframe
					className={styles.frame}
					data-mail-frame={message}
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

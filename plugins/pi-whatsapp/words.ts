// What a message of WhatsApp says, as the page shows it: its kind, its words, its file and what it answers.

import type { Kind } from "./contract.ts";
import { extractMessageContent, normalizeMessageContent, type proto, toNumber } from "./vendor/whatsapp-libs.cjs";

export type File = {
	readonly name: string;
	readonly type: string;
	readonly size: number;
	readonly seconds: number;
	readonly width: number;
	readonly height: number;
	/** A tiny picture, in base64. */
	readonly small: string;
};
export type Said = {
	readonly kind: Kind;
	readonly text: string;
	readonly file?: File;
	readonly quote?: { readonly id: string; readonly who: string; readonly kind: Kind; readonly text: string };
};
const SMALL = 20_000;
/** What the page may show in its place; anything else is only saved. */
const SHOWS = /^(image\/(jpeg|png|webp|gif)|video\/(mp4|webm|3gpp)|audio\/(ogg|mpeg|mp4|aac|amr|wav|webm))$/;
export const plainType = (type: string): string => type.split(";")[0]!.trim().toLowerCase();
export const shows = (type: string): boolean => SHOWS.test(plainType(type));

type Media = {
	readonly mimetype?: string | null;
	readonly fileLength?: Parameters<typeof toNumber>[0];
	readonly seconds?: number | null;
	readonly width?: number | null;
	readonly height?: number | null;
	readonly fileName?: string | null;
	readonly jpegThumbnail?: Uint8Array | null;
	readonly pngThumbnail?: Uint8Array | null;
};
function fileOf(media: Media, name: string): File {
	const small = media.jpegThumbnail ?? undefined;
	return {
		// No folders and nothing unseen in a name somebody else chose.
		name: (media.fileName ?? name)
			.replace(/[\p{Cc}\p{Cf}/\\:*?"<>|]/gu, "_")
			.replace(/^\.+/, "_")
			.slice(0, 200),
		type: plainType(media.mimetype ?? "application/octet-stream"),
		size: toNumber(media.fileLength ?? 0),
		seconds: Math.round(media.seconds ?? 0),
		width: media.width ?? 0,
		height: media.height ?? 0,
		small:
			small !== undefined && small.length > 0 && small.length < SMALL ? Buffer.from(small).toString("base64") : "",
	};
}

/** `undefined`: it is of the protocol, and nobody reads it. */
export function saidIn(message: proto.IMessage | null | undefined): Said | undefined {
	const content = extractMessageContent(normalizeMessageContent(message));
	if (content === undefined) return undefined;
	const said = plain(content);
	if (said === undefined) return undefined;
	const context = contextOf(content);
	const quoted = context?.quotedMessage;
	if (quoted === null || quoted === undefined || !context?.stanzaId) return said;
	const inner = extractMessageContent(normalizeMessageContent(quoted));
	const about = inner === undefined ? undefined : plain(inner);
	return {
		...said,
		quote: {
			id: context.stanzaId,
			who: context.participant ?? "",
			kind: about?.kind ?? "other",
			text: (about?.text ?? "").slice(0, 300),
		},
	};
}
/** Whom it names, and whom it answers. */
export function namesIn(message: proto.IMessage | null | undefined): string[] {
	const content = extractMessageContent(normalizeMessageContent(message));
	const context = content === undefined ? undefined : contextOf(content);
	const answered = context?.quotedMessage && context.stanzaId ? [context.participant ?? ""] : [];
	return [...(context?.mentionedJid ?? []), ...answered].filter((each) => each !== "");
}
function contextOf(content: proto.IMessage): proto.IContextInfo | undefined {
	for (const part of Object.values(content))
		if (typeof part === "object" && part !== null && "contextInfo" in part && part.contextInfo)
			return part.contextInfo as proto.IContextInfo;
	return undefined;
}
function plain(content: proto.IMessage): Said | undefined {
	const {
		conversation,
		extendedTextMessage,
		imageMessage,
		videoMessage,
		ptvMessage,
		audioMessage,
		stickerMessage,
		documentMessage,
		locationMessage,
		liveLocationMessage,
		contactMessage,
		contactsArrayMessage,
	} = content;
	if (conversation) return { kind: "text", text: conversation };
	if (extendedTextMessage) return { kind: "text", text: extendedTextMessage.text ?? "" };
	if (imageMessage)
		return { kind: "image", text: imageMessage.caption ?? "", file: fileOf(imageMessage, "imagen.jpg") };
	const video = videoMessage ?? ptvMessage;
	if (video) return { kind: "video", text: video.caption ?? "", file: fileOf(video, "video.mp4") };
	if (audioMessage)
		return { kind: audioMessage.ptt ? "voice" : "audio", text: "", file: fileOf(audioMessage, "audio.ogg") };
	if (stickerMessage) return { kind: "sticker", text: "", file: fileOf(stickerMessage, "sticker.webp") };
	if (documentMessage)
		return {
			...{ kind: "document", text: documentMessage.caption ?? "" },
			file: fileOf(documentMessage, documentMessage.title || "documento"),
		};
	const place = locationMessage ?? liveLocationMessage;
	if (place) {
		const { degreesLatitude: north, degreesLongitude: east } = place;
		const name = "name" in place ? [place.name, place.address].filter(Boolean).join(", ") : "";
		return {
			kind: "location",
			text: [name, `https://www.openstreetmap.org/?mlat=${north ?? 0}&mlon=${east ?? 0}`].filter(Boolean).join("\n"),
		};
	}
	if (contactMessage) return { kind: "contact", text: cardOf(contactMessage) };
	if (contactsArrayMessage)
		return { kind: "contact", text: (contactsArrayMessage.contacts ?? []).map(cardOf).join("\n") };
	const poll =
		content.pollCreationMessage ??
		content.pollCreationMessageV2 ??
		content.pollCreationMessageV3 ??
		content.pollCreationMessageV5;
	if (poll)
		return {
			kind: "poll",
			text: [poll.name ?? "", ...(poll.options ?? []).map(({ optionName }) => `· ${optionName ?? ""}`)].join("\n"),
		};
	if (content.call) return { kind: "call", text: "" };
	const answered =
		content.buttonsResponseMessage?.selectedDisplayText ??
		content.templateButtonReplyMessage?.selectedDisplayText ??
		content.listResponseMessage?.title;
	if (answered) return { kind: "text", text: answered };
	const offered =
		content.templateMessage?.hydratedTemplate?.hydratedContentText ??
		content.buttonsMessage?.contentText ??
		content.listMessage?.description ??
		content.interactiveMessage?.body?.text ??
		content.eventMessage?.name;
	if (offered) return { kind: "text", text: offered };
	// Votes, reactions, keys and the rest of the protocol; what is new and unknown says that it is there.
	const names = Object.keys(content).filter(
		(name) => content[name as keyof proto.IMessage] !== null && content[name as keyof proto.IMessage] !== undefined,
	);
	return names.some((name) => !QUIET.has(name)) ? { kind: "other", text: "" } : undefined;
}
const QUIET = new Set([
	...["conversation", "messageContextInfo", "protocolMessage", "senderKeyDistributionMessage", "reactionMessage"],
	...["encReactionMessage", "pollUpdateMessage", "keepInChatMessage", "pinInChatMessage", "encCommentMessage"],
	...["fastRatchetKeySenderKeyDistributionMessage", "encEventResponseMessage", "secretEncryptedMessage"],
	...["stickerSyncRmrMessage", "albumMessage", "placeholderMessage", "deviceSentMessage", "messageHistoryNotice"],
]);
const cardOf = ({ displayName, vcard }: proto.Message.IContactMessage): string => {
	const phones = [...(vcard ?? "").matchAll(/^(?:item\d+\.)?TEL[^:]*:(.+)$/gim)].map((found) => found[1]!.trim());
	return [displayName ?? "", ...phones].filter(Boolean).join(" · ");
};

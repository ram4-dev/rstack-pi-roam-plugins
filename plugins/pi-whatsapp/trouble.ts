// What can go wrong, as a word of ours: what WhatsApp or a model's provider said never leaves the server.

export const TROUBLES = [
	"network",
	"qrOver",
	"loggedOut",
	"replaced",
	"refused",
	"outdated",
	"vault",
	"gone",
	"phone",
	"codeRefused",
	"codeLate",
	"cutOff",
	"codeOver",
	"tooMany",
	"passkey",
	"pairing",
	"unsure",
	"media",
	"tooBig",
	"noModel",
	"provider",
	"model",
	"busy",
	"nothing",
] as const;
export type Trouble = (typeof TROUBLES)[number];

export class WhatsappError extends Error {
	readonly trouble: Trouble;
	constructor(trouble: Trouble) {
		super(`whatsapp: ${trouble}`);
		this.trouble = trouble;
	}
}
/**
 * Why a connection ended, by the code Baileys gives it; `undefined`: it comes back by itself. `ours`: Baileys ended it
 * and not WhatsApp or the network, as when the QRs run out or the last step of linking fails.
 */
export function troubleOfCode(code: number | undefined, linked: boolean, ours = false): Trouble | undefined {
	if (code === 401) return "loggedOut";
	if (code === 440) return "replaced";
	if (code === 405) return "outdated";
	if (code === 403 || code === 411) return "refused";
	if (linked || !ours) return undefined;
	return code === 408 ? "qrOver" : "pairing";
}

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
/** Why a connection ended, by the code Baileys gives it; `undefined`: it comes back by itself. */
export function troubleOfCode(code: number | undefined, linked: boolean): Trouble | undefined {
	if (code === 401) return "loggedOut";
	if (code === 440) return "replaced";
	if (code === 405) return "outdated";
	if (code === 403 || code === 411) return "refused";
	return linked ? undefined : "qrOver";
}

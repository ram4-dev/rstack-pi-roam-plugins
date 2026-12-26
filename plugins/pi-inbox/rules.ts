// What needs no model: what is sure by itself, and what must not be sent.

import type { Incoming } from "./incoming.ts";
import type { Label } from "./labels.ts";
import { isLoose, isPrivate, LOOKED, type Sent, saysNothing, sentOf } from "./private.ts";

export type Ruled =
	/** The service's own rule stays: there are no words, whose they are isn't sure, or they must not be sent. */
	| { readonly kind: "leave"; readonly why: "wordless" | "mixed" | "private" }
	/** As that, but it warns of an account, or of something that broke: who sends it says whether to believe it. */
	| { readonly kind: "warns"; readonly of: "account" | "fault" }
	| { readonly kind: "label"; readonly label: Label }
	| { readonly kind: "ask"; readonly sent: Sent };

/** Said back to something, and nothing more: every word is one of these, or a laugh. */
const REACTIONS = new Set(
	(
		"ok oka okay okey dale genial buenisimo perfecto joya barbaro excelente listo gracias muchas de nada si sip no nop " +
		"bueno bien claro obvio great nice cool perfect thanks thank you thx ty np yes yep yeah sure same wow uh uf aja lol lmao " +
		"hola buenas buen dia buenos dias tardes noches hi hey hello good morning night abrazo beso besos saludos"
	).split(" "),
);
const LAUGH = /^[aei]?(?:[jh]{1,2}[aei]{1,2})+[jh]?$|^m+$/;
function isReaction(text: string): boolean {
	const words = text
		.slice(0, 200)
		.normalize("NFD")
		.replace(/\p{Mn}/gu, "")
		.toLowerCase()
		.split(/[^\p{L}\p{N}?]+/u)
		.filter((word) => word !== "");
	// None: only signs and little pictures.
	return words.length <= 8 && words.every((word) => REACTIONS.has(word) || (word.length < 30 && LAUGH.test(word)));
}
/** Somebody came into an account of theirs, or something of it changed. */
const WARNING =
	/(?:nuevo|new|inusual|unusual|unrecogni[sz]ed|sospechos[oa]|suspicious|no reconoc)[^.?!\n]{0,40}(?:inicio de sesi|acceso|sign[- ]?in|log[- ]?in|dispositivo|device|activity|actividad)|(?:secret|api key|credential|clave|token)s?[^.?!\n]{0,30}(?:detected|leaked|exposed|filtrad|expuest)|(?:password|contrase[nñ]a|clave)[^.?!\n]{0,20}(?:was changed|has been changed|se cambi[oó]|fue cambiad)/i;
/** Something of theirs that is down or ends, by the few words such mails begin with. */
const FAULT =
	/\b(?:down|failed|failing|critical|outage|revoked|suspended|expires? (?:today|tomorrow)|in 24 hours)\b|ca[ií]d[oa]\b|no responde|fall[oó]\b|suspend|pausad|vence (?:hoy|ma[nñ]ana)/i;

export function ruled({ from, site, subject, text, near, sure, group, mail }: Incoming): Ruled {
	if (`${subject}${text}`.trim() === "") return { kind: "leave", why: "wordless" };
	if (isPrivate(from, subject, text, near)) {
		const words = `${subject}\n${text}`;
		if (mail && WARNING.test(words)) return { kind: "warns", of: "account" };
		return mail && FAULT.test(words) ? { kind: "warns", of: "fault" } : { kind: "leave", why: "private" };
	}
	if (!sure) return { kind: "leave", why: "mixed" };
	if (!mail && isReaction(text)) return { kind: "label", label: "chatter" };
	// A secret with nothing that says so: all there is, or what comes after «write this down:».
	const [all = "", ...rest] = mail ? [text.trim() === "" ? subject : text] : text.slice(0, LOOKED).split(/[\n:]+/);
	if ((rest.length === 0 && isLoose(all, mail ? 2 : undefined)) || rest.some((each) => isLoose(each)))
		return { kind: "leave", why: "private" };
	const sent = sentOf({ from, site, group, subject, text });
	// Figures or links alone: there is nothing to sort by.
	return saysNothing(sent) ? { kind: "leave", why: "private" } : { kind: "ask", sent };
}

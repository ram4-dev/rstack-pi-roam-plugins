// What needs no model: what is sure by itself, and what must not be sent.

import type { Incoming } from "./incoming.ts";
import type { Label } from "./labels.ts";
import { isPrivate, type Sent, sentOf } from "./private.ts";

export type Ruled =
	/** The service's own rule stays: the person said so of who writes, there are no words, or it must not be sent. */
	| { readonly kind: "leave"; readonly why: "said" | "wordless" | "private" }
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
/** Somebody came into an account of theirs: it isn't sent when it has a way in, and it is never a small thing. */
const WARNING =
	/(?:nuevo|new|inusual|unusual|unrecogni[sz]ed|sospechos[oa]|suspicious|no reconoc)[^.?!\n]{0,40}(?:inicio de sesi|acceso|sign[- ]?in|log[- ]?in|dispositivo|device|activity|actividad)|(?:secret|api key|credential|clave|token)s?[^.?!\n]{0,30}(?:detected|leaked|exposed|filtrad|expuest)|(?:password|contrase[nñ]a|clave)[^.?!\n]{0,20}(?:was changed|has been changed|se cambi[oó]|fue cambiad)/i;

export function ruled({ from, subject, text, said, group, mail }: Incoming): Ruled {
	if (said !== "") return { kind: "leave", why: "said" };
	if (`${subject}${text}`.trim() === "") return { kind: "leave", why: "wordless" };
	if (isPrivate(subject, text))
		return WARNING.test(`${subject}\n${text}`)
			? { kind: "label", label: "security" }
			: { kind: "leave", why: "private" };
	if (!mail && isReaction(text)) return { kind: "label", label: "chatter" };
	const name = from === "" ? "unknown number" : from;
	const who = group ? `${name} (in a group)` : name;
	return { kind: "ask", sent: sentOf({ from: who, subject, text }) };
}

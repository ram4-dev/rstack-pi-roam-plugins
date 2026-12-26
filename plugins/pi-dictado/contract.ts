// What the page asks of Pi's server to turn a voice into text. The audio is held in the server's memory while a take
// lasts and goes to one machine of the person's; nothing of it is stored, and nobody else can name another's take.
import {
	arr,
	bool,
	int,
	method,
	nul,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { dictationPlugin } from "./plugin.ts";
import { COMMON_TERMS } from "./vocabulary.ts";

/** What the page records and Hex reads: 16-bit samples, one channel. */
export const RATE = 16_000;
/** The longest recording. */
export const MOST_SECONDS = 10 * 60;
/** The most samples a call carries: under the link's frame once in base64. */
export const CHUNK_SAMPLES = 128_000;

export const WHYS = ["none", "asleep", "notInstalled", "model", "busy", "noAccess", "failed", "gone"] as const;
export type Why = (typeof WHYS)[number];

export const Term = obj({ write: str({ max: 80 }), heard: arr(str({ max: 80 }), { max: 20 }) });

/** A model's id as Hex names it; `""`: the one Hex uses. */
const ModelId = str({ max: 80, pattern: "^[A-Za-z0-9._-]*$" });
const Language = oneOf("es", "en");
export type Language = Static<typeof Language>;

export const Opened = obj({ why: oneOf(...WHYS), machine: MachineId });
export const Heard = obj({
	why: oneOf(...WHYS),
	/** The machine that heard it, or the first that couldn't. */
	machine: MachineId,
	/** As heard, with the person's words; `""`: nobody spoke. */
	raw: str(),
	/** The same without what says nothing; `raw` when nothing was taken. */
	text: str(),
	removed: arr(str()),
});
export type Heard = Static<typeof Heard>;

export const Dictation = dictationPlugin.remote("dictation", {
	version: 1,
	params: { workspace: WorkspaceId },
	hostAddress: () => Server(),
	admission: obj({}),
	state: {},
	methods: {
		/** Opens a take on the first of `machines` that answers; the page records meanwhile. */
		begin: method(obj({ machines: arr(MachineId, { min: 1, max: 2 }), clean: bool() }), obj({ take: str() })),
		/** Whether its machine is there: said within seconds, so the person knows before they finish. */
		opened: method(obj({ take: str() }), Opened),
		/** The recording's samples from `from` on, little-endian, in base64. */
		record: method(obj({ take: str(), from: int(), samples: str({ max: 400_000 }) }), nul()),
		/** What it says. The take ends, whatever comes of it. */
		finish: method(obj({ take: str(), model: ModelId, language: Language, terms: arr(Term, { max: 500 }) }), Heard),
		drop: method(obj({ take: str() }), nul()),
		models: method(
			obj({ machine: MachineId }),
			obj({ why: oneOf(...WHYS), models: arr(obj({ id: str(), name: str(), languages: arr(str()) })) }),
		),
	},
});

export const Setup = dictationPlugin.preference<{
	machine: string;
	/** Asked when the first doesn't answer; `""`: none. */
	other: string;
	model: string;
	language: Language;
	clean: boolean;
}>("setup", {
	version: 1,
	schema: obj({
		machine: str({ max: 200 }),
		other: str({ max: 200 }),
		model: ModelId,
		language: Language,
		clean: bool(),
	}),
	default: { machine: "", other: "", model: "", language: "es", clean: true },
});

export const Vocabulary = dictationPlugin.preference<{ terms: Static<typeof Term>[] }>("vocabulary", {
	version: 1,
	schema: obj({ terms: arr(Term, { max: 500 }) }),
	default: { terms: COMMON_TERMS.map(({ write, heard }) => ({ write, heard: [...heard] })) },
});

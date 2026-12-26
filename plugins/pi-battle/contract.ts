// The arena: one in Pi, what the bar's entry opens. For people only. Each reads what is theirs, and of the others what
// the game needs: a name, a level and what is in sight in a battle. Never how many tokens another person used.
import {
	admin,
	arr,
	bool,
	int,
	method,
	nul,
	num,
	obj,
	oneOf,
	Server,
	type Static,
	str,
	ThingId,
	union,
	viewer,
	WorkspaceId,
	whileFollowed,
} from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { battlePlugin } from "./plugin.ts";

const Words = obj({ es: str(), en: str() });
const Move = obj({
	...{ name: Words, type: str(), power: int(), accuracy: int(), special: bool(), priority: int(), drain: int() },
});
const Stats = obj({ hp: int(), atk: int(), def: int(), spa: int(), spd: int(), spe: int() });
const Creature = obj({
	...{ id: str(), name: Words, types: arr(str()), stats: Stats, moves: arr(Move), ability: Words, art: str() },
});
const Card = obj({ creature: Creature, health: int() });
export type Card = Static<typeof Card>;

const Seat = oneOf("you", "rival");
export type Who = Static<typeof Seat>;
/** What the last turn did, told to one of the two. */
const Event = obj({
	kind: oneOf("late", "in", "attack", "faint"),
	who: Seat,
	/** Who came in or fell, and which of the two it is. */
	name: Words,
	slot: int(),
	move: Words,
	type: str(),
	hit: bool(),
	effect: num(),
	critical: bool(),
	/** What each has left after it. */
	you: int(),
	rival: int(),
});
export type Event = Static<typeof Event>;
/** One in a battle. The rival's bench is only told once it came out. */
const Shown = obj({
	...{ name: Words, types: arr(str()), art: str(), hp: int(), most: int(), active: bool() },
	/** Yours only: with what each does on who is in front. */
	moves: arr(obj({ ...{ name: Words, type: str(), power: int(), accuracy: int() }, effect: num() })),
});
export type Shown = Static<typeof Shown>;
const Player = obj({ name: str(), machine: bool(), level: int(), team: arr(union([Shown, nul()])) });
const Match = obj({
	...{ id: str(), turn: int(), you: Player, rival: Player, happened: arr(Event) },
	/** When the turn's time ends, by the server's clock; and when it was played. */
	endsAt: int(),
	at: int(),
	/** You chose, and it waits for the other. */
	chose: bool(),
	/** The rival went: when they lose by it, or 0. */
	goneAt: int(),
	end: union([nul(), obj({ won: bool(), why: oneOf("fainted", "tired", "left", "gaveUp") })]),
	/** After the end: who wants another. */
	again: obj({ you: bool(), rival: bool(), there: bool() }),
});
export type Match = Static<typeof Match>;

const Rival = obj({ person: str(), name: str(), level: int() });
export type Rival = Static<typeof Rival>;
export const View = obj({
	/** `false`: still being got ready. */
	ready: bool(),
	level: int(),
	/** Yours only. `counts`: Limits is there to tell. */
	tokens: num(),
	sessions: int(),
	counts: bool(),
	team: arr(Card),
	/** `own`: the plugin's; `api`: PokéAPI's; `offline`: PokéAPI was asked for and could not be reached. */
	from: oneOf("own", "api", "offline"),
	types: arr(obj({ type: str(), name: Words })),
	canDraw: bool(),
	drawing: bool(),
	won: int(),
	lost: int(),
	past: arr(obj({ at: int(), rival: str(), machine: bool(), won: bool(), why: str() })),
	/** Since when you look for a battle; 0: you don't. */
	seeking: int(),
	seekers: arr(Rival),
	/** Who asks you, and until when it stands. */
	asked: arr(obj({ ...{ person: str(), name: str(), level: int() }, until: int() })),
	/** Whom you asked. */
	asking: union([nul(), obj({ name: str(), until: int() })]),
	/** How the last one you asked ended without a battle. */
	refused: str(),
	match: union([nul(), Match]),
	/** Whether the arena plays with PokéAPI's. */
	api: bool(),
});
export type View = Static<typeof View>;

/** A picture's kind: moving or still, and from which side. */
export const PICTURE_KINDS = ["front", "back", "front-still", "back-still"] as const;
export type PictureKind = (typeof PICTURE_KINDS)[number];

const Choice = oneOf("0", "1", "2", "3", "change");
export type Pick = Static<typeof Choice>;

export const ArenaView = battlePlugin.view("arena");
const ArenaKindV1 = battlePlugin.thing("arena", {
	version: 1,
	state: { view: whileFollowed(View) },
	methods: {
		/** The server's clock, that the page's countdown goes by. */
		clock: method(obj({}), int()),
		/** One of PokéAPI's, as Pi's server keeps it, in base 64; `""`: it isn't to be had. */
		picture: method(obj({ id: int({ min: 1, max: 151 }), kind: oneOf(...PICTURE_KINDS) }), obj({ data: str() })),
		draw: method(),
		seek: method(obj({ on: bool() })),
		ask: method(obj({ person: str() })),
		answer: method(obj({ person: str(), yes: bool() })),
		machine: method(),
		choose: method(obj({ match: str(), turn: int(), pick: Choice })),
		giveUp: method(obj({ match: str() })),
		again: method(obj({ match: str() })),
		leave: method(obj({ match: str() })),
		setApi: method(obj({ on: bool() })),
	},
	ticks: {
		play: {
			label: messages.message("tickPlay"),
			for: "people",
			gives: [
				"view",
				"clock",
				"picture",
				"draw",
				"seek",
				"ask",
				"answer",
				"machine",
				"choose",
				"giveUp",
				"again",
				"leave",
			],
			atLeast: viewer,
		},
		configure: { label: messages.message("tickConfigure"), for: "people", gives: ["setApi"], atLeast: admin },
	},
	seed: { name: "Battle", input: {} },
	input: obj({}),
});

/** Playing with people of other Pis: nothing of it is connected until each one turns it on. */
export const FarView = obj({
	on: bool(),
	/** What the others see. */
	name: str(),
	/** Where the referee is; `""`: nowhere, so there is nobody to play with. */
	referee: str(),
	/** `stopped`, `old`, `full`, `rude`: it isn't tried again until the person asks. */
	line: oneOf("off", "connecting", "on", "down", "crowded", "stopped", "old", "full", "rude"),
	seeking: int(),
	seekers: arr(Rival),
	asked: arr(obj({ ...{ person: str(), name: str(), level: int() }, until: int() })),
	asking: union([nul(), obj({ name: str(), until: int() })]),
	refused: str(),
	/** Paired: the creatures are being got ready. */
	preparing: union([nul(), obj({ id: str(), name: str() })]),
	match: union([nul(), Match]),
	/** Which creatures it is played with. */
	set: oneOf("", "own", "api"),
	types: arr(obj({ type: str(), name: Words })),
	/** Those of the rival: both Pis know them from the start, so they are told. */
	theirs: arr(Words),
});
export type FarView = Static<typeof FarView>;

/** Version 2: other Pis. */
export const ArenaKind = ArenaKindV1.evolve((e) =>
	e
		.addState("far", whileFollowed(FarView))
		/** Whether they play with other Pis, and the name they are seen by there. */
		.addMethod("setFar", obj({ on: bool(), name: str({ max: 200 }) }), nul())
		/** Where the referee is; `""`: nowhere. */
		.addMethod("setReferee", obj({ address: str({ max: 300 }) }), nul())
		.changeTick("play", {
			gives: [
				...(["view", "clock", "picture", "draw", "seek", "ask", "answer", "machine", "choose"] as const),
				...(["giveUp", "again", "leave", "far", "setFar"] as const),
			],
		})
		.changeTick("configure", { gives: ["setApi", "setReferee"] }),
);

/** Held by a page while it shows the game: holding it is being there. */
export const Here = battlePlugin.remote(
	"here",
	{
		version: 1,
		/** The arena, and from where it is opened. */
		params: { workspace: WorkspaceId, thing: ThingId },
		...{ hostAddress: () => Server(), admission: obj({}), state: { here: bool() } },
	},
	{ linger: false },
);

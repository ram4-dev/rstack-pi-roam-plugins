// Where a message is asked about: a session of the Inbox's own, one for each person that has sorting on, in a place of its
// own. Nothing is ever said in it: it is only a worker that has the person's model providers as Pi itself gives them, so
// a provider of any kind can be asked, and its key stays with Pi's own code for providers.

import {
	bool,
	int,
	method,
	num,
	obj,
	opt,
	Session,
	SessionId,
	type Static,
	str,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { inboxPlugin } from "./plugin.ts";

/** No tick to make one: only this plugin does, as it is turned on. */
export const EnginePlace = inboxPlugin.workspace("engine", { leaf: false, input: obj({}), showsThings: true });

const Model = { provider: str({ min: 1, max: 200 }), model: str({ min: 1, max: 200 }) };
/** One message, asked about once: never written down on the way, nor by whoever answers. */
export const Question = obj({
	...Model,
	/** The machine the person agreed to: to no other it goes. */
	host: str({ min: 1, max: 300 }),
	rules: str({ max: 20_000 }),
	text: str({ max: 4_000 }),
	most: int({ min: 1, max: 1_000 }),
	waitMs: int({ min: 1, max: 60_000 }),
});
export type Question = Static<typeof Question>;
export const Answer = obj({
	/** What was said; `""` with `failed`. */
	said: str(),
	/** Why it ended, as pi-ai says it. */
	stop: str(),
	/** Of its answer to the request; 0: there was none. */
	status: int(),
	/** It isn't the machine agreed to: nothing went out. */
	elsewhere: bool(),
	/** The model isn't there to be asked: nothing went out. */
	missing: bool(),
	failed: str(),
	input: num(),
	output: num(),
	cacheRead: num(),
	cacheWrite: num(),
});
export type Answer = Static<typeof Answer>;
/** Served by the session's worker, for the server alone. */
export const Asking = inboxPlugin.remote("asking", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	methods: {
		/** Whether it has the model: asked before anything is counted, as it can take a while to start. */
		ready: method(obj(Model), bool()),
		ask: method(Question, Answer),
	},
});
/** Whose it is, and for which model. */
export const ENGINE = { place: WorkspaceId, session: SessionId, provider: str(), model: str() };
export const Engine = obj(ENGINE);
export type Engine = Static<typeof Engine>;
export const EngineOrNone = obj({ engine: opt(Engine) });

// What sorting keeps, each person's own: whether it is on, what each message was said to be, what the person corrected and
// how much went out each day. Never a word of a message, nor who wrote it but as its service knows them.

import {
	arr,
	bool,
	eq,
	type FacetHost,
	int,
	method,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	query,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { ENGINE, Engine, EngineOrNone } from "./engine.ts";
import { inboxPlugin } from "./plugin.ts";

/** `since`: only what came from then on. `host`: where the person agreed that it goes, and nowhere else. */
const SETTING = { person: PersonId, on: bool(), since: int(), provider: str(), model: str(), host: str(), zone: str() };
export const Setting = obj(SETTING);
export type Setting = Static<typeof Setting>;
/** By its name here (`nameOf`, sorter.ts). `said`: `""`, nothing: it isn't sent (again), and its service's rule stays. */
const KEPT = { message: str(), at: int(), said: str(), important: bool() };
const Kept = obj(KEPT);
export type Kept = Static<typeof Kept>;
/** What the person said of a conversation, up to its message at `at`. */
const TOLD = { conversation: str(), at: int(), important: bool() };
const Told = obj(TOLD);
export type Told = Static<typeof Told>;
/** What they want from then on of a sender's when it is `said`: by both, as one name. */
const LESSON = { lesson: str(), important: bool() };
const Lesson = obj(LESSON);
export type Lesson = Static<typeof Lesson>;
const SPENT = { count: int(), micros: int() };
const Spent = obj(SPENT);
export type Spent = Static<typeof Spent>;
const All = obj({ kept: arr(Kept), told: arr(Told), lessons: arr(Lesson) });
export type All = Static<typeof All>;

export const SorterStore = inboxPlugin.local("sorter-store", {
	version: 1,
	params: {},
	members: {
		settings: method(obj({}), arr(Setting)),
		set: method(Setting),
		all: method(obj({ person: PersonId }), All),
		keep: method(obj({ person: PersonId, row: Kept })),
		tell: method(obj({ person: PersonId, row: Told, lessons: arr(Lesson) })),
		spent: method(obj({ person: PersonId, day: str() }), Spent),
		spend: method(obj({ person: PersonId, day: str(), spent: Spent })),
		/** Lets go of what came before `at`, but for what the person taught. */
		prune: method(obj({ person: PersonId, at: int() })),
		/** The person's own session, where their messages are asked about (engine.ts). */
		engine: method(obj({ person: PersonId }), EngineOrNone),
		setEngine: method(obj({ person: PersonId, engine: opt(Engine) })),
	},
});

const own = { person: PersonId };
const Settings = inboxPlugin.table("sorter", { version: 1, columns: SETTING, key: ["person"] });
const KeptRows = inboxPlugin.table("sorted", { version: 1, columns: { ...own, ...KEPT }, key: ["person", "message"] });
const ToldRows = inboxPlugin.table("told", {
	version: 1,
	columns: { ...own, ...TOLD },
	key: ["person", "conversation"],
});
const LessonRows = inboxPlugin.table("lessons", {
	version: 1,
	columns: { ...own, ...LESSON },
	key: ["person", "lesson"],
});
const Days = inboxPlugin.table("spent", {
	version: 1,
	columns: { ...own, day: str(), ...SPENT },
	key: ["person", "day"],
});

const Engines = inboxPlugin.table("engine", { version: 1, columns: { ...own, ...ENGINE }, key: ["person"] });

export function serveSorterStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(SorterStore, (_params, self) => {
		const settings = self.table(Settings);
		const kept = self.table(KeptRows);
		const told = self.table(ToldRows);
		const lessons = self.table(LessonRows);
		const days = self.table(Days);
		const engines = self.table(Engines);
		return {
			settings: (_args, ctx) =>
				self.tx(async (tx) => {
					const all: Setting[] = [];
					for await (const row of tx.rows(settings, query(Settings))) all.push(row);
					return all;
				}, ctx),
			set: async (row, ctx) => {
				await self.tx(async (tx) => tx.put(settings, row), ctx);
				return null;
			},
			all: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const all: { kept: Kept[]; told: Told[]; lessons: Lesson[] } = { kept: [], told: [], lessons: [] };
					const ofKept = query(KeptRows).where((row) => eq(row.person, person));
					for await (const { person: _, ...row } of tx.rows(kept, ofKept)) all.kept.push(row);
					const ofTold = query(ToldRows).where((row) => eq(row.person, person));
					for await (const { person: _, ...row } of tx.rows(told, ofTold)) all.told.push(row);
					const ofLessons = query(LessonRows).where((row) => eq(row.person, person));
					for await (const { person: _, ...row } of tx.rows(lessons, ofLessons)) all.lessons.push(row);
					return all;
				}, ctx),
			keep: async ({ person, row }, ctx) => {
				await self.tx(async (tx) => tx.put(kept, { person, ...row }), ctx);
				return null;
			},
			tell: async ({ person, row, lessons: some }, ctx) => {
				await self.tx(async (tx) => {
					tx.put(told, { person, ...row });
					for (const lesson of some) tx.put(lessons, { person, ...lesson });
				}, ctx);
				return null;
			},
			spent: ({ person, day }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(days, { person, day });
					return { count: row?.count ?? 0, micros: row?.micros ?? 0 };
				}, ctx),
			spend: async ({ person, day, spent }, ctx) => {
				await self.tx(async (tx) => tx.put(days, { person, day, ...spent }), ctx);
				return null;
			},
			engine: ({ person }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(engines, { person });
					if (row === undefined) return {};
					const { person: _, ...engine } = row;
					return { engine };
				}, ctx),
			setEngine: async ({ person, engine }, ctx) => {
				await self.tx(async (tx) => {
					if (engine === undefined) tx.delete(engines, { person });
					else tx.put(engines, { person, ...engine });
				}, ctx);
				return null;
			},
			prune: async ({ person, at }, ctx) => {
				await self.tx(async (tx) => {
					const old: string[] = [];
					const mine = query(KeptRows).where((row) => eq(row.person, person));
					for await (const row of tx.rows(kept, mine)) if (row.at < at) old.push(row.message);
					for (const message of old) tx.delete(kept, { person, message });
					const gone: string[] = [];
					const said = query(ToldRows).where((row) => eq(row.person, person));
					for await (const row of tx.rows(told, said)) if (row.at < at) gone.push(row.conversation);
					for (const conversation of gone) tx.delete(told, { person, conversation });
					const past: string[] = [];
					const day = new Date(at).toISOString().slice(0, 10);
					const spent = query(Days).where((row) => eq(row.person, person));
					for await (const row of tx.rows(days, spent)) if (row.day < day) past.push(row.day);
					for (const each of past) tx.delete(days, { person, day: each });
				}, ctx);
				return null;
			},
		};
	});
}

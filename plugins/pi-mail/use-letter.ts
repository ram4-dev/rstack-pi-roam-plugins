// One letter under the person's hands: what they write is kept by itself, one save at a time, and nothing written
// elsewhere is written over without asking.

import { BACKGROUND_CONTEXT } from "@earendil-works/pi-roam/v1";
import { useHost } from "@earendil-works/pi-roam/v1/web";
import { pageSignIn } from "@earendil-works/pi-roam/v1/web/sign-in";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Letter } from "./contract.ts";
import { STASH } from "./stash.ts";
import type { Held } from "./use-mail.ts";

/** What of it the person changes. */
export type Words = Pick<Letter, "account" | "from" | "to" | "cc" | "bcc" | "subject" | "body" | "quoted">;
export type Saving = "saved" | "saving" | "failed" | "clash";
const WAIT_MS = 700;
const AGAIN_MS = 3_000;

const wordsOf = ({ account, from, to, cc, bcc, subject, body, quoted }: Letter): Words => ({
	...{ account, from, to, cc, bcc, subject, body, quoted },
});

/**
 * What was written and isn't kept yet: this tab has it until it is, whatever closes, moves or loads again what shows it.
 */
const keyOf = (id: string): string => `${STASH}${pageSignIn() ?? ""}.${id}`;
type Stash = { readonly words: Words; readonly rev: number };
function stashed(id: string): Stash | undefined {
	try {
		return (JSON.parse(sessionStorage.getItem(keyOf(id)) ?? "null") as Stash | null) ?? undefined;
	} catch {
		return undefined;
	}
}
function stash(id: string, kept: Stash | undefined): void {
	try {
		if (kept === undefined) sessionStorage.removeItem(keyOf(id));
		else sessionStorage.setItem(keyOf(id), JSON.stringify(kept));
	} catch {
		// No room, or none allowed: it is still in what shows it.
	}
}
const people = (all: readonly { readonly address: string }[]): string => all.map(({ address }) => address).join();
/** Two that say the same, to the same, from the same. */
const alike = (a: Words, b: Words): boolean =>
	a.account === b.account &&
	a.from.address === b.from.address &&
	a.subject === b.subject &&
	a.body === b.body &&
	a.quoted === b.quoted &&
	(["to", "cc", "bcc"] as const).every((each) => people(a[each]) === people(b[each]));

export function useLetter(held: Held, id: string, begun: Letter | undefined) {
	const host = useHost();
	const write = held.can.write;
	const [left] = useState(() => stashed(id));
	const [letter, setLetter] = useState(begun);
	const [words, setWords] = useState(left?.words ?? (begun === undefined ? undefined : wordsOf(begun)));
	const [saving, setSaving] = useState<Saving>(left === undefined ? "saved" : "saving");
	const [gone, setGone] = useState(false);
	/** Another one took its place: what shows it begins again. */
	const [turn, setTurn] = useState(0);
	/** Apart from what is drawn: a save reads what there is when it runs. */
	const now = useRef({
		...{ words, rev: left?.rev ?? begun?.rev ?? 0, dirty: left !== undefined },
		other: undefined as Letter | undefined,
	});
	const running = useRef<Promise<boolean>>(undefined);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const latest = useRef(write);
	latest.current = write;

	const show = useCallback(
		(one: Letter) => {
			stash(id, undefined);
			now.current = { words: wordsOf(one), rev: one.rev, dirty: false, other: undefined };
			setLetter(one);
			setWords(now.current.words);
			setSaving("saved");
			setTurn((times) => times + 1);
		},
		[id],
	);
	const save = useCallback(async (): Promise<boolean> => {
		clearTimeout(timer.current);
		while (running.current !== undefined) await running.current;
		const { words: kept, rev, dirty, other } = now.current;
		if (other !== undefined) return false;
		if (!dirty || kept === undefined || latest.current === undefined) return !dirty;
		now.current.dirty = false;
		setSaving("saving");
		const { from, to, cc, bcc, ...rest } = kept;
		const job = host
			.root(
				(ctx) =>
					latest.current!.keep(
						{ id, rev, ...rest, from: from.address, to: [...to], cc: [...cc], bcc: [...bcc] },
						ctx,
					),
				BACKGROUND_CONTEXT,
			)
			.then(
				(said) => {
					if (said.kind === "gone") {
						stash(id, undefined);
						setGone(true);
						return false;
					}
					// Kept already, by a page of this same tab that was going away.
					const same =
						said.kind === "changed" && said.letter.state === "draft" && alike(kept, wordsOf(said.letter));
					if (said.kind === "changed" && !same) {
						now.current = { ...now.current, dirty: true, other: said.letter };
						setSaving("clash");
						return false;
					}
					now.current.rev = said.kind === "changed" ? said.letter.rev : said.rev;
					stash(id, now.current.dirty ? { words: now.current.words!, rev: now.current.rev } : undefined);
					setSaving(now.current.dirty ? "saving" : "saved");
					return true;
				},
				() => {
					now.current.dirty = true;
					setSaving("failed");
					timer.current = setTimeout(() => void save(), AGAIN_MS);
					return false;
				},
			);
		running.current = job;
		const done = await job;
		running.current = undefined;
		return done;
	}, [host, id]);
	const change = useCallback(
		(part: Partial<Words>) => {
			if (now.current.words === undefined) return;
			now.current.words = { ...now.current.words, ...part };
			now.current.dirty = true;
			stash(id, { words: now.current.words, rev: now.current.rev });
			setWords(now.current.words);
			if (now.current.other !== undefined) return;
			setSaving("saving");
			clearTimeout(timer.current);
			timer.current = setTimeout(() => void save(), WAIT_MS);
		},
		[id, save],
	);

	/** How it is there now; what this page is keeping meanwhile is no news. */
	const reload = useCallback(async (): Promise<Letter | undefined> => {
		const said = await host.root((ctx) => latest.current!.letter({ id }, ctx), BACKGROUND_CONTEXT);
		await running.current;
		if ("kind" in said) {
			stash(id, undefined);
			setGone(true);
			return undefined;
		}
		const { words: kept, rev, dirty, other } = now.current;
		if (kept === undefined) show(said);
		else {
			setLetter(said);
			if (said.rev > rev && other === undefined) {
				if (dirty && said.state === "draft" && alike(kept, wordsOf(said))) show(said);
				else if (dirty) {
					now.current.other = said;
					setSaving("clash");
				} else show(said);
			} else if (dirty && other === undefined && running.current === undefined) void save();
		}
		return said;
	}, [host, id, save, show]);
	const line = held.data.letters.find((each) => each.id === id);
	const seen = line === undefined ? "" : `${line.rev} ${line.files} ${line.state} ${line.trouble ?? ""}`;
	// biome-ignore lint/correctness/useExhaustiveDependencies: `seen`: it changed there, by this page or by another.
	useEffect(() => {
		reload().catch(() => undefined);
	}, [reload, seen]);
	// Left, hidden or closed: what was written goes to be kept at once.
	useEffect(() => {
		const leave = () => document.visibilityState === "hidden" && void save();
		document.addEventListener("visibilitychange", leave);
		window.addEventListener("pagehide", leave);
		return () => {
			document.removeEventListener("visibilitychange", leave);
			window.removeEventListener("pagehide", leave);
			void save();
		};
	}, [save]);
	return {
		...{ letter, words, saving, gone, turn, change, save, reload },
		/** As it is when it is asked, not when it was drawn. */
		now: () => now.current,
		/** All that was written is kept there now; `false`: it isn't, and why is in sight. */
		flush: async (): Promise<boolean> => {
			while (now.current.dirty) if (!(await save())) return false;
			return save();
		},
		/** Sent, or thrown away: nothing of it is left to keep. */
		over: () => {
			clearTimeout(timer.current);
			now.current.dirty = false;
			stash(id, undefined);
		},
		/** Which of the two stays, once it was written in elsewhere. */
		settle: (mine: boolean) => {
			const { other } = now.current;
			if (other === undefined) return;
			if (!mine) return show(other);
			now.current = { ...now.current, rev: other.rev, dirty: true, other: undefined };
			stash(id, { words: now.current.words!, rev: other.rev });
			void save();
		},
	};
}

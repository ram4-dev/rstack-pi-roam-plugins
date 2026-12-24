// The logbook's members about issues: the captain's one act on them (`track`), wherever an issue lives, and a person's
// (linking repositories, moving one local issue to GitHub).

import { type Ctx, type IdOf, invalid, type PiRoamPrincipal, type SessionId } from "@earendil-works/pi-roam/v1";
import { type Book, type Issue, type IssueStatus, type LogbookKind, TEXT_MAX } from "./contract.ts";
import type { GithubStatus, IssueAnswer, IssueReading, Tracker } from "./github-contract.ts";
import { refOf, sameRepo } from "./github-contract.ts";
import { messages } from "./messages.ts";
import type { Tracking } from "./tracker.ts";

type Root = Ctx<PiRoamPrincipal>;

type Logbook = {
	readonly thing: IdOf<typeof LogbookKind>;
	readonly book: {
		readonly value: { readonly value: Book };
		readonly update: (fn: (book: Book) => Book, ctx: Root) => Promise<null>;
	};
	readonly localIssue: (issue: Partial<Issue>, ctx: Root) => Promise<Issue>;
	/** Refuses anyone but the captain, and a `session` outside its crew. */
	readonly checkLead: (session: SessionId | null, ctx: Root) => Promise<void>;
	/** Refuses whoever may not use this device's sign-in to GitHub. */
	readonly checkLinker: (ctx: Root) => Promise<void>;
};

type Asked = {
	readonly id?: number | string;
	readonly repo?: string;
	readonly title?: string;
	readonly description?: string;
	readonly status?: GithubStatus;
	readonly session?: SessionId | null;
	readonly public?: boolean;
	readonly call: string;
};

export function trackerMembers(tracking: Tracking, { thing, book, localIssue, checkLead, checkLinker }: Logbook) {
	const { links } = tracking;
	const mine = () => links.value.value;

	const setText = (id: number, text: string, ctx: Root) =>
		links.update((all) => {
			all.texts = [...all.texts.filter((each) => each.id !== id), ...(text === "" ? [] : [{ id, text }])];
			return all;
		}, ctx);

	/** An issue of the logbook's own. */
	const trackLocal = async (id: number | undefined, asked: Asked, ctx: Root): Promise<IssueAnswer> => {
		const { title, description, status, session } = asked;
		if (status === "ready" || status === "failed")
			throw invalid("args", `captains: the status "${status}" is for issues of GitHub alone`);
		const issue = await localIssue(
			{
				...(id === undefined ? {} : { id }),
				...(title === undefined ? {} : { title }),
				...(status === undefined ? {} : { status: status satisfies IssueStatus }),
				...(session === undefined ? {} : { session }),
			},
			ctx,
		);
		if (description !== undefined) await setText(issue.id, description, ctx);
		const text = description ?? mine().texts.find((each) => each.id === issue.id)?.text;
		return { ...issue, ...(text === undefined || text === "" ? {} : { description: text }) };
	};

	/** The repository a new issue goes to: the only one, or the one named. */
	const repoFor = (named: string | undefined): string => {
		const { repos } = mine();
		const all = repos.join(", ");
		if (named === undefined) {
			if (repos.length === 1) return repos[0]!;
			throw invalid("args", `captains: name the \`repo\` of a new issue, one of: ${all}`);
		}
		const found = repos.find((each) => sameRepo(each, named));
		if (found === undefined)
			throw invalid("args", `captains: ${named} is not linked to this captain. Linked: ${all || "none"}`);
		return found;
	};

	const trackGithub = async (ref: string | undefined, asked: Asked, ctx: Root): Promise<IssueAnswer> => {
		const { title, description, status, session, call } = asked;
		let at: ReturnType<Tracking["locate"]>;
		let written: IssueReading["detail"] = null;
		const notes: string[] = [];
		if (ref === undefined) {
			if (title === undefined) throw invalid("args", "captains: a new issue needs a title");
			const repo = repoFor(asked.repo);
			const body = description ?? "";
			const made = await tracking.create({ key: call, repo, title, body, mayBePublic: asked.public === true }, ctx);
			at = { repo, number: made.number, ref: refOf(repo, made.number) };
			written = made.written ?? null;
			if (made.note !== undefined) notes.push(made.note);
			if (session !== undefined) await tracking.setSession(at.ref, session, ctx);
			if (status !== undefined && status !== "todo") {
				try {
					notes.push((await tracking.change(at, { status }, ctx)) ?? "");
				} catch (error) {
					// The issue is there: a failure here must not read as if it weren't.
					notes.push(
						`${at.ref} was created, but its status was not set. ${error instanceof Error ? error.message : ""}`,
					);
				}
			}
		} else {
			at = tracking.locate(ref);
			if (session !== undefined) await tracking.setSession(at.ref, session, ctx);
			if (title !== undefined || description !== undefined || status !== undefined)
				notes.push((await tracking.change(at, { title, body: description, status }, ctx)) ?? "");
		}
		const reading = await tracking.readBack(at, written ?? undefined, ctx);
		const answer = tracking.answer(at.ref, reading, notes.filter(Boolean).join(" "));
		return session === undefined ? answer : { ...answer, session };
	};

	return {
		tracker: tracking.tracker,
		refresh: async ({ force }: { readonly force?: boolean }, ctx: Root): Promise<Tracker> => {
			await tracking.refresh(force === true, ctx);
			return tracking.now(ctx);
		},
		history: ({ force }: { readonly force?: boolean }) => tracking.history(force === true),
		showIssue: ({ ref, force }: { readonly ref: string; readonly force?: boolean }, ctx: Root) =>
			tracking.show(ref, force === true, ctx),
		track: async (asked: Asked, ctx: Root): Promise<IssueAnswer> => {
			await checkLead(asked.session ?? null, ctx);
			const { id } = asked;
			if (typeof id === "string") return trackGithub(id, asked, ctx);
			const moved = mine().moved.find((each) => each.id === id);
			if (moved !== undefined) return trackGithub(moved.ref, asked, ctx);
			if (id !== undefined || (mine().repos.length === 0 && asked.repo === undefined))
				return trackLocal(id, asked, ctx);
			return trackGithub(undefined, asked, ctx);
		},
		assign: async ({ ref, session }: { readonly ref: string; readonly session: SessionId | null }, ctx: Root) => {
			await checkLead(session, ctx);
			await tracking.setSession(tracking.locate(ref).ref, session, ctx);
			return null;
		},
		linkRepo: async ({ repo }: { readonly repo: string }, ctx: Root) => {
			await checkLinker(ctx);
			await tracking.link(repo, ctx);
			await tracking.refresh(true, ctx);
			return null;
		},
		unlinkRepo: async ({ repo }: { readonly repo: string }, ctx: Root) => {
			await tracking.unlink(repo, ctx);
			return null;
		},
		publish: async (
			asked: {
				readonly id: number;
				readonly repo: string;
				readonly title: string;
				readonly description: string;
				readonly public?: boolean;
			},
			ctx: Root,
		) => {
			const { id, title, description } = asked;
			await checkLinker(ctx);
			const already = mine().moved.find((each) => each.id === id);
			if (already !== undefined) return { ref: already.ref };
			const issue = book.value.value.issues.find((each) => each.id === id);
			if (issue === undefined)
				throw invalid("args", `captains: no issue ${id}`, { message: messages.message("issueGone") });
			const repo = repoFor(asked.repo);
			const body = description.slice(0, TEXT_MAX);
			const made = await tracking.create(
				{ key: `local:${thing}:${id}`, repo, title, body, mayBePublic: asked.public === true },
				ctx,
			);
			const ref = refOf(repo, made.number);
			// GitHub has it: the local one gives its place to it, keeping its session.
			await links.update((all) => {
				all.moved = [...all.moved.filter((each) => each.id !== id), { id, ref }];
				all.texts = all.texts.filter((each) => each.id !== id);
				if (issue.session !== null)
					all.work = [...all.work.filter((each) => each.ref !== ref), { ref, session: issue.session }];
				return all;
			}, ctx);
			await book.update((all) => {
				all.issues = all.issues.filter((each) => each.id !== id);
				return all;
			}, ctx);
			await tracking.readBack({ repo, number: made.number }, made.written, ctx);
			return { ref };
		},
	};
}

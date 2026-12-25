// A captain's issues on the server: linked repositories, the copy of what GitHub said last, and every write to GitHub.
// Pi keeps only its own part (which session works on which issue, descriptions of local issues, the creations under
// way); titles, states and comments are GitHub's, copied with the time they were read. A write that fails says so.

import {
	arr,
	type Ctx,
	epochNow,
	type IdOf,
	int,
	invalid,
	nul,
	obj,
	type PiRoamPrincipal,
	type Self,
	SessionId,
	str,
	union,
	uuidv7,
} from "@earendil-works/pi-roam/v1";
import { LogbookKind } from "./contract.ts";
import {
	addLabel,
	changeIssue,
	createIssue,
	findMarked,
	GithubFailed,
	hasLabel,
	markLine,
	readIssue,
	readIssues,
	readRepo,
	readTrails,
	removeLabel,
} from "./github-cli.ts";
import {
	GithubDetail,
	type GithubProblem,
	type GithubStatus,
	type IssueAnswer,
	type IssueReading,
	NOTICE,
	parseRef,
	READY_LABEL,
	RepoCopy,
	refOf,
	STATUS_LABELS,
	sameRepo,
	statusOf,
	type Tracker,
} from "./github-contract.ts";
import type { RepoHistory } from "./map-contract.ts";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";

type Root = Ctx<PiRoamPrincipal>;

const Creation = obj({
	/** The call that asked for it: the same one asked again gets the same issue. */
	key: str(),
	repo: str(),
	title: str(),
	/** Written into the description, so an issue whose answer was lost is found again. */
	mark: str(),
	/** `null`: not known to be made. */
	number: union([int(), nul()]),
	at: int(),
});

/** Pi's own part. */
export const Links = captainsPlugin.thingValue(LogbookKind, "github", {
	version: 1,
	schema: obj({
		repos: arr(str()),
		work: arr(obj({ ref: str(), session: SessionId })),
		texts: arr(obj({ id: int(), text: str() })),
		moved: arr(obj({ id: int(), ref: str() })),
		creations: arr(Creation),
	}),
	empty: { repos: [], work: [], texts: [], moved: [], creations: [] },
});

/** The copy of GitHub: safe to lose. */
export const Copies = captainsPlugin.thingValue(LogbookKind, "github-copy", {
	version: 1,
	schema: obj({ repos: arr(RepoCopy), details: arr(GithubDetail) }),
	empty: { repos: [], details: [] },
});

/** A list or an issue read this short ago is not read again. */
const FRESH_MS = 15_000;
/** An issue with the same title in the same repository, made by this captain this short ago, is the same one. */
const SAME_MS = 60 * 60_000;
const KEPT_DETAILS = 12;
const KEPT_CREATIONS = 100;

const UNSURE =
	"It is not known whether the issue was created. Ask again with the same title: it is looked for first, so it is never made twice.";

export type NewIssue = {
	readonly key: string;
	readonly repo: string;
	readonly title: string;
	readonly body: string;
	/** Whoever asks knows the repository is public. */
	readonly mayBePublic: boolean;
};

/** The ways of each repository's issues as read last, and a reading under way: of the server's life, for all captains. */
const ways = new Map<string, { known: RepoHistory; reading: Promise<RepoHistory> | undefined }>();

/** Reads `repo`'s ways, once for all who ask at a time; one that fails keeps the last known, with why. */
function waysOf(repo: string, force: boolean): Promise<RepoHistory> {
	const key = repo.toLowerCase();
	const never = { repo, trails: [], more: false, at: null, problem: null };
	const entry = ways.get(key) ?? { known: never, reading: undefined };
	ways.set(key, entry);
	if (entry.reading !== undefined) return entry.reading;
	const { at } = entry.known;
	if (!force && at !== null && entry.known.problem === null && epochNow() - at < FRESH_MS)
		return Promise.resolve(entry.known);
	entry.reading = readTrails(repo)
		.then(
			(read): RepoHistory => ({ repo, ...read, at: epochNow(), problem: null }),
			(error): RepoHistory => ({ ...entry.known, problem: problemOf(error) }),
		)
		.then((next) => {
			entry.known = next;
			return next;
		})
		.finally(() => {
			entry.reading = undefined;
		});
	return entry.reading;
}

/** The writes of each captain, one after another: two of the same issue never cross. */
const queues = new Map<string, Promise<unknown>>();

function inTurn<T>(thing: string, work: () => Promise<T>): Promise<T> {
	const turn = (queues.get(thing) ?? Promise.resolve()).then(work, work);
	queues.set(thing, turn);
	const done = () => {
		if (queues.get(thing) === turn) queues.delete(thing);
	};
	turn.then(done, done);
	return turn;
}

export function trackerOf(self: Self<PiRoamPrincipal>, thing: IdOf<typeof LogbookKind>) {
	const links = Links.at(self, thing);
	const copies = Copies.at(self, thing);

	const linked = (repo: string) => links.value.value.repos.find((each) => sameRepo(each, repo));
	/** Repository and number of `ref`, when its repository is linked. */
	const locate = (ref: string) => {
		const at = parseRef(ref);
		const repo = at === undefined ? undefined : linked(at.repo);
		if (at === undefined || repo === undefined)
			throw invalid("args", `collies: ${ref} is in no repository linked to this collie`, {
				message: messages.message("notLinked", ref),
			});
		return { repo, number: at.number, ref: refOf(repo, at.number) };
	};
	const nothing = (repo: string): RepoCopy => ({
		repo,
		visibility: "unknown",
		issues: [],
		open: 0,
		at: null,
		problem: null,
	});
	const copyOf = (repo: string): RepoCopy =>
		copies.value.value.repos.find((each) => sameRepo(each.repo, repo)) ?? nothing(repo);
	const sessionOn = (ref: string) => links.value.value.work.find((each) => each.ref === ref)?.session ?? null;
	const known = ({ repo, number }: { readonly repo: string; readonly number: number }) =>
		copies.value.value.details.find((each) => each.issue.number === number && sameRepo(each.repo, repo));

	const keepRepo = (repo: string, read: Partial<RepoCopy>, ctx: Root) =>
		copies.update((all) => {
			const at = all.repos.findIndex((each) => sameRepo(each.repo, repo));
			if (at === -1) all.repos.push({ ...nothing(repo), ...read });
			else all.repos[at] = { ...all.repos[at]!, ...read };
			return all;
		}, ctx);

	/** Keeps an issue just read, also as its row in the list. */
	const keepDetail = (detail: GithubDetail, ctx: Root) =>
		copies.update((all) => {
			const { repo, issue } = detail;
			const other = (each: GithubDetail) => each.issue.number !== issue.number || !sameRepo(each.repo, repo);
			all.details = [...all.details.filter(other), detail].slice(-KEPT_DETAILS);
			const list = all.repos.find((each) => sameRepo(each.repo, repo));
			if (list !== undefined) {
				const before = list.issues.find((each) => each.number === issue.number);
				list.open += Number(issue.open) - Number(before?.open ?? false);
				list.issues = [issue, ...list.issues.filter((each) => each.number !== issue.number)];
				list.visibility = detail.visibility;
			}
			return all;
		}, ctx);

	/** The issue as GitHub has it now; the last known with why, when it can't be read. */
	const read = async (at: { readonly repo: string; readonly number: number }, ctx: Root): Promise<IssueReading> => {
		try {
			const detail = await readIssue(at.repo, at.number);
			await keepDetail(detail, ctx);
			return { detail, problem: null };
		} catch (error) {
			return { detail: known(at) ?? null, problem: problemOf(error) };
		}
	};

	/** What a write left, read again; `written`: its own answer, for when that fails. */
	const readBack = async (
		at: { readonly repo: string; readonly number: number },
		written: GithubDetail | undefined,
		ctx: Root,
	): Promise<IssueReading> => {
		const reading = await read(at, ctx);
		if (reading.problem === null || written === undefined) return reading;
		await keepDetail(written, ctx);
		return { detail: written, problem: reading.problem };
	};

	const answer = (ref: string, { detail, problem }: IssueReading, note?: string): IssueAnswer => {
		if (detail === null)
			throw refusal(problem!, "There is no earlier copy of it to show. A `session` you gave was kept.");
		const { issue } = detail;
		return {
			id: ref,
			title: issue.title,
			status: statusOf(issue.open, issue.labels),
			session: sessionOn(ref),
			description: detail.body,
			...(note === undefined || note === "" ? {} : { note }),
			github: {
				notice: NOTICE,
				url: issue.url,
				visibility: detail.visibility,
				labels: [...issue.labels],
				author: issue.author,
				comments: [...detail.comments],
				commentCount: detail.commentCount,
				blockedBy: [...detail.blockedBy],
				pulls: [...detail.pulls],
				asOf: new Date(detail.at).toISOString(),
				...(problem === null ? {} : { problem: `Not read now, this is the last known. ${problem.detail}` }),
			},
		};
	};

	const setSession = (ref: string, session: SessionId | null, ctx: Root) =>
		links.update((all) => {
			all.work = all.work.filter((each) => each.ref !== ref);
			if (session !== null) all.work.push({ ref, session });
			return all;
		}, ctx);

	const creations = async (ctx: Root) => (await stored(links, ctx)).creations;
	const keepCreation = (made: Awaited<ReturnType<typeof creations>>[number], ctx: Root) =>
		links.update((all) => {
			all.creations = [...all.creations.filter((each) => each.mark !== made.mark), made].slice(-KEPT_CREATIONS);
			return all;
		}, ctx);
	const dropCreation = (mark: string, ctx: Root) =>
		links.update((all) => {
			all.creations = all.creations.filter((each) => each.mark !== mark);
			return all;
		}, ctx);

	/** Creates an issue once: asked again, also after a lost answer or a restart, it finds the one it made. */
	const create = (asked: NewIssue, ctx: Root) =>
		inTurn(thing, async (): Promise<{ number: number; written?: GithubDetail; note?: string }> => {
			const { key, repo, title, body, mayBePublic } = asked;
			const all = await creations(ctx);
			const same = (each: (typeof all)[number]) => sameRepo(each.repo, repo) && each.title === title;
			const made = all.find(
				(each) => each.number !== null && (each.key === key || (same(each) && epochNow() - each.at < SAME_MS)),
			);
			if (made?.number != null)
				return {
					number: made.number,
					note:
						made.key === key
							? "It was already created by this same request: nothing new was made."
							: "You created an issue with this title here within the last hour: this is it, nothing new was made. For another one, use another title.",
				};
			// Asked for before and its answer lost: it may be there.
			const before = all.find((each) => each.number === null && (each.key === key || same(each)));
			let visibility: RepoCopy["visibility"];
			try {
				({ visibility } = await readRepo(repo));
			} catch (error) {
				throw refusal(problemOf(error), before === undefined ? "Nothing was created." : UNSURE);
			}
			await keepRepo(repo, { visibility }, ctx);
			if (visibility !== "private" && visibility !== "internal" && !mayBePublic)
				throw invalid(
					"args",
					`collies: ${repo} is ${visibility === "public" ? "PUBLIC: anyone can read what you put there" : "maybe public"}. ` +
						"Nothing was created. Make sure the title and the description hold nothing private, then ask again with `public: true`.",
					{ message: messages.message("publicRefused", repo) },
				);
			const creation = before ?? { key, repo, title, mark: uuidv7(), number: null, at: epochNow() };
			let looked = before === undefined;
			try {
				let written = before === undefined ? undefined : await findMarked(repo, visibility, before.mark, before.at);
				const found = written !== undefined;
				looked = true;
				if (written === undefined) {
					await keepCreation({ ...creation, title }, ctx);
					written = await createIssue(repo, visibility, {
						title,
						body: `${body}\n\n${markLine(creation.mark)}`.trim(),
					});
				}
				await keepCreation({ ...creation, title, number: written.issue.number }, ctx);
				return {
					number: written.issue.number,
					written,
					...(found
						? {
								note: "An earlier try had created it although its answer was lost: this is that one, as it was sent then.",
							}
						: {}),
				};
			} catch (error) {
				if (!(error instanceof GithubFailed)) throw error;
				const refused = looked && !error.unsure;
				if (refused) await dropCreation(creation.mark, ctx);
				throw refusal(error.problem, refused ? "Nothing was created." : UNSURE);
			}
		});

	/**
	 * Changes an issue. Its state is rstack's labels, only those the repository has: a label is never made, and
	 * `agent:ready` is put on for the status `ready` alone.
	 */
	const change = (
		at: { readonly repo: string; readonly number: number },
		{
			title,
			body,
			status,
		}: { title?: string | undefined; body?: string | undefined; status?: GithubStatus | undefined },
		ctx: Root,
	) =>
		inTurn(thing, async (): Promise<string | undefined> => {
			const saved: string[] = [];
			try {
				let labels: readonly string[] = [];
				let state: "open" | "closed" | undefined;
				let label: string | undefined;
				let note: string | undefined;
				if (status !== undefined) {
					const { issue } = await readIssue(at.repo, at.number);
					label = status === "todo" || status === "done" ? undefined : STATUS_LABELS[status];
					if (label !== undefined && !issue.labels.includes(label) && !(await hasLabel(at.repo, label))) {
						note = `The state was NOT changed: ${at.repo} has no label ${label}, and labels are never created for you.`;
					} else {
						state = status === "done" ? (issue.open ? "closed" : undefined) : issue.open ? undefined : "open";
						// Waiting for the owner's other platform is not this captain's to take back with "todo".
						const stays = (each: string) => each === label || (status === "todo" && each === READY_LABEL);
						labels = Object.values(STATUS_LABELS).filter((each) => issue.labels.includes(each) && !stays(each));
						if (label !== undefined && issue.labels.includes(label)) label = undefined;
					}
					if (note !== undefined) label = undefined;
				}
				await changeIssue(at.repo, at.number, {
					...(title === undefined ? {} : { title }),
					...(body === undefined ? {} : { body }),
					...(state === undefined ? {} : { state }),
				});
				if (title !== undefined) saved.push("title");
				if (body !== undefined) saved.push("description");
				if (state !== undefined) saved.push(state);
				for (const old of labels) {
					await removeLabel(at.repo, at.number, old);
					saved.push(`without ${old}`);
				}
				if (label !== undefined) await addLabel(at.repo, at.number, label);
				return note;
			} catch (error) {
				await read(at, ctx);
				throw refusal(
					problemOf(error),
					saved.length === 0
						? error instanceof GithubFailed && error.unsure
							? "The change is NOT confirmed: read the issue before trying again."
							: "Nothing was saved."
						: `Only this was saved: ${saved.join(", ")}. The rest was NOT.`,
				);
			}
		});

	type Mine = typeof links.value.value;
	type Copy = typeof copies.value.value;
	const trackerFrom = (mine: Mine, copy: Copy): Tracker => ({
		repos: mine.repos.map((repo) => copy.repos.find((each) => sameRepo(each.repo, repo)) ?? nothing(repo)),
		work: mine.work,
		texts: mine.texts,
		moved: mine.moved,
	});

	/** Takes `session` off `ref` and puts `before` back, unless another took it since. */
	const giveBack = async (ref: string, session: SessionId, before: SessionId | null, ctx: Root) => {
		await links.update((all) => {
			all.work = all.work.flatMap((each) => {
				if (each.ref !== ref || each.session !== session) return [each];
				return before === null ? [] : [{ ref, session: before }];
			});
			return all;
		}, ctx);
	};

	return {
		links,
		/** Whether issue `ref` is open, as last read; `undefined`: it wasn't. */
		isOpen: (ref: string): boolean | undefined => {
			const at = parseRef(ref);
			if (at === undefined) return undefined;
			const listed = copyOf(at.repo).issues.find(({ number }) => number === at.number);
			return (listed ?? known(at)?.issue)?.open;
		},
		/** The issue of GitHub a local one became. */
		movedTo: (id: number) => links.value.value.moved.find((each) => each.id === id)?.ref,
		giveBack,
		/** Puts a session on issue `ref` of a linked repository, in the logbook alone; and gives it back as it was. */
		workOn: (asked: string) => {
			const { ref } = locate(asked);
			let before: SessionId | null = null;
			return {
				take: (session: SessionId, ctx: Root) =>
					links.update((all) => {
						before = all.work.find((each) => each.ref === ref)?.session ?? null;
						all.work = [...all.work.filter((each) => each.ref !== ref), { ref, session }];
						return all;
					}, ctx),
				giveBack: (session: SessionId, ctx: Root) => giveBack(ref, session, before, ctx),
			};
		},
		tracker: () => self.derive([links.value, copies.value], ([mine, copy]) => trackerFrom(mine, copy)),
		/** The same as it is stored now, whatever has not reached this object yet. */
		now: async (ctx: Root) => trackerFrom(await stored(links, ctx), await stored(copies, ctx)),
		locate,
		answer,
		setSession,
		create,
		change,
		read,
		readBack,
		known,
		/** Reads every linked repository's issues; one that fails keeps its last copy, with why. */
		refresh: async (force: boolean, ctx: Root) => {
			await Promise.all(
				links.value.value.repos.map(async (repo) => {
					const { at } = copyOf(repo);
					if (!force && at !== null && epochNow() - at < FRESH_MS) return;
					try {
						await keepRepo(repo, await readIssues(repo), ctx);
					} catch (error) {
						await keepRepo(repo, { problem: problemOf(error) }, ctx);
					}
				}),
			);
		},
		/** The way every issue of the linked repositories came. */
		history: (force: boolean): Promise<RepoHistory[]> =>
			Promise.all(links.value.value.repos.map((repo) => waysOf(repo, force))),
		/** An issue for a page: what was read a moment ago, else read now. */
		show: async (ref: string, force: boolean, ctx: Root): Promise<IssueReading> => {
			const at = locate(ref);
			const detail = known(at);
			if (!force && detail !== undefined && epochNow() - detail.at < FRESH_MS) return { detail, problem: null };
			return read(at, ctx);
		},
		link: async (repo: string, ctx: Root) => {
			let found: Awaited<ReturnType<typeof readRepo>>;
			try {
				found = await readRepo(repo);
			} catch (error) {
				throw refusal(problemOf(error), "The repository was not linked.");
			}
			await links.update((all) => {
				if (!all.repos.some((each) => sameRepo(each, found.repo))) all.repos.push(found.repo);
				return all;
			}, ctx);
			await keepRepo(found.repo, { ...found, problem: null }, ctx);
			return found;
		},
		unlink: async (repo: string, ctx: Root) => {
			await links.update((all) => {
				all.repos = all.repos.filter((each) => !sameRepo(each, repo));
				return all;
			}, ctx);
			await copies.update((all) => {
				all.repos = all.repos.filter((each) => !sameRepo(each.repo, repo));
				all.details = all.details.filter((each) => !sameRepo(each.repo, repo));
				return all;
			}, ctx);
		},
	};
}

/** A value as its owner has it now: this object's own copy of it may be a moment behind. */
async function stored<T>(
	value: { readonly update: (fn: (now: T) => T, ctx: Root) => Promise<null> },
	ctx: Root,
): Promise<T> {
	let now = "";
	await value.update((all) => {
		now = JSON.stringify(all);
		return all;
	}, ctx);
	return JSON.parse(now) as T;
}

export type Tracking = ReturnType<typeof trackerOf>;

function problemOf(error: unknown): GithubProblem {
	if (error instanceof GithubFailed) return error.problem;
	throw error;
}

/** A write GitHub did not take, in words for the agent and for a person. */
function refusal({ kind, detail }: GithubProblem, consequence: string) {
	return invalid("args", `collies: ${detail}. ${consequence}`, { message: messages.message("githubFailed", kind) });
}

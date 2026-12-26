import {
	BACKGROUND_CONTEXT,
	type Ctx,
	contribute,
	defineFacet,
	epochNow,
	forbidden,
	type PiRoamPrincipal,
} from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveReviewTools } from "./agent-review.ts";
import { askForChanges, reviewWords } from "./ask.ts";
import { CrewListeners } from "./captains.contract.ts";
import {
	PrNeeds,
	PrRemote,
	PrReview,
	PrReviewText,
	PrSessions,
	type Recent,
	type Snapshot,
	type Who,
} from "./contract.ts";
import { github, requestGithub } from "./github.ts";
import { merging } from "./merge.ts";
import { keyOf } from "./needs.ts";
import { githubPrsPlugin } from "./plugin.ts";
import { prsIn } from "./pr-route.ts";
import { prKey, reviews } from "./reviews.ts";
import { safely } from "./safely.ts";
import { ConflictStore, FlockStore, ReviewStore, serveStore } from "./store.ts";
import { watching } from "./watch.ts";

/** How many pull requests' last snapshots are kept in memory. */
const LAST = 20;

export default defineFacet((host) => {
	const api = github();
	const review = reviews(requestGithub);
	const merges = merging(requestGithub);
	// Only the owner reads them, as `PrRemote` admits nobody else.
	const last = new Map<string, Snapshot>();
	let lastRecent: Recent | null = null;
	serveStore(host);
	serveSelections(host, [PrSessions]);
	serveReviewTools(host, { load: api.load, review });
	host.serve(
		PrRemote,
		() => ({
			readiness: (ref, ctx) => safely(() => merges.readiness(ref, ctx.abortSignal)),
			// Not the call's signal, here and in the merge: a page closed now must not lose what GitHub answers.
			markReady: (ref) => safely(() => merges.markReady(ref)),
			merge: (args) => safely(() => merges.merge(args)),
			recent: (_args, ctx) =>
				safely(async () => {
					lastRecent = await api.recent(ctx.abortSignal);
					return lastRecent;
				}),
			load: (ref, ctx) =>
				safely(async () => {
					const snapshot = await api.load(ref, ctx.abortSignal);
					last.delete(prKey(ref));
					last.set(prKey(ref), snapshot);
					for (const old of [...last.keys()].slice(0, -LAST)) last.delete(old);
					return snapshot;
				}),
			lastRecent: async () => lastRecent,
			lastLoad: async (ref) => last.get(prKey(ref)) ?? null,
			publish: (args, ctx) => safely(() => api.publish(args, ctx.abortSignal)),
		}),
		{ admit: admitOwner, untraced: true },
	);
	// Which pull requests the agents of a collie opened: those the reports of its flock name, as it hears them.
	contribute(host, githubPrsPlugin.id("flocks"), (self) => {
		self.contribute(CrewListeners, {
			ended: async ({ text }, root) => {
				const prs = [...new Set(prsIn(text).map(({ ref }) => keyOf(ref)))];
				if (prs.length > 0) await (await root.get(FlockStore, {})).heard({ prs, at: epochNow() }, root);
				return undefined;
			},
		});
	});
	/** One for every page that asks. */
	const needs = watching({
		request: requestGithub,
		flock: async (root) => new Set(await (await root.get(FlockStore, {})).all({}, root)),
		conflicts: async (seen, root) => {
			const asked = { ...seen, yes: [...seen.yes], unknown: [...seen.unknown] };
			const rows = await (await root.get(ConflictStore, {})).keep(asked, root);
			return new Map(rows.map(({ pr, since }) => [pr, since]));
		},
	});
	host.serve(
		PrNeeds,
		(_params, _principal, _admitted, self) => {
			const runtime = self.registry(ServerRuntime);
			return { now: () => needs((run) => runtime.value.host.root(run, BACKGROUND_CONTEXT)) };
		},
		{ admit: admitOwner, untraced: true },
	);
	host.serve(
		PrReview,
		(ref, principal, _admitted, self) => {
			if (principal.kind !== "person") throw forbidden("github-prs: only the owner holds a review");
			const who: Who = { kind: "person", person: principal.person, name: principal.name };
			const store = self.get(ReviewStore, {});
			const runtime = self.registry(ServerRuntime);
			const of = { pr: prKey(ref) };
			const at = (ctx: Ctx<PiRoamPrincipal>) => ({ store, ref, ctx });
			const nothing = async (run: Promise<void>) => {
				await run;
				return null;
			};
			return {
				drafts: self.list("drafts", [[store.drafts.ofPr, of]]).value,
				submissions: self.list("submissions", [[store.submissions.ofPr, of]]).value,
				add: (args, ctx) => safely(() => review.add(at(ctx), who, args)),
				edit: (args, ctx) => safely(() => nothing(review.edit(at(ctx), who, args))),
				remove: ({ draft }, ctx) => safely(() => nothing(review.remove(at(ctx), who, draft))),
				moveUp: ({ sha }, ctx) => safely(() => review.moveUp(at(ctx), who, sha)),
				submit: (args) =>
					safely(() =>
						runtime.value.host.root(
							async (root) =>
								review.submit({ store: await root.get(ReviewStore, {}), ref, ctx: root }, who, args),
							BACKGROUND_CONTEXT,
						),
					),
				check: ({ submission }, ctx) => safely(() => review.check(at(ctx), submission)),
				ask: ({ submission, session, requestId }, ctx) =>
					safely(async () => {
						const sent = await review.sentReview(at(ctx), submission);
						await askForChanges(runtime.value.host, { ref, review: sent, session, requestId }, ctx);
						return null;
					}),
			};
		},
		{ admit: admitOwner, untraced: true },
	);
	host.serve(
		PrReviewText,
		(ref, _principal, _admitted, self) => {
			const store = self.get(ReviewStore, {});
			return {
				of: ({ submission }, ctx) =>
					safely(async () => {
						const sent = await review.sentReview({ store, ref, ctx }, submission);
						return { text: reviewWords(ref, sent).slice(0, 50_000), url: sent.submission.url };
					}),
			};
		},
		{ admit: admitOwner, untraced: true },
	);
});

import { BACKGROUND_CONTEXT, type Ctx, defineFacet, forbidden, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { admitOwner, ServerRuntime, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { serveReviewTools } from "./agent-review.ts";
import { askForChanges } from "./ask.ts";
import { PrRemote, PrReview, PrSessions, type Who } from "./contract.ts";
import { github, requestGithub } from "./github.ts";
import { merging } from "./merge.ts";
import { prKey, reviews } from "./reviews.ts";
import { safely } from "./safely.ts";
import { ReviewStore, serveStore } from "./store.ts";

export default defineFacet((host) => {
	const api = github();
	const review = reviews(requestGithub);
	const merges = merging(requestGithub);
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
			recent: (_args, ctx) => safely(() => api.recent(ctx.abortSignal)),
			load: (ref, ctx) => safely(() => api.load(ref, ctx.abortSignal)),
			publish: (args, ctx) => safely(() => api.publish(args, ctx.abortSignal)),
		}),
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
});

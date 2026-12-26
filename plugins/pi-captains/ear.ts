// On a session's worker: what became of the messages the server sent it, as Pi keeps them. It starts nothing.

import {
	allow,
	constant,
	deny,
	epochOf,
	type FacetHost,
	type PiRoamPrincipal,
	until,
} from "@earendil-works/pi-roam/v1";
import { conversationId } from "@earendil-works/pi-roam/v1/harness";
import { SessionHarness, SessionSettings } from "@earendil-works/pi-roam/v1/worker/harness";
import { CollieEar } from "./owed-contract.ts";

const SERVER = allow({});
const NOT_SERVER = deny("collies: for the server only");

export function serveEar(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		CollieEar,
		(_params, _principal, _admitted, self) => {
			const harness = self.registry(SessionHarness);
			const settings = self.registry(SessionSettings);
			return {
				fates: async ({ ids }, ctx) => {
					const open = (await until(harness, (value) => value !== undefined, ctx))!;
					const known = (await until(settings, (value) => value != null, ctx))!;
					if (!known.known) return [];
					const main = await open.durable.conversation(conversationId(known.main), ctx);
					if (main === undefined) return [];
					return main.commit(async (tx) => {
						const all = [];
						for (const id of ids) {
							const sent = await tx.submissionByRequest(main.id, id);
							if (sent === undefined) all.push({ id, fate: "none" as const, at: null });
							else if (sent.status === "queued") all.push({ id, fate: "queued" as const, at: null });
							// Withdrawn by a Stop before the agent had it.
							else if (sent.entry === undefined) all.push({ id, fate: "dropped" as const, at: null });
							else {
								const said = (await tx.entry(sent.entry))?.model?.[0];
								all.push({
									id,
									fate: "placed" as const,
									at: said === undefined ? null : epochOf(said.timestamp),
								});
							}
						}
						return all;
					}, ctx);
				},
			};
		},
		{ admit: (_params, principal) => constant(principal.kind === "server" ? SERVER : NOT_SERVER) },
	);
}

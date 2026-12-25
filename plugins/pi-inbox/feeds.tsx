// The services there are now, and what each answers: each on its own.

import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useMessages, useRegistry, useThings } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useMemo, useState } from "react";
import { AGENTS_SOURCE } from "./agents.tsx";
import { requestsBroke } from "./broken.ts";
import { Guard } from "./guard.tsx";
import { messages } from "./messages.ts";
import { AGENTS, type Known, MAIL, WHATSAPP } from "./services.ts";
import type { Source, SourceAnswer, SourceAsk } from "./source.web.ts";

/** `desk`: its own section, if the person has it. */
export type Service = { readonly source: Source; readonly id: string; readonly title: string; readonly desk?: ThingId };
/** A plugin that is on and gives nothing to this list: it stays in its own entry. */
export type Apart = { readonly id: string; readonly title: string; readonly desk: ThingId };

function useKnown(workspace: WorkspaceId, { id, name, desk, Registry }: Known) {
	const { t } = useMessages(messages);
	const source = useRegistry(Registry);
	const hold = useThings(workspace, { kind: { kind: "thing", name: desk } as never });
	const thing = hold.kind === "ready" ? hold.rows.at(-1)?.thing : undefined;
	const title = t(name);
	return useMemo(() => ({ id, title, source, desk: thing }), [id, title, source, thing]);
}
export function useServices(workspace: WorkspaceId): {
	readonly services: readonly Service[];
	readonly apart: readonly Apart[];
} {
	const { t } = useMessages(messages);
	const mail = useKnown(workspace, MAIL);
	const whatsapp = useKnown(workspace, WHATSAPP);
	const agents = t("agents");
	return useMemo(() => {
		const known = [mail, whatsapp];
		return {
			services: [
				...known.flatMap(({ source, desk, ...each }) =>
					source === undefined ? [] : [{ ...each, source, ...(desk === undefined ? {} : { desk }) }],
				),
				{ id: AGENTS, source: AGENTS_SOURCE, title: agents },
			],
			apart: known.flatMap(({ source, desk, ...each }) =>
				source !== undefined || desk === undefined ? [] : [{ ...each, desk }],
			),
		};
	}, [mail, whatsapp, agents]);
}

export type Answers = Readonly<Record<string, SourceAnswer>>;
/** What they answer to `ask`, and what must be drawn, anywhere, for them to. */
export function useAnswers(
	workspace: WorkspaceId,
	services: readonly Service[],
	ask: (
		id: string,
		state: SourceAnswer["state"] | undefined,
	) => { readonly ask: SourceAsk; readonly instead?: boolean },
) {
	const [answers, setAnswers] = useState<Answers>({});
	const heard = useCallback(
		(id: string, answer: SourceAnswer) => setAnswers((before) => ({ ...before, [id]: answer })),
		[],
	);
	const fail = (id: string) => {
		if (id === AGENTS) requestsBroke();
		heard(id, { ...FAILED });
	};
	const feeds = services.map(({ id, source: { Feed } }) => (
		<Guard instead={null} key={id} onFail={() => fail(id)}>
			<Feed {...ask(id, answers[id]?.state)} onAnswer={(answer) => heard(id, answer)} workspace={workspace} />
		</Guard>
	));
	// Of those that are still here.
	const here = useMemo(
		() => Object.fromEntries(services.flatMap(({ id }) => (answers[id] === undefined ? [] : [[id, answers[id]]]))),
		[services, answers],
	) as Answers;
	return { answers: here, feeds };
}
const FAILED: SourceAnswer = {
	...{ state: "late", rows: [], more: false, waits: 0, account: { name: "", address: "" } },
	act: async () => async () => undefined,
};
/** One number: conversations that wait, each once, however many messages it has. */
export const waiting = (answers: Answers): number => Object.values(answers).reduce((sum, { waits }) => sum + waits, 0);

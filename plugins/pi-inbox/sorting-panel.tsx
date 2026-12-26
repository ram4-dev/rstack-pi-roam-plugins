// Turning sorting on and off. Before it is on, what goes out and to whom, in one sentence; while it is on, a line that
// says so and turns it off with one press.

import { Button, Switch } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useEffect, useMemo, useState } from "react";
import styles from "./inbox.module.css";
import { messages } from "./messages.ts";
import type { Sorts } from "./use-sorting.ts";

type Offers = readonly { provider: string; name: string; type: string; models: string[] }[];
const choiceOf = (provider: string, model: string) => ({ provider, model, thinking: "off" }) as unknown as ModelChoice;
/** A small one of DeepSeek's, whoever has it: it is what this was tried with. Of any other, the person says. */
function firstOf(offers: Offers): ModelChoice | null {
	for (const { provider, models } of offers) {
		const model = models.find((each) => /deepseek.*flash/i.test(each));
		if (model !== undefined) return choiceOf(provider, model);
	}
	return null;
}

export function SortingPanel({ sorting, workspace }: { readonly sorting: Sorts; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const { state, remote } = sorting;
	const action = useAction();
	const offered = useSessionModels(workspace, "new");
	const [offers, setOffers] = useState<Offers>();
	const [picked, setPicked] = useState<ModelChoice | null>();
	const [where, setWhere] = useState<{ readonly of: ModelChoice; readonly name: string; readonly host: string }>();
	const plain = remote?.plain;
	const run = action.overlap;
	useEffect(() => {
		if (plain === undefined) return;
		void run(async (ctx) => setOffers(await plain.offers({}, ctx)));
	}, [plain, run]);
	const choice = useMemo(() => {
		if (picked !== undefined || offers === undefined) return picked ?? null;
		const { provider = "", model = "" } = state ?? {};
		const before = offers.some((each) => each.provider === provider && each.models.includes(model));
		return before ? choiceOf(provider, model) : firstOf(offers);
	}, [picked, offers, state]);
	useEffect(() => {
		if (plain === undefined || choice === null) return;
		const { provider, model } = choice;
		void run(async (ctx) => setWhere({ of: choice, ...(await plain.where({ provider, model }, ctx)) }));
	}, [plain, choice, run]);
	if (state === undefined || plain === undefined) return null;
	const there = where !== undefined && where.of === choice ? where : undefined;
	const rows = offered.kind === "ready" ? offered.rows : undefined;
	const usable = rows?.filter(({ provider }) => offers?.some((each) => each.provider === provider));
	const turn = (on: boolean) =>
		void action.run(async (ctx) => {
			const to = on && choice !== null && there !== undefined ? { ...choice, host: there.host } : undefined;
			if (on && to === undefined) return;
			await plain.turn(
				to === undefined
					? {}
					: {
							to: {
								provider: to.provider,
								model: to.model,
								host: to.host,
								zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
							},
						},
				ctx,
			);
		});
	return (
		<section aria-label={t("sort")} className={styles.sorting} data-inbox-sorting={state.on ? "on" : "off"}>
			<div className={styles.sortingHead}>
				<h3 className={styles.sectionName}>{t("sort")}</h3>
				<Switch.Root
					aria-label={t("sort")}
					checked={state.on}
					data-inbox-sort-switch=""
					disabled={action.pending || (!state.on && (there === undefined || there.host === ""))}
					onCheckedChange={turn}
				>
					<Switch.Thumb />
				</Switch.Root>
			</div>
			<p className={styles.sortingText}>{t("sortWhat")}</p>
			{offers === undefined ? null : offers.length === 0 ? (
				<p className={styles.sortingText} data-inbox-sort-none="">
					{t("sortNone")}
				</p>
			) : (
				<>
					<p className={styles.sortingText} data-inbox-sort-to={there?.host ?? ""}>
						{there === undefined ? t("sortPick") : t("sortSends", there.name, there.host)}
					</p>
					<p className={styles.sortingText}>{t("sortLimits")}</p>
					{state.on ? null : <ModelPicker models={usable} onChange={setPicked} value={choice} variant="ghost" />}
				</>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}

/** While it is on: always in sight, and off with one press. What goes wrong is said here, once, for all of them. */
export function SortingLine({ sorting }: { readonly sorting: Sorts }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const { state, remote } = sorting;
	if (state?.on !== true) return null;
	return (
		<div className={styles.sortingLine} data-inbox-sort-line={state.trouble}>
			<span>{state.trouble === "" ? t("sortOn", state.host, state.count) : t(`sort_${state.trouble}`)}</span>
			<Button
				data-inbox-sort-off=""
				density="compact"
				disabled={action.pending}
				hierarchy="tertiary"
				onClick={() => void action.run(async (ctx) => void (await remote!.plain.turn({}, ctx)))}
			>
				{t("sortOff")}
			</Button>
			<ErrorLine text={action.error} />
		</div>
	);
}

// The Lobby's button in the title of the sidebar's section. The sidebar asks nothing for it: the Lobby's id is in the
// list the tree holds of this very place, and where the tree holds none, the button looks for it once it is pressed.

import { ButtonLink, IconButton } from "@earendil-works/elanor-react";
import { BACKGROUND_CONTEXT, ThingsList, until, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	plugin,
	useAction,
	useHost,
	useLinks,
	useMessages,
	usePageSlot,
} from "@earendil-works/pi-roam/v1/web";
import type { RailModel } from "@earendil-works/pi-roam/v1/web/coding";
import styles from "./captains.module.css";
import { LobbyKind } from "./lobby-contract.ts";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";

/** The place whose Lobby the main area shows, told by the page itself; `null`: none. */
export const LobbyShown = plugin(captainsPlugin.name).pageSlot<string | null>("lobby-shown", { initial: null });

type Props = { readonly root: WorkspaceId; readonly model: RailModel };

export function LobbyButton({ root, model }: Props) {
	const [shown] = usePageSlot(LobbyShown);
	const current = shown === root ? "page" : undefined;
	// Its switch of what it shows says whether the tree holds the list.
	return model.thingsShown === "none" ? (
		<Sought current={current} root={root} />
	) : (
		<Listed current={current} model={model} root={root} />
	);
}

type Current = { readonly current: "page" | undefined };

function Listed({ root, model, current }: Props & Current) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const things = model.source.useThings(root);
	const row =
		things.kind === "ready" ? things.rows.findLast(({ kind, letIn }) => letIn && kind === LobbyKind.name) : undefined;
	if (row === undefined) return null;
	return (
		<ButtonLink
			aria-current={current}
			aria-label={t("lobby")}
			className={styles.lobby}
			data-captains-lobby=""
			density="compact"
			hierarchy="tertiary"
			href={links.href({ kind: "thing", workspace: root, thing: row.thing })}
			title={t("lobby")}
		>
			<LobbyIcon />
		</ButtonLink>
	);
}

function Sought({ root, current }: { readonly root: WorkspaceId } & Current) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const host = useHost();
	const action = useAction();
	const open = () =>
		host.root(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: root, kind: LobbyKind.name, from: "" });
			const { rows } = await until(list, (all) => all.rows.length > 0, ctx);
			links.open({ kind: "thing", workspace: root, thing: rows.at(-1)!.thing });
		}, BACKGROUND_CONTEXT);
	return (
		<>
			<IconButton
				aria-current={current}
				aria-label={t("lobby")}
				className={styles.lobby}
				data-captains-lobby=""
				density="compact"
				disabled={action.pending}
				hierarchy="tertiary"
				onClick={() => action.run(open)}
				title={t("lobby")}
			>
				<LobbyIcon />
			</IconButton>
			<ErrorLine text={action.error} />
		</>
	);
}

/** A fence: Google Material Symbols, Apache-2.0; Pi's page exports none like it. Its mark is how its row is left out of the tree. */
export function LobbyIcon() {
	return (
		<svg aria-hidden="true" data-lobby-icon="" fill="currentColor" height="20" viewBox="0 -960 960 960" width="20">
			<path d="M96-144v-576l153.6-120 115.2 90L480-840l115.2 90 115.2-90L864-720v576H96Zm72-72h158v-473l-76-60-82 64v469Zm235 0h154v-473l-77-60-77 60v473Zm231 0h158v-469l-82-64-76 60v473Z" />
		</svg>
	);
}

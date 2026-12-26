// The bar's entry: the game's name, and nothing else. It asks the server for nothing of the game.
import type { ThingId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type Command, useCommand, useLinks, useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import type { CodingRailSection, RailModel, RailRow } from "@earendil-works/pi-roam/v1/web/coding";
import { useMemo } from "react";
import styles from "./battle.module.css";
import { ArenaKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { battlePlugin } from "./plugin.ts";

export const OpenBattle: Command = { id: battlePlugin.id("open"), title: messages.message("open") };

/** Two that face each other. */
export const BattleIcon = () => (
	<svg aria-hidden="true" data-battle-icon="" fill="currentColor" height="1em" viewBox="0 0 24 24" width="1em">
		<path d="M4 3h3l9.5 9.5 1.8-1.8 1.4 1.4-2.8 2.8L20 18l-2 2-3.100-3.100-2.800 2.800-1.400-1.400 1.800-1.800L4 6zM20 3h-3l-3.800 3.800 3 3L20 6zM8.400 11.600l-2.700 2.700-1.400-1.400-1.400 1.400 2.800 2.800L4 18.800 6 20.800l2.300-2.300 2 2 1.400-1.400-1.400-1.400 1.800-1.800z" />
	</svg>
);

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
function RailSection({ root, model }: Props) {
	const arenas = useThings(root, { kind: ArenaKind });
	const arena = arenas.kind === "ready" ? arenas.rows.at(-1)?.thing : undefined;
	return arena === undefined ? null : <Entry arena={arena} model={model} root={root} />;
}

function Entry({ root, arena, model }: Props & { readonly arena: ThingId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const target = { kind: "thing", workspace: root, thing: arena } as const;
	useCommand(OpenBattle, () => links.open(target));
	const row = useMemo<RailRow>(
		() => ({
			...{ kind: "thing", workspace: root, thing: arena, thingKind: ArenaKind.name, name: "", from: null },
			...{ letIn: true, shares: false, places: false, fixed: true, kept: false, hidden: false, path: [root] },
		}),
		[root, arena],
	);
	const current = model.state.useSelected(row);
	return (
		<div className={styles.entry} data-battle-rail="" data-current={current ? "" : undefined}>
			<a
				aria-current={current ? "page" : undefined}
				className={styles.entryLink}
				data-battle-open=""
				href={links.href(target)}
			>
				<BattleIcon />
				<span>{t("title")}</span>
			</a>
		</div>
	);
}

/** Under everything that is work. */
export const RAIL_SECTION: CodingRailSection = {
	slot: "body",
	part: battlePlugin.id("battle"),
	order: 90,
	component: RailSection,
};

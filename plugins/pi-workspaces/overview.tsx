// The app the hub opens with: every space, one press away. Few reach it: it exists so the coding app's run of places
// ends at the hub.
import {
	AppCannotShow,
	type AppProps,
	ChoiceRow,
	RowList,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { WorkspacesApp } from "./contract.ts";
import { Badge } from "./looks.tsx";
import { messages } from "./messages.ts";
import { useSpaces } from "./spaces.ts";
import styles from "./workspaces.module.css";

export function Overview({ focus, root }: AppProps) {
	const { t } = useMessages(messages);
	const spaces = useSpaces();
	const links = useLinks();
	if (focus !== null && !(focus.kind === "workspace" && focus.workspace === root))
		return <AppCannotShow app={WorkspacesApp} target={focus} />;
	return (
		<div className={styles.overview}>
			<h1>{t("pick")}</h1>
			<RowList>
				{spaces.rows.map((row) => (
					<ChoiceRow
						href={links.href({ kind: "workspace", workspace: row.id })}
						Icon={undefined}
						key={row.id}
						name={
							<span className={styles.named}>
								<Badge look={row.look} />
								{row.name}
							</span>
						}
					/>
				))}
			</RowList>
		</div>
	);
}

// A space with nothing open: where a session starts in it; on a phone, whose sidebar closes as the person switches, also
// what is in it: its captains and projects, then its sessions, the newest first.
import { type ChildRow, compareNames, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ChoiceRow,
	RowHeading,
	RowList,
	useKindIcon,
	useLinks,
	useMessages,
	useNarrowViewport,
	useRegistry,
	useSelection,
	useWorkspace,
	type WorkspaceViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { CodingRailRows, type RailRow, StartComposer } from "@earendil-works/pi-roam/v1/web/coding";
import { markOf, reasonOf, SessionMark, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo } from "react";
import { Asking, Hub } from "./contract.ts";
import { messages } from "./messages.ts";
import { STATUS_SCREEN, type Status, useSpaces } from "./spaces.ts";
import { StatusMark, useWords } from "./status.tsx";
import styles from "./workspaces.module.css";

const CHILDREN = ["children"] as const;

/** The space's own view; the coding app draws this same composer itself where the space is its root. */
export function SpaceStart({ workspace }: WorkspaceViewProps) {
	return (
		<div className={styles.start}>
			<StartComposer place={workspace} />
		</div>
	);
}

/** Under a new session's composer on a phone, while the session is to be made right in a space: what is in it. */
export function InsidePart({ where }: ComposerButtonProps) {
	const narrow = useNarrowViewport();
	return narrow && where.session === undefined ? <InsideSpace place={where.workspace} /> : null;
}

function InsideSpace({ place }: { readonly place: WorkspaceId }) {
	return useSpaces().rows.some((row) => row.id === place) ? <Inside space={place} /> : null;
}

type Present = ChildRow & { readonly presence: Extract<ChildRow["presence"], { readonly kind: "present" }> };
const isPresent = (row: ChildRow): row is Present => row.presence.kind === "present";

function Inside({ space }: { readonly space: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const hold = useWorkspace(space, CHILDREN);
	const asking = useSelection(Asking, { workspace: space, ...STATUS_SCREEN });
	const rows = hold.kind === "ready" ? hold.held.data.children.rows : undefined;
	const [places, sessions] = useMemo(() => {
		const all = (rows ?? []).filter(isPresent).filter((row) => row.kind !== Hub.name);
		return [
			all.filter((row) => row.kind !== SessionWorkspace.name).sort(compareNames),
			all
				.filter((row) => row.kind === SessionWorkspace.name)
				.sort((a, b) => b.presence.touchedAt - a.presence.touchedAt),
		];
	}, [rows]);
	const inside = useMemo(() => {
		const by = new Map<WorkspaceId, Status>();
		for (const row of asking.kind === "ready" ? asking.rows : []) {
			const was = by.get(row.parent) ?? { failed: 0, waiting: 0, working: 0 };
			const mark = markOf(row);
			by.set(row.parent, {
				failed: was.failed + Number(mark === "failed"),
				waiting: was.waiting + Number(mark === "unread"),
				working: was.working + Number(mark === "working"),
			});
		}
		return by;
	}, [asking]);
	const href = (row: ChildRow) => links.href({ kind: "workspace", workspace: row.workspace });
	return (
		<section aria-label={t("here")} className={styles.inside} data-space-start={space}>
			{places.length === 0 ? null : (
				<>
					<RowHeading>{t("captains")}</RowHeading>
					<RowList>
						{places.map((row) => (
							<Place href={href(row)} key={row.workspace} row={row} status={inside.get(row.workspace)} />
						))}
					</RowList>
				</>
			)}
			{sessions.length === 0 ? null : (
				<>
					<RowHeading>{t("sessions")}</RowHeading>
					<RowList>
						{sessions.map((row) => (
							<ChoiceRow
								data={{ "data-space-inside": row.workspace }}
								end={<SessionEnd row={row} />}
								href={href(row)}
								Icon={undefined}
								key={row.workspace}
								name={row.name}
							/>
						))}
					</RowList>
				</>
			)}
		</section>
	);
}

function SessionEnd({ row }: { readonly row: Present }) {
	const mark = markOf(row.presence);
	const reason = reasonOf(row.presence);
	if (mark === "idle") return <TimeAgo at={row.presence.touchedAt} />;
	return <SessionMark status={mark} {...(reason === undefined ? {} : { reason })} />;
}

/** A captain, a project or any other place: the icon its plugin gives its rows, and what its sessions ask for. */
function Place({
	row,
	href,
	status,
}: {
	readonly row: Present;
	readonly href: string;
	readonly status: Status | undefined;
}) {
	const words = useWords();
	const kindIcon = useKindIcon();
	const Own = useRegistry(CodingRailRows)?.get(row.kind)?.icon;
	const Kind = kindIcon(row.kind);
	const railRow = useMemo<RailRow>(
		() => ({
			kind: "workspace",
			workspace: row.workspace,
			workspaceKind: row.kind,
			name: row.name,
			path: [row.workspace],
			presence: row.presence,
			access: undefined,
		}),
		[row],
	);
	return (
		<ChoiceRow
			data={{ "data-space-inside": row.workspace }}
			description={
				status === undefined ? undefined : (
					<span className={styles.says}>
						<StatusMark status={status} />
						{words(status)}
					</span>
				)
			}
			href={href}
			Icon={undefined}
			name={
				<span className={styles.named}>
					<span className={styles.kind}>{Own === undefined ? <Kind /> : <Own row={railRow} />}</span>
					<span className={styles.act}>{row.name}</span>
				</span>
			}
		/>
	);
}

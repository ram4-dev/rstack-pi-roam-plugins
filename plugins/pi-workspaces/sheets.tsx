// The sheets of the spaces' menu: make or change one, archive, restore and delete, and bring what lives right in Root.
import { Button, Text } from "@earendil-works/elanor-react";
import {
	type ArchivedRow,
	type Context,
	type IdOf,
	type KindName,
	type Reference,
	Workspace,
	type WorkspaceId,
	withTicks,
} from "@earendil-works/pi-roam/v1";
import {
	CheckIcon,
	ChoiceRow,
	ConfirmSheet,
	ErrorLine,
	InputRow,
	RowList,
	SheetFrame,
	useAction,
	useErrorText,
	useHeld,
	useHost,
	useMessages,
	useSheet,
	useThing,
	useThings,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { useMove, useMoveRead } from "@earendil-works/pi-roam/v1/web/kit";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { LookKind, MainSpace, Spaces } from "./contract.ts";
import { Badge, COLORS, ICON_NAMES, ICONS, type Look } from "./looks.tsx";
import { messages } from "./messages.ts";
import type { Place, SpaceRow, SpacesHere } from "./spaces.ts";
import styles from "./workspaces.module.css";

const NO_READ = [] as const;
const NAME_MAX = 200;
/** The list was asked for this kind alone: its rows' ids are looks'. */
type LookId = IdOf<typeof LookKind>;

/** Runs a call on a workspace, held for it alone: what the person may do there decides, on the server too. */
function useOn() {
	const host = useHost();
	return async <T,>(at: WorkspaceId, ctx: Context, call: (ref: Reference<typeof Workspace>) => Promise<T>) => {
		const ref = await host.get(Workspace, { workspace: at }, ctx);
		try {
			return await call(ref);
		} finally {
			ref.release();
		}
	};
}

type Form = {
	readonly title: string;
	readonly act: string;
	readonly start: { readonly name: string; readonly look: Look };
	readonly save: (name: string, look: Look, ctx: Context) => Promise<unknown>;
	readonly close: () => void;
};

function LookForm({ title, act, start, save, close }: Form) {
	const { t } = useMessages(messages);
	const [name, setName] = useState(start.name);
	const [look, setLook] = useState(start.look);
	const action = useAction();
	const empty = name.trim() === "";
	const submit = () => {
		if (!empty && !action.pending) void action.run((ctx) => save(name.trim(), look, ctx));
	};
	return (
		<SheetFrame onClose={close} title={title}>
			<div className={styles.form}>
				<RowList>
					<InputRow
						autoFocus
						data={{ "data-space-name": "" }}
						label={t("name")}
						onChange={(typed) => setName(typed.slice(0, NAME_MAX))}
						onSubmit={submit}
						placeholder={t("namePlaceholder")}
						value={name}
					/>
				</RowList>
				<fieldset className={styles.choices}>
					<legend>{t("icon")}</legend>
					{ICON_NAMES.map((icon) => {
						const Icon = ICONS[icon];
						return (
							<button
								aria-label={t(`icon_${icon}`)}
								aria-pressed={look.icon === icon}
								data-icon={icon}
								key={icon}
								onClick={() => setLook({ ...look, icon })}
								title={t(`icon_${icon}`)}
								type="button"
							>
								<Icon />
							</button>
						);
					})}
				</fieldset>
				<fieldset className={styles.choices}>
					<legend>{t("color")}</legend>
					{COLORS.map((color) => (
						<button
							aria-label={t(`color_${color}`)}
							aria-pressed={look.color === color}
							data-color={color}
							key={color}
							onClick={() => setLook({ ...look, color })}
							title={t(`color_${color}`)}
							type="button"
						>
							<Badge look={{ icon: look.icon, color }} />
						</button>
					))}
				</fieldset>
				<ErrorLine text={action.error} />
				<Button data-space-save="" disabled={empty} onClick={submit} pending={action.pending}>
					{act}
				</Button>
			</div>
		</SheetFrame>
	);
}

export function Create({
	spaces,
	onClose,
	onMade,
}: {
	readonly spaces: SpacesHere;
	readonly onClose: () => void;
	readonly onMade: (space: WorkspaceId) => void;
}) {
	const { t } = useMessages(messages);
	const server = useHeld(Spaces, {}, NO_READ);
	const { shown, close } = useOwnSheet(onClose);
	const next = spaces.rows.length;
	if (!shown) return null;
	return (
		<LookForm
			act={t("createDo")}
			close={close}
			save={async (name, look, ctx) => {
				if (server.kind !== "ready") throw new Error(t("mayNot"));
				// Going there takes the sheet's own step of the history and closes it.
				onMade((await server.held.plain.create({ name, ...look }, ctx)).space);
			}}
			start={{
				name: "",
				look: {
					icon: ICON_NAMES[next % ICON_NAMES.length] ?? "home",
					color: COLORS[next % COLORS.length] ?? "blue",
				},
			}}
			title={t("createTitle")}
		/>
	);
}

export function Edit({ space, onClose }: { readonly space: SpaceRow; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const on = useOn();
	const looks = useThings(space.id, { kind: LookKind });
	const id = looks.kind === "ready" ? (looks.rows[0]?.thing as LookId | undefined) : undefined;
	const thing = useThing(LookKind, space.id, id, NO_READ);
	const { shown, close } = useOwnSheet(onClose);
	if (!shown) return null;
	return (
		<LookForm
			act={t("save")}
			close={close}
			save={async (name, look, ctx) => {
				if (look.icon !== space.look.icon || look.color !== space.look.color) {
					const may = thing.kind === "ready" ? thing.held.can.edit : undefined;
					if (may === undefined) throw new Error(t("mayNot"));
					await may.set(look, ctx);
				}
				if (name !== space.name)
					await on(space.id, ctx, async (ref) => {
						const may = withTicks(ref, "rename");
						if (may === undefined) throw new Error(t("mayNot"));
						await may.setName({ name }, ctx);
					});
				close();
			}}
			start={space}
			title={t("editTitle")}
		/>
	);
}

/** The main space's: its name here is no name of Root's, and the word it starts with follows the reader's language. */
export function EditMain({ space, onClose }: { readonly space: SpaceRow; readonly onClose: () => void }) {
	const { t } = useMessages(messages);
	const server = useHeld(MainSpace, {}, NO_READ);
	const { shown, close } = useOwnSheet(onClose);
	if (!shown) return null;
	return (
		<LookForm
			act={t("save")}
			close={close}
			save={async (name, look, ctx) => {
				if (server.kind !== "ready") throw new Error(t("mayNot"));
				await server.held.plain.set({ name: name === t("main") ? "" : name, ...look }, ctx);
				close();
			}}
			start={space}
			title={t("editTitle")}
		/>
	);
}

type Leaving = {
	readonly space: SpaceRow;
	readonly hub: WorkspaceId;
	readonly onClose: () => void;
	/** Once it went: the page goes somewhere that is still there. */
	readonly leave: () => void;
};

export function Archive({ space, hub, onClose, leave }: Leaving) {
	const { t } = useMessages(messages);
	const on = useOn();
	return (
		<ConfirmSheet
			act={t("archiveDo")}
			danger={false}
			data={{ "data-space-confirm": "archive" }}
			onClose={onClose}
			onConfirm={async (ctx) => {
				await on(hub, ctx, async (ref) => {
					const may = withTicks(ref, "move");
					if (may === undefined) throw new Error(t("mayNot"));
					await may.archiveWorkspace({ workspace: space.id, archived: true }, ctx);
				});
				leave();
			}}
			text={t("archiveText")}
			title={t("archiveTitle", space.name)}
		/>
	);
}

export function Remove({ space, onClose, leave }: Omit<Leaving, "hub">) {
	const { t } = useMessages(messages);
	const server = useHeld(Spaces, {}, NO_READ);
	return (
		<ConfirmSheet
			act={t("removeDo")}
			data={{ "data-space-confirm": "remove" }}
			onClose={onClose}
			onConfirm={async (ctx) => {
				if (server.kind !== "ready") throw new Error(t("mayNot"));
				await server.held.plain.remove({ space: space.id }, ctx);
				leave();
			}}
			text={t("removeText")}
			title={t("removeTitle", space.name)}
		/>
	);
}

/** The archived spaces, each one press away from coming back. */
export function Archived({
	hub,
	rows,
	more,
	onClose,
	onRestored,
}: {
	readonly hub: WorkspaceId;
	readonly rows: readonly ArchivedRow[];
	readonly more: ((ctx: Context) => Promise<unknown>) | undefined;
	readonly onClose: () => void;
	readonly onRestored: (space: WorkspaceId) => void;
}) {
	const { t } = useMessages(messages);
	const on = useOn();
	const action = useAction();
	const { shown, close } = useOwnSheet(onClose);
	if (!shown) return null;
	const restore = (space: WorkspaceId) =>
		action.run(async (ctx) => {
			await on(hub, ctx, async (ref) => {
				const may = withTicks(ref, "move");
				if (may === undefined) throw new Error(t("mayNot"));
				await may.archiveWorkspace({ workspace: space, archived: false }, ctx);
			});
			onRestored(space);
		});
	return (
		<SheetFrame onClose={close} title={t("archivedTitle")}>
			<div className={styles.form}>
				<RowList>
					{rows.map((row) => (
						<ValueRow
							control={
								<Button
									aria-label={t("restoreNamed", row.name)}
									data-space-restore={row.workspace}
									disabled={action.pending}
									hierarchy="secondary"
									onClick={() => void restore(row.workspace)}
								>
									{t("restore")}
								</Button>
							}
							key={row.workspace}
							label={row.name}
						/>
					))}
				</RowList>
				{more === undefined ? null : (
					<Button hierarchy="tertiary" onClick={() => void action.run(more)}>
						{t("more")}
					</Button>
				)}
				<ErrorLine text={action.error} />
			</div>
		</SheetFrame>
	);
}

/** Moves `places` into `space`, one at a time: each is its own commit, and one refused stays where it is. */
export function Bring({
	space,
	places,
	onClose,
}: {
	readonly space: SpaceRow;
	readonly places: readonly Place[];
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const on = useOn();
	const errorText = useErrorText();
	const action = useAction();
	const { shown, close } = useOwnSheet(onClose);
	const [refused, setRefused] = useState<ReadonlyMap<WorkspaceId, string>>(new Map());
	const bring = () =>
		action.run(async (ctx) => {
			const failed = new Map<WorkspaceId, string>();
			for (const { row, from } of places) {
				try {
					await on(from, ctx, async (ref) => {
						const may = withTicks(ref, "move");
						if (may === undefined) throw new Error(t("mayNot"));
						await may.moveWorkspace({ workspace: row.workspace, to: space.id }, ctx);
					});
				} catch (error) {
					ctx.abortSignal?.throwIfAborted();
					failed.set(row.workspace, errorText(error));
				}
			}
			setRefused(failed);
			if (failed.size === 0) close();
		});
	if (!shown) return null;
	return (
		<SheetFrame onClose={close} title={t("bringTitle", space.name)}>
			<div className={styles.form}>
				<Text>{refused.size === 0 ? t("bringNote") : t("bringFailed")}</Text>
				<ul className={styles.bring} data-space-strays={places.length}>
					{places.map(({ row }) => (
						<li key={row.workspace}>
							{row.name}
							{refused.has(row.workspace) ? <small>{refused.get(row.workspace)}</small> : null}
						</li>
					))}
				</ul>
				<ErrorLine text={action.error} />
				<Button
					data-space-bring=""
					disabled={places.length === 0}
					onClick={() => void bring()}
					pending={action.pending}
				>
					{t("bringDo", places.length)}
				</Button>
			</div>
		</SheetFrame>
	);
}

export type MovedRow = {
	readonly parent: WorkspaceId;
	readonly workspace: WorkspaceId;
	readonly kind: KindName;
	readonly name: string;
};

/** Moves one captain, project or session to another space, saying first what it would stop getting there. */
export function MoveTo({
	moved: { parent, workspace, kind, name },
	spaces,
	onClose,
}: {
	readonly moved: MovedRow;
	readonly spaces: SpacesHere;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const moved = useMemo(() => ({ moving: "workspace" as const, parent, workspace, kind }), [parent, workspace, kind]);
	const [to, setTo] = useState<WorkspaceId>();
	const move = useMove(moved);
	const read = useMoveRead(moved, to);
	const action = useAction(move.owner);
	const { shown, close } = useOwnSheet(onClose);
	if (!shown) return null;
	const report = read.kind === "ready" && !read.takesNothing ? read.report : undefined;
	const lost = [
		// A space's look is the space's: nobody loses it.
		...(report?.things.filter((thing) => thing.kind !== LookKind.name).map((thing) => thing.name) ?? []),
		...(report?.parties.map((party) => party.name) ?? []),
	].filter((each) => each !== "");
	const more =
		(report?.unseenThings ?? 0) +
		(report?.unseenParties ?? 0) +
		(report?.groupUses.roles ?? 0) +
		(report?.groupUses.invites ?? 0);
	return (
		<SheetFrame onClose={close} title={t("moveTitle", name)}>
			<div className={styles.form} data-space-move={workspace}>
				<RowList>
					{spaces.rows
						.filter((row) => row.id !== parent)
						.map((row) => (
							<ChoiceRow
								current={row.id === to}
								data={{ "data-space-to": row.id }}
								end={row.id === to ? <CheckIcon /> : undefined}
								Icon={undefined}
								key={row.id}
								name={
									<span className={styles.named}>
										<Badge look={row.look} />
										<span className={styles.act}>{row.name}</span>
									</span>
								}
								onChoose={() => setTo(row.id)}
							/>
						))}
				</RowList>
				{lost.length + more === 0 ? null : (
					<Text data-space-lost="">
						{lost.length === 0 ? t("lostMore", more) : t("lost", lost.join(", "), more)}
					</Text>
				)}
				<ErrorLine text={action.error ?? (to !== undefined && read.kind === "failed" ? read.error : undefined)} />
				<Button
					data-space-move-go=""
					disabled={to === undefined || read.kind !== "ready"}
					onClick={() => {
						if (to !== undefined)
							void action.run(async (ctx) => {
								await move.move(to, ctx);
								close();
							});
					}}
					pending={action.pending}
				>
					{t("moveDo")}
				</Button>
			</div>
		</SheetFrame>
	);
}

/** A sheet open from its mount: `onClose` once its step of the history is gone. */
function useOwnSheet(onClose: () => void) {
	const sheet = useSheet();
	const { open } = sheet;
	const ended = useEffectEvent(onClose);
	useEffect(() => open("own", { ended: () => ended() }), [open]);
	return { shown: sheet.isOpen("own"), close: sheet.close };
}

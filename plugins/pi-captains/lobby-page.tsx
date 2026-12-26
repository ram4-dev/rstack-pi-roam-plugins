// The Lobby: every collie whoever looks may see, in one field with its flock, live. The page has the list of collies and
// who waits; what each flock does comes from a part of its own that draws nothing (`lobby-feeds.tsx`), and goes on to
// the field, the row of collies and the card. All of it only looks.

import { Button, EmptyState, IconButton } from "@earendil-works/elanor-react";
import { bool, mayMake, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	plugin,
	type ThingViewProps,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useSelection,
	useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AddCollie } from "./add-collie.tsx";
import { collieIn, collieOf } from "./avatar.ts";
import { Captain, Captains } from "./contract.ts";
import styles from "./lobby.module.css";
import { LobbyShown } from "./lobby-button.tsx";
import { LobbyField } from "./lobby-canvas.tsx";
import { type Chosen, LobbyCard } from "./lobby-card.tsx";
import type { LobbyKind } from "./lobby-contract.ts";
import { doing, FlockFeed, type LobbyFlock, SCREEN } from "./lobby-feeds.tsx";
import { collieMove, leftOut, SLEEPS_AFTER, sheepMove, UNKNOWN } from "./lobby-moves.ts";
import type { LobbyRoute } from "./lobby-route.ts";
import { LobbyStrip } from "./lobby-strip.tsx";
import { type FieldFlock, madeSince } from "./lobby-world.ts";
import { messages } from "./messages.ts";
import { captainsPlugin } from "./plugin.ts";
import { useRowRoom } from "./row-room.ts";
import { useAsking } from "./use-asking.ts";
import type { SessionRow } from "./use-flock.ts";

const MAKES = ["makes"] as const;
/** Whether the person stopped the field, kept over a reload: who is bothered by it is so every day. */
const Paused = plugin(captainsPlugin.name).pageSlot<boolean>("lobby-paused", {
	initial: false,
	stored: { version: 1, schema: bool() },
});
/** The field waits so long for a flock that doesn't answer: then it opens with the others. */
const PATIENCE_MS = 2_500;
const NO_ROWS: readonly SessionRow[] = [];

export function LobbyPage({ workspace, route }: ThingViewProps<typeof LobbyKind, readonly [], LobbyRoute>) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [bar, room] = useRowRoom();
	const [, setShown] = usePageSlot(LobbyShown);
	useEffect(() => {
		setShown(workspace);
		return () => setShown(null);
	}, [workspace, setShown]);

	const captains = useSelection(Captains, { workspace, screen: SCREEN });
	const listed = captains.kind === "ready";
	const rows = listed ? captains.rows : NO_ROWS;
	const more = listed && captains.moreAfter ? captains.more : undefined;
	const { flocks, feeds } = useFlocks(rows);
	const made = useMade(listed ? rows : undefined, more !== undefined);
	const now = useNow(flocks);
	const told = useMemo(() => fieldOf(flocks, made, now), [flocks, made, now]);
	const ready = useReady(listed, rows.length - flocks.length);

	const { chosen } = route.value;
	const found = useMemo(() => find(flocks, chosen), [flocks, chosen]);
	const at = found && (found.sheep ?? found.flock).id;
	const [side, setSide] = useState<"left" | "right">("left");
	const [card, setCard] = useState<HTMLElement | null>(null);
	const [strip, setStrip] = useState<HTMLElement | null>(null);
	/** Whose button the reader goes back to as the card closes; `undefined`: it wasn't a press that opened it. */
	const from = useRef<string>(undefined);
	const choose = (id: string | undefined) => {
		if (id === chosen) return;
		from.current = find(flocks, id ?? chosen)?.flock.id;
		// One step: Back closes the card, whoever was looked at meanwhile.
		if (chosen === undefined) route.go({ chosen: id });
		else route.replace({ chosen: id });
	};
	useEffect(() => {
		if (from.current === undefined) return;
		if (at !== undefined) return card?.focus({ preventScroll: true });
		strip
			?.querySelector<HTMLElement>(`[data-lobby-collie="${CSS.escape(from.current)}"]`)
			?.focus({ preventScroll: true });
		from.current = undefined;
	}, [at, card, strip]);

	const still = useStill();
	const [paused, setPaused] = usePageSlot(Paused);
	const foot = useHeight(strip);
	const covered = useHeight(card);
	const pause = still || flocks.length === 0 ? null : <Pause narrow={narrow} onChange={setPaused} paused={paused} />;
	return (
		<section
			aria-label={t("lobby")}
			className={styles.lobby}
			data-lobby={ready ? "ready" : "loading"}
			onKeyDown={(event) => {
				if (event.key === "Escape" && chosen !== undefined) choose(undefined);
			}}
		>
			{feeds}
			{narrow ? null : (
				<header
					className={styles.bar}
					ref={bar}
					style={{ paddingInlineStart: room.start, paddingInlineEnd: room.end }}
				>
					<h2 className={styles.title}>{t("lobby")}</h2>
					{pause}
				</header>
			)}
			<div className={styles.stage}>
				{captains.kind === "failed" ? <ErrorLine text={captains.error} /> : null}
				{listed && rows.length === 0 ? <NoCollies root={workspace} /> : null}
				{ready && flocks.length > 0 ? (
					<LobbyField
						chosen={at}
						covered={narrow && found !== undefined ? Math.max(foot, covered) : foot}
						flocks={flocks}
						foot={foot}
						onChoose={choose}
						onSide={setSide}
						paused={paused}
						still={still}
						told={told}
					/>
				) : null}
				{narrow ? pause : null}
				{found === undefined ? null : (
					<LobbyCard
						chosen={found}
						notDrawn={told.find(({ id }) => id === found.flock.id)?.sheep.filter(({ out }) => out).length ?? 0}
						onClose={() => choose(undefined)}
						ref={setCard}
						side={side === "left" ? "right" : "left"}
					/>
				)}
				<LobbyStrip chosen={found?.flock.id} flocks={flocks} more={more} onChoose={choose} ref={setStrip} />
			</div>
		</section>
	);
}

/** Says that there are none, and offers the first to who may make it. */
function NoCollies({ root }: { readonly root: WorkspaceId }) {
	const { t } = useMessages(messages);
	const place = useWorkspace(root, MAKES);
	const [adding, setAdding] = useState(false);
	return (
		<div className={styles.empty}>
			<EmptyState.Root>
				<EmptyState.Body>
					<EmptyState.Copy>
						<EmptyState.Title level={3}>{t("lobbyNone")}</EmptyState.Title>
						<EmptyState.Description>{t("empty")}</EmptyState.Description>
					</EmptyState.Copy>
					{place.kind === "ready" && mayMake(place.held.data.makes, Captain) ? (
						<Button data-lobby-new="" hierarchy="primary" onClick={() => setAdding(true)}>
							{t("newCaptain")}
						</Button>
					) : null}
				</EmptyState.Body>
			</EmptyState.Root>
			{adding ? <AddCollie onClose={() => setAdding(false)} root={root} /> : null}
		</div>
	);
}

/** Stops the field as it is: whatever moves by itself has to have a way to be stopped (WCAG 2.2.2). */
function Pause({
	narrow,
	paused,
	onChange,
}: {
	readonly narrow: boolean;
	readonly paused: boolean;
	readonly onChange: (paused: boolean) => void;
}) {
	const { t } = useMessages(messages);
	const words = t(paused ? "resume" : "pause");
	const press = { "data-lobby-pause": paused ? "paused" : "", onClick: () => onChange(!paused) } as const;
	return narrow ? (
		<IconButton {...press} aria-label={words} className={styles.pause} density="default" hierarchy="tertiary">
			{/* Google Material Symbols, Apache-2.0: Pi's page exports none like them. */}
			<svg aria-hidden="true" fill="currentColor" height="20" viewBox="0 -960 960 960" width="20">
				<path d={paused ? PLAY : PAUSE} />
			</svg>
		</IconButton>
	) : (
		<Button {...press} density="compact" hierarchy="tertiary">
			{words}
		</Button>
	);
}
const PAUSE =
	"M528-192v-576h240v576H528Zm-336 0v-576h240v576H192Zm408-72h96v-432h-96v432Zm-336 0h96v-432h-96v432Zm0-432v432-432Zm336 0v432-432Z";
const PLAY = "M336-216v-528l408 264-408 264Zm73-265Zm-1 133 204-132-204-132v264Z";

/** What is known of the flocks of `rows`, in their order, and the parts that read them, to be drawn anywhere. */
function useFlocks(rows: readonly SessionRow[]) {
	const asking = useAsking();
	const [known, setKnown] = useState<ReadonlyMap<WorkspaceId, LobbyFlock>>(() => new Map());
	const onFlock = useCallback((id: WorkspaceId, flock: LobbyFlock | undefined) => {
		setKnown((before) => {
			const after = new Map(before);
			if (flock === undefined) after.delete(id);
			else after.set(id, flock);
			return after;
		});
	}, []);
	const flocks = useMemo(() => rows.flatMap(({ row }) => known.get(row) ?? []), [rows, known]);
	const feeds = rows.map((row) => <FlockFeed asking={asking} key={row.row} onFlock={onFlock} row={row} />);
	return { flocks, feeds };
}

/** Who `id` names: a collie, or a sheep and its collie. */
function find(flocks: readonly LobbyFlock[], id: string | undefined): Chosen | undefined {
	for (const flock of flocks) {
		if (flock.id === id) return { flock, sheep: undefined };
		const sheep = flock.sheep.find((each) => each.id === id);
		if (sheep !== undefined) return { flock, sheep };
	}
	return undefined;
}

/** The flocks as the field takes them. */
function fieldOf(flocks: readonly LobbyFlock[], made: ReadonlySet<string>, now: number): readonly FieldFlock[] {
	const sheep = flocks.reduce((sum, each) => sum + each.sheep.length, 0);
	return flocks.map((flock) => ({
		id: flock.id,
		look: (collieIn(flock.icon?.name ?? "") ?? collieOf(flock.id)).collie,
		move: collieMove({ ...flock, herds: doing(flock, "herded") > 0 }, now),
		arrives: made.has(flock.id),
		more: flock.more !== undefined,
		sheep: flock.sheep.map(({ id, look }) => {
			const move = sheepMove(look);
			return { id, look: look ?? UNKNOWN, move, out: leftOut(move, sheep) };
		}),
	}));
}

/** The collies made while the page is open: those that weren't in its list, nor behind it. `rows`: once it is in. */
function useMade(rows: readonly SessionRow[] | undefined, more: boolean): ReadonlySet<string> {
	const [list, setList] = useState<{ ids: readonly string[]; more: boolean; made: ReadonlySet<string> }>();
	const ids = rows?.map(({ row }) => row);
	if (ids !== undefined && (list === undefined || list.more !== more || list.ids.join() !== ids.join()))
		setList({ ids, more, made: new Set(list === undefined ? [] : [...list.made, ...madeSince(list, ids)]) });
	return list?.made ?? NOBODY;
}
const NOBODY: ReadonlySet<string> = new Set();

/** The time, told again as the next collie is to fall asleep: nothing else goes by it. */
function useNow(flocks: readonly LobbyFlock[]): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		const current = Date.now();
		const next = Math.min(...flocks.map(({ changedAt }) => changedAt + SLEEPS_AFTER).filter((at) => at > current));
		if (!Number.isFinite(next)) return;
		const timer = setTimeout(() => setNow(Date.now()), next - current + 50);
		return () => clearTimeout(timer);
	}, [flocks]);
	return now;
}

/** Whether the field may open: every flock is known, or was waited for long enough. */
function useReady(listed: boolean, missing: number): boolean {
	const [ready, setReady] = useState(false);
	if (listed && missing === 0 && !ready) setReady(true);
	useEffect(() => {
		if (!listed || ready) return;
		const timer = setTimeout(() => setReady(true), PATIENCE_MS);
		return () => clearTimeout(timer);
	}, [listed, ready]);
	return ready;
}

/** The height of a part of the page, 0 while it isn't there. */
function useHeight(element: HTMLElement | null): number {
	const [height, setHeight] = useState(0);
	useLayoutEffect(() => {
		if (element === null) return setHeight(0);
		const measure = () => setHeight(element.offsetHeight);
		measure();
		const sized = new ResizeObserver(measure);
		sized.observe(element);
		return () => sized.disconnect();
	}, [element]);
	return height;
}

const LESS_MOTION = "(prefers-reduced-motion: reduce)";
function watchMotion(changed: () => void): () => void {
	const asked = matchMedia(LESS_MOTION);
	asked.addEventListener("change", changed);
	return () => asked.removeEventListener("change", changed);
}
const useStill = (): boolean => useSyncExternalStore(watchMotion, () => matchMedia(LESS_MOTION).matches);

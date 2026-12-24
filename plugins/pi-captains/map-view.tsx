// The map of a captain's issues: the stages work goes through, joined by arrows, each with the issues in it now. It
// plays how they moved, for all or for one, and what GitHub says next moves them the same way. Cards, the open issue and
// the marker on the line are Motion's; a block on an arrow is moved by hand (`along`), which is cheaper than any library.

import { Button, EmptyState, Heading } from "@earendil-works/elanor-react";
import { type EpochMs, formatTime, type Messages, sessionOf, type Translator } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { markOf, TimeAgo } from "@earendil-works/pi-roam/v1/web/sessions";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Issue } from "./contract.ts";
import { useCrew } from "./crew-list.tsx";
import type { LogbookHeld } from "./logbook-panel.tsx";
import styles from "./map.module.css";
import { needsPerson, type RepoHistory, type Stage, type Step, type Stuck, type Trail } from "./map-contract.ts";
import { along, type Box, keyOf, type Line, lengthOf, linesOf } from "./map-lines.ts";
import { batchesOf, type Move, newestOf, SINCE_MS, stepsAt } from "./map-time.ts";
import { messages } from "./messages.ts";
import { AnimatePresence, MotionConfig, motion, useReducedMotion, useSpring } from "./vendor/motion.js";

/** GitHub is read again this often while the map shows. */
const AGAIN_MS = 60_000;
/** The narrowest the map stands in three columns, and has the history beside it. */
const WIDE = 560;
const WIDEST = 1_080;
const SPRING = { type: "spring", visualDuration: 0.34, bounce: 0.12 } as const;
const QUICK = { type: "spring", visualDuration: 0.24, bounce: 0 } as const;
/** The longest the whole story takes to play. */
const STORY_MS = 20_000;
const DRAWN = ["idea", "ready", "work", "design", "verify", "merge", "done"] as const satisfies readonly Stage[];
const BUSY: readonly Stage[] = ["work", "design", "verify"];

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const frame = () => new Promise<number>((resolve) => requestAnimationFrame(resolve));

type Words = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;
type Held = LogbookHeld;

/** An issue of the logbook's own: only where it is now is known. */
const LOCAL = { todo: "idea", doing: "work", blocked: "work", review: "verify", done: "done" } as const;
const localTrail = ({ id, title, status }: Issue): Trail => ({
	ref: `#${id}`,
	title,
	url: "",
	pull: null,
	steps: [{ stage: LOCAL[status], at: 0, cause: null }],
	stuck: status === "blocked" ? { kind: "question" } : null,
});

/** `#12`; with more than one repository also its name. */
const shortOf = (ref: string, many: boolean) => (many ? ref.replace(/^[^/#]+\//, "") : ref.replace(/^[^#]*/, ""));

/** Reads the ways of the issues, again while the page is seen, and soon after a crew session starts or ends a run. */
function useHistory(held: Held, repos: string, stir: string) {
	const read = held.can.read;
	const { overlap, error } = useAction(read);
	const [history, setHistory] = useState<readonly RepoHistory[]>();
	const load = useCallback(() => {
		if (read === undefined || document.visibilityState !== "visible") return;
		void overlap(async (ctx) => setHistory(await read.history({}, ctx)));
	}, [read, overlap]);
	// biome-ignore lint/correctness/useExhaustiveDependencies: another list of repositories is another history
	useEffect(() => {
		load();
		const timer = setInterval(load, AGAIN_MS);
		document.addEventListener("visibilitychange", load);
		return () => {
			clearInterval(timer);
			document.removeEventListener("visibilitychange", load);
		};
	}, [load, repos]);
	const [first] = useState(stir);
	useEffect(() => {
		if (stir === first) return;
		// What a run left on GitHub takes a moment to show there.
		const timer = setTimeout(load, 4_000);
		return () => clearTimeout(timer);
	}, [stir, first, load]);
	return { history, error };
}

type Flight = { readonly ref: string; readonly key: string; readonly back: boolean };

/**
 * What the map plays: the batch it is at (`Infinity`: now), and the blocks on their way. A play is `run`, so whatever
 * else is asked for ends it where it stands.
 */
function usePlayer(lines: { readonly current: ReadonlyMap<string, Line> }) {
	const still = useReducedMotion() === true;
	const [at, setAt] = useState(Number.POSITIVE_INFINITY);
	const [playing, setPlaying] = useState(false);
	const [flights, setFlights] = useState<readonly Flight[]>([]);
	const [landed, setLanded] = useState<ReadonlySet<string>>(new Set());
	const blocks = useRef(new Map<string, HTMLElement>());
	const run = useRef(0);
	const halt = useCallback(() => {
		run.current++;
		setPlaying(false);
		setFlights([]);
	}, []);
	useEffect(() => () => void run.current++, []);
	const seek = useCallback(
		(next: number) => {
			halt();
			setLanded(new Set());
			setAt(next);
		},
		[halt],
	);
	const travel = async ({ ref, key }: Flight, ms: number, goes: () => boolean) => {
		await frame();
		const points = lines.current.get(key)?.points;
		if (points === undefined) return;
		const length = lengthOf(points);
		const start = performance.now();
		for (;;) {
			const block = blocks.current.get(ref);
			if (!goes() || block === undefined) return;
			const time = Math.min(1, (performance.now() - start) / ms);
			const part = 1 - (1 - time) ** 2.2;
			const step = (value: number) => Math.round(value / 4) * 4;
			const [x, y] = along(points, part);
			block.style.transform = `translate(${step(x)}px, ${step(y)}px)`;
			for (const [index, pixel] of [...block.querySelectorAll<HTMLElement>("i")].entries()) {
				const behind = part - (20 + (index + 1) * 13) / length;
				const [tailX, tailY] = along(points, behind);
				pixel.style.opacity = behind > 0 ? "1" : "0";
				pixel.style.transform = `translate(${step(tailX) - step(x) - 4}px, ${step(tailY) - step(y) - 4}px)`;
			}
			if (time === 1) return;
			await frame();
		}
	};
	/** Plays `batches` from `from` on; `alone`: one issue's, slower. */
	const play = async (batches: readonly (readonly Move[])[], from: number, alone: boolean) => {
		const mine = ++run.current;
		const goes = () => run.current === mine;
		setPlaying(true);
		setLanded(new Set());
		setFlights([]);
		setAt(from);
		await wait(420);
		const pace = Math.min(1, STORY_MS / (batches.length * 640));
		for (let next = from + 1; goes() && next < batches.length; next++) {
			const batch = batches[next]!;
			const keyed = batch.flatMap((move) =>
				move.from === undefined ? [] : [{ ref: move.trail.ref, key: keyOf(move.from, move.to), back: move.back }],
			);
			// Many at once on one arrow would cover each other: those cards go straight to their places.
			const flying = keyed.filter(
				({ key }) => !still && lines.current.has(key) && keyed.filter((each) => each.key === key).length < 3,
			);
			setFlights(flying);
			setLanded(new Set(batch.map(({ trail }) => trail.ref)));
			setAt(next);
			await Promise.all(
				flying.map(async (flight, index) => {
					await wait(index * 230);
					await travel(flight, alone ? 640 : 480 * pace, goes);
					if (goes()) setFlights((all) => all.filter((each) => each !== flight));
				}),
			);
			if (!goes()) return;
			await wait(still ? 500 : flying.length === 0 ? 460 * pace : alone ? 260 : 150 * pace);
		}
		if (!goes()) return;
		setPlaying(false);
		setAt(Number.POSITIVE_INFINITY);
	};
	return { at, playing, flights, landed, blocks, halt, seek, play };
}

export function CaptainMap({ held, open }: { readonly held: Held; readonly open: (issue: string) => void }) {
	const { book, tracker } = held.data;
	const { t } = useMessages(messages);
	const crew = useCrew(book.home!, book);
	const rows = crew.rows ?? [];
	const busy = new Set(rows.filter((row) => markOf(row) === "working").map((row) => sessionOf(row.row) as string));
	const repos = tracker.repos.map(({ repo }) => repo).join(" ");
	const { history, error } = useHistory(held, repos, [...busy].sort().join(" "));
	const trails = useMemo(
		() => [...(history ?? []).flatMap((each) => each.trails), ...book.issues.map(localTrail)],
		[history, book.issues],
	);
	const [followed, setFollowed] = useState<string>();
	const [only, setOnly] = useState<Stuck["kind"]>();
	const sel = trails.find(({ ref }) => ref === followed);
	const newest = newestOf(trails);
	const batches = useMemo(
		() => batchesOf(sel === undefined ? trails : [sel], sel === undefined ? newest - SINCE_MS : 0),
		[trails, sel, newest],
	);
	const lines = useRef<ReadonlyMap<string, Line>>(new Map());
	const player = usePlayer(lines);
	const { at, playing, halt, seek, play } = player;

	// What is new since the last reading goes its way in front of the reader, unless they look at something else.
	const seen = useRef<number>(undefined);
	const latest = useRef({ at, playing, play, batches, followed });
	latest.current = { at, playing, play, batches, followed };
	useEffect(() => {
		if (history === undefined) return;
		const before = seen.current;
		seen.current = newest;
		const now = latest.current;
		if (before === undefined || newest <= before || now.playing || now.followed !== undefined) return;
		if (now.at !== Number.POSITIVE_INFINITY) return;
		const from = now.batches.findLastIndex((batch) => batch.every((move) => move.at <= before));
		if (from >= 0) void now.play(now.batches, from, false);
	}, [history, newest]);

	if (book.home === null) return null;
	if (trails.length === 0) {
		if (history === undefined && tracker.repos.length > 0 && error === undefined)
			return <output className={styles.quiet}>{t("loading")}</output>;
		return (
			<div className={styles.none} data-captain-map="none">
				<ErrorLine text={error} />
				<Problems history={history} />
				<EmptyState.Root>
					<EmptyState.Body>
						<EmptyState.Copy>
							<EmptyState.Title level={3}>{t("mapNone")}</EmptyState.Title>
							<EmptyState.Description>{t("mapNoneHint")}</EmptyState.Description>
						</EmptyState.Copy>
					</EmptyState.Body>
				</EmptyState.Root>
			</div>
		);
	}
	const index = Math.min(at, batches.length - 1);
	const follow = (ref: string | undefined) => {
		halt();
		setOnly(undefined);
		const trail = ref === followed ? undefined : trails.find((each) => each.ref === ref);
		setFollowed(trail?.ref);
		seek(Number.POSITIVE_INFINITY);
		// Its card opens first.
		if (trail !== undefined && trail.steps.length > 1)
			setTimeout(() => {
				if (latest.current.followed === trail.ref) void latest.current.play(latest.current.batches, 0, true);
			}, 520);
	};
	const stuck = [...new Set(trails.flatMap((each) => (needsPerson(each.stuck) ? [each.stuck!.kind] : [])))];
	return (
		<MotionConfig reducedMotion="user" transition={SPRING}>
			<div className={styles.map} data-captain-map={playing ? "playing" : "still"}>
				<ErrorLine text={error} />
				<Problems history={history} />
				{stuck.map((kind) => (
					<Waiting
						count={trails.filter((each) => each.stuck?.kind === kind).length}
						key={kind}
						kind={kind}
						on={only === kind}
						press={() => {
							setFollowed(undefined);
							seek(Number.POSITIVE_INFINITY);
							setOnly(only === kind ? undefined : kind);
						}}
					/>
				))}
				{batches.length < 2 ? null : (
					<Timeline
						at={index}
						batches={batches}
						key={followed}
						playing={playing}
						seek={seek}
						toggle={() => {
							if (playing) return halt();
							setOnly(undefined);
							void play(batches, index === batches.length - 1 ? 0 : index, sel !== undefined);
						}}
					/>
				)}
				<Board
					batches={batches}
					busy={
						new Set(
							[...tracker.work, ...book.issues.map(({ id, session }) => ({ ref: `#${id}`, session }))].flatMap(
								({ ref, session }) => (session !== null && busy.has(session) ? [ref] : []),
							),
						)
					}
					follow={follow}
					index={index}
					lines={lines}
					many={tracker.repos.length > 1}
					only={only}
					open={open}
					player={player}
					sel={sel}
					trails={trails}
				/>
				{history?.some(({ more }) => more) ? <p className={styles.quiet}>{t("mapMore")}</p> : null}
			</div>
		</MotionConfig>
	);
}

/** What GitHub did not answer, and since when what shows holds. */
function Problems({ history }: { readonly history: readonly RepoHistory[] | undefined }) {
	const { t } = useMessages(messages);
	return history?.map(({ repo, problem, at }) =>
		problem === null ? null : (
			<output className={styles.problem} data-captain-map-problem={problem.kind} key={repo}>
				{t("githubProblem", problem.kind)} {at === null ? t("neverRead") : t("mapStale", at)}
			</output>
		),
	);
}

/** What waits for a person, and which issues it holds. */
function Waiting({
	kind,
	count,
	on,
	press,
}: {
	readonly kind: Stuck["kind"];
	readonly count: number;
	readonly on: boolean;
	readonly press: () => void;
}) {
	const { t } = useMessages(messages);
	const [title, more] =
		kind === "billing"
			? [t("wait_billing"), t("wait_billing_more", count)]
			: kind === "question"
				? [t("wait_question", count), t("wait_question_more")]
				: [t("wait_failed", count), t("wait_failed_more")];
	return (
		<section aria-label={t("waitsForYou")} className={styles.waiting} data-captain-waiting={kind}>
			<div>
				<strong>{title}</strong>
				<p>{more}</p>
			</div>
			<Button aria-pressed={on} hierarchy="secondary" onClick={press} semantic="neutral">
				{t(on ? "showAll" : "showWhich")}
			</Button>
		</section>
	);
}

const DAY = { day: "numeric", month: "numeric" } as const;
const HOUR = { hour: "2-digit", minute: "2-digit" } as const;

/** The time the map is at: played, or dragged along. */
function Timeline({
	batches,
	at,
	playing,
	toggle,
	seek,
}: {
	readonly batches: readonly (readonly Move[])[];
	readonly at: number;
	readonly playing: boolean;
	readonly toggle: () => void;
	readonly seek: (at: number) => void;
}) {
	const { t } = useMessages(messages);
	const last = batches.length - 1;
	const now = at === last;
	const place = (index: number) => (index / last) * 100;
	const x = useSpring(place(at), { stiffness: 320, damping: 34 });
	const past = useRef<HTMLSpanElement>(null);
	const marker = useRef<HTMLSpanElement>(null);
	const [dragged, setDragged] = useState(false);
	const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
	const to = place(at);
	useEffect(() => x.set(to), [x, to]);
	useLayoutEffect(() => {
		const draw = (value: number) => {
			const part = `${Math.max(0, Math.min(100, value))}%`;
			if (past.current !== null) past.current.style.inlineSize = part;
			if (marker.current !== null) marker.current.style.insetInlineStart = part;
		};
		draw(x.get());
		return x.on("change", draw);
	}, [x]);
	useEffect(() => () => clearTimeout(rest.current), []);
	const time = batches[at]!.at(-1)?.at ?? 0;
	const [day, hour] = [formatTime(time, DAY), formatTime(time, HOUR)];
	return (
		<div className={styles.timeline}>
			<Button data-captain-map-play="" onClick={toggle}>
				{t(playing ? "pause" : now ? "play" : "resume")}
			</Button>
			<div className={styles.track}>
				<span className={styles.past} ref={past} />
				{batches.map((batch, index) => (
					<i
						data-back={batch.some(({ back }) => back) ? "" : undefined}
						// biome-ignore lint/suspicious/noArrayIndexKey: a batch is its place in time
						key={index}
						style={{ insetInlineStart: `${place(index)}%` }}
					/>
				))}
				<span className={styles.marker} ref={marker}>
					<WorkingMark working={playing || dragged} />
				</span>
				<input
					aria-label={t("moment")}
					aria-valuetext={now ? t("today") : `${day} ${hour}`}
					data-captain-map-moment=""
					max={last}
					min={0}
					onChange={(event) => {
						setDragged(true);
						clearTimeout(rest.current);
						rest.current = setTimeout(() => setDragged(false), 350);
						seek(Number(event.target.value));
					}}
					type="range"
					value={at}
				/>
			</div>
			<time className={styles.when} data-captain-map-when="">
				<b>{now ? t("today") : day}</b>
				{now ? null : hour}
			</time>
		</div>
	);
}

function Board({
	trails,
	batches,
	index,
	sel,
	only,
	busy,
	many,
	player,
	lines,
	follow,
	open,
}: {
	readonly trails: readonly Trail[];
	readonly batches: readonly (readonly Move[])[];
	readonly index: number;
	readonly sel: Trail | undefined;
	readonly only: Stuck["kind"] | undefined;
	/** The refs of the issues a crew session works on right now. */
	readonly busy: ReadonlySet<string>;
	readonly many: boolean;
	readonly player: ReturnType<typeof usePlayer>;
	readonly lines: { current: ReadonlyMap<string, Line> };
	readonly follow: (ref: string | undefined) => void;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const { playing, flights, landed, blocks } = player;
	const now = index === batches.length - 1;
	const reached = useMemo(() => {
		const steps = new Map(stepsAt(batches, index));
		if (sel !== undefined)
			for (const trail of trails) if (trail !== sel) steps.set(trail.ref, trail.steps.length - 1);
		return steps;
	}, [batches, index, sel, trails]);
	const [unfolded, setUnfolded] = useState<ReadonlySet<Stage>>(new Set());
	const board = useRef<HTMLDivElement>(null);
	const [width, setWidth] = useState(WIDE);
	const [drawn, setDrawn] = useState<readonly Line[]>([]);
	const narrow = width < WIDE;
	const measure = useCallback(() => {
		const element = board.current;
		if (element === null) return;
		const wide = element.offsetWidth;
		setWidth((before) => (before === wide ? before : wide));
		const boxes: Partial<Record<Stage, Box>> = {};
		for (const box of element.querySelectorAll<HTMLElement>("[data-stage]")) {
			const { offsetLeft: left, offsetTop: top, offsetWidth, offsetHeight } = box;
			boxes[box.dataset.stage as Stage] = { left, right: left + offsetWidth, top, bottom: top + offsetHeight };
		}
		const next = linesOf(boxes, element.dataset.narrow !== undefined);
		lines.current = new Map(next.map((line) => [line.key, line]));
		setDrawn((before) => (JSON.stringify(before) === JSON.stringify(next) ? before : next));
	}, [lines]);
	useLayoutEffect(measure);
	useEffect(() => {
		const sized = new ResizeObserver(measure);
		if (board.current !== null) sized.observe(board.current);
		return () => sized.disconnect();
	}, [measure]);

	const stageOf = ({ ref, steps }: Trail) => steps[reached.get(ref) ?? -1]?.stage;
	const sinceOf = ({ ref, steps }: Trail) => steps[reached.get(ref) ?? 0]!.at;
	const flying = new Set(flights.map(({ ref }) => ref));
	const passed = (sel?.steps ?? []).slice(1).map(({ stage }, at) => keyOf(sel!.steps[at]!.stage, stage));
	const room = narrow ? 3 : 4;
	const clock = now ? undefined : batches[index]!.at(-1)?.at;
	// The design shows for whoever has one.
	const stages = DRAWN.filter(
		(stage) => stage !== "design" || trails.some(({ steps }) => steps.some((s) => s.stage === stage)),
	);
	const step = sel === undefined ? undefined : reached.get(sel.ref);
	const beside = width >= WIDEST;
	return (
		<div className={styles.board} data-beside={sel !== undefined && beside ? "" : undefined}>
			<div
				className={styles.stages}
				data-following={sel === undefined ? undefined : ""}
				data-narrow={narrow ? "" : undefined}
				ref={board}
			>
				{sel === undefined ? (
					<motion.div animate={{ opacity: 1 }} className={styles.intro} initial={{ opacity: 0 }} key="intro">
						<Heading level={2} size={6}>
							{t(playing ? "mapPlaying" : "mapTitle")}
						</Heading>
						<p>{t(playing ? "mapPlayingHint" : "mapHint")}</p>
					</motion.div>
				) : (
					<Followed follow={follow} key={sel.ref} many={many} open={open} trail={sel} />
				)}
				{stages.map((stage) => {
					const here = trails.filter((trail) => stageOf(trail) === stage);
					const weight = (trail: Trail) =>
						(trail === sel ? 8 : 0) +
						(landed.has(trail.ref) ? 4 : 0) +
						(only !== undefined && trail.stuck?.kind === only ? 2 : 0);
					const cards = here
						.filter(({ ref }) => !flying.has(ref))
						.sort((a, b) => weight(b) - weight(a) || sinceOf(b) - sinceOf(a));
					const all = unfolded.has(stage);
					const shown = all
						? cards.length
						: Math.max(room, only === undefined ? 0 : cards.filter((each) => each.stuck?.kind === only).length);
					const works =
						BUSY.includes(stage) &&
						here.some(
							(trail) => (playing && (sel === undefined || trail === sel)) || (now && busy.has(trail.ref)),
						);
					return (
						<section
							aria-label={t(`stage_${stage}`)}
							className={styles.stage}
							data-passed={sel?.steps.some((each) => each.stage === stage) ? "" : undefined}
							data-stage={stage}
							data-works={works ? "" : undefined}
							key={stage}
						>
							<header>
								<Heading level={3} size={6}>
									{t(`stage_${stage}`)}
								</Heading>
								<motion.b
									animate={{ y: 0, opacity: 1 }}
									data-captain-map-count={here.length}
									initial={{ y: -7, opacity: 0 }}
									key={here.length}
									transition={QUICK}
								>
									{here.length}
								</motion.b>
							</header>
							<p>{t(`about_${stage}`)}</p>
							<div className={styles.cards}>
								{cards.slice(0, shown).map((trail) => (
									<Card
										clock={trail === sel || sel === undefined ? clock : undefined}
										dim={only !== undefined && trail.stuck?.kind !== only}
										follow={follow}
										key={trail.ref}
										landed={landed.has(trail.ref)}
										name={shortOf(trail.ref, many)}
										on={trail === sel}
										since={sinceOf(trail)}
										trail={trail}
										upTo={reached.get(trail.ref) ?? 0}
										waits={now && needsPerson(trail.stuck)}
									/>
								))}
								{cards.length > shown || (all && cards.length > room) ? (
									<motion.button
										className={styles.more}
										layout="position"
										onClick={() => {
											const next = new Set(unfolded);
											if (!next.delete(stage)) next.add(stage);
											setUnfolded(next);
										}}
										type="button"
									>
										{all ? t("showLess") : t("showMore", cards.length - shown)}
									</motion.button>
								) : null}
								{here.length === 0 ? (
									<span className={styles.nothing}>
										{t(
											stage === "merge"
												? "empty_merge"
												: stage === "design"
													? "empty_design"
													: "empty_other",
										)}
									</span>
								) : null}
							</div>
						</section>
					);
				})}
				<Lines drawn={drawn} passed={passed} t={t} />
				{flights.map(({ ref, key, back }) => {
					const [x, y] = lines.current.get(key)?.points[0] ?? [0, 0];
					return (
						<div
							className={styles.flight}
							key={ref}
							ref={(element) => {
								if (element === null) blocks.current.delete(ref);
								else blocks.current.set(ref, element);
							}}
							style={{ transform: `translate(${x}px, ${y}px)` }}
						>
							<i />
							<i />
							<i />
							<motion.span
								className={styles.block}
								data-back={back ? "" : undefined}
								layout="position"
								layoutId={ref}
							>
								{shortOf(ref, many)}
							</motion.span>
						</div>
					);
				})}
			</div>
			<AnimatePresence>
				{sel === undefined ? null : <History at={playing ? step : undefined} key={sel.ref} trail={sel} />}
			</AnimatePresence>
		</div>
	);
}

/** The arrows. What they say the stages say too, so only the eye gets them. */
function Lines({
	drawn,
	passed,
	t,
}: {
	readonly drawn: readonly Line[];
	readonly passed: readonly string[];
	readonly t: Words;
}) {
	return (
		<svg aria-hidden="true" className={styles.lines}>
			{drawn.map(({ key, points, angle, back, says, word }) => {
				const times = passed.filter((each) => each === key).length;
				const [endX, endY] = points.at(-1)!;
				const reach = { 0: [8, 0], 90: [0, 8], [-90]: [0, -8], 180: [-8, 0] }[angle] ?? [0, 0];
				return (
					<g data-back={back ? "" : undefined} data-passed={times > 0 ? "" : undefined} key={key}>
						<path className={styles.line} d={`M${points.map(([x, y]) => `${x} ${y}`).join("L")}`} />
						<path
							className={styles.head}
							d="M0 0L-10 -6V6Z"
							transform={`translate(${endX + reach[0]!} ${endY + reach[1]!}) rotate(${angle})`}
						/>
						{says === undefined || word === undefined ? null : (
							<text textAnchor={word.anchor} x={word.at[0]} y={word.at[1]}>
								{t(says)}
								{times > 1 ? t("times", times) : ""}
							</text>
						)}
					</g>
				);
			})}
		</svg>
	);
}

const backsOf = (steps: readonly Step[]) =>
	steps.filter(({ cause }) => cause === "returned" || cause === "rejected").length;

function Card({
	trail,
	name,
	on,
	dim,
	waits,
	landed,
	since,
	clock,
	upTo,
	follow,
}: {
	readonly trail: Trail;
	readonly name: string;
	readonly on: boolean;
	readonly dim: boolean;
	readonly waits: boolean;
	readonly landed: boolean;
	readonly since: number;
	/** The time the map is at; `undefined`: now. */
	readonly clock: number | undefined;
	readonly upTo: number;
	readonly follow: (ref: string) => void;
}) {
	const { t } = useMessages(messages);
	const backs = backsOf(trail.steps.slice(0, upTo + 1));
	return (
		<motion.div
			animate={{ opacity: dim ? 0.3 : 1 }}
			className={styles.card}
			data-landed={landed ? "" : undefined}
			data-on={on ? "" : undefined}
			initial={false}
			layout="position"
			layoutId={trail.ref}
		>
			{on ? null : <motion.span className={styles.seed} layoutId={`open ${trail.ref}`} />}
			<button
				aria-pressed={on}
				data-captain-map-issue={trail.ref}
				onClick={() => follow(trail.ref)}
				title={trail.title}
				type="button"
			>
				<span className={styles.dot} data-waits={waits ? "" : undefined} />
				<span className={styles.title}>
					<b>{name}</b> {trail.title.trim() === "" ? t("noTitle") : trail.title}
				</span>
				<span className={styles.since}>
					{backs === 0 ? null : <span title={t("wentBack", backs)}>↺{backs} </span>}
					{since === 0 || clock !== undefined ? null : <TimeAgo at={since as EpochMs} />}
				</span>
			</button>
		</motion.div>
	);
}

/** Why it doesn't go on, in words. */
function stuckWords(stuck: Stuck, many: boolean, t: Words): string {
	switch (stuck.kind) {
		case "checks":
			return t("stuck_checks", stuck.names.join(", "));
		case "blocked":
			return t("stuck_blocked", stuck.by.map((ref) => shortOf(ref, many)).join(", "));
		default:
			return t(`stuck_${stuck.kind}`);
	}
}

/** The issue followed: its card, grown. */
function Followed({
	trail,
	many,
	follow,
	open,
}: {
	readonly trail: Trail;
	readonly many: boolean;
	readonly follow: (ref: string | undefined) => void;
	readonly open: (issue: string) => void;
}) {
	const { t } = useMessages(messages);
	const { ref, title, steps, stuck, pull, url } = trail;
	const last = steps.at(-1)!;
	const backs = backsOf(steps);
	return (
		<motion.div className={styles.followed} data-captain-map-followed={ref} layoutId={`open ${ref}`}>
			<motion.div animate={{ opacity: 1 }} initial={{ opacity: 0 }} layout="position" transition={{ delay: 0.08 }}>
				<Heading level={2} size={6}>
					{shortOf(ref, many)} {title}
				</Heading>
				<p>
					{t(`stage_${last.stage}`)}
					{last.at === 0 ? null : (
						<>
							{" · "}
							<TimeAgo at={last.at as EpochMs} />
						</>
					)}
					{backs === 0 ? null : ` · ${t("wentBack", backs)}`}
				</p>
				{stuck === null ? null : (
					<p className={styles.why} data-waits={needsPerson(stuck) ? "" : undefined}>
						{stuckWords(stuck, many, t)}
					</p>
				)}
				<div className={styles.acts}>
					<Button
						data-captain-map-close=""
						density="compact"
						hierarchy="secondary"
						onClick={() => follow(undefined)}
						semantic="neutral"
					>
						{t("closeIssue")}
					</Button>
					<Button
						density="compact"
						hierarchy="secondary"
						onClick={() => open(url === "" ? ref.slice(1) : ref)}
						semantic="neutral"
					>
						{t("issueDetail")}
					</Button>
					{pull === null ? null : (
						<a href={pull.url} rel="noreferrer" target="_blank">
							PR #{pull.number}
						</a>
					)}
				</div>
			</motion.div>
		</motion.div>
	);
}

function History({ trail, at }: { readonly trail: Trail; readonly at: number | undefined }) {
	const { t } = useMessages(messages);
	const steps = trail.steps.filter(({ at: time }) => time !== 0);
	if (steps.length === 0) return null;
	return (
		<motion.aside
			animate={{ opacity: 1, y: 0 }}
			className={styles.history}
			exit={{ opacity: 0, transition: { duration: 0.12 } }}
			initial={{ opacity: 0, y: 10 }}
		>
			<Heading level={3} size={6}>
				{t("history")}
			</Heading>
			<ol>
				{steps.map(({ stage, cause, at: time }, index) => (
					<motion.li
						animate={{ opacity: 1, y: 0 }}
						data-back={cause === "returned" || cause === "rejected" ? "" : undefined}
						data-guessed={cause === null ? "" : undefined}
						data-now={index === at ? "" : undefined}
						initial={{ opacity: 0, y: 6 }}
						// biome-ignore lint/suspicious/noArrayIndexKey: a step is its place in the way
						key={index}
						transition={{ ...QUICK, delay: Math.min(index, 14) * 0.025 }}
					>
						{cause === null
							? t(`must_${stage as "ready" | "work" | "design" | "verify" | "merge"}`)
							: t(`did_${cause}`)}
						<small>{cause === null ? t("noDate") : formatTime(time, { ...DAY, ...HOUR })}</small>
					</motion.li>
				))}
			</ol>
		</motion.aside>
	);
}

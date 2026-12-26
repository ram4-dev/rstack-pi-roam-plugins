// A battle: the scene, what is being told, and what to do next. It draws what the server says and asks for the rest.
import { Button } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type CSSProperties, type RefObject, useEffect, useEffectEvent, useRef, useState } from "react";
import { About, useAbout } from "./about.tsx";
import { Art } from "./art.tsx";
import styles from "./battle.module.css";
import { type Play, secondsTo, useNow } from "./clock.ts";
import { colorOf } from "./colors.ts";
import type { Event, FarView, Match, Pick, Shown, View, Who } from "./contract.ts";
import { LASTS } from "./engine.ts";
import { messages } from "./messages.ts";
import { shown } from "./names.ts";
import { FarSwitch } from "./other-pis.tsx";
import { framesOf, type Scene, settled } from "./replay.ts";
import { type Language, nameOf, TypeChip } from "./types.tsx";

const TURN_SECONDS = 30;

type Props = {
	readonly match: Match;
	readonly play: Play;
	readonly types: View["types"];
	readonly ahead: number;
	readonly lang: Language;
	/** Of one with another Pi. */
	readonly far: FarView | undefined;
};

/** What to draw now: each turn is told step by step; one that was there when the page opened, already told. */
function useScene(match: Match): { readonly scene: Scene; readonly telling: boolean } {
	const [last, setLast] = useState({ at: match.at, scene: settled(match) });
	const [scene, setScene] = useState<Scene | undefined>(undefined);
	const tell = useEffectEvent((done: (timer: ReturnType<typeof setTimeout>) => void) => {
		const frames = framesOf(last.scene, match, (kind) => LASTS[kind]);
		const step = (at: number) => {
			const frame = frames[at];
			if (frame === undefined) {
				setLast({ at: match.at, scene: settled(match) });
				setScene(undefined);
				return;
			}
			setScene(frame.scene);
			done(setTimeout(() => step(at + 1), frame.ms));
		};
		step(0);
	});
	useEffect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;
		if (match.at !== last.at)
			tell((next) => {
				timer = next;
			});
		return () => clearTimeout(timer);
	}, [match.at, last.at]);
	const telling = match.at !== last.at;
	return { scene: scene ?? (telling ? last.scene : settled(match)), telling };
}

/** What just came in takes the focus, if what had it went away: the keyboard goes on from here. */
function useFocusHere(ref: RefObject<HTMLElement | null>): void {
	useEffect(() => {
		if (document.activeElement === null || document.activeElement === document.body)
			ref.current?.focus({ preventScroll: true });
	}, [ref]);
}

export function Fight({ match, play, types, ahead, lang, far }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const { scene, telling } = useScene(match);
	const [sure, setSure] = useState(false);
	const { id, turn, you, rival, end } = match;
	const cut = far !== undefined && far.line !== "on";
	const choosing = !telling && end === null && !match.chose && !action.pending && !cut;
	const now = useNow(ahead, end === null);
	const rivalName = rival.machine ? t("machine") : shown(rival.name);
	const mine = you.team[scene.active.you] ?? null;
	const bench = you.team.find((each) => each !== null && !each.active) ?? null;
	const choose = (pick: Pick) => {
		if (choosing) void action.run((ctx) => play.choose({ match: id, turn, pick }, ctx));
	};
	const pressed = useEffectEvent((event: KeyboardEvent) => {
		const { target, key, ctrlKey, metaKey, altKey, repeat } = event;
		if (ctrlKey || metaKey || altKey || repeat || sure) return;
		if (target instanceof Element && target.closest("input, textarea, [contenteditable], [role=dialog]") !== null)
			return;
		const at = Number(key) - 1;
		if (mine?.moves[at] !== undefined) choose(`${at}` as Pick);
	});
	useEffect(() => {
		window.addEventListener("keydown", pressed);
		return () => window.removeEventListener("keydown", pressed);
	}, []);
	const keepOn = useRef<HTMLButtonElement>(null);
	const giveUp = useRef<HTMLButtonElement>(null);
	// Each takes the place of the other: the focus goes with it.
	const asked = useRef(sure);
	useEffect(() => {
		if (asked.current === sure) return;
		asked.current = sure;
		(sure ? keepOn : giveUp).current?.focus({ preventScroll: true });
	}, [sure]);
	const about = useAbout();
	const read = typeof about.open === "number" ? mine?.moves[about.open] : undefined;
	const fight = useRef<HTMLElement>(null);
	useFocusHere(fight);
	const left = secondsTo(match.endsAt, now);
	const goneIn = secondsTo(match.goneAt, now);
	const said = telling ? (
		<Said event={scene.event} lang={lang} match={match} rivalName={rivalName} scene={scene} />
	) : null;
	return (
		<section
			className={styles.fight}
			data-battle-fight={end === null ? "on" : "over"}
			data-battle-turn={turn}
			ref={fight}
			tabIndex={-1}
		>
			<Stage lang={lang} match={match} rivalName={rivalName} scene={scene} types={types} />
			<div className={styles.say}>
				<p aria-live="polite" data-battle-said="">
					{said ??
						(end !== null ? null : match.chose ? t("waiting", rivalName) : t("choose", mine?.name[lang] ?? ""))}
				</p>
				{end === null && !telling ? (
					<span
						aria-label={t("timeLeft", left)}
						className={styles.clock}
						data-low={left <= 8 ? "" : undefined}
						role="timer"
					>
						<span className={styles.bar}>
							<span style={{ inlineSize: `${Math.min(100, (left / TURN_SECONDS) * 100)}%` }} />
						</span>
						{left}
					</span>
				) : null}
			</div>
			{match.goneAt !== 0 && !telling ? (
				<output className={styles.gone} data-battle-gone="">
					{t("gone", rivalName, goneIn)}
				</output>
			) : null}
			{far === undefined ? null : <OfFar far={far} lang={lang} match={match} play={play} />}
			{end !== null && !telling ? (
				<Result match={match} play={play} rivalName={rivalName} />
			) : (
				<>
					<div className={styles.choices}>
						{(mine?.moves ?? []).map((move, at) => (
							// Reading what it does is apart from choosing it: a finger, or the keyboard, can't take one for the other.
							<div
								className={styles.choiceBox}
								// biome-ignore lint/suspicious/noArrayIndexKey: its place is what it is, so the focus stays when another comes in.
								key={at}
								style={{ "--type": colorOf(move.type, types) } as CSSProperties}
							>
								<button
									className={styles.choice}
									data-battle-move={at}
									// Never `disabled`: it would lose the focus, turn after turn.
									aria-disabled={!choosing}
									onClick={() => choose(`${at}` as Pick)}
									type="button"
								>
									<span className={styles.moveName}>{move.name[lang]}</span>
									<span className={styles.choiceMore}>
										<TypeChip lang={lang} type={move.type} types={types} />
										<span title={`${t("power")} · ${t("accuracy")}`}>
											{move.power} · {move.accuracy}%
										</span>
										<Effect effect={move.effect} />
									</span>
								</button>
								<button
									aria-label={t("aboutMove", move.name[lang])}
									className={styles.info}
									type="button"
									{...about.props(at)}
								>
									<span aria-hidden="true">i</span>
								</button>
							</div>
						))}
					</div>
					<div className={styles.buttons}>
						<Button
							data-battle-change=""
							hierarchy="secondary"
							disabled={!choosing || bench === null || bench.hp === 0}
							focusableWhenDisabled
							onClick={() => choose("change")}
						>
							{bench === null || bench.hp === 0 ? t("changeNo") : t("change", bench.name[lang])}
						</Button>
						<button className={styles.infoAbility} type="button" {...about.props("ability")}>
							{t("aboutAbility")}
							<span aria-hidden="true" className={styles.infoMark}>
								i
							</span>
						</button>
						{sure ? (
							<span className={styles.sure}>
								{t("giveUpSure")}
								<Button
									data-battle-give-up-yes=""
									hierarchy="secondary"
									onClick={() => action.run((ctx) => play.giveUp({ match: id }, ctx))}
									semantic="negative"
								>
									{t("giveUpYes")}
								</Button>
								<Button hierarchy="secondary" onClick={() => setSure(false)} ref={keepOn}>
									{t("keepOn")}
								</Button>
							</span>
						) : (
							<Button data-battle-give-up="" hierarchy="tertiary" onClick={() => setSure(true)} ref={giveUp}>
								{t("giveUp")}
							</Button>
						)}
					</div>
					{about.open !== undefined && mine !== null ? (
						<About
							creature={Number(mine.art)}
							facts={read && t("moveFacts", nameOf(read.type, types, lang), read.power, read.accuracy)}
							id={about.id}
							key={`${mine.art}-${about.open}`}
							lang={lang}
							named
							play={play}
							which={about.open}
						/>
					) : null}
				</>
			)}
			{far !== undefined && end === null ? <FarSwitch far={far} play={play} /> : null}
			<ErrorLine text={action.error} />
		</section>
	);
}

/** What there is to know of a battle with another Pi. */
function OfFar(props: { readonly far: FarView; readonly match: Match; readonly play: Play; readonly lang: Language }) {
	const { far, match, play, lang } = props;
	const { t } = useMessages(messages);
	const action = useAction(play);
	const [one, two] = far.theirs;
	if (far.line !== "on" && match.end === null)
		return (
			<div className={styles.seeking} data-battle-lost="">
				<output className={styles.gone}>{t("farLost")}</output>
				<Button hierarchy="secondary" onClick={() => action.run((ctx) => play.leave({ match: match.id }, ctx))}>
					{t("farQuit")}
				</Button>
			</div>
		);
	if (match.end !== null) return null;
	return (
		<p className={styles.quiet} data-battle-theirs="">
			{one === undefined || two === undefined ? null : t("farTheirs", shown(match.rival.name), one[lang], two[lang])}
		</p>
	);
}

function Effect({ effect }: { readonly effect: number }) {
	const { t } = useMessages(messages);
	if (effect === 1) return null;
	const [kind, words] =
		effect === 0
			? (["none", t("effectNone")] as const)
			: effect > 1
				? (["strong", t("effectStrong")] as const)
				: (["weak", t("effectWeak")] as const);
	return (
		<span className={styles.effect} data-effect={kind}>
			{words}
		</span>
	);
}

type StageProps = Shared & { readonly scene: Scene; readonly rivalName: string };
type Shared = { readonly match: Match; readonly types: View["types"]; readonly lang: Language };
function Stage({ match, scene, types, lang, rivalName }: StageProps) {
	const { event, landed } = scene;
	const movesNow = (who: Who): string | undefined => {
		if (event === undefined) return undefined;
		const own = event.who === who;
		if (event.kind === "attack") {
			if (own) return landed ? undefined : "attacks";
			return landed && event.hit && event.effect > 0 ? "hit" : undefined;
		}
		return own ? { in: "enters", faint: "falls", late: undefined }[event.kind] : undefined;
	};
	const fighter = (who: Who): Shown | null => match[who].team[scene.active[who]] ?? null;
	const strike = event?.kind === "attack" && landed && event.hit && event.effect > 0 ? event : undefined;
	return (
		<div
			className={styles.stage}
			data-battle-stage=""
			data-shake={strike !== undefined && (strike.effect > 1 || strike.critical) ? "" : undefined}
		>
			<div aria-hidden="true" className={styles.sky} />
			{(["rival", "you"] as const).map((who) => {
				const one = fighter(who);
				const hp = scene.hp[who][scene.active[who]] ?? 0;
				return (
					<div className={styles.side} data-who={who} key={who}>
						<div
							className={styles.creature}
							data-does={
								hp === 0 && event?.kind !== "faint"
									? event === undefined || event.who !== who
										? "down"
										: movesNow(who)
									: movesNow(who)
							}
							key={`${who}${scene.active[who]}`}
						>
							{one === null ? <span className={styles.noArt} /> : <Art art={one.art} back={who === "you"} />}
							{strike !== undefined && strike.who !== who ? (
								<span
									className={styles.burst}
									data-strong={strike.effect > 1 || strike.critical ? "" : undefined}
									style={{ "--type": colorOf(strike.type, types) } as CSSProperties}
								/>
							) : null}
						</div>
						<Box
							hp={hp}
							lang={lang}
							name={who === "you" ? shown(match.you.name) : rivalName}
							one={one}
							player={match[who]}
							scene={scene}
							types={types}
							who={who}
						/>
					</div>
				);
			})}
		</div>
	);
}

function Box(props: {
	readonly who: Who;
	readonly one: Shown | null;
	readonly hp: number;
	readonly name: string;
	readonly player: Match["you"];
	readonly scene: Scene;
	readonly types: View["types"];
	readonly lang: Language;
}) {
	const { who, one, hp, name, player, scene, types, lang } = props;
	const { t } = useMessages(messages);
	const part = one === null ? 1 : hp / one.most;
	return (
		<div className={styles.box} data-battle-box={who}>
			<div className={styles.owner}>
				<span className={styles.rivalName}>{name}</span>
				<span className={styles.pips}>
					{player.team.map((_each, slot) => (
						<span data-out={(scene.hp[who][slot] ?? 1) === 0 ? "" : undefined} key={`${who}${slot === 0}`} />
					))}
				</span>
			</div>
			<div className={styles.boxName}>
				<strong>{one?.name[lang] ?? "…"}</strong>
				<span>{t("levelShort", player.level)}</span>
			</div>
			<div className={styles.chips}>
				{(one?.types ?? []).map((type) => (
					<TypeChip key={type} lang={lang} type={type} types={types} />
				))}
			</div>
			<div aria-hidden="true" className={styles.life} data-level={part > 0.5 ? "good" : part > 0.2 ? "low" : "bad"}>
				<span style={{ inlineSize: `${part * 100}%` }} />
			</div>
			<span className={styles.hp} data-battle-hp={hp}>
				{hp} / {one?.most ?? 0}
			</span>
		</div>
	);
}

function Said(props: {
	readonly event: Event | undefined;
	readonly match: Match;
	readonly scene: Scene;
	readonly rivalName: string;
	readonly lang: Language;
}) {
	const { event, match, scene, rivalName, lang } = props;
	const { t } = useMessages(messages);
	if (event === undefined) return null;
	const who = match[event.who].team[scene.active[event.who]]?.name[lang] ?? "";
	if (event.kind === "late") return event.who === "you" ? t("saidLateYou") : t("saidLateRival", rivalName);
	if (event.kind === "in") return t("saidIn", event.name[lang]);
	if (event.kind === "faint") return t("saidFaint", event.name[lang]);
	const came = !event.hit
		? t("saidMiss")
		: event.effect === 0
			? t("saidNone")
			: [
					...(event.critical ? [t("saidCritical")] : []),
					...(event.effect > 1 ? [t("saidStrong")] : event.effect < 1 ? [t("saidWeak")] : []),
				].join(" ");
	return (
		<>
			{t("saidUses", who, event.move[lang])}.{" "}
			{scene.landed && came !== "" ? (
				<strong data-battle-came={event.effect > 1 ? "strong" : event.effect < 1 ? "weak" : "same"}>{came}</strong>
			) : null}
		</>
	);
}

function Result({
	match,
	play,
	rivalName,
}: {
	readonly match: Match;
	readonly play: Play;
	readonly rivalName: string;
}) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const { id, end, again } = match;
	const result = useRef<HTMLOutputElement>(null);
	useFocusHere(result);
	if (end === null) return null;
	return (
		<output className={styles.end} data-battle-end={end.won ? "won" : "lost"} ref={result} tabIndex={-1}>
			<strong>{end.won ? t("won") : t("lost")}</strong>
			<span>{t(`why_${end.won ? "won" : "lost"}_${end.why}`)}</span>
			{match.rival.machine ? null : !again.there ? (
				<span>{t("againGone", rivalName)}</span>
			) : again.rival ? (
				<span data-battle-wants="">{t("againAsked", rivalName)}</span>
			) : again.you ? (
				<span>{t("againWaiting", rivalName)}</span>
			) : null}
			<span className={styles.buttons}>
				<Button
					data-battle-again=""
					disabled={!again.there || again.you || action.pending}
					hierarchy="primary"
					onClick={() => action.run((ctx) => play.again({ match: id }, ctx))}
				>
					{t("again")}
				</Button>
				<Button
					data-battle-back=""
					hierarchy="secondary"
					onClick={() => action.run((ctx) => play.leave({ match: id }, ctx))}
				>
					{t("back")}
				</Button>
			</span>
		</output>
	);
}

// The screen before and after a battle: your team, where your level comes from, and against whom.
import { Button } from "@earendil-works/elanor-react";
import {
	ErrorLine,
	InputRow,
	RowList,
	SwitchRow,
	type ThingSettingsProps,
	type ThingViewProps,
	useAction,
	useHeld,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { TitleBarTitle } from "@earendil-works/pi-roam/v1/web/chrome";
import { useEffect, useMemo, useState } from "react";
import { Art } from "./art.tsx";
import styles from "./battle.module.css";
import { type Play, secondsTo, useAhead, useNow } from "./clock.ts";
import { type ArenaKind, type Card, type FarView, Here, type View } from "./contract.ts";
import { movesOf } from "./engine.ts";
import { Fight } from "./fight.tsx";
import { HIGHEST, tokensFor } from "./level.ts";
import { messages } from "./messages.ts";
import { Pictures, usePictures } from "./pictures.ts";
import { BattleIcon } from "./rail.tsx";
import { type Language, TypeChip } from "./types.tsx";
import { cleanName } from "./wire.ts";

const NOTHING = [] as const;
/** Without anybody, how long until the machine is offered. */
const LONELY_MS = 20_000;

type Props = ThingViewProps<typeof ArenaKind, readonly ["view", "far"]>;
export function Game({ held, workspace, thing }: Props) {
	// Held while this is on screen: that is being here.
	useHeld(
		Here,
		useMemo(() => ({ workspace, thing }), [workspace, thing]),
		NOTHING,
	);
	const play = held.can.play;
	const pictures = usePictures(play);
	return play === undefined ? null : (
		<Pictures.Provider value={pictures}>
			<Playing held={held} play={play} />
		</Pictures.Provider>
	);
}

function Playing({ held, play }: { readonly held: Props["held"]; readonly play: Play }) {
	const { t } = useMessages(messages);
	const ahead = useAhead(play);
	const { view, far } = held.data;
	const lang = t("lang") as Language;
	// One that is going on, before one that ended.
	const isFar = far.match !== null && (view.match === null || view.match.end !== null);
	const match = isFar ? far.match : view.match;
	const types = isFar ? far.types : view.types;
	const settings = match === null ? <Settings held={held} /> : null;
	const narrow = useNarrowViewport();
	return (
		<div className={styles.page} data-battle-page="">
			{narrow ? <Title /> : null}
			<div className={styles.inside}>
				{match !== null ? (
					<Fight
						ahead={ahead}
						far={isFar ? far : undefined}
						key={match.id}
						lang={lang}
						match={match}
						play={play}
						types={types}
						wantedApi={view.api}
					/>
				) : !view.ready ? (
					<output className={styles.loading} data-battle-loading="">
						<strong>{t("loading")}</strong>
						{view.api ? <span>{t("firstTime")}</span> : null}
					</output>
				) : (
					<Home ahead={ahead} far={far} lang={lang} play={play} view={view} />
				)}
				{settings}
			</div>
		</div>
	);
}

/** The game's name in the reader's language, where the bar would show the arena's own, which is one for everybody. */
function Title() {
	const { t } = useMessages(messages);
	// The bar shows whichever came last, and Pi's own comes with the page: this waits for it.
	const [late, setLate] = useState(false);
	useEffect(() => setLate(true), []);
	return late ? <TitleBarTitle icon={<BattleIcon />} title={t("title")} /> : null;
}

type HomeProps = {
	readonly view: View;
	readonly far: FarView;
	readonly play: Play;
	readonly ahead: number;
	readonly lang: Language;
};
function Home({ view, far, play, ahead, lang }: HomeProps) {
	return (
		<>
			<Asked ahead={ahead} far={far} play={play} view={view} />
			<Level view={view} />
			<Rivals ahead={ahead} far={far} play={play} view={view} />
			<Team lang={lang} play={play} view={view} />
			<Past view={view} />
		</>
	);
}

function Level({ view: { level, tokens, sessions, counts } }: { readonly view: View }) {
	const { t } = useMessages(messages);
	const [from, to] = [tokensFor(level), tokensFor(level + 1)];
	const part = level >= HIGHEST ? 1 : Math.min(1, Math.max(0, (tokens - from) / (to - from)));
	return (
		<header className={styles.level} data-battle-level={level}>
			<strong className={styles.levelNumber}>{t("level", level)}</strong>
			<div className={styles.levelWhy}>
				<span>
					{!counts ? t("levelNoLimits") : tokens === 0 ? t("levelNone") : t("levelWhy", tokens, sessions)}
				</span>
				{counts && level < HIGHEST ? (
					<span className={styles.levelNext}>
						<span className={styles.bar}>
							<span style={{ inlineSize: `${Math.round(part * 100)}%` }} />
						</span>
						{t("levelNext", level + 1, to)}
					</span>
				) : null}
				{counts && tokens > 0 ? <span className={styles.quiet}>{t("levelMine")}</span> : null}
			</div>
		</header>
	);
}

/** Who challenges you: over everything else wherever the page is at, as it stands only for a while. */
function Asked({ view, far, play, ahead }: Omit<HomeProps, "lang">) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const asked = [...view.asked, ...far.asked];
	const now = useNow(ahead, asked.length > 0);
	return (
		<>
			{asked.map(({ person, name, level, until }) => (
				<div className={styles.asked} data-battle-asked={name} key={person} role="alert">
					<strong>{person.startsWith("far:") ? t("askedFar", name) : t("asked", name, level)}</strong>
					<span className={styles.quiet}>{secondsTo(until, now)} s</span>
					<span className={styles.buttons}>
						<Button
							data-battle-accept=""
							hierarchy="primary"
							onClick={() => action.run((ctx) => play.answer({ person, yes: true }, ctx))}
						>
							{t("accept")}
						</Button>
						<Button
							hierarchy="secondary"
							onClick={() => action.run((ctx) => play.answer({ person, yes: false }, ctx))}
						>
							{t("decline")}
						</Button>
					</span>
				</div>
			))}
			<ErrorLine text={action.error} />
		</>
	);
}

function Rivals({ view, far, play, ahead }: Omit<HomeProps, "lang">) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const seeking = view.seeking || far.seeking;
	const seekers = [...view.seekers, ...far.seekers];
	const asking = view.asking ?? far.asking;
	const refused = view.refused || far.refused;
	const now = useNow(ahead, seeking !== 0 || asking !== null);
	const lonely = seeking !== 0 && now - seeking >= LONELY_MS;
	const machine = (
		<Button
			data-battle-machine=""
			disabled={action.pending}
			hierarchy={lonely ? "primary" : "secondary"}
			onClick={() => action.run((ctx) => play.machine(ctx))}
		>
			{t("playMachine")}
		</Button>
	);
	if (far.preparing !== null) {
		const { id, name } = far.preparing;
		return (
			<section className={styles.panel} data-battle-rivals="">
				<h2>{t("rivals")}</h2>
				<div className={styles.seeking} data-battle-preparing="">
					<output>{t("farPreparing", name)}</output>
					<Button hierarchy="secondary" onClick={() => action.run((ctx) => play.giveUp({ match: id }, ctx))}>
						{t("farCancel")}
					</Button>
				</div>
			</section>
		);
	}
	return (
		<section className={styles.panel} data-battle-rivals="">
			<h2>{t("rivals")}</h2>
			{seeking === 0 ? (
				<div className={styles.buttons}>
					<Button
						data-battle-seek=""
						disabled={action.pending || asking !== null}
						hierarchy="primary"
						onClick={() => action.run((ctx) => play.seek({ on: true }, ctx))}
					>
						{t("seek")}
					</Button>
					{machine}
				</div>
			) : (
				<div className={styles.seeking} data-battle-seeking="">
					<output>
						{lonely ? t("seekNobody") : t("seeking", Math.max(0, Math.floor((now - seeking) / 1000)))}
					</output>
					<span className={styles.buttons}>
						{lonely ? machine : null}
						<Button hierarchy="secondary" onClick={() => action.run((ctx) => play.seek({ on: false }, ctx))}>
							{t("seekStop")}
						</Button>
					</span>
				</div>
			)}
			<h3>{t("seekers")}</h3>
			{seekers.length === 0 ? <p className={styles.quiet}>{seeking === 0 ? t("nobody") : t("nobodyElse")}</p> : null}
			<ul className={styles.list}>
				{seekers.map(({ person, name, level }) => (
					<li data-battle-seeker={name} key={person}>
						<span className={styles.seeker}>
							<span className={styles.rivalName}>{name}</span>
							<span className={styles.quiet}>
								{person.startsWith("far:") ? t("farEven") : t("levelShort", level)}
							</span>
						</span>
						<Button
							aria-label={t("challengeOne", name)}
							density="compact"
							hierarchy="secondary"
							disabled={action.pending || asking !== null}
							onClick={() => action.run((ctx) => play.ask({ person }, ctx))}
						>
							{t("challenge")}
						</Button>
					</li>
				))}
			</ul>
			{asking !== null ? (
				<output data-battle-asking="">{t("asking", asking.name, secondsTo(asking.until, now))}</output>
			) : refused === "no" || refused === "silent" || refused === "gone" ? (
				<output data-battle-refused={refused}>{t(`refused_${refused}`)}</output>
			) : null}
			<ErrorLine text={action.error} />
			{far.referee === "" ? null : <OtherPis far={far} play={play} />}
		</section>
	);
}

const LINES = {
	connecting: "farConnecting",
	on: "farOn",
	down: "farDown",
	old: "farOld",
	full: "farFull",
	crowded: "farCrowded",
	off: "farIdle",
} as const;
/** The way to people of other Pis: what is told of you, before you turn it on, and by which name. */
function OtherPis({ far, play }: { readonly far: FarView; readonly play: Play }) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const [name, setName] = useState(far.name);
	const save = async (on: boolean) => {
		const { kind } = await action.run((ctx) => play.setFar({ on, name }, ctx));
		// As the others will read it.
		if (kind === "done") setName(cleanName(name));
	};
	const changed = name.trim() !== far.name;
	return (
		<div className={styles.far} data-battle-far={far.on ? far.line : "no"}>
			<RowList>
				<SwitchRow
					checked={far.on}
					description={t("farAbout")}
					disabled={action.pending}
					label={t("far")}
					onChange={(on) => void save(on)}
				/>
				<InputRow
					data={{ "data-battle-far-name": "" }}
					end={
						far.on && changed ? (
							<Button
								data-battle-far-save=""
								density="compact"
								hierarchy="secondary"
								onClick={() => void save(true)}
							>
								{t("farSave")}
							</Button>
						) : undefined
					}
					label={t("farName")}
					onChange={setName}
					onSubmit={() => void save(far.on)}
					value={name}
				/>
			</RowList>
			{far.on ? <output className={styles.quiet}>{t(LINES[far.line])}</output> : null}
			<ErrorLine text={action.error} />
		</div>
	);
}

function Team({ view, play, lang }: Omit<HomeProps, "ahead" | "far">) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	return (
		<section className={styles.team} data-battle-team={view.from}>
			<div className={styles.teamHead}>
				<h2>{t("yourTeam")}</h2>
				<span className={styles.quiet}>{view.canDraw ? t("redrawOnce") : t("redrawNo")}</span>
				<Button
					data-battle-draw=""
					density="compact"
					hierarchy="secondary"
					disabled={!view.canDraw || view.seeking !== 0}
					onClick={() => action.run((ctx) => play.draw(ctx))}
					pending={view.drawing || action.pending}
				>
					{view.drawing ? t("redrawing") : t("redraw")}
				</Button>
			</div>
			{view.from === "offline" ? <p className={styles.quiet}>{t("offline")}</p> : null}
			<div className={styles.cards}>
				{view.team.map((card) => (
					<CardView card={card} key={card.creature.id} lang={lang} level={view.level} types={view.types} />
				))}
			</div>
			<ErrorLine text={action.error} />
		</section>
	);
}

type CardProps = {
	readonly card: Card;
	readonly level: number;
	readonly types: View["types"];
	readonly lang: Language;
};
function CardView({ card: { creature, health }, level, types, lang }: CardProps) {
	const { t } = useMessages(messages);
	const { name, stats, ability, art } = creature;
	return (
		<article className={styles.card} data-battle-card={creature.id}>
			<div className={styles.cardArt}>
				<Art art={art} />
			</div>
			<div className={styles.cardHead}>
				<h3>{name[lang]}</h3>
				<span>{t("levelShort", level)}</span>
			</div>
			<div className={styles.chips}>
				{creature.types.map((type) => (
					<TypeChip key={type} lang={lang} type={type} types={types} />
				))}
				<span className={styles.health}>
					{t("health")} <strong>{health}</strong>
				</span>
			</div>
			<dl className={styles.stats}>
				{(
					[
						["attack", Math.max(stats.atk, stats.spa)],
						["defense", Math.round((stats.def + stats.spd) / 2)],
						["speed", stats.spe],
					] as const
				).map(([key, value]) => (
					<div key={key}>
						<dt>{t(key)}</dt>
						<dd>{value}</dd>
					</div>
				))}
			</dl>
			<ul className={styles.moves}>
				{movesOf(creature).map((move) => (
					<li key={move.name.en}>
						<TypeChip lang={lang} type={move.type} types={types} />
						<span className={styles.moveName}>{move.name[lang]}</span>
						<span className={styles.moveNumbers}>
							<span title={t("power")}>{move.power}</span> · <span title={t("accuracy")}>{move.accuracy}%</span>
						</span>
					</li>
				))}
			</ul>
			{ability.en === "" ? null : (
				<p className={styles.quiet} title={t("abilityNote")}>
					{t("ability", ability[lang])}
				</p>
			)}
		</article>
	);
}

function Past({ view: { past, won, lost } }: { readonly view: View }) {
	const { t } = useMessages(messages);
	return (
		<section className={styles.panel} data-battle-past="">
			<h2>{t("past")}</h2>
			<p className={styles.quiet}>{past.length === 0 ? t("pastNone") : t("record", won, lost)}</p>
			<ul className={styles.list}>
				{past.slice(0, 5).map((each) => (
					<li key={each.at}>
						<span className={styles.result} data-won={each.won ? "" : undefined}>
							{each.won ? t("wonOne") : t("lostOne")}
						</span>
						<span className={styles.rivalName}>{each.machine ? t("machine") : each.rival}</span>
						<time className={styles.quiet} dateTime={new Date(each.at).toISOString()}>
							{new Date(each.at).toLocaleDateString(t("lang"), { day: "numeric", month: "short" })}
						</time>
					</li>
				))}
			</ul>
		</section>
	);
}

/** For who may change the game: at the foot of it, and in its Settings. */
function Settings({ held }: { readonly held: Props["held"] }) {
	const { t } = useMessages(messages);
	const change = held.can.configure;
	const action = useAction(change);
	const { api } = held.data.view;
	const { referee } = held.data.far;
	const [address, setAddress] = useState(referee);
	const saveAddress = () => {
		if (change !== undefined) void action.run((ctx) => change.setReferee({ address }, ctx));
	};
	if (change === undefined) return null;
	return (
		<div className={styles.settings} data-battle-api={api}>
			<RowList>
				<SwitchRow
					checked={api}
					description={t("apiAbout")}
					disabled={action.pending}
					label={t("api")}
					onChange={(on) => void action.run((ctx) => change.setApi({ on }, ctx))}
				/>
				<InputRow
					data={{ "data-battle-referee": "" }}
					description={t("refereeAbout")}
					end={
						address.trim() === referee ? undefined : (
							<Button data-battle-referee-save="" density="compact" hierarchy="secondary" onClick={saveAddress}>
								{t("refereeSave")}
							</Button>
						)
					}
					label={t("referee")}
					onChange={setAddress}
					onSubmit={saveAddress}
					placeholder="https://"
					value={address}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</div>
	);
}
export const GameSettings = ({ held }: ThingSettingsProps<typeof ArenaKind, readonly ["view", "far"]>) => (
	<Settings held={held} />
);

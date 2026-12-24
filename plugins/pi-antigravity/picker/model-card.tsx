// The model picker's card: a rail of companies (who makes or offers the models), the models of the one browsed with what
// runs each (Pi, or a harness), a Harness filter over both, the reasoning levels beside them, and a foot with the speed
// and the session's access. Browsing changes no choice; typing searches every company at once. The card stays open after
// a pick, to set its level or speed; Enter and Alt+1…9 close it.
import { Button, Dropdown, SearchableDropdown, SegmentedControl, Text } from "@earendil-works/elanor-react";
import { arr, type KindName, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ModelChoice, THINKING_LEVELS } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { BoltIcon, CheckIcon, useMessages, usePageSlot, useThings } from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import {
	type KeyboardEvent,
	memo,
	type ReactNode,
	type Ref,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { HARNESSES } from "../harnesses.ts";
import { AccessButton } from "./access-view.tsx";
import { initialsOf, logoKindOf, runsIn } from "./companies.ts";
import { speedsOf } from "./fast.ts";
import { messages } from "./messages.ts";
import { type ListedModel, listedProviders, rankedModels } from "./model-list.ts";
import { offeredModel } from "./model-offer.ts";
import styles from "./model-picker.module.css";
import {
	type HarnessFilter,
	isAt,
	machineOf,
	type Stop,
	scopedRows,
	stopsOf,
	thereOf,
	type Where,
} from "./picker-scope.ts";
import { providersWeb } from "./web-plugin.ts";
import { WhereContext } from "./where.ts";

type ThinkingLevel = ModelChoice["thinking"];

/** The level a model picked starts with when the choice had none. */
export const DEFAULT_LEVEL: ThinkingLevel = "medium";

/** The models a person starred on this device, by `ListedModel.key`. */
const Favorites = providersWeb.pageSlot<string[]>("favorites", {
	initial: [],
	stored: { version: 1, schema: arr(str()) },
});
const FAVORITES = "favorites";

/** The kind of each model provider at `workspace`, for its mark. */
export function useProviderKinds(workspace: WorkspaceId): ReadonlyMap<string, KindName> {
	const things = useThings(workspace, { kind: ModelProvider });
	const rows = things.kind === "ready" ? things.rows : undefined;
	return useMemo(() => new Map((rows ?? []).map(({ thing, kind }) => [thing as string, kind])), [rows]);
}

/**
 * A company's mark: its logo when it has one (the built-in kind of its provider type, whoever offers the model), else
 * Pi's own mark of its provider when Pi offers its models, else its initials (`initialsOf`).
 */
export function CompanyMark({ stop, kinds }: { readonly stop: Stop; readonly kinds: ReadonlyMap<string, KindName> }) {
	const logo = logoKindOf(stop.id);
	if (logo !== undefined) return <ProviderMark kind={logo as KindName} name={stop.name} />;
	const own = stop.own ? kinds.get(stop.provider) : undefined;
	if (own !== undefined) return <ProviderMark kind={own} name={stop.name} />;
	return (
		<span aria-label={stop.name} className={styles.initials} data-company-initials="" role="img">
			{initialsOf(stop.name)}
		</span>
	);
}

export type ModelCardProps = {
	readonly models: readonly ProviderRows[];
	readonly value: ModelChoice | null;
	readonly onChange: (choice: ModelChoice) => void;
	readonly onNone: (() => void) | undefined;
	/** The session or place the choice is for: its access shows in the foot. */
	readonly workspace: WorkspaceId | undefined;
	readonly kinds: ReadonlyMap<string, KindName>;
	/** Adds a model provider, where the reader may. */
	readonly add: (() => void) | undefined;
	readonly search?: Ref<HTMLInputElement>;
	/** A pick was made; `done`: by a key that ends the choosing. */
	readonly onPicked: (words: string, done: boolean) => void;
};

/** The card's inside: its owner draws the frame (a popover, a sheet). */
export function ModelCard({
	models: offers,
	value,
	onChange,
	onNone,
	workspace,
	kinds,
	add,
	search,
	onPicked,
}: ModelCardProps) {
	const { t } = useMessages(messages);
	const { where } = useContext(WhereContext);
	const [favorites, setFavorites] = usePageSlot(Favorites);
	const [query, setQuery] = useState("");
	const [browsed, setBrowsed] = useState<string>();
	// The stop the pointer or the focus is over: named above the list until they leave it.
	const [peeked, setPeek] = useState<string>();
	const [filter, setFilter] = useState<HarnessFilter>("all");
	const rows = useMemo(() => scopedRows(offers, where), [offers, where]);
	// The Harness filter keeps what runs in one runner (or Pi's own); the rail, the list and the search all read it.
	const kept = useMemo(() => rows.filter((row) => runsIn(row.runner, filter)), [rows, filter]);
	// Listed anew with each change of the rows, a model unchanged keeping its object: only its changed rows render.
	const [listing, setListing] = useState(() => ({ rows: kept, listed: listedProviders(kept) }));
	if (listing.rows !== kept) setListing({ rows: kept, listed: listedProviders(kept, listing.listed) });
	const { listed } = listing;
	const stops = useMemo(() => stopsOf(kept, "all", t("others")), [kept, t]);

	// What is chosen: its model (a fast one is its pair's row), its company and its runner, from every row.
	const speeds = value === null ? undefined : speedsOf(rows, value.provider, value.model);
	const model = speeds?.standard.model ?? value?.model;
	const chosenKey = value === null ? undefined : `${value.provider}\n${model}`;
	const chosenRow =
		value === null
			? undefined
			: rows.find((row) => row.provider === value.provider && row.models.some((info) => info.model === model));
	const chosenStop = chosenRow?.company.key;

	const at = browsed ?? chosenStop;
	const stop = stops.find(({ id }) => id === at) ?? (at === FAVORITES ? undefined : stops[0]);
	const all = useMemo(() => listed.flatMap((group) => group.models), [listed]);
	const inStop = useMemo(
		() =>
			stop === undefined ? [] : listed.filter((group) => isAt(group.row, stop)).flatMap((group) => group.models),
		[listed, stop],
	);
	const found = useMemo(() => rankedModels(listed, query), [listed, query]);
	const shown = useMemo(
		() => found ?? (stop === undefined ? all.filter(({ key }) => favorites.includes(key)) : inStop),
		[found, stop, all, favorites, inStop],
	);

	// Enter ends the choosing; a press leaves the card open.
	const byKey = useRef(false);
	const pick = (next: ListedModel, done: boolean) => {
		if (next.key !== chosenKey)
			onChange({ provider: next.provider, model: next.info.model, thinking: value?.thinking ?? DEFAULT_LEVEL });
		onPicked(t("pickedModel", next.info.name, next.providerLabel), done);
	};
	const onKeyDown = (event: KeyboardEvent) => {
		byKey.current = event.key === "Enter";
		// Alt, not the browser's own number keys, which change its tabs. `code`: Alt writes another letter on a Mac.
		const digit =
			event.altKey && !event.metaKey && !event.ctrlKey ? /^Digit([1-9])$/.exec(event.code)?.[1] : undefined;
		const next = digit === undefined ? undefined : shown[Number(digit) - 1];
		if (next === undefined) return;
		event.preventDefault();
		pick(next, true);
	};
	const browse = (id: string) => {
		setQuery("");
		setBrowsed(id);
	};
	const star = useCallback(
		(key: string) => {
			setFavorites((now) => (now.includes(key) ? now.filter((each) => each !== key) : [...now, key]));
		},
		[setFavorites],
	);

	// The chosen model is in sight when its company shows.
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (stop?.id === chosenStop) list.current?.querySelector("[data-chosen]")?.scrollIntoView({ block: "nearest" });
	}, [stop?.id, chosenStop]);

	const numberOf = new Map(shown.map((each, index) => [each, index]));
	const nameOfStop = (id: string | undefined) =>
		id === FAVORITES || id === undefined ? t("favorites") : (stops.find((each) => each.id === id)?.name ?? "");
	const harness = filter === "all" || filter === "pi" ? undefined : filter;
	const chosenFacts = chosenRow?.runner.facts;
	return (
		<div className={styles.frame}>
			<div
				className={styles.card}
				data-providers-models=""
				onKeyDownCapture={onKeyDown}
				onPointerDownCapture={() => {
					byKey.current = false;
				}}
			>
				<Rail
					at={found === undefined ? (stop?.id ?? FAVORITES) : undefined}
					chosen={chosenStop}
					kinds={kinds}
					onBrowse={browse}
					onPeek={setPeek}
					stops={stops}
				/>
				<div className={styles.models}>
					<div className={styles.stopName} data-stop-name="">
						{nameOfStop(peeked ?? stop?.id)}
					</div>
					<div className={styles.filter}>
						<HarnessMenu
							onChange={(next) => {
								setFilter(next);
								setBrowsed(undefined);
							}}
							value={filter}
							where={where}
						/>
					</div>
					<SearchableDropdown.Root
						autoHighlight
						filteredItems={shown}
						inline
						inputValue={query}
						isItemEqualToValue={(item: ListedModel, other: ListedModel) => item.key === other.key}
						items={all}
						itemToStringLabel={(item: ListedModel) => item.info.name}
						// A pick writes its name in the search: what is typed there stays the person's.
						onInputValueChange={(next, { reason }) => {
							if (reason === "input-change" || reason === "input-clear" || reason === "clear-press")
								setQuery(next);
						}}
						onValueChange={(next: ListedModel | null) => {
							if (next !== null) pick(next, byKey.current);
						}}
						open
						value={all.find((each) => each.key === chosenKey) ?? null}
					>
						<SearchableDropdown.InputGroup>
							<SearchableDropdown.Input
								aria-label={t("search")}
								data-providers-search=""
								placeholder={t("search")}
								ref={search}
							/>
						</SearchableDropdown.InputGroup>
						{onNone === undefined ? null : (
							<button
								className={styles.noModel}
								data-providers-no-model=""
								onClick={() => {
									if (value !== null) onNone();
									onPicked(t("noModelRow"), true);
								}}
								type="button"
							>
								{t("noModelRow")}
								{value === null ? <CheckIcon /> : null}
							</button>
						)}
						{found !== undefined ? null : stop === undefined ? (
							shown.length > 0 ? null : (
								<Text className={styles.note}>{t("noFavorites")}</Text>
							)
						) : null}
						{harness === undefined ? null : (
							<HarnessNote harness={harness} offered={shown.length > 0} where={where} />
						)}
						{all.length > 0 || add === undefined || harness !== undefined ? null : (
							<div className={styles.none} data-providers-no-models="">
								<Text>{t("noModelsHere")}</Text>
								<Button data-providers-add-provider="" hierarchy="secondary" onClick={add}>
									{t("addProvider")}
								</Button>
							</div>
						)}
						{found === undefined ? null : <SearchableDropdown.Empty>{t("noneFound")}</SearchableDropdown.Empty>}
						<SearchableDropdown.List aria-label={t("modelsTitle")} className={styles.list} ref={list}>
							{shown.map((each) => (
								<ModelRow
									chosen={each.key === chosenKey}
									key={each.key}
									model={each}
									number={(numberOf.get(each) ?? 9) < 9 ? (numberOf.get(each) ?? 9) + 1 : undefined}
									onStar={star}
									starred={favorites.includes(each.key)}
								/>
							))}
						</SearchableDropdown.List>
					</SearchableDropdown.Root>
				</div>
				<Levels offers={offers} onChange={onChange} value={value} />
				<div className={styles.foot}>
					<SegmentedControl.Root
						aria-label={t("speed")}
						data-speed={speeds === undefined ? "none" : speeds.isFast ? "fast" : "standard"}
						density="compact"
						disabled={speeds === undefined}
						onValueChange={([next]) => {
							if (value === null || speeds === undefined || next === undefined) return;
							onChange({ ...value, model: speeds[next].model });
						}}
						title={speeds === undefined ? t("noFast") : undefined}
						value={[speeds?.isFast ? ("fast" as const) : ("standard" as const)]}
					>
						<SegmentedControl.Item value="standard">{t("standard")}</SegmentedControl.Item>
						<SegmentedControl.Item value="fast">
							<BoltIcon />
							{t("fast")}
						</SegmentedControl.Item>
					</SegmentedControl.Root>
					{workspace === undefined ? null : (
						<AccessButton
							workspace={workspace}
							{...(chosenFacts === undefined ? {} : { harness: chosenFacts.id })}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

/** The Harness filter: all, Pi's own only, or one harness, each harness with its status where it isn't ready. */
function HarnessMenu({
	value,
	onChange,
	where,
}: {
	readonly value: HarnessFilter;
	readonly onChange: (next: HarnessFilter) => void;
	readonly where: Where;
}) {
	const { t } = useMessages(messages);
	const labels = new Map<string, string>([
		["all", t("allHarnesses")],
		["pi", t("piOnly")],
		...HARNESSES.map((facts): [string, string] => {
			const status = thereOf(where, facts.id)?.status;
			return [
				facts.id,
				status === undefined || status === "ready" ? facts.name : `${facts.name} · ${t("statusShort", status)}`,
			];
		}),
	]);
	return (
		<Dropdown.Root onValueChange={(next) => next !== null && onChange(next)} value={value}>
			<Dropdown.Trigger
				aria-label={t("harness")}
				className={styles.harnessTrigger}
				data-harness-filter=""
				density="compact"
				variant="ghost"
			>
				<span className={styles.quiet}>{t("harness")}</span>
				<Dropdown.Value>{(id: string) => labels.get(id) ?? id}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup data-harness-options="">
						<Dropdown.List>
							{[...labels].map(([id, label]) => (
								<Dropdown.Item data-harness-option={id} key={id} value={id}>
									<Dropdown.ItemText>{label}</Dropdown.ItemText>
									<Dropdown.ItemIndicator data-providers-check="" />
								</Dropdown.Item>
							))}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

/**
 * The companies, one above the other (a phone's in a row), scrolled to the chosen one; each names itself on hover and
 * focus (`Tooltip`). `at`: the one browsed; `chosen`: the one the choice is made in.
 */
function Rail({
	stops,
	at,
	chosen,
	kinds,
	onBrowse,
	onPeek,
}: {
	readonly stops: readonly Stop[];
	readonly at: string | undefined;
	readonly chosen: string | undefined;
	readonly kinds: ReadonlyMap<string, KindName>;
	readonly onBrowse: (id: string) => void;
	readonly onPeek: (id: string | undefined) => void;
}) {
	const { t } = useMessages(messages);
	const nav = useRef<HTMLElement>(null);
	useEffect(() => {
		const target = [...(nav.current?.querySelectorAll<HTMLElement>("[data-providers-stop]") ?? [])].find(
			(each) => each.dataset.providersStop === chosen,
		);
		target?.scrollIntoView({ block: "nearest", inline: "nearest" });
	}, [chosen]);
	return (
		<nav aria-label={t("providers")} className={styles.rail} ref={nav}>
			<Stopper id={FAVORITES} name={t("favorites")} onBrowse={onBrowse} onPeek={onPeek} pressed={at === FAVORITES}>
				<Star filled />
			</Stopper>
			{stops.map((stop) => (
				<Stopper
					id={stop.id}
					key={stop.id}
					name={stop.name}
					onBrowse={onBrowse}
					onPeek={onPeek}
					pressed={at === stop.id}
				>
					<CompanyMark kinds={kinds} stop={stop} />
				</Stopper>
			))}
		</nav>
	);
}

/** One stop of the rail: its press browses it; the pointer or the focus over it names it (`onPeek`). */
function Stopper({
	id,
	name,
	pressed,
	onBrowse,
	onPeek,
	children,
}: {
	readonly id: string;
	readonly name: string;
	readonly pressed: boolean;
	readonly onBrowse: (id: string) => void;
	readonly onPeek: (id: string | undefined) => void;
	readonly children: ReactNode;
}) {
	return (
		<button
			aria-label={name}
			aria-pressed={pressed}
			className={styles.stop}
			data-providers-stop={id}
			onBlur={() => onPeek(undefined)}
			onClick={() => onBrowse(id)}
			onFocus={() => onPeek(id)}
			onPointerEnter={() => onPeek(id)}
			onPointerLeave={() => onPeek(undefined)}
			type="button"
		>
			{children}
		</button>
	);
}

/** The reasoning levels of the model chosen, or why it has none to choose. */
function Levels({
	offers,
	value,
	onChange,
}: {
	readonly offers: readonly ProviderRows[];
	readonly value: ModelChoice | null;
	readonly onChange: (choice: ModelChoice) => void;
}) {
	const { t } = useMessages(messages);
	const chosen = value === null ? undefined : offeredModel(offers, value);
	const none =
		value === null
			? t("chooseFirst")
			: chosen === undefined || chosen.model.reasoning
				? undefined
				: chosen.runner.facts === undefined
					? t("noLevels")
					: t("ownLevel", chosen.runner.label);
	return (
		<section aria-label={t("thinking")} className={styles.levels} data-providers-levels="">
			<div className={styles.levelsHead}>
				<span>{t("thinking")}</span>
				<span className={styles.levelsOf}>{chosen?.model.name ?? value?.model}</span>
			</div>
			{none === undefined && value !== null ? (
				<div className={styles.levelList}>
					{THINKING_LEVELS.map((level) => (
						<button
							aria-pressed={level === value.thinking}
							className={styles.level}
							data-providers-level={level}
							key={level}
							onClick={() => level !== value.thinking && onChange({ ...value, thinking: level })}
							type="button"
						>
							{t("level", level)}
							{level === value.thinking ? <CheckIcon /> : null}
						</button>
					))}
				</div>
			) : (
				<Text className={styles.note}>{none}</Text>
			)}
		</section>
	);
}

/**
 * Why a harness browsed can't be used, or not everywhere: on the session's machine, or, where none is chosen yet and no
 * machine offers a model of it, on each machine.
 */
function HarnessNote({
	harness,
	offered,
	where,
}: {
	readonly harness: string;
	readonly offered: boolean;
	readonly where: Where;
}) {
	const { t } = useMessages(messages);
	const facts = HARNESSES.find(({ id }) => id === harness);
	if (facts === undefined) return null;
	const machine = machineOf(where);
	const why = (name: string, there: ReturnType<typeof thereOf>) =>
		there === undefined
			? t("checking", facts.name, name)
			: there.status === "ready"
				? undefined
				: t("unusable", there.status, facts.name, name, facts.signIn, there.detail);
	const lines =
		machine !== undefined
			? [why(machine.name, thereOf(where, harness))]
			: offered || where.machine !== undefined
				? []
				: (where.machines ?? []).map((each) =>
						why(
							each.name,
							each.harnesses.find((there) => there.harness === harness),
						),
					);
	const said = lines.filter((line) => line !== undefined);
	if (said.length === 0) return offered ? null : <Text className={styles.note}>{t("noneListed", facts.name)}</Text>;
	return (
		<output className={styles.note} data-harness-note="">
			{said.map((line) => (
				<Text key={line}>{line}</Text>
			))}
		</output>
	);
}

/** A model's row: its name, what runs it and the machines that have it, its star and its Alt shortcut. Memoized. */
const ModelRow = memo(function ModelRow({
	model,
	chosen,
	number,
	starred,
	onStar,
}: {
	readonly model: ListedModel;
	readonly chosen: boolean;
	readonly number: number | undefined;
	readonly starred: boolean;
	readonly onStar: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	const beside = [model.providerLabel, model.on].filter((each) => each !== undefined).join(" · ");
	return (
		<SearchableDropdown.Item
			aria-keyshortcuts={number === undefined ? undefined : `Alt+${number}`}
			className={styles.option}
			data-chosen={chosen ? "" : undefined}
			data-providers-model={model.info.model}
			data-providers-runner={model.providerLabel}
			value={model}
		>
			<span className={styles.optionName}>{model.info.name}</span>
			{chosen ? <CheckIcon data-providers-check="" /> : null}
			<span className={styles.provider}>{beside}</span>
			<button
				aria-label={t(starred ? "removeFavorite" : "addFavorite", model.info.name)}
				aria-pressed={starred}
				className={styles.star}
				data-providers-star=""
				// The row's own press chooses the model.
				onClick={(event) => {
					event.stopPropagation();
					onStar(model.key);
				}}
				onMouseUp={(event) => event.stopPropagation()}
				onPointerDown={(event) => event.stopPropagation()}
				onPointerUp={(event) => event.stopPropagation()}
				tabIndex={-1}
				type="button"
			>
				<Star filled={starred} />
			</button>
			{number === undefined ? null : (
				// The row takes the focus; its shortcut is said by `aria-keyshortcuts`, so the key's own text is hidden.
				// biome-ignore lint/a11y/noAriaHiddenOnFocusable: the shortcut is announced by the row itself
				<kbd aria-hidden="true" className={styles.number}>
					{ALT}
					{number}
				</kbd>
			)}
		</SearchableDropdown.Item>
	);
});

const ALT = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? "") ? "⌥" : "Alt ";

function Star({ filled }: { readonly filled: boolean }) {
	return (
		<svg
			aria-hidden="true"
			fill={filled ? "currentColor" : "none"}
			stroke="currentColor"
			strokeLinejoin="round"
			strokeWidth="1.5"
			viewBox="0 0 20 20"
		>
			<path d="m10 2.5 2.3 4.8 5.2.7-3.8 3.6.9 5.2-4.6-2.5-4.6 2.5.9-5.2L2.5 8l5.2-.7z" />
		</svg>
	);
}

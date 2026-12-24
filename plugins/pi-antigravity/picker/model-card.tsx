// The model picker's card: a rail of providers and harnesses, the models of the one browsed, the reasoning levels beside
// them, and a foot with the speed and the session's access. Browsing the rail changes no choice; typing searches every
// provider at once. The card stays open after a pick, to set its level or speed; Enter and the number keys close it.
import { Button, SearchableDropdown, SegmentedControl, Text } from "@earendil-works/elanor-react";
import { arr, type KindName, str, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ModelChoice, THINKING_LEVELS } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import { BoltIcon, CheckIcon, useMessages, usePageSlot, useThings } from "@earendil-works/pi-roam/v1/web";
import { ProviderMark } from "@earendil-works/pi-roam/v1/web/providers";
import {
	type KeyboardEvent,
	memo,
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

/** Whose mark stands for a harness: the company's behind it, with two letters to tell it from that company's provider. */
const HARNESS_MARKS: Readonly<Record<string, { readonly kind: string; readonly letters: string }>> = {
	"claude-code": { kind: "pi.providers.anthropic", letters: "CC" },
	codex: { kind: "pi.providers.openai", letters: "CX" },
	opencode: { kind: "pi.providers.opencode", letters: "OC" },
	antigravity: { kind: "pi.providers.google", letters: "AG" },
};

/** The kind of each provider at `workspace`, for its mark. */
export function useProviderKinds(workspace: WorkspaceId): ReadonlyMap<string, KindName> {
	const things = useThings(workspace, { kind: ModelProvider });
	const rows = things.kind === "ready" ? things.rows : undefined;
	return useMemo(() => new Map((rows ?? []).map(({ thing, kind }) => [thing as string, kind])), [rows]);
}

/** A stop's mark: its provider's logo, or its harness's. */
export function StopMark({ stop, kinds }: { readonly stop: Stop; readonly kinds: ReadonlyMap<string, KindName> }) {
	const harness = stop.harness === undefined ? undefined : HARNESS_MARKS[stop.harness];
	if (harness !== undefined)
		return (
			<span className={styles.harnessMark}>
				<ProviderMark kind={harness.kind as KindName} name={stop.name} />
				<span>{harness.letters}</span>
			</span>
		);
	// A kind not known yet draws the name's first letter.
	return <ProviderMark kind={kinds.get(stop.id) ?? ("" as KindName)} name={stop.name} />;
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
	const rows = useMemo(() => scopedRows(offers, where), [offers, where]);
	const [filter, setFilter] = useState<HarnessFilter>("all");
	// Listed anew with each change of the rows, a model unchanged keeping its object: only its changed rows render.
	const [listing, setListing] = useState(() => ({ rows, listed: listedProviders(rows) }));
	if (listing.rows !== rows) setListing({ rows, listed: listedProviders(rows, listing.listed) });
	const { listed } = listing;
	const stops = useMemo(() => stopsOf(offers, filter), [offers, filter]);

	const chosenStop = value === null ? undefined : value.provider;
	const at = browsed ?? chosenStop;
	const stop = stops.find(({ id }) => id === at) ?? (at === FAVORITES ? undefined : stops[0]);
	// Where the list is for a harness's filter: its providers' models, as the rail has them.
	const all = useMemo(() => listed.flatMap((group) => group.models), [listed]);
	const groups = useMemo(
		() => (stop === undefined ? [] : listed.filter((group) => isAt(group.row, stop))),
		[listed, stop],
	);
	const found = useMemo(() => rankedModels(listed, query), [listed, query]);
	const shown = useMemo(
		() =>
			found ??
			(stop === undefined
				? all.filter(({ key }) => favorites.includes(key))
				: groups.flatMap((group) => group.models)),
		[found, stop, all, favorites, groups],
	);

	const speeds = value === null ? undefined : speedsOf(rows, value.provider, value.model);
	// A fast model is its pair's row.
	const model = speeds?.standard.model ?? value?.model;
	const selected = all.find((each) => each.provider === value?.provider && each.info.model === model) ?? null;

	// Enter ends the choosing; a press leaves the card open.
	const byKey = useRef(false);
	const pick = (next: ListedModel, done: boolean) => {
		if (next !== selected)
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

	// The chosen model is in sight when its stop shows.
	const list = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (stop?.id === chosenStop) list.current?.querySelector("[data-chosen]")?.scrollIntoView({ block: "nearest" });
	}, [stop?.id, chosenStop]);

	const row = (each: ListedModel, index: number) => (
		<ModelRow
			chosen={each === selected}
			key={each.key}
			model={each}
			named={found !== undefined || stop === undefined}
			number={index < 9 ? index + 1 : undefined}
			onStar={star}
			starred={favorites.includes(each.key)}
		/>
	);
	const numberOf = new Map(shown.map((each, index) => [each, index]));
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
					kinds={kinds}
					onBrowse={browse}
					stops={stops}
					where={where}
				/>
				<div className={styles.models}>
					<div className={styles.filter}>
						<label>
							<span>{t("harness")}</span>
							<select
								data-harness-filter=""
								onChange={(event) => {
									setFilter(event.currentTarget.value);
									setBrowsed(undefined);
								}}
								value={filter}
							>
								<option value="all">{t("allHarnesses")}</option>
								<option value="pi">{t("piOnly")}</option>
								{HARNESSES.map(({ id, name }) => (
									<option key={id} value={id}>
										{name}
									</option>
								))}
							</select>
						</label>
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
						value={selected}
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
						) : stop.harness !== undefined ? (
							<HarnessNote harness={stop.harness} offered={shown.length > 0} where={where} />
						) : null}
						{all.length > 0 || add === undefined ? null : (
							<div className={styles.none} data-providers-no-models="">
								<Text>{t("noModelsHere")}</Text>
								<Button data-providers-add-provider="" hierarchy="secondary" onClick={add}>
									{t("addProvider")}
								</Button>
							</div>
						)}
						{found === undefined ? null : <SearchableDropdown.Empty>{t("noneFound")}</SearchableDropdown.Empty>}
						<SearchableDropdown.List aria-label={t("modelsTitle")} className={styles.list} ref={list}>
							{found === undefined && groups.length > 1
								? groups.map((group) => (
										<SearchableDropdown.Group data-providers-group={group.provider} key={group.group}>
											<SearchableDropdown.GroupLabel>{group.providerLabel}</SearchableDropdown.GroupLabel>
											{group.models.map((each) => row(each, numberOf.get(each) ?? 9))}
										</SearchableDropdown.Group>
									))
								: shown.map(row)}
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
							{...(chosenStop === undefined
								? {}
								: { harness: stopsOf(offers).find(({ id }) => id === chosenStop)?.harness })}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

/** The providers and the harnesses, one above the other (a phone's in a row); `at`: the one browsed. */
function Rail({
	stops,
	at,
	kinds,
	where,
	onBrowse,
}: {
	readonly stops: readonly Stop[];
	readonly at: string | undefined;
	readonly kinds: ReadonlyMap<string, KindName>;
	readonly where: Where;
	readonly onBrowse: (id: string) => void;
}) {
	const { t } = useMessages(messages);
	return (
		<nav aria-label={t("providers")} className={styles.rail}>
			<button
				aria-label={t("favorites")}
				aria-pressed={at === FAVORITES}
				className={styles.stop}
				data-providers-stop={FAVORITES}
				onClick={() => onBrowse(FAVORITES)}
				title={t("favorites")}
				type="button"
			>
				<Star filled />
			</button>
			{stops.map((stop) => {
				const status = stop.harness === undefined ? undefined : thereOf(where, stop.harness)?.status;
				const name =
					status === undefined || status === "ready" ? stop.name : `${stop.name} · ${t("statusShort", status)}`;
				return (
					<button
						aria-label={name}
						aria-pressed={at === stop.id}
						className={styles.stop}
						data-providers-stop={stop.id}
						data-unusable={name === stop.name ? undefined : ""}
						key={stop.id}
						onClick={() => onBrowse(stop.id)}
						title={name}
						type="button"
					>
						<StopMark kinds={kinds} stop={stop} />
					</button>
				);
			})}
		</nav>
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
	const harness =
		value === null
			? undefined
			: HARNESSES.find(({ id }) => id === stopsOf(offers).find((each) => each.id === value.provider)?.harness);
	const none =
		value === null
			? t("chooseFirst")
			: chosen === undefined || chosen.model.reasoning
				? undefined
				: harness === undefined
					? t("noLevels")
					: t("ownLevel", harness.name);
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
 * Why the harness browsed can't be used, or not everywhere: on the session's machine, or, where none is chosen yet and
 * no machine offers a model of it, on each machine.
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

/** A model's row. Memoized: a keystroke renders only the rows that came, went or changed their number. */
const ModelRow = memo(function ModelRow({
	model,
	chosen,
	named,
	number,
	starred,
	onStar,
}: {
	readonly model: ListedModel;
	readonly chosen: boolean;
	/** Whether it names its provider: where the rows are not all of one. */
	readonly named: boolean;
	readonly number: number | undefined;
	readonly starred: boolean;
	readonly onStar: (key: string) => void;
}) {
	const { t } = useMessages(messages);
	const beside = [named ? model.providerLabel : undefined, model.on].filter((each) => each !== undefined).join(" · ");
	return (
		<SearchableDropdown.Item
			className={styles.option}
			data-chosen={chosen ? "" : undefined}
			data-providers-model={model.info.model}
			value={model}
		>
			<span className={styles.optionName}>{model.info.name}</span>
			{chosen ? <CheckIcon data-providers-check="" /> : null}
			{beside === "" ? null : <span className={styles.provider}>{beside}</span>}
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
				<kbd className={styles.number}>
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

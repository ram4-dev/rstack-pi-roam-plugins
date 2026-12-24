// The model picker (its token `ModelPicker` in `/v1/web/providers`), the one wherever a model is chosen: a trigger naming
// the model and its reasoning level, which opens the card (`model-card.tsx`). In a phone's settings rows the card is in a
// drawer; elsewhere in a popover. Only a popover takes focus in search, and not on a touch screen, where it would raise
// the keyboard.

import { Button, Dropdown, Skeleton, Text } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { type ModelChoice, THINKING_LEVELS } from "@earendil-works/pi-roam/v1/harness";
import { ModelProvider, type ProviderRows } from "@earendil-works/pi-roam/v1/providers";
import {
	AddThing,
	ExpandMoreIcon,
	Popover,
	RowSheet,
	SmartToyIcon,
	useMessages,
	useNarrowViewport,
	usePopup,
	ValueRow,
	WarningIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { ModelPickerHandle, ModelPickerProps, ModelPickerVariant } from "@earendil-works/pi-roam/v1/web/providers";
import {
	type ComponentProps,
	type ReactNode,
	type Ref,
	useContext,
	useImperativeHandle,
	useRef,
	useState,
} from "react";
import { AccessButton } from "./access-view.tsx";
import { messages } from "./messages.ts";
import { CompanyMark, ModelCard, useProviderKinds } from "./model-card.tsx";
import { modelOffer, type OfferedModel, offeredModel } from "./model-offer.ts";
import styles from "./model-picker.module.css";
import type { Stop } from "./picker-scope.ts";
import { useReturnFocus } from "./return-focus.ts";
import { StartMachine } from "./start-machine.tsx";
import { useWhere, WhereContext } from "./where.ts";

/** The picker: see the file's head (the component behind `ModelPicker`'s token). */
export function ModelPickerView(props: ModelPickerProps) {
	return props.addProvidersAt === undefined ? (
		<Picker {...props} />
	) : (
		<PickerAt {...props} at={props.addProvidersAt} />
	);
}

/** The picker placed at `at`, a session or a place: its lists know what the machines there have. */
function PickerAt({ at, ...props }: ModelPickerProps & { readonly at: WorkspaceId }) {
	return (
		<WhereContext value={useWhere(at)}>
			<Picker {...props} />
		</WhereContext>
	);
}

function Picker({
	models,
	value,
	onChange,
	onNone,
	returnFocus,
	variant = "field",
	addProvidersAt,
	ref,
}: ModelPickerProps) {
	const { t } = useMessages(messages);
	if (models === undefined)
		return (
			<Group state="loading" variant={variant}>
				<Trigger data-providers-picker="loading" inert variant={variant}>
					<Skeleton>{t("modelSkeleton")}</Skeleton>
				</Trigger>
			</Group>
		);
	// No models (no providers, or providers whose accounts offer none): read only, an empty choice says so (in a toolbar
	// nothing: the composer says it above its field) and a choice made still shows; a picker that can change opens all
	// the same, its list saying there are none, with the way to add a model provider.
	if (modelOffer(models, value) === "none" && onChange === undefined)
		return variant === "ghost" ? null : <Text data-providers-picker="none">{t("noProviders")}</Text>;
	const chosen = value === null ? undefined : offeredModel(models, value);
	if (onChange === undefined) {
		const label = (
			<ChoiceLabel
				addProvidersAt={addProvidersAt}
				chosen={chosen}
				level={variant !== "rows"}
				none={t("noModel")}
				value={value}
				variant={variant}
			/>
		);
		if (variant !== "rows")
			return (
				<Group access={addProvidersAt} state="read" variant={variant}>
					<span className={`${styles.model} ${styles[variant]} ${styles.text}`} data-providers-picker="read">
						{label}
					</span>
				</Group>
			);
		return (
			<>
				<ValueRow label={t("model")} value={label} />
				{value !== null && levelsShown(chosen) ? (
					<ValueRow label={t("thinking")} value={t("level", value.thinking)} />
				) : null}
			</>
		);
	}
	const picker = { models, value, chosen, onChange, onNone, returnFocus, addProvidersAt, variant };
	if (variant !== "rows")
		return (
			<Group access={addProvidersAt} state="pick" variant={variant}>
				<PickModel {...picker} handle={ref} />
			</Group>
		);
	return (
		<>
			<ModelValueRow {...picker} />
			{value !== null && levelsShown(chosen) ? (
				<ValueRow control={<PickLevel onChange={onChange} value={value} />} label={t("thinking")} />
			) : null}
		</>
	);
}

type PickProps = {
	readonly models: readonly ProviderRows[];
	readonly value: ModelChoice | null;
	readonly chosen: OfferedModel | undefined;
	readonly onChange: (choice: ModelChoice) => void;
	readonly onNone: (() => void) | undefined;
	readonly returnFocus: (() => void) | undefined;
	readonly addProvidersAt: WorkspaceId | undefined;
	readonly variant: ModelPickerVariant;
};

/** The Model row of a settings list. An open sheet stays while the window widens. */
function ModelValueRow(props: PickProps) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const [open, setOpen] = useState(false);
	const { check } = useContext(WhereContext);
	if (!narrow && !open) return <ValueRow control={<PickModel {...props} />} label={t("model")} />;
	const label = <ChoiceLabel {...props} level={false} none={t("chooseModel")} />;
	return (
		<>
			<ValueRow
				data={{ "data-providers-model-trigger": "", "data-providers-picker": "pick" }}
				label={t("model")}
				onChoose={() => {
					check();
					setOpen(true);
				}}
				value={label}
			/>
			{open ? (
				<RowSheet Icon={SmartToyIcon} line={label} onClose={() => setOpen(false)} title={t("model")}>
					{({ close }) => <Card {...props} add={undefined} onPicked={(_words, done) => done && close()} />}
				</RowSheet>
			) : null}
		</>
	);
}

/** A touch screen: where the card opens without focusing its search. */
const TOUCH = "(pointer: coarse)";

/** The trigger and the card in a popover. A composer's handle opens it as a press does. */
function PickModel({ handle, ...props }: PickProps & { readonly handle?: Ref<ModelPickerHandle> | undefined }) {
	const { t } = useMessages(messages);
	const { value, chosen, variant, returnFocus, addProvidersAt } = props;
	const { check } = useContext(WhereContext);
	const popup = usePopup();
	const focus = useReturnFocus(returnFocus);
	const search = useRef<HTMLInputElement>(null);
	const change = (open: boolean) => {
		if (open) check();
		else focus.closed();
		popup.onOpenChange(open);
	};
	const latest = useRef(change);
	latest.current = change;
	useImperativeHandle(handle, () => ({ open: () => latest.current(true) }), []);
	// The add sheet for a model provider, asked from an empty list: the card closes first.
	const [adding, setAdding] = useState(false);
	const add = () => {
		change(false);
		setAdding(true);
	};
	const words =
		value === null
			? t("chooseModel")
			: chosen === undefined
				? value.model
				: `${chosen.model.name} · ${chosen.runner.label}`;
	const level = value !== null && levelsShown(chosen) ? `, ${t("level", value.thinking)}` : "";
	return (
		<>
			<Popover.Root popup={{ ...popup, onOpenChange: change }}>
				<Popover.Trigger
					render={
						<Trigger
							aria-label={`${t("model")}: ${words}${level}`}
							data-providers-model-trigger=""
							data-providers-picker="pick"
							ref={focus.trigger}
							variant={variant}
						/>
					}
				>
					<ChoiceLabel {...props} level={variant !== "rows"} none={t("chooseModel")} />
				</Popover.Trigger>
				<Popover.Portal>
					<Popover.Positioner align={variant === "ghost" ? "start" : "end"} sideOffset={6}>
						<Popover.Popup
							aria-label={t("chooseModel")}
							className={styles.popup}
							finalFocus={focus.finalFocus}
							initialFocus={() => (matchMedia(TOUCH).matches ? focus.popup.current : search.current)}
							ref={focus.popup}
						>
							<Card
								{...props}
								add={addProvidersAt === undefined ? undefined : add}
								onPicked={(said, done) => {
									focus.picked(said);
									if (done) change(false);
								}}
								search={search}
							/>
						</Popover.Popup>
					</Popover.Positioner>
				</Popover.Portal>
			</Popover.Root>
			{adding && addProvidersAt !== undefined ? (
				<AddThing
					kind={ModelProvider}
					onAdded={() => setAdding(false)}
					onClose={() => setAdding(false)}
					workspace={addProvidersAt}
				/>
			) : null}
		</>
	);
}

type CardProps = PickProps & Pick<ComponentProps<typeof ModelCard>, "add" | "onPicked" | "search">;

/** The card where the choice's place is known, its providers' marks with it, or without. */
function Card(props: CardProps) {
	const { addProvidersAt } = props;
	return addProvidersAt === undefined ? (
		<ModelCard {...props} kinds={NO_KINDS} workspace={undefined} />
	) : (
		<CardAt {...props} at={addProvidersAt} />
	);
}

const NO_KINDS = new Map<never, never>();

function CardAt({ at, ...props }: CardProps & { readonly at: WorkspaceId }) {
	return <ModelCard {...props} kinds={useProviderKinds(at)} workspace={at} />;
}

/**
 * The picker's parts together. In a form, a group (a `fieldset`) named "Model", which a caller captions. In a toolbar,
 * the parts alone, the access of the agents at `access` after them and, on a start screen, the machine: the toolbar lays them out. Each part carries its state too (`data-providers-picker`).
 */
function Group({
	state,
	variant,
	access,
	children,
}: {
	readonly access?: WorkspaceId | undefined;
	readonly state: "loading" | "read" | "pick";
	readonly variant: ModelPickerVariant;
	readonly children: ReactNode;
}) {
	const { t } = useMessages(messages);
	if (variant !== "field")
		return (
			<>
				{children}
				{access === undefined ? null : (
					<>
						<AccessButton workspace={access} />
						<StartMachine workspace={access} />
					</>
				)}
			</>
		);
	return (
		<fieldset
			aria-busy={state === "loading" ? true : undefined}
			aria-label={t("model")}
			className={styles.picker}
			data-providers-picker={state}
		>
			{children}
		</fieldset>
	);
}

/** The trigger in `variant`'s look: a toolbar's has no ▾, its fill under the pointer says it is a control. */
function Trigger({
	variant,
	children,
	...props
}: Omit<ComponentProps<typeof Button>, "className" | "hierarchy" | "density"> & {
	readonly variant: ModelPickerVariant;
}) {
	return (
		<Button
			{...props}
			className={variant === "rows" ? styles.row : `${styles.model} ${styles[variant]}`}
			density={variant === "field" ? "default" : "compact"}
			hierarchy={variant === "field" ? "secondary" : "tertiary"}
			{...(variant === "ghost" ? {} : { iconEnd: <ExpandMoreIcon /> })}
		>
			{children}
		</Button>
	);
}

/** Whether a choice has a level to show: its model reasons, or is not offered (nothing says it doesn't). */
function levelsShown(chosen: OfferedModel | undefined): boolean {
	return chosen === undefined || chosen.model.reasoning;
}

/**
 * The choice's text: its provider's mark, the model's name and, with `level`, its level; `none` for no choice, or the id
 * of a model not offered: in a form marked so; in a toolbar plain, the composer saying above its field why it gets no
 * answer.
 */
function ChoiceLabel({
	value,
	chosen,
	none,
	level,
	variant,
	addProvidersAt,
}: Pick<PickProps, "value" | "chosen" | "variant" | "addProvidersAt"> & {
	readonly none: string;
	readonly level: boolean;
}) {
	const { t } = useMessages(messages);
	if (value === null) return <ModelName>{none}</ModelName>;
	const gone = chosen === undefined && variant !== "ghost";
	return (
		<span className={styles.modelLabel} data-providers-gone={gone ? "" : undefined}>
			{gone ? <WarningIcon aria-label={t("notAvailable")} /> : null}
			{chosen === undefined || addProvidersAt === undefined ? null : (
				<ChoiceMark at={addProvidersAt} chosen={chosen} provider={value.provider} />
			)}
			<ModelName>{chosen?.model.name ?? value.model}</ModelName>
			{chosen === undefined ? null : (
				<span className={styles.runner} data-providers-runner="">
					{chosen.runner.label}
				</span>
			)}
			{gone ? <span className={styles.quiet}>{t("notAvailable")}</span> : null}
			{level && levelsShown(chosen) ? (
				<span className={styles.levelText} data-providers-thinking="">
					{t("level", value.thinking)}
				</span>
			) : null}
		</span>
	);
}

/** The company's mark of the choice, from the provider it is chosen through (`CompanyMark`). */
function ChoiceMark({
	at,
	chosen,
	provider,
}: {
	readonly at: WorkspaceId;
	readonly chosen: OfferedModel;
	readonly provider: string;
}) {
	const kinds = useProviderKinds(at);
	const stop: Stop = {
		id: chosen.company.key,
		name: chosen.company.name,
		provider: provider as Stop["provider"],
		own: chosen.runner.id === "pi",
	};
	return <CompanyMark kinds={kinds} stop={stop} />;
}

/** A model's name (or the text in its place), cut short first. */
function ModelName({ children }: { readonly children: ReactNode }) {
	return (
		<span className={styles.modelName} data-providers-name="">
			{children}
		</span>
	);
}

/** A settings list's Thinking: a short dropdown of its own, beside the Model row. */
function PickLevel({
	value,
	onChange,
}: {
	readonly value: ModelChoice;
	readonly onChange: (choice: ModelChoice) => void;
}) {
	const { t } = useMessages(messages);
	const popup = usePopup();
	return (
		<Dropdown.Root
			onOpenChange={popup.onOpenChange}
			onValueChange={(next) => next !== null && next !== value.thinking && onChange({ ...value, thinking: next })}
			open={popup.open}
			value={value.thinking}
		>
			<Dropdown.Trigger
				aria-label={t("thinkingLevel")}
				className={styles.row}
				data-providers-picker="pick"
				data-providers-thinking=""
				density="compact"
				variant="ghost"
			>
				<Dropdown.Value>{(level: ModelChoice["thinking"]) => t("level", level)}</Dropdown.Value>
				<Dropdown.Icon />
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup data-providers-levels="">
						<Dropdown.List>
							{THINKING_LEVELS.map((level) => (
								<Dropdown.Item data-providers-level={level} key={level} value={level}>
									<Dropdown.ItemText>{t("level", level)}</Dropdown.ItemText>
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

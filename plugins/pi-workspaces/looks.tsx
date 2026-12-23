// The icons and colours a space may have.
import {
	AutoAwesomeIcon,
	BoltIcon,
	BuildIcon,
	CalendarMonthIcon,
	CloudIcon,
	CodeIcon,
	DrawIcon,
	GroupIcon,
	HomeIcon,
	ImageIcon,
	KeyIcon,
	LayersIcon,
	MenuBookIcon,
	MonitoringIcon,
	NeurologyIcon,
	PublicIcon,
	ShapesIcon,
	SmartToyIcon,
	TerminalIcon,
} from "@earendil-works/pi-roam/v1/web";
import type { ComponentType } from "react";
import styles from "./workspaces.module.css";

export const ICONS = {
	home: HomeIcon,
	work: BuildIcon,
	code: CodeIcon,
	robot: SmartToyIcon,
	bolt: BoltIcon,
	book: MenuBookIcon,
	people: GroupIcon,
	world: PublicIcon,
	shapes: ShapesIcon,
	draw: DrawIcon,
	image: ImageIcon,
	chart: MonitoringIcon,
	mind: NeurologyIcon,
	stars: AutoAwesomeIcon,
	calendar: CalendarMonthIcon,
	terminal: TerminalIcon,
	key: KeyIcon,
	cloud: CloudIcon,
} as const satisfies Readonly<Record<string, ComponentType>>;
export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as readonly IconName[];
export const COLORS = ["blue", "green", "amber", "red", "pink", "violet", "teal", "gray"] as const;

export type Look = { readonly icon: string; readonly color: string };

/** A space's icon on its colour. */
export function Badge({ look, size }: { readonly look: Look; readonly size?: "large" }) {
	const Icon = look.icon in ICONS ? ICONS[look.icon as IconName] : HomeIcon;
	return (
		<span aria-hidden="true" className={styles.badge} data-color={look.color} data-size={size}>
			<Icon />
		</span>
	);
}

/** What a row's summary says of a space's look. */
export function lookOf(summary: Readonly<Record<string, unknown>> | null | undefined): Look {
	const text = (value: unknown, other: string) => (typeof value === "string" ? value : other);
	return { icon: text(summary?.icon, "home"), color: text(summary?.color, "blue") };
}

/** The hub's mark in Root's tree, by which the stylesheet leaves its row out: its menu would delete every space. */
export function HubIcon() {
	return (
		<span data-spaces-hub="">
			<LayersIcon />
		</span>
	);
}

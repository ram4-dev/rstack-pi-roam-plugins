import { CalendarMonthIcon } from "@earendil-works/pi-roam/v1/web";
import type { ReactNode } from "react";

/** Marks the tree's rows of automations, which the bar's own section shows (automations.module.css). */
export const AutomationIcon = () => <CalendarMonthIcon data-automation-icon="" />;

const drawn = (lines: ReactNode) => () => (
	<svg
		aria-hidden="true"
		fill="none"
		height={20}
		stroke="currentColor"
		strokeLinecap="round"
		strokeLinejoin="round"
		strokeWidth={2.2}
		viewBox="0 0 20 20"
		width={20}
	>
		{lines}
	</svg>
);
export const PlayIcon = drawn(<path d="M6.5 4.5 15 10l-8.5 5.5z" />);
export const PauseIcon = drawn(<path d="M7 5v10M13 5v10" />);
export const ResumeIcon = drawn(<path d="M5 5v10M9 5.5 15.5 10 9 14.5z" />);

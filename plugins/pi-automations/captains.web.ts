// The section Captains' panel lets another plugin add (its `contract.web.ts`), copied: bound by name and version.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";
import { captainsPlugin } from "./captains.ts";

export type CaptainPanelPart = {
	readonly part: string;
	readonly order: number;
	readonly component: ComponentType<{ readonly captain: WorkspaceId }>;
};
export const CaptainPanelParts = captainsPlugin.registry<readonly CaptainPanelPart[], readonly CaptainPanelPart[]>(
	"panel-parts",
	{ version: 1 },
);

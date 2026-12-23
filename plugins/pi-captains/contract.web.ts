// What another plugin adds to a captain's panel: a section of its own, between its issues and its files. A plugin copies
// this file: the registry's name and version bind them.

import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ComponentType } from "react";
import { captainsPlugin } from "./plugin.ts";

export type CaptainPanelPart = {
	/** `<plugin>.<name>`; one contributed twice shows once. */
	readonly part: string;
	/** Among the added ones; ties in plugin order. */
	readonly order: number;
	/** Draws the section, its heading included; `captain`: the captain's place. */
	readonly component: ComponentType<{ readonly captain: WorkspaceId }>;
};

export const CaptainPanelParts = captainsPlugin.registry<readonly CaptainPanelPart[], readonly CaptainPanelPart[]>(
	"panel-parts",
	{ version: 1 },
);

import { oneOf } from "@earendil-works/pi-roam/v1";
import { glassPlugin } from "./plugin.ts";

/** `auto`: glass while the computer keeps up. `full`: always. `solid`: none, the same shapes on firm grounds. */
export const AMOUNTS = ["auto", "full", "solid"] as const;
export type Amount = (typeof AMOUNTS)[number];

/** How much glass the person wants, on all of their pages. */
export const GlassAmount = glassPlugin.preference<Amount>("amount", {
	version: 1,
	schema: oneOf(...AMOUNTS),
	default: "auto",
});

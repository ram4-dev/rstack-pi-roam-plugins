// The game's name over it on a phone, in the reader's language: the arena's own is one for everybody. Any other title is
// Pi's, as it is.
import { locatedThing, type Target, useLocate, useMessages } from "@earendil-works/pi-roam/v1/web";
import { TitleBarTitle } from "@earendil-works/pi-roam/v1/web/chrome";
import type { CodingScreenTitleProps } from "@earendil-works/pi-roam/v1/web/coding";
import { ArenaKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { BattleIcon } from "./rail.tsx";

export function ScreenTitle({ shows, BuiltIn }: CodingScreenTitleProps) {
	return shows.kind === "focus" && shows.target.kind === "thing" ? (
		<ThingTitle BuiltIn={BuiltIn} shows={shows} target={shows.target} />
	) : (
		<BuiltIn shows={shows} />
	);
}

function ThingTitle({ shows, BuiltIn, target }: CodingScreenTitleProps & { readonly target: Target }) {
	const { t } = useMessages(messages);
	const located = useLocate(target);
	const isArena = located.kind === "ready" && locatedThing(located)?.kind === ArenaKind.name;
	return isArena ? <TitleBarTitle icon={<BattleIcon />} title={t("title")} /> : <BuiltIn shows={shows} />;
}

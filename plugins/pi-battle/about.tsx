// What an ability or an attack is: in words, where it is pressed, and only when somebody presses.
import { Button } from "@earendil-works/elanor-react";
import { useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { type KeyboardEvent, useEffect, useEffectEvent, useId, useState } from "react";
import styles from "./battle.module.css";
import type { Play } from "./clock.ts";
import type { AboutIt } from "./contract.ts";
import { messages } from "./messages.ts";
import type { Language } from "./types.tsx";

type Open = number | "ability" | undefined;

/** One open at a time; `props` go on what opens each. */
export function useAbout() {
	const [open, setOpen] = useState<Open>(undefined);
	const id = useId();
	return {
		...{ open, id },
		props: (which: Exclude<Open, undefined>) => ({
			"aria-controls": open === which ? id : undefined,
			"aria-expanded": open === which,
			"data-battle-about": which,
			onClick: () => setOpen(open === which ? undefined : which),
			onKeyDown: ({ key }: KeyboardEvent) => {
				if (key === "Escape") setOpen(undefined);
			},
		}),
	};
}

type Props = {
	readonly id: string;
	readonly play: Play;
	/** Whose, by its number in PokéAPI. */
	readonly creature: number;
	readonly which: number | "ability";
	readonly lang: Language;
	/** An attack's own numbers, in words. */
	readonly facts?: string | undefined;
	/** Its name first, where it isn't right above. */
	readonly named?: boolean;
};
/** Remounted for each one: give it a `key`. */
export function About({ id, play, creature, which, lang, facts, named = false }: Props) {
	const { t } = useMessages(messages);
	const action = useAction(play);
	const [got, setGot] = useState<AboutIt | "none" | undefined>(undefined);
	const ask = useEffectEvent(async (isGone: () => boolean) => {
		setGot(undefined);
		const result = await action.overlap((ctx) =>
			play.about({ creature, move: which === "ability" ? -1 : which }, ctx),
		);
		if (!isGone()) setGot(result.kind === "done" && result.value.reached ? result.value : "none");
	});
	const [tries, setTries] = useState(0);
	// biome-ignore lint/correctness/useExhaustiveDependencies: each try asks again.
	useEffect(() => {
		let gone = false;
		void ask(() => gone);
		return () => {
			gone = true;
		};
	}, [tries]);
	const text = typeof got === "object" ? got.text[lang] || got.text.en || got.text.es : "";
	const spoken = typeof got === "object" && got.text[lang] === "" ? (lang === "es" ? "en" : "es") : lang;
	return (
		<div className={styles.about} data-battle-about-open={which} id={id}>
			{facts === undefined ? null : <span className={styles.aboutNote}>{facts}</span>}
			<output>
				{got === undefined ? (
					t("aboutLoading")
				) : got === "none" ? (
					t("aboutFailed")
				) : (
					<>
						{named && got.name.en !== "" ? <strong>{got.name[lang]}: </strong> : null}
						{text === "" ? t("aboutNone") : <span lang={spoken}>{text}</span>}
						<span className={styles.aboutNote}>
							{which === "ability" ? t("abilityNote") : text === "" ? "" : t("moveNote")}
						</span>
					</>
				)}
			</output>
			{got === "none" ? (
				<Button density="compact" hierarchy="secondary" onClick={() => setTries(tries + 1)}>
					{t("retry")}
				</Button>
			) : null}
		</div>
	);
}

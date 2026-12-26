import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { useEffect, useState } from "react";
import { GlassAmount } from "./amount.ts";
import { type Step, watchFrames } from "./budget.ts";
import { placeGlass } from "./place-glass.ts";

/** Who asked the system for less transparency or more contrast has none, whatever the setting says. */
const FIRM = "(prefers-reduced-transparency: reduce), (prefers-contrast: more), (forced-colors: active)";

/** Puts the glass on the page while the plugin is on, and leaves the page as it was. */
export function GlassHold() {
	const [amount] = usePreference(GlassAmount);
	const firm = useFirm();
	const [step, setStep] = useState<Step>("lens");
	const solid = firm || amount === "solid";
	useEffect(() => {
		if (amount !== "auto" || solid) {
			setStep("lens");
			return;
		}
		let now: Step = "lens";
		return watchFrames(
			() => now,
			(next) => {
				now = next;
				setStep(next);
			},
		);
	}, [amount, solid]);
	const worn = solid ? "solid" : step;
	useEffect(() => placeGlass(worn), [worn]);
	return null;
}

function useFirm(): boolean {
	const [firm, setFirm] = useState(() => matchMedia(FIRM).matches);
	useEffect(() => {
		const asked = matchMedia(FIRM);
		const read = () => setFirm(asked.matches);
		read();
		asked.addEventListener("change", read);
		return () => asked.removeEventListener("change", read);
	}, []);
	return firm;
}

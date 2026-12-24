// Where the model picker's focus goes when its card closes (`ModelPickerProps.returnFocus`). With it given, a pick, Escape
// or a press on the trigger sends the focus there instead of the trigger, so a pick is announced at the trigger, which a
// screen reader no longer reads. Without it Base UI's default stays: the focus back on the trigger.
import { announce } from "@earendil-works/elanor-react";
import { useMemo, useRef } from "react";

/** The card's focus rule: `trigger` and `popup` are its refs, `closed` is called as it closes, the popup takes `finalFocus`. */
export function useReturnFocus(returnFocus: (() => void) | undefined) {
	const trigger = useRef<HTMLButtonElement>(null);
	const popup = useRef<HTMLDivElement>(null);
	return useMemo(() => {
		/** Whether the focus is on nothing, in the card or on its trigger; another control that took it keeps it. */
		const ours = () => {
			const focused = document.activeElement;
			const onNothing = (focused === null || focused === document.body) && getSelection()?.isCollapsed !== false;
			return onNothing || focused === trigger.current || popup.current?.contains(focused) === true;
		};
		// At once, not in `finalFocus` alone: that runs after the exit animation, and a key typed meanwhile would land in
		// the closing search. A microtask: Base UI moves the focus after it tells the close.
		const closed = (): void => {
			if (returnFocus !== undefined && ours()) queueMicrotask(returnFocus);
		};
		const finalFocus = (): false => {
			if (ours()) returnFocus?.();
			return false;
		};
		const picked = (text: string): void => {
			if (returnFocus !== undefined && trigger.current !== null) announce(text, trigger.current);
		};
		return { trigger, popup, closed, picked, finalFocus: returnFocus === undefined ? undefined : finalFocus };
	}, [returnFocus]);
}

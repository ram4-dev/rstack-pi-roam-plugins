// PokéAPI's pictures on the page. They come as everything else of the game does, by the page's own link: a request of the
// browser's for an image says nothing of who is signed in. Each is asked for once while the game is open.
import { useAction } from "@earendil-works/pi-roam/v1/web";
import { createContext, useCallback, useEffect, useRef } from "react";
import type { Play } from "./clock.ts";
import type { PictureKind } from "./contract.ts";

/** An address to show it by; `undefined`: it can't be had. */
export type GetPicture = (id: number, kind: PictureKind) => Promise<string | undefined>;
export const Pictures = createContext<GetPicture>(async () => undefined);

export function usePictures(play: Play | undefined): GetPicture {
	const action = useAction(play);
	const latest = useRef({ action, play });
	useEffect(() => {
		latest.current = { action, play };
	});
	const got = useRef(new Map<string, Promise<string | undefined>>());
	useEffect(
		() => () => {
			for (const each of got.current.values()) void each.then((url) => url && URL.revokeObjectURL(url));
			got.current.clear();
		},
		[],
	);
	return useCallback((id, kind) => {
		const key = `${id}-${kind}`;
		const before = got.current.get(key);
		if (before !== undefined) return before;
		const now = (async () => {
			const { action, play } = latest.current;
			if (play === undefined) return undefined;
			const result = await action.overlap((ctx) => play.picture({ id, kind }, ctx));
			if (result.kind !== "done" || result.value.data === "") return undefined;
			const bytes = Uint8Array.from(atob(result.value.data), (each) => each.charCodeAt(0));
			return URL.createObjectURL(new Blob([bytes], { type: bytes[0] === 0x47 ? "image/gif" : "image/png" }));
		})();
		got.current.set(key, now);
		// One that failed is asked for again the next time.
		void now.then((url) => url === undefined && got.current.delete(key));
		return now;
	}, []);
}

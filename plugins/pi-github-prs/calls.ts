// The page's calls to the server: each ends, with its value or with words for the person in their language. A read
// that gets no answer in time says so instead of loading for ever.
import { type Context, type MessageData, withAbortSignal } from "@earendil-works/pi-roam/v1";
import { messageOf, useAction, useErrorText, useMessages, useMessageText } from "@earendil-works/pi-roam/v1/web";
import { useCallback, useRef, useState } from "react";
import { messages } from "./messages.ts";

export const useT = () => useMessages(messages).t;
export type Texts = ReturnType<typeof useT>;

/** A failure in the reader's words; `text`, the message it came as, tells some apart. */
export class CallError extends Error {
	readonly text: MessageData | undefined;
	constructor(words: string, text?: MessageData) {
		super(words);
		this.text = text;
	}
}

export const wordsOf = (reason: unknown, fallback: string) =>
	reason instanceof Error && reason.message ? reason.message : fallback;

/** How long the page waits for a read: longer than the server gives GitHub, so its own words come first. */
const READ_MS = 55_000;

export type Call = <T>(
	call: (context: Context) => T | Promise<T>,
	options?: { signal?: AbortSignal; write?: boolean },
) => Promise<T>;

/** Calls on the object `of` names, any number at once. A `write` waits for its answer however long it takes. */
export function useCalls(of: Parameters<typeof useAction>[0]): Call {
	const { overlap } = useAction(of);
	const errorText = useErrorText();
	const text = useMessageText();
	const t = useT();
	return useCallback<Call>(
		async (call, { signal, write = false } = {}) => {
			const over = new AbortController();
			const stop = () => over.abort();
			signal?.addEventListener("abort", stop, { once: true });
			let timer: ReturnType<typeof setTimeout> | undefined;
			const late = new Promise<never>((_, reject) => {
				if (write) return;
				timer = setTimeout(() => {
					reject(new CallError(t("gaveUp")));
					stop();
				}, READ_MS);
				over.signal.addEventListener("abort", () => reject(new CallError(t("ghCancelled"))), { once: true });
			});
			late.catch(() => {});
			const failed = (error: unknown) => {
				const more = (error as { details?: { more?: unknown } } | null)?.details?.more;
				const rest = (Array.isArray(more) ? more : []).map((each) => messageOf({ details: { message: each } }));
				const words = [errorText(error), ...rest.flatMap((each) => (each === undefined ? [] : [text(each)]))];
				return new CallError(words.join(" "), messageOf(error));
			};
			try {
				const run = overlap(async (context) => {
					try {
						return { value: await call(withAbortSignal(over.signal, context)) };
					} catch (error) {
						return { error: failed(error) };
					}
				});
				const result = await Promise.race([run, late]);
				if (result.kind === "failed") throw new CallError(result.error);
				if ("error" in result.value) throw result.value.error;
				return result.value.value;
			} finally {
				clearTimeout(timer);
				signal?.removeEventListener("abort", stop);
			}
		},
		[overlap, errorText, text, t],
	);
}

/** One call at a time, and its failure in words. */
export function useCall() {
	const t = useT();
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string>();
	const out = useRef(false);
	const run = async (call: () => Promise<unknown>) => {
		if (out.current) return;
		out.current = true;
		setBusy(true);
		setError(undefined);
		try {
			await call();
		} catch (reason) {
			setError(wordsOf(reason, t("unknownFailure")));
		} finally {
			out.current = false;
			setBusy(false);
		}
	};
	return { busy, error, run };
}

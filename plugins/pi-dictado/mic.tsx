// The microphone and its line, for any field (`contract.web.ts`). Held down it listens until let go; tapped, until the
// next tap. Escape throws away what was recorded. What is heard is written in the field, never sent.

import { Button, IconButton } from "@earendil-works/elanor-react";
import {
	CloseSmallIcon,
	type Command,
	useCommand,
	useCommandKeys,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { MeModalRoute, meRoute } from "@earendil-works/pi-roam/v1/web/chrome";
import { openModalRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { usePreference } from "@earendil-works/pi-roam/v1/web/preferences";
import { type PointerEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Dictation, Setup, Vocabulary, type Why } from "./contract.ts";
import type { DictateProps } from "./contract.web.ts";
import styles from "./dictation.module.css";
import { MicIcon, StopIcon } from "./icons.tsx";
import { messages } from "./messages.ts";
import { dictationPlugin } from "./plugin.ts";
import { wake } from "./recorder.ts";
import { type Dictated, dictatedOf, type Phase, type Remote, usePhase } from "./takes.ts";
import { useMyMachines } from "./use-machines.ts";

export const DictateCommand: Command = {
	id: dictationPlugin.id("dictate"),
	title: messages.message("dictate"),
	keys: ["mod+alt+v"],
};
export const SECTION = "dictation";
/** A press longer than this listens only while it lasts. */
const HOLD_MS = 400;

export function MicButton({ field, workspace, insert, replace, focus }: DictateProps) {
	const { t } = useMessages(messages);
	const dictated = dictatedOf(field);
	const phase = usePhase(dictated);
	const [setup] = usePreference(Setup);
	const [{ terms }] = usePreference(Vocabulary);
	const hold = useHeld(Dictation, { workspace }, []);
	const remote = hold.kind === "ready" ? (hold.held.plain as unknown as Remote) : undefined;
	const latest = useRef({ insert, replace });
	useLayoutEffect(() => {
		latest.current = { insert, replace };
		dictated.remote = remote;
		dictated.settings = { ...setup, terms };
	});
	useEffect(
		() =>
			dictated.placed({
				insert: (text) => latest.current.insert(text),
				replace: (from, to) => latest.current.replace(from, to),
			}),
		[dictated],
	);
	const listening = phase.kind === "listening";
	const working = phase.kind === "working";
	/** One at a time, and what is kept is decided first, in its line. */
	const off = working || phase.kind === "kept";
	const toggle = () => {
		if (listening) void dictated.finish();
		else void dictated.start();
	};
	useCommand(DictateCommand, off ? undefined : toggle);
	useEffect(() => {
		if (!listening) return;
		// Before the composer's own Escape, which would stop the agent.
		const cancel = (event: KeyboardEvent) => {
			if (event.key !== "Escape" || event.isComposing) return;
			event.preventDefault();
			event.stopImmediatePropagation();
			dictated.cancel();
			focus?.();
		};
		window.addEventListener("keydown", cancel, { capture: true });
		return () => window.removeEventListener("keydown", cancel, { capture: true });
	}, [listening, dictated, focus]);
	const button = useRef<HTMLButtonElement>(null);
	useEffect(
		() => dictated.meter((level) => button.current?.style.setProperty("--level", level.toFixed(2))),
		[dictated],
	);
	/** When this press began to listen; `undefined`: the press was to finish. */
	const pressed = useRef<number | undefined>(undefined);
	const onDown = (event: PointerEvent<HTMLButtonElement>) => {
		if (event.button !== 0 || off) return;
		event.currentTarget.setPointerCapture(event.pointerId);
		pressed.current = listening ? undefined : performance.now();
		toggle();
	};
	const onUp = () => {
		wake();
		const began = pressed.current;
		pressed.current = undefined;
		// The browser's question about the microphone ends the press: it goes on as a tap.
		if (began !== undefined && performance.now() - began > HOLD_MS && dictated.phase.kind === "listening")
			void dictated.finish();
	};
	const keys = useCommandKeys(DictateCommand);
	const label = listening ? t("finish") : keys === null ? t("dictate") : t("dictateWith", keys);
	return (
		<IconButton
			aria-busy={working || undefined}
			aria-label={label}
			aria-pressed={listening}
			className={styles.mic}
			data-dictate={phase.kind}
			disabled={off}
			hierarchy="tertiary"
			// A key's press: a pointer's was taken as it began.
			onClick={(event) => {
				if (event.detail === 0) toggle();
			}}
			onContextMenu={(event) => event.preventDefault()}
			onPointerCancel={() => {
				pressed.current = undefined;
			}}
			onPointerDown={onDown}
			onPointerUp={onUp}
			ref={button}
			title={label}
		>
			{listening ? <StopIcon /> : <MicIcon />}
		</IconButton>
	);
}

/** The line under the field: what is going on, and what the person can do about it. */
export function Line({ field }: { readonly field: string }) {
	const dictated = dictatedOf(field);
	const phase = usePhase(dictated);
	return phase.kind === "idle" || phase.kind === "waiting" ? null : (
		<div className={styles.line} data-dictation-line={phase.kind}>
			<Said dictated={dictated} phase={phase} />
		</div>
	);
}

function Said({ dictated, phase }: { readonly dictated: Dictated; readonly phase: Phase }) {
	const { t } = useMessages(messages);
	const why = useWhy();
	const close = (
		<IconButton aria-label={t("close")} hierarchy="tertiary" onClick={() => dictated.cancel()}>
			<CloseSmallIcon />
		</IconButton>
	);
	switch (phase.kind) {
		case "listening":
			return (
				<>
					<Meter dictated={dictated} />
					<Clock since={phase.since} />
					{phase.unanswered === undefined ? (
						<span className={styles.escape}>{t("escape")}</span>
					) : (
						<output>
							{why(phase.unanswered.why, phase.unanswered.machine)} {t("stillKept")}
						</output>
					)}
					<Button hierarchy="tertiary" onClick={() => dictated.cancel()}>
						{t("cancel")}
					</Button>
				</>
			);
		case "working":
			return <output>{t("working")}</output>;
		case "written":
			return (
				<>
					<output>{t("removed", phase.heard.removed.map((each) => `«${each}»`).join(", "))}</output>
					<Button data-dictation-swap="" hierarchy="tertiary" onClick={() => dictated.swap()}>
						{t(phase.original ? "clean" : "original")}
					</Button>
					{close}
				</>
			);
		case "silence":
			return (
				<>
					<output>{t("silence")}</output>
					{close}
				</>
			);
		case "kept":
			return (
				<>
					<strong role="alert">
						{phase.why === "none" ? t("stopped") : why(phase.why, phase.machine)} {t("kept", phase.seconds)}
					</strong>
					<Button data-dictation-retry="" hierarchy="secondary" onClick={() => void dictated.finish()}>
						{t(phase.why === "none" ? "transcribe" : "retry")}
					</Button>
					<Button hierarchy="tertiary" onClick={() => dictated.cancel()}>
						{t("discard")}
					</Button>
				</>
			);
		case "noMicrophone":
			return (
				<>
					<strong role="alert">{t(phase.why)}</strong>
					{close}
				</>
			);
		case "noMachine":
			return (
				<>
					<output>{t("noMachine")}</output>
					<Button
						data-dictation-setup=""
						hierarchy="secondary"
						onClick={() => {
							dictated.cancel();
							openModalRoute(MeModalRoute, meRoute.format({ kind: "section", name: SECTION }));
						}}
					>
						{t("choose")}
					</Button>
					{close}
				</>
			);
		default:
			return null;
	}
}

/** Why it wasn't heard, with the machine's own name. */
function useWhy(): (why: Why, machine: string) => string {
	const { t } = useMessages(messages);
	const rows = useMyMachines();
	return (why, machine) => {
		if (why === "none") return "";
		if (why === "gone") return t("gone");
		return t(why, rows.find((each) => each.machine === machine)?.name ?? t("thatMachine"));
	};
}

const BARS = [0.55, 0.85, 1, 0.7, 0.45];
/** How loud the voice is: bars that move with it. */
function Meter({ dictated }: { readonly dictated: Dictated }) {
	const meter = useRef<HTMLSpanElement>(null);
	useEffect(
		() => dictated.meter((level) => meter.current?.style.setProperty("--level", level.toFixed(2))),
		[dictated],
	);
	return (
		<span aria-hidden className={styles.meter} data-dictation-meter="" ref={meter}>
			{BARS.map((share) => (
				<span key={share} style={{ "--share": share } as React.CSSProperties} />
			))}
		</span>
	);
}

function Clock({ since }: { readonly since: number }) {
	const { t } = useMessages(messages);
	const [now, setNow] = useState(since);
	useEffect(() => {
		const timer = setInterval(() => setNow(Date.now()), 500);
		return () => clearInterval(timer);
	}, []);
	return <span className={styles.clock}>{t("listening", Math.max(0, now - since) / 1_000)}</span>;
}

// Where the body is written: words with bold, italics and lists, and nothing else. What is pasted or dropped comes in as
// words. The server cleans it all again (`rich.ts`).

import { Button } from "@earendil-works/elanor-react";
import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";

const NAMES: Readonly<Record<string, string>> = {
	...{ B: "b", STRONG: "b", I: "i", EM: "i", UL: "ul", OL: "ol", LI: "li", DIV: "div", P: "div", BR: "br" },
};
/** Only those marks, without anything on them. */
function copyOf(from: Node, into: Node): void {
	for (const node of from.childNodes) {
		if (node.nodeType === Node.TEXT_NODE) into.appendChild(document.createTextNode(node.textContent ?? ""));
		if (!(node instanceof Element)) continue;
		const name = NAMES[node.tagName];
		if (name === undefined) {
			if (!["SCRIPT", "STYLE", "TEMPLATE"].includes(node.tagName)) copyOf(node, into);
			continue;
		}
		const made = document.createElement(name);
		copyOf(node, made);
		into.appendChild(made);
	}
}
/** What is in `field`, as it is kept. */
function htmlOf(field: Node): string {
	const clean = document.createElement("div");
	copyOf(field, clean);
	return clean.textContent?.trim() === "" ? "" : clean.innerHTML;
}

const KINDS = ["bold", "italic", "insertUnorderedList"] as const;
export function Editor({
	html,
	onChange,
	focus,
	children,
}: {
	/** What it starts with; another `key`, to start again. */
	readonly html: string;
	readonly onChange: (html: string) => void;
	readonly focus: boolean;
	/** Beside its marks. */
	readonly children?: ReactNode;
}) {
	const { t } = useMessages(messages);
	const field = useRef<HTMLDivElement>(null);
	const [empty, setEmpty] = useState(html === "");
	const [on, setOn] = useState<ReadonlySet<string>>(new Set());
	const first = useRef(html);
	const heard = useRef(onChange);
	heard.current = onChange;
	useLayoutEffect(() => {
		const into = field.current!;
		into.replaceChildren();
		// Read by a parser that loads and runs nothing, and only what may be there is taken.
		copyOf(new DOMParser().parseFromString(first.current, "text/html").body, into);
	}, []);
	// biome-ignore lint/correctness/useExhaustiveDependencies: once, as it opens.
	useEffect(() => {
		if (!focus) return;
		field.current?.focus({ preventScroll: true });
		field.current?.scrollIntoView({ block: "center" });
	}, []);
	useEffect(() => {
		const look = () => {
			if (field.current?.contains(document.activeElement) !== true) return;
			setOn(new Set(KINDS.filter((each) => document.queryCommandState(each))));
		};
		document.addEventListener("selectionchange", look);
		return () => document.removeEventListener("selectionchange", look);
	}, []);
	useEffect(() => {
		const into = field.current!;
		const words = (event: InputEvent) => {
			if (event.inputType !== "insertFromPaste" && event.inputType !== "insertFromDrop") return;
			event.preventDefault();
			const text = event.dataTransfer?.getData("text/plain") ?? "";
			if (text !== "") document.execCommand("insertText", false, text.replace(/\r\n?/g, "\n"));
		};
		into.addEventListener("beforeinput", words);
		return () => into.removeEventListener("beforeinput", words);
	}, []);
	const changed = () => {
		const now = htmlOf(field.current!);
		setEmpty(field.current!.textContent === "" && field.current!.querySelector("li") === null);
		heard.current(now);
	};
	const mark = (kind: (typeof KINDS)[number]) => {
		field.current?.focus();
		document.execCommand("styleWithCSS", false, "false");
		document.execCommand(kind);
		setOn(new Set(KINDS.filter((each) => document.queryCommandState(each))));
		changed();
	};
	const button = (kind: (typeof KINDS)[number], label: string, shows: ReactNode) => (
		<Button
			aria-label={label}
			aria-pressed={on.has(kind)}
			className={styles.mark!}
			data-mail-mark={kind}
			density="compact"
			hierarchy="tertiary"
			onClick={() => mark(kind)}
			// The words stay selected.
			onMouseDown={(event: { preventDefault: () => void }) => event.preventDefault()}
			title={label}
		>
			{shows}
		</Button>
	);
	return (
		<div className={styles.editor}>
			{/* biome-ignore lint/a11y/useSemanticElements: a text area has no bold. */}
			<div
				aria-label={t("message")}
				aria-multiline="true"
				className={styles.writing}
				contentEditable
				data-empty={empty ? "" : undefined}
				data-hint={t("writeHere")}
				data-mail-writing=""
				onInput={changed}
				ref={field}
				role="textbox"
				spellCheck
				suppressContentEditableWarning
				tabIndex={0}
			/>
			<div className={styles.marks}>
				{button("bold", t("bold"), <b>{t("bold")[0]}</b>)}
				{button("italic", t("italic"), <i>{t("italic")[0]}</i>)}
				{button("insertUnorderedList", t("bullets"), "• –")}
				{children}
			</div>
		</div>
	);
}

// Whom it is for: each with its address in sight, always. Only whom the person wrote to before is offered.

import { useMessages } from "@earendil-works/pi-roam/v1/web";
import { useId, useState } from "react";
import styles from "./mail.module.css";
import { messages } from "./messages.ts";
import { isForeign, isSame, peopleIn, type Someone, unlike } from "./people.ts";
import { type Held, useAnswer } from "./use-mail.ts";

export function PeopleField({
	name,
	label,
	people,
	held,
	focus = false,
	onChange,
	onLeft,
}: {
	readonly name: "to" | "cc" | "bcc";
	readonly label: string;
	readonly people: readonly Someone[];
	readonly held: Held;
	readonly focus?: boolean;
	readonly onChange: (people: Someone[]) => void;
	/** Words that aren't somebody yet: with them it can't go. */
	readonly onLeft: (words: string) => void;
}) {
	const { t } = useMessages(messages);
	const id = useId();
	const [words, setWords] = useState("");
	const [wrong, setWrong] = useState("");
	const { value: known = [] } = useAnswer(
		`known ${words.trim()}`,
		0,
		held.can.write === undefined || words.trim().length < 2
			? undefined
			: (ctx) => held.can.write!.known({ words: words.trim() }, ctx),
	);
	const offered = known.filter(({ address }) => !people.some((each) => isSame(each.address, address)));
	const say = (text: string) => {
		setWords(text);
		onLeft(text.trim());
	};
	const add = (more: readonly Someone[]) => {
		setWrong("");
		say("");
		if (more.length > 0) onChange(unlike([...people, ...more]));
	};
	/** `false`: some of it is nobody, and stays to be put right. */
	const take = (text: string): void => {
		const { people: found, wrong: left } = peopleIn(text);
		add(found);
		setWrong(left.join(", "));
		if (left.length > 0) say(left.join(", "));
	};
	const foreign = people.some(({ address }) => isForeign(address));
	return (
		<div className={styles.whom} data-mail-whom={name}>
			<label className={styles.fieldName} htmlFor={id}>
				{label}
			</label>
			<div className={styles.chips}>
				{people.map(({ name: who, address }) => (
					<span className={styles.chip} data-mail-person={address} key={address}>
						{who === "" ? null : <span>{who}</span>}
						<span className={who === "" ? undefined : styles.chipAddress}>{address}</span>
						<button
							aria-label={t("takeOut", address)}
							onClick={() => onChange(people.filter((each) => each.address !== address))}
							type="button"
						>
							×
						</button>
					</span>
				))}
				<input
					aria-describedby={wrong === "" ? undefined : `${id}-wrong`}
					aria-invalid={wrong !== ""}
					autoCapitalize="none"
					autoComplete="off"
					autoCorrect="off"
					// biome-ignore lint/a11y/noAutofocus: a new mail begins here.
					autoFocus={focus}
					className={styles.chipInput}
					data-mail-people={name}
					id={id}
					inputMode="email"
					onBlur={() => words.trim() !== "" && take(words)}
					onChange={({ currentTarget: { value } }) => {
						setWrong("");
						if (/[,;\n]\s*$/.test(value)) take(value);
						else say(value);
					}}
					onKeyDown={(event) => {
						if (event.key === "Enter" || (event.key === "Tab" && words.trim() !== "")) {
							if (event.key === "Enter") event.preventDefault();
							const [one] = offered;
							if (one !== undefined && !words.includes("@")) add([one]);
							else take(words);
						}
						if (event.key === "Backspace" && words === "" && people.length > 0) onChange(people.slice(0, -1));
					}}
					onPaste={(event) => {
						const text = event.clipboardData.getData("text/plain");
						if (!text.includes("@")) return;
						event.preventDefault();
						take(`${words}${text}`);
					}}
					placeholder={people.length === 0 ? t("addPeople") : undefined}
					spellCheck={false}
					type="text"
					value={words}
				/>
			</div>
			{offered.length === 0 ? null : (
				<ul className={styles.offers}>
					{offered.map((each) => (
						<li key={each.address}>
							<button
								data-mail-offer={each.address}
								// Before the field loses its focus and takes the words as they are.
								onMouseDown={(event) => event.preventDefault()}
								onClick={() => add([each])}
								type="button"
							>
								{each.name === "" ? null : <span>{each.name}</span>}
								<span className={styles.chipAddress}>{each.address}</span>
							</button>
						</li>
					))}
				</ul>
			)}
			{wrong === "" ? null : (
				<p className={styles.wrong} data-mail-wrong="" id={`${id}-wrong`}>
					{t("wrongAddress", wrong)}
				</p>
			)}
			{foreign ? <p className={styles.wrong}>{t("foreign")}</p> : null}
		</div>
	);
}

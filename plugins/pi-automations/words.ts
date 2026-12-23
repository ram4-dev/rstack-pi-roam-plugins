// An automation's time in words, in the reader's language: also a cron's, field by field.

import { parseCron, type When } from "./schedule.ts";

export type Tongue = "en" | "es";

const EN = {
	once: (at: string) => `Once, ${at}`,
	every: (span: string) => `Every ${span}`,
	units: { minute: ["minute", "minutes"], hour: ["hour", "hours"], day: ["day", "days"] },
	daily: "Every day",
	weekdays: "Monday to Friday",
	onWeekdays: "Monday to Friday",
	weekend: "Saturdays and Sundays",
	at: (time: string) => ` at ${time}`,
	and: " and ",
	everyMinute: "every minute",
	step: (n: number) => `every ${n} minutes`,
	past: (list: string) => `at minute ${list}`,
	eachHour: "of every hour",
	hours: (from: string, to: string) => `between ${from} and ${to}`,
	inHours: (list: string) => `in the hours ${list}`,
	hourStep: (n: number) => `every ${n} hours`,
	dates: (list: string) => `on day ${list} of the month`,
	or: "or",
	on: (list: string) => `on ${list}`,
	months: (list: string) => `in ${list}`,
	wrong: "This is not a cron expression: it needs five fields.",
};
const ES: typeof EN = {
	once: (at) => `Una vez, ${at}`,
	every: (span) => `Cada ${span}`,
	units: { minute: ["minuto", "minutos"], hour: ["hora", "horas"], day: ["día", "días"] },
	daily: "Todos los días",
	weekdays: "Lunes a viernes",
	onWeekdays: "de lunes a viernes",
	weekend: "Sábados y domingos",
	at: (time) => ` a las ${time}`,
	and: " y ",
	everyMinute: "cada minuto",
	step: (n) => `cada ${n} minutos`,
	past: (list) => `en el minuto ${list}`,
	eachHour: "de cada hora",
	hours: (from, to) => `entre las ${from} y las ${to}`,
	inHours: (list) => `en las horas ${list}`,
	hourStep: (n) => `cada ${n} horas`,
	dates: (list) => `el día ${list} del mes`,
	or: "o",
	on: (list) => `los ${list}`,
	months: (list) => `en ${list}`,
	wrong: "No es una expresión cron: necesita cinco campos.",
};

const two = (n: number) => String(n).padStart(2, "0");
const upper = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** 1 or 8 January 2024 is a Monday: a weekday's name comes from a date. */
function weekday(tongue: Tongue, day: number, width: "long" | "narrow" | "short"): string {
	return new Intl.DateTimeFormat(tongue, { weekday: width, timeZone: "UTC" }).format(Date.UTC(2024, 0, day));
}
const plural = (tongue: Tongue, day: number) => {
	const name = weekday(tongue, day, "long");
	return tongue === "en" || !name.endsWith("s") ? `${name}s` : name;
};
export const dayName = weekday;

/** A step a list of numbers follows from its first possible value to its last; `undefined`: none. */
function stepOf(values: readonly number[], size: number): number | undefined {
	if (values.length < 2 || values[0] !== 0) return undefined;
	const step = values[1]!;
	return values.every((value, at) => value === at * step) && values.length === Math.ceil(size / step)
		? step
		: undefined;
}
const inARow = (values: readonly number[]) => values.every((value, at) => at === 0 || value === values[at - 1]! + 1);

export function whenWords(when: When, tongue: Tongue): string {
	const w = tongue === "es" ? ES : EN;
	const joined = (list: readonly string[]) =>
		list.length < 2 ? (list[0] ?? "") : list.slice(0, -1).join(", ") + w.and + list.at(-1);
	switch (when.kind) {
		case "once": {
			const [date, time] = when.at.split("T") as [string, string];
			const day = new Intl.DateTimeFormat(tongue, { dateStyle: "long", timeZone: "UTC" }).format(Date.parse(date));
			return w.once(day) + w.at(time);
		}
		case "every": {
			const { minutes } = when;
			const [unit, size] =
				minutes % 1440 === 0
					? (["day", 1440] as const)
					: minutes % 60 === 0
						? (["hour", 60] as const)
						: (["minute", 1] as const);
			const count = minutes / size;
			return w.every(count === 1 ? w.units[unit][0]! : `${count} ${w.units[unit][1]}`);
		}
		case "weekly": {
			const days = [...when.days].sort((a, b) => a - b).join("");
			const named =
				days === "1234567"
					? w.daily
					: days === "12345"
						? w.weekdays
						: days === "67"
							? w.weekend
							: upper(joined([...when.days].sort((a, b) => a - b).map((day) => plural(tongue, day))));
			return named + w.at(when.time);
		}
		case "cron": {
			const cron = parseCron(when.expression);
			if (cron === undefined) return w.wrong;
			const { minutes, hours, dates, months, days } = cron;
			const parts: string[] = [];
			const hourStep = stepOf(hours, 24);
			const minuteStep = stepOf(minutes, 60);
			if (minutes.length * hours.length <= 4)
				parts.push(w.at(joined(hours.flatMap((h) => minutes.map((mi) => `${two(h)}:${two(mi)}`)))).trim());
			else {
				parts.push(
					minutes.length === 60
						? w.everyMinute
						: minuteStep !== undefined
							? w.step(minuteStep)
							: w.past(joined(minutes.map(String))),
				);
				if (hours.length === 24) {
					if (minutes.length < 60 && minuteStep === undefined) parts.push(w.eachHour);
				} else if (hourStep !== undefined) parts.push(w.hourStep(hourStep));
				else if (hours.length > 1 && inARow(hours))
					parts.push(w.hours(`${two(hours[0]!)}:00`, `${two(hours.at(-1)!)}:59`));
				else parts.push(w.inHours(joined(hours.map(String))));
			}
			const onDates = cron.anyDate ? undefined : w.dates(joined(dates.map(String)));
			// Monday first, Sunday last.
			const week = days.map((day) => (day === 0 ? 7 : day)).sort((a, b) => a - b);
			const onDays = cron.anyDay
				? undefined
				: week.join("") === "12345"
					? w.onWeekdays
					: w.on(joined(week.map((day) => plural(tongue, day))));
			if (onDates !== undefined && onDays !== undefined) parts.push(onDates, w.or, onDays);
			else if (onDates !== undefined || onDays !== undefined) parts.push((onDates ?? onDays)!);
			else if (minutes.length * hours.length <= 4) parts.unshift(w.daily.toLowerCase());
			if (months.length < 12) {
				const name = new Intl.DateTimeFormat(tongue, { month: "long", timeZone: "UTC" });
				parts.push(w.months(joined(months.map((month) => name.format(Date.UTC(2024, month - 1, 1))))));
			}
			return upper(parts.join(" "));
		}
	}
}

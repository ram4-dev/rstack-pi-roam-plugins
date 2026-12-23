import assert from "node:assert/strict";
import { it } from "node:test";
import type { When } from "../schedule.ts";
import { whenWords } from "../words.ts";

const zone = "America/Argentina/Buenos_Aires";
const says = (when: When, es: string, en: string) => {
	assert.equal(whenWords(when, "es"), es);
	assert.equal(whenWords(when, "en"), en);
};
const cron = (expression: string): When => ({ kind: "cron", expression, zone });

it("says when, in both languages", () => {
	says(
		{ kind: "once", at: "2026-12-24T18:00", zone },
		"Una vez, 24 de diciembre de 2026 a las 18:00",
		"Once, December 24, 2026 at 18:00",
	);
	says({ kind: "every", minutes: 120, from: 0, zone }, "Cada 2 horas", "Every 2 hours");
	says({ kind: "every", minutes: 1440, from: 0, zone }, "Cada día", "Every day");
	says(
		{ kind: "weekly", days: [1, 2, 3, 4, 5], time: "09:00", zone },
		"Lunes a viernes a las 09:00",
		"Monday to Friday at 09:00",
	);
	says(
		{ kind: "weekly", days: [6, 1], time: "09:00", zone },
		"Lunes y sábados a las 09:00",
		"Mondays and Saturdays at 09:00",
	);
});

it("says a cron", () => {
	says(cron("0 9 * * *"), "Todos los días a las 09:00", "Every day at 09:00");
	says(
		cron("*/15 9-17 * * 1-5"),
		"Cada 15 minutos entre las 09:00 y las 17:59 de lunes a viernes",
		"Every 15 minutes between 09:00 and 17:59 Monday to Friday",
	);
	says(cron("30 8 1 * *"), "A las 08:30 el día 1 del mes", "At 08:30 on day 1 of the month");
	says(
		cron("0 9 1 1 5"),
		"A las 09:00 el día 1 del mes o los viernes en enero",
		"At 09:00 on day 1 of the month or on Fridays in January",
	);
	says(cron("5 * * * *"), "En el minuto 5 de cada hora", "At minute 5 of every hour");
	says(
		cron("nope"),
		"No es una expresión cron: necesita cinco campos.",
		"This is not a cron expression: it needs five fields.",
	);
});

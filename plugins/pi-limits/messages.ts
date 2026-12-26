import { formatNumber, formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { DAY_MINUTES, MONTH_MINUTES, WEEK_MINUTES } from "./contract.ts";
import { limitsPlugin } from "./plugin.ts";

const hour = (at: number) => formatTime(at, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();
/** The hour today; the day too on another. */
const when = (at: number) =>
	isToday(at)
		? hour(at)
		: formatTime(at, {
				weekday: "short",
				day: "numeric",
				month: "short",
				hour: "2-digit",
				minute: "2-digit",
				hourCycle: "h23",
			});
const day = (at: number) => formatTime(at, { day: "numeric", month: "short", year: "numeric" });
/** A sentence after a colon. */
const lower = (text: string) => text.slice(0, 1).toLowerCase() + text.slice(1);
/** Figures and dates in the reader's language: only a text of these knows it. */
const FIGURES = {
	/** Rounded down, so nothing says 100 % before it is. */
	percent: (percent: number) => `${formatNumber(Math.floor(percent))}%`,
	dollars: (dollars: number) =>
		dollars > 0 && dollars < 0.01
			? `<${formatNumber(0.01, { style: "currency", currency: "USD" })}`
			: formatNumber(dollars, { style: "currency", currency: "USD" }),
	count: (tokens: number) => formatNumber(tokens, { notation: "compact", maximumSignificantDigits: 3 }),
	hourAt: (at: number) => hour(at),
	dayAt: (at: number) => formatTime(at, { day: "numeric", month: "short" }),
};

export const messages = limitsPlugin.messages({
	en: {
		...FIGURES,
		title: "Usage limits",
		open: "Usage limits…",
		loading: "Loading limits…",
		none: "No limit to show",
		noneHere: "No model provider here yet.",
		more: (count: number) => `+${count}`,
		moreNamed: (count: number) => `${count} more`,
		windowShort: (minutes: number) => shortWindow(minutes, { day: "day", week: "wk", month: "mo" }),
		windowName: (minutes: number) => fullWindow(minutes, { day: "daily", week: "weekly", month: "monthly" }),
		windowOf: (name: string, scope: string) => `${name} · ${scope}`,
		used: (window: string, percent: string) => `${window}: ${percent} used`,
		waiting: "asking…",
		renewed: "renewed, waiting for its new figure",
		near: "Close to the limit",
		reached: "Almost at the limit",
		resets: (at: number, left: string) => `Renews ${when(at)} (in ${left})`,
		noReset: "It doesn't say when it renews",
		left: (minutes: number) => leftWords(minutes),
		money: (used: string, limit: string) => `${used} of ${limit}`,
		told: (at: number) => `Told at ${when(at)}`,
		stale: (at: number) => `Old figure, of ${when(at)}`,
		refresh: "Refresh",
		refreshing: "Asking again. Each provider answers in its turn.",
		undocumented: "Undocumented source: it may stop working",
		places: (names: string) => `Signed in on: ${names}`,
		placeOff: (machine: string) => `${machine} (can't be reached)`,
		unknownAt: (machine: string) => `On ${machine}, which doesn't say whose account it is: kept apart.`,
		unknownHere: "It doesn't say whose account it is: kept apart.",
		apart: (machine: string, names: string, why: string) => `${machine}, ${names}: ${lower(why)}`,
		apartSignIn: "Nobody is signed in.",
		whyNone: "It reports no limit now.",
		whyApiKey: "It reports no limit: an API key has limits by the minute, with no daily or weekly window.",
		whyChatgpt: "It reports no limit: OpenAI doesn't tell a ChatGPT sign-in's use to other apps.",
		seeChatgpt: "See it in ChatGPT",
		whyOwnAddress: "It reports no limit: Pi gives this provider's key only to a model's request.",
		whyNoBudget: "It reports no limit: no budget applies to you.",
		whyNoReport: "It reports no limit to Pi.",
		whyUnknown: "It reports no limit.",
		whySignIn: "It needs you to sign in again.",
		whyRefused: "It refused the question.",
		whyTooMany: "It asked to wait before asking again.",
		whyNetwork: "It couldn't be reached.",
		whyChanged: "It answered in a way this plugin doesn't know.",
		whyOffline: "Its machine can't be reached.",
		whyNotInstalled: "It isn't installed on any machine.",
		whyNoAccount: "It doesn't say whose account it is.",
		showProvider: (name: string) => `Show ${name}`,
		shown: "In the bar",
		showBar: "Show the limits bar",
		barLine: "At the top of every page. Each account is hidden from the panel it opens.",
		consumed: "Consumed",
		period: "Period",
		today: "Today",
		week: "7 days",
		month: "30 days",
		input: "Input",
		output: "Output",
		cacheRead: "Cache read",
		cacheWrite: "Cache written",
		cost: "Cost",
		costLine: "At API prices: a subscription doesn't charge it.",
		estimated: "estimated",
		estimatedLine: "Pi estimates what a harness takes in by the length of the chat.",
		noCost: "–",
		tokensChart: "Tokens",
		chartLabel: (total: string, most: string) => `Tokens by period: ${total} in all, ${most} in the highest.`,
		barLabel: (at: string, tokens: string) => `${at}: ${tokens} tokens`,
		byModel: "By provider and model",
		bySession: "Sessions that took the most",
		ofSessions: (count: number) => (count === 1 ? "1 session" : `${count} sessions`),
		model: "Model",
		tokens: "Tokens",
		session: "Session",
		hiddenSession: "A session",
		nothing: "Nothing consumed in this period.",
		since: (at: number) => `Counted since ${day(at)}, in the sessions you can read.`,
		tryAgain: "Try again",
	},
	es: {
		...FIGURES,
		title: "Límites de uso",
		open: "Límites de uso…",
		loading: "Cargando límites…",
		none: "Ningún límite a la vista",
		noneHere: "Todavía no hay proveedores de modelos acá.",
		more: (count: number) => `+${count}`,
		moreNamed: (count: number) => `${count} más`,
		windowShort: (minutes: number) => shortWindow(minutes, { day: "día", week: "sem", month: "mes" }),
		windowName: (minutes: number) => fullWindow(minutes, { day: "diario", week: "semanal", month: "mensual" }),
		windowOf: (name: string, scope: string) => `${name} · ${scope}`,
		used: (window: string, percent: string) => `${window}: ${percent} usado`,
		waiting: "consultando…",
		renewed: "se renovó, falta el dato nuevo",
		near: "Cerca del límite",
		reached: "Casi en el límite",
		resets: (at: number, left: string) => `Se renueva ${isToday(at) ? "a las " : "el "}${when(at)} (en ${left})`,
		noReset: "No dice cuándo se renueva",
		left: (minutes: number) => leftWords(minutes),
		money: (used: string, limit: string) => `${used} de ${limit}`,
		told: (at: number) => `Dato de ${isToday(at) ? "las " : "el "}${when(at)}`,
		stale: (at: number) => `Dato viejo, de ${isToday(at) ? "las " : "el "}${when(at)}`,
		refresh: "Actualizar",
		refreshing: "Consultando de nuevo. Cada proveedor contesta en su turno.",
		undocumented: "Fuente no documentada: puede dejar de andar",
		places: (names: string) => `Con la sesión iniciada en: ${names}`,
		placeOff: (machine: string) => `${machine} (no se llega)`,
		unknownAt: (machine: string) => `En ${machine}, que no dice de qué cuenta es: va aparte.`,
		unknownHere: "No dice de qué cuenta es: va aparte.",
		apart: (machine: string, names: string, why: string) => `${machine}, ${names}: ${lower(why)}`,
		apartSignIn: "Sin sesión iniciada.",
		whyNone: "No informa límite ahora.",
		whyApiKey: "No informa límite: una clave de API tiene topes por minuto, sin ventana diaria ni semanal.",
		whyChatgpt: "No informa límite: OpenAI no le cuenta a otras apps el uso de un ingreso con ChatGPT.",
		seeChatgpt: "Verlo en ChatGPT",
		whyOwnAddress: "No informa límite: Pi entrega la clave de este proveedor solo para pedidos a un modelo.",
		whyNoBudget: "No informa límite: no tenés un presupuesto asignado.",
		whyNoReport: "No le informa límite a Pi.",
		whyUnknown: "No informa límite.",
		whySignIn: "Pide que ingreses de nuevo.",
		whyRefused: "Rechazó la consulta.",
		whyTooMany: "Pidió esperar antes de volver a consultar.",
		whyNetwork: "No se pudo consultar.",
		whyChanged: "Contestó de una forma que este plugin no conoce.",
		whyOffline: "No se llega a su máquina.",
		whyNotInstalled: "No está instalado en ninguna máquina.",
		whyNoAccount: "No dice de qué cuenta es.",
		showProvider: (name: string) => `Mostrar ${name}`,
		shown: "En la barra",
		showBar: "Mostrar la barra de límites",
		barLine: "Arriba de todas las páginas. Cada cuenta se oculta desde el panel que abre.",
		consumed: "Consumo",
		period: "Período",
		today: "Hoy",
		week: "7 días",
		month: "30 días",
		input: "Entrada",
		output: "Salida",
		cacheRead: "Caché leída",
		cacheWrite: "Caché escrita",
		cost: "Costo",
		costLine: "A precio de API: una suscripción no lo cobra.",
		estimated: "estimado",
		estimatedLine: "Lo que entra a un harness lo estima Pi por el largo del chat.",
		noCost: "–",
		tokensChart: "Tokens",
		chartLabel: (total: string, most: string) => `Tokens por período: ${total} en total, ${most} en el más alto.`,
		barLabel: (at: string, tokens: string) => `${at}: ${tokens} tokens`,
		byModel: "Por proveedor y modelo",
		bySession: "Sesiones que más consumieron",
		ofSessions: (count: number) => (count === 1 ? "1 sesión" : `${count} sesiones`),
		model: "Modelo",
		tokens: "Tokens",
		session: "Sesión",
		hiddenSession: "Una sesión",
		nothing: "No hubo consumo en este período.",
		since: (at: number) => `Cuenta desde el ${day(at)}, en las sesiones que podés leer.`,
		tryAgain: "Reintentar",
	},
});

/** The page's translator of these texts. */
export type Words = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

type WindowNames = { readonly day: string; readonly week: string; readonly month: string };
/** A window by its length: one of the usual names, or its hours or days. */
function fullWindow(minutes: number, words: WindowNames): string {
	if (minutes === DAY_MINUTES) return words.day;
	if (minutes === WEEK_MINUTES) return words.week;
	if (minutes >= 28 * DAY_MINUTES && minutes <= 31 * DAY_MINUTES) return words.month;
	return leftWords(minutes);
}
function shortWindow(minutes: number, words: WindowNames): string {
	if (minutes === MONTH_MINUTES) return words.month;
	return fullWindow(minutes, words);
}
/** `45 min`, `3 h`, `2 d 4 h`: the same in both languages. */
function leftWords(minutes: number): string {
	const all = Math.max(1, Math.round(minutes));
	if (all < 60) return `${all} min`;
	if (all < DAY_MINUTES)
		return all % 60 === 0 || all >= 600 ? `${Math.round(all / 60)} h` : `${Math.floor(all / 60)} h ${all % 60} min`;
	const hours = Math.round((all % DAY_MINUTES) / 60);
	const days = Math.floor(all / DAY_MINUTES);
	return hours === 0 || hours === 24 ? `${days + (hours === 24 ? 1 : 0)} d` : `${days} d ${hours} h`;
}

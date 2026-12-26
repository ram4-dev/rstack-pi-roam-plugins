import { formatNumber, formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { usagePlugin } from "./plugin.ts";

const HOUR = 3_600_000;
const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();
/** The hour today; the day too on another. */
const when = (at: number) =>
	formatTime(at, {
		...(isToday(at) ? {} : { day: "numeric", month: "short" }),
		...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
	});
/** MiB, in the unit it is read in. */
const size = (mb: number) =>
	mb < 1000
		? `${formatNumber(Math.round(mb))} MB`
		: `${formatNumber(mb / 1024, { maximumFractionDigits: mb < 102_400 ? 1 : 0 })} GB`;
const percent = (value: number) => `${formatNumber(value)}%`;
const FIGURES = {
	percent,
	size,
	number: (value: number) => formatNumber(value, { maximumFractionDigits: 1 }),
};
/** The same in both languages. */
const upFor = (from: number) => {
	const ms = Math.max(0, Date.now() - from);
	const days = Math.floor(ms / (24 * HOUR));
	const hours = Math.floor(ms / HOUR) % 24;
	const minutes = Math.floor(ms / 60_000) % 60;
	return days > 0 ? `${days} d ${hours} h` : hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
};

export const messages = usagePlugin.messages({
	en: {
		...FIGURES,
		machines: "Machines",
		cpu: "CPU",
		memory: "Memory",
		memoryShort: "RAM",
		waiting: "measuring…",
		off: (since: number) => `offline since ${when(since)}`,
		cannot: "can't be measured",
		cannotWhy: "Only Linux and macOS can be measured.",
		offWhy: "It doesn't answer. It is tried again by itself.",
		memoryLow: (left: string) => `Low memory: ${left} left`,
		diskLow: (left: string) => `Low disk: ${left} left`,
		row: (name: string, cpu: string, memory: string) => `${name}: CPU ${cpu}, memory ${memory} in use`,
		rowOther: (name: string, state: string) => `${name}: ${state}`,
		unknown: "unknown",
		recent: (least: string, most: string) => `CPU in the last 10 minutes: from ${least} to ${most}`,
		chart: (what: string, average: string, most: string) =>
			`${what} in the last hour: ${average} on average, ${most} at most`,
		chartGaps: "The gaps are times without data.",
		chartNone: "No data of the last hour yet",
		average: (average: string, most: string) => `average ${average}, highest ${most}`,
		hourAgo: "1 h ago",
		halfHourAgo: "30 min",
		today: "now",
		inUse: (part: string) => `${part} in use`,
		memoryLeft: "Memory available",
		of: (part: string, whole: string) => `${part} of ${whole}`,
		swap: "Swap in use",
		disk: "Disk free",
		load: "Load, last minute",
		loadOn: (load: string, cores: string) => `${load} on ${cores} cores`,
		cores: "Cores",
		up: "On for",
		upFor,
		sessions: "Sessions at work here",
		none: "none",
	},
	es: {
		...FIGURES,
		machines: "Máquinas",
		cpu: "CPU",
		memory: "Memoria",
		memoryShort: "RAM",
		waiting: "midiendo…",
		off: (since: number) => `sin conexión desde ${when(since)}`,
		cannot: "no se puede medir",
		cannotWhy: "Solo se pueden medir Linux y macOS.",
		offWhy: "No contesta. Se vuelve a probar sola.",
		memoryLow: (left: string) => `Poca memoria: quedan ${left}`,
		diskLow: (left: string) => `Poco disco: quedan ${left}`,
		row: (name: string, cpu: string, memory: string) => `${name}: CPU ${cpu}, memoria ${memory} en uso`,
		rowOther: (name: string, state: string) => `${name}: ${state}`,
		unknown: "sin dato",
		recent: (least: string, most: string) => `CPU en los últimos 10 minutos: entre ${least} y ${most}`,
		chart: (what: string, average: string, most: string) =>
			`${what} en la última hora: ${average} de promedio, ${most} como máximo`,
		chartGaps: "Los huecos son momentos sin datos.",
		chartNone: "Todavía no hay datos de la última hora",
		average: (average: string, most: string) => `promedio ${average}, máximo ${most}`,
		hourAgo: "hace 1 h",
		halfHourAgo: "30 min",
		today: "ahora",
		inUse: (part: string) => `${part} en uso`,
		memoryLeft: "Memoria disponible",
		of: (part: string, whole: string) => `${part} de ${whole}`,
		swap: "Swap en uso",
		disk: "Disco libre",
		load: "Carga, último minuto",
		loadOn: (load: string, cores: string) => `${load} en ${cores} núcleos`,
		cores: "Núcleos",
		up: "Encendida hace",
		upFor,
		sessions: "Sesiones trabajando acá",
		none: "ninguna",
	},
});
export type Words = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

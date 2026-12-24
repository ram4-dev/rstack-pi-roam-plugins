import { formatNumber } from "@earendil-works/pi-roam/v1";
import { visualsPlugin } from "./plugin.ts";

/**
 * A number with its unit as people read it, a small one never rounded to zero. Only a message says it in the person's
 * language (`amount`): outside one it takes the browser's, and 1,500 is one and a half to a Spanish reader.
 */
function said(value: number, unit: string): string {
	const size = Math.abs(value);
	const number = formatNumber(
		value,
		size >= 1 || size === 0 ? { maximumFractionDigits: 2 } : { maximumSignificantDigits: 3 },
	);
	return unit === "" ? number : unit === "%" ? `${number}%` : `${number} ${unit}`;
}

export const messages = visualsPlugin.messages({
	en: {
		amount: said,
		drew: (title: string) => `Drew ${title}`,
		drewPlain: "Drew a visual",
		drewCount: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Drew" : "drew"} ${count === 1 ? "a visual" : `${count} visuals`}`,
		missing: "no data",
		unit: (unit: string) => `In ${unit}`,
		startsAt: (value: string) => `The axis starts at ${value}, not at zero`,
		range: (kind: "bars" | "line", low: string, high: string) =>
			`${kind === "bars" ? "Bar chart" : "Line chart"}. Lowest: ${low}. Highest: ${high}.`,
		gaps: (count: number) => (count === 1 ? "1 value missing" : `${count} values missing`),
		flowOf: (count: number) => `Flow of ${count} steps.`,
		leadsTo: (step: string) => `Goes to ${step}`,
		backTo: (step: string) => `Back to ${step}`,
		compareOf: (count: number) => `Comparison of ${count} options.`,
		recommended: "Recommended",
		more: (count: number) => `${count} more not shown`,
		mismatch: "Shown as a table: the labels and the values don't match in number.",
		notNumbers: "Shown as a table: some of the data are not numbers.",
		tooMany: "Shown without drawing: too much data to read in a chart.",
		badSteps: "Shown as a list: a step is empty or leads nowhere.",
		nothing: "It came without data to draw.",
	},
	es: {
		amount: said,
		drew: (title: string) => `Dibujó ${title}`,
		drewPlain: "Dibujó un visual",
		drewCount: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Dibujó" : "dibujó"} ${count === 1 ? "un visual" : `${count} visuales`}`,
		missing: "sin dato",
		unit: (unit: string) => `En ${unit}`,
		startsAt: (value: string) => `El eje empieza en ${value}, no en cero`,
		range: (kind: "bars" | "line", low: string, high: string) =>
			`${kind === "bars" ? "Gráfico de barras" : "Gráfico de líneas"}. Más bajo: ${low}. Más alto: ${high}.`,
		gaps: (count: number) => (count === 1 ? "Falta 1 dato" : `Faltan ${count} datos`),
		flowOf: (count: number) => `Flujo de ${count} pasos.`,
		leadsTo: (step: string) => `Sigue en ${step}`,
		backTo: (step: string) => `Vuelve a ${step}`,
		compareOf: (count: number) => `Comparación de ${count} opciones.`,
		recommended: "Recomendada",
		more: (count: number) => `Hay ${count} más sin mostrar`,
		mismatch: "Va como tabla: no coincide la cantidad de etiquetas y de valores.",
		notNumbers: "Va como tabla: parte de los datos no son números.",
		tooMany: "Va sin dibujar: son demasiados datos para leerlos en un gráfico.",
		badSteps: "Va como lista: un paso está vacío o no lleva a ninguna parte.",
		nothing: "Llegó sin datos para dibujar.",
	},
});

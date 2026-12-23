import { sideFullscreenPlugin } from "./plugin.ts";

/** The same words as the Captains plugin's button on an issue: it is the same act. */
export const messages = sideFullscreenPlugin.messages({
	en: { title: "Side full screen", openFull: "Full screen", exitFull: "Back to the side panel" },
	es: {
		title: "Pantalla completa al costado",
		openFull: "Pantalla completa",
		exitFull: "Volver al panel lateral",
	},
});

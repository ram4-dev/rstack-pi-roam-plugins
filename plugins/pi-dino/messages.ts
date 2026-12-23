import { dinoPlugin } from "./plugin.ts";

export const messages = dinoPlugin.messages({
	en: { kindTitle: "Dino game", view: "Play", tickRead: "Play" },
	de: { kindTitle: "Dino-Spiel", view: "Spielen", tickRead: "Spielen" },
});

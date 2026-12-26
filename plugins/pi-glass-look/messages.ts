import { glassPlugin } from "./plugin.ts";

/** `appearance` is the chrome's own heading, word for word: the setting joins Theme's group. */
export const messages = glassPlugin.messages({
	en: {
		appearance: "Appearance",
		glass: "Glass",
		glassLine:
			"Automatic takes glass away while it makes the page slow, as in a long chat full of code, and brings it back.",
		auto: "Automatic",
		full: "Full",
		solid: "No transparency",
	},
	es: {
		appearance: "Apariencia",
		glass: "Vidrio",
		glassLine:
			"Automático lo saca mientras haga lenta la página, como en un chat largo con mucho código, y después lo repone.",
		auto: "Automático",
		full: "Completo",
		solid: "Sin transparencia",
	},
});

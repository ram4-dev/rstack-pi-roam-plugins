import { glassPlugin } from "./plugin.ts";

/** `appearance` is the chrome's own heading, word for word: the setting joins Theme's group. */
export const messages = glassPlugin.messages({
	en: {
		appearance: "Appearance",
		glass: "Glass",
		glassLine: "Automatic takes glass away where it would make the page slow, as a long chat full of code.",
		auto: "Automatic",
		full: "Full",
		solid: "No transparency",
	},
	es: {
		appearance: "Apariencia",
		glass: "Vidrio",
		glassLine: "Automático lo saca donde haría lenta la página, como un chat largo con mucho código.",
		auto: "Automático",
		full: "Completo",
		solid: "Sin transparencia",
	},
});

import { lookPlugin } from "./plugin.ts";

/** `appearance` is the chrome's own heading, word for word: the palette joins Theme's group. */
export const messages = lookPlugin.messages({
	en: {
		appearance: "Appearance",
		palette: "Palette",
		paletteLine: "Each one has its light and its dark, by your Theme.",
		ram4: "RAM4",
		medianoche: "Midnight",
		brasa: "Ember",
		bosque: "Forest",
		arcade: "Arcade",
		tinta: "Ink",
		pi: "Pi's own",
	},
	es: {
		appearance: "Apariencia",
		palette: "Paleta",
		paletteLine: "Cada una tiene su claro y su oscuro, según tu Tema.",
		ram4: "RAM4",
		medianoche: "Medianoche",
		brasa: "Brasa",
		bosque: "Bosque",
		arcade: "Arcade",
		tinta: "Tinta",
		pi: "Original de Pi",
	},
});

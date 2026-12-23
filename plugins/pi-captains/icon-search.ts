// Finding an icon by words in English (the library's own) or Spanish (the common ones, by the table below).

import type { LibraryIcon } from "./contract.ts";

const SPANISH: Readonly<Record<string, string>> = {
	abeja: "bug",
	agua: "water",
	ajustes: "settings",
	alarma: "alarm",
	alerta: "alert",
	amor: "heart",
	ancla: "anchor",
	animal: "animal",
	arbol: "tree",
	archivo: "file",
	arco: "bow",
	auto: "car",
	avion: "plane",
	ayuda: "help",
	balanza: "scale",
	bandera: "flag",
	banco: "bank",
	barco: "ship",
	bateria: "battery",
	bicho: "bug",
	bicicleta: "bike",
	billetera: "wallet",
	bomba: "bomb",
	brujula: "compass",
	buscar: "search",
	caballo: "horse",
	cafe: "coffee",
	caja: "box",
	calavera: "skull",
	calculadora: "calculator",
	calendario: "calendar",
	camara: "camera",
	camion: "truck",
	campana: "bell",
	candado: "lock",
	carpeta: "folder",
	carrito: "cart",
	carro: "car",
	casa: "house",
	castillo: "castle",
	celular: "smartphone",
	cerebro: "brain",
	cerveza: "beer",
	chat: "message",
	codigo: "code",
	cohete: "rocket",
	conejo: "rabbit",
	corazon: "heart",
	corona: "crown",
	correo: "mail",
	cuaderno: "notebook",
	dado: "dice",
	datos: "database",
	diamante: "gem",
	dinero: "money",
	documento: "file",
	engranaje: "cog",
	escudo: "shield",
	escuela: "school",
	espada: "sword",
	estrella: "star",
	fabrica: "factory",
	fantasma: "ghost",
	flecha: "arrow",
	flor: "flower",
	foto: "image",
	fuego: "flame",
	gato: "cat",
	globo: "globe",
	grafico: "chart",
	guitarra: "guitar",
	herramienta: "tool",
	hoja: "leaf",
	hormiga: "bug",
	hospital: "hospital",
	huella: "paw",
	huevo: "egg",
	idea: "idea",
	imagen: "image",
	juego: "game",
	lapiz: "pencil",
	libro: "book",
	listo: "check",
	llave: "key",
	lluvia: "rain",
	luna: "moon",
	luz: "light",
	mano: "hand",
	mapa: "map",
	martillo: "hammer",
	medalla: "medal",
	mensaje: "message",
	microfono: "mic",
	mochila: "backpack",
	montana: "mountain",
	mundo: "world",
	musica: "music",
	nave: "ship",
	nieve: "snow",
	nube: "cloud",
	ojo: "eye",
	oso: "panda",
	pajaro: "bird",
	pastel: "cake",
	pelota: "ball",
	perro: "dog",
	persona: "user",
	personas: "users",
	pez: "fish",
	pincel: "brush",
	pizza: "pizza",
	planta: "sprout",
	premio: "award",
	rayo: "zap",
	reloj: "clock",
	robot: "bot",
	rueda: "wheel",
	sol: "sun",
	sombrero: "hat",
	telefono: "phone",
	telescopio: "telescope",
	tierra: "earth",
	tienda: "store",
	timon: "wheel",
	tortuga: "turtle",
	trebol: "clover",
	tren: "train",
	trofeo: "trophy",
	usuario: "user",
	video: "video",
	vino: "wine",
	zapato: "footprints",
};

const plain = (text: string) =>
	text
		.toLowerCase()
		.normalize("NFD")
		.replaceAll(/[\u0300-\u036f]/g, "");

/** The icons matching every word of `query`, those named so first; all of them for none. */
export function findIcons(icons: readonly LibraryIcon[], query: string): readonly LibraryIcon[] {
	const words = plain(query)
		.split(/[\s-]+/)
		.filter((word) => word !== "")
		// Typing in Spanish, a word counts from its fourth letter on.
		.map((word) => [
			word,
			...Object.entries(SPANISH)
				.filter(([spanish]) => spanish === word || (word.length > 3 && spanish.startsWith(word)))
				.map(([, english]) => english),
		]);
	if (words.length === 0) return icons;
	const rankOf = ({ name, words: about }: LibraryIcon): number => {
		let rank = 0;
		for (const either of words) {
			const best = Math.min(
				...either.map((word) =>
					name === word
						? 0
						: name.split("-").includes(word)
							? 1
							: name.split("-").some((part) => part.startsWith(word))
								? 2
								: ` ${about}`.includes(` ${word}`)
									? 3
									: 9,
				),
			);
			if (best === 9) return -1;
			rank += best;
		}
		return rank;
	};
	return icons
		.map((icon) => ({ icon, rank: rankOf(icon) }))
		.filter(({ rank }) => rank >= 0)
		.sort((a, b) => a.rank - b.rank)
		.map(({ icon }) => icon);
}

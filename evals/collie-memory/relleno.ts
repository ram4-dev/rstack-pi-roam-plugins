// Pages about other things, to make a memory medium or large: clients, branches, machines, incidents and decisions of
// the same kind as those the cases ask for, none of which answers a case. They come out the same every time.

type Filler = { readonly name: string; readonly title: string; readonly text: string };

const CLIENTS =
	"Farmacia Aromo|Óptica Brisa|Clínica Cardenal|Dental Duna|Librería Estuario|Gimnasio Faro|Veterinaria Glicina|Laboratorio Hornero|Mutual Iguazú|Taller Jacarandá|Residencia Lapacho|Centro Mburucuyá|Policlínico Nogal|Escuela Orilla|Estudio Pampa|Maternidad Quebracho|Sanatorio Retama|Peluquería Sauce|Kinesiología Timbó|Rehabilitación Urunday".split(
		"|",
	);
const PEOPLE =
	"Alma Correa|Bautista Ferro|Celina Godoy|Darío Ibarra|Elsa Juncos|Fermín Krause|Gilda Lemos|Horacio Mansilla|Irene Navas|Joaquín Ojeda|Karina Ponce|Leandro Quiroga|Mirta Rolón|Néstor Sosa|Olga Tévez|Pablo Urrutia|Raquel Vera|Saúl Wernicke|Teresa Yapur|Ulises Zárate".split(
		"|",
	);
const DAYS = ["lunes", "martes", "miércoles", "jueves"];

/** Mulberry32: small, and the same everywhere. */
function dice(seed: number) {
	let state = seed;
	const next = () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
	};
	const between = (least: number, most: number) => least + Math.floor(next() * (most - least + 1));
	return { between, one: <T>(all: readonly T[]): T => all[between(0, all.length - 1)]! };
}
type Dice = ReturnType<typeof dice>;

const two = (n: number) => String(n).padStart(2, "0");
const date = (d: Dice) => `${two(d.between(1, 28))}/${two(d.between(8, 11))}`;
export const slug = (title: string) =>
	title
		.normalize("NFD")
		.replace(/\p{M}+/gu, "")
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, "-");

function client(d: Dice, name: string): string {
	const who = d.one(PEOPLE);
	return `Cliente de turnos desde ${date(d)}. ${d.between(2, 9)} mostradores y ${d.between(1, 6)} pantallas.
- Contacto: ${who}, interno ${d.between(2000, 4999)} de su central. Atiende los ${d.one(DAYS)} y los viernes a la mañana.
- Su conector usa el puerto ${d.between(8100, 8999)} de la máquina que ellos ponen; no es de las nuestras.
- Código de cliente en nuestra planilla: ${d.one(["AR", "BK", "CT", "DM"])}-${d.between(10000, 19999)}.
- Tope propio de mensajes: ${d.between(20, 90)} por día, dentro del nuestro. Lo pidieron ellos.
- ${date(d)}: pidieron que el turno diga el apellido y no el número. Hecho, solo para ellos.
- ${date(d)}: se cargaron ${d.between(300, 2900)} pacientes; ${d.between(3, 60)} quedaron sin par y los arregló ${who.split(" ")[0]} a mano.
- El feriado de su ciudad es el ${date(d)}: ese día no abren y el sistema tiene que ofrecer el siguiente.
- ${d.one(["Pagan por trimestre", "Pagan por año", "Pagan por mes"])}; la próxima conversación por el precio es en ${d.one(["abril", "mayo", "junio"])}.
- Lo que más preguntan: cómo sacar un turno para otra persona. La respuesta está en la ayuda, en "Turnos para terceros".
- ${d.one(["No quieren cambios los días de cobro.", "Prefieren que se los llame y no que se les escriba.", "Quieren ver cada cambio en la copia de prueba."])}`;
}

function incident(d: Dice, name: string): string {
	const who = d.one(PEOPLE);
	return `Lo que pasó en ${name} el ${date(d)}, para no repetirlo.
- A las ${d.between(8, 12)}:${two(d.between(1, 59))} los mostradores quedaron en blanco. Duró ${d.between(11, 95)} minutos.
- Causa: ${d.one(["un cable de red flojo en el armario de ellos", "la hora del equipo atrasada, y el certificado parecía vencido", "una pantalla que pedía datos sin parar", "un corte del proveedor de internet de ellos"])}.
- Lo vio primero ${who}, que llamó. El aviso automático llegó ${d.between(4, 20)} minutos después.
- Qué se hizo: se pasó a la planilla de papel y se cargó todo a la tarde, ${d.between(20, 140)} turnos.
- Qué cambió: el aviso salta ahora a los ${d.between(2, 5)} minutos, para ese cliente.
- Se probó dos veces, el ${date(d)} y el ${date(d)}.
- Quedó sin hacer: poner un segundo equipo en su mostrador. Lo pagan ellos y todavía no quisieron.
- La sesión que lo siguió dejó el informe en el issue ${d.between(100, 400)}, ya cerrado.
- Si vuelve a pasar: primero preguntarles si tienen internet, después mirar la hora del equipo, y recién ahí la bitácora.`;
}

function training(d: Dice, name: string): string {
	const who = d.one(PEOPLE);
	return `Capacitación de la gente de ${name}.
- Son ${d.between(4, 25)} personas, en ${d.between(2, 4)} grupos. La da ${d.one(PEOPLE)}; de parte de ellos organiza ${who}.
- Primer grupo: ${date(d)}, ${d.between(9, 11)}:30. Vinieron ${d.between(3, 9)}.
- Lo que costó: mover un turno de un día a otro, y encontrar a un paciente con dos apellidos.
- El material es la guía de ${d.between(9, 24)} páginas; la impresa la llevan ellos.
- Pidieron un video corto para los que entran nuevos. Quedó en ${d.between(4, 12)} minutos.
- La sala tiene proyector, sin cable: hay que llevar el nuestro, el de ${d.between(3, 10)} metros.
- Evaluación: ${d.between(70, 98)} de cada 100 respuestas bien. Las peores, sobre la lista de espera.
- ${who.split(" ")[0]} pidió repetirla en ${d.one(["marzo", "abril", "mayo"])}, con los de la tarde.
- No se cobra aparte: está dentro de lo que pagan.`;
}

function screens(d: Dice, name: string): string {
	return `Las pantallas de ${name}.
- ${d.between(2, 7)} pantallas de ${d.one(["32", "40", "43"])} pulgadas, puestas el ${date(d)}. Las compraron ellos.
- Dirección del panel en su red: 10.${d.between(20, 90)}.${d.between(1, 200)}.${d.between(2, 250)}. Desde afuera no se llega.
- El color de fondo es ${d.one(["verde agua", "gris claro", "azul noche", "crema"])}, por su marca. La letra, un punto más grande que lo común.
- Voz: ${d.one(["apagada, molesta en la sala", "prendida, al 40 por ciento", "prendida solo a la mañana"])}.
- Muestran ${d.between(4, 8)} turnos a la vez. Con más, no se lee desde el fondo.
- ${date(d)}: una quedó con la imagen vieja. Se arregló desenchufándola; no volvió a pasar.
- Quieren pasar avisos propios entre turno y turno, uno cada ${d.between(5, 15)} minutos. Les mandan las imágenes a ${d.one(PEOPLE)}.
- Garantía hasta ${d.one(["agosto", "septiembre", "octubre"])} del año que viene. La factura la tienen ellos.
- El control remoto queda en el mostrador, en el cajón de arriba.`;
}

/** The first `most` of them: of each client a page of what it is and one of what happened there. */
export function filler(most: number): Filler[] {
	const d = dice(7);
	const all: Omit<Filler, "name">[] = [];
	for (const name of CLIENTS) {
		all.push({ title: name, text: `${client(d, name)}\n### Pantallas\n${screens(d, name)}` });
		all.push({ title: `Historia ${name}`, text: `${incident(d, name)}\n### Capacitación\n${training(d, name)}` });
	}
	if (most > all.length) throw new Error(`there are ${all.length} pages about other things`);
	// Not one client's two pages together: as they would be written.
	return [...all.filter((_, n) => n % 4 === 0 || n % 4 === 3), ...all.filter((_, n) => n % 4 === 1 || n % 4 === 2)]
		.slice(0, most)
		.map((page) => ({ ...page, name: slug(page.title) }));
}

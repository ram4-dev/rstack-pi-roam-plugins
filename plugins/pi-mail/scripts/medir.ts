// Cuántas conversaciones de una copia del correo esperan respuesta, y por qué. Solo números: ni direcciones, ni nombres,
// ni asuntos. No toca la base que se le da: la lee, hace una copia en una carpeta temporal y la borra al terminar.
//
//   node --import @earendil-works/pi-roam/v1/testing/register scripts/medir.ts <carpeta>/index.db
//
// Con el Node que trae Pi, parado en plugins/pi-mail. Sirve una copia de 0.4.1 en adelante; lo que esa versión no había
// preguntado al servidor se estima con lo que hay, y se dice cuánto es.

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { type Case, Index } from "../index-db.ts";
import { PLATFORM, REPEATED } from "../sender.ts";

const [path] = process.argv.slice(2);
if (path === undefined || !existsSync(path)) {
	console.error("Uso: scripts/medir.ts <carpeta>/index.db");
	process.exit(64);
}
const folder = mkdtempSync(join(tmpdir(), "medir-"));
try {
	const source = new DatabaseSync(path, { readOnly: true });
	await backup(source, join(folder, "index.db"));
	source.close();
	const index = new Index(folder);
	const accs = index.accounts();
	const say = (name: string, all: readonly Case[], pad = 0) =>
		console.log(
			`${" ".repeat(pad)}${name.padEnd(44 - pad)}${String(all.length).padStart(6)}${String(new Set(all.map(({ who }) => who)).size).padStart(12)}`,
		);
	for (const [at, acc] of accs.entries()) {
		const inbox = index
			.folders(acc)
			.filter(({ role }) => role === "inbox")
			.map(({ id }) => id);
		const cases = index.cases(acc, inbox, accs, true);
		const of = (...whys: Case["why"][]) => cases.filter(({ why }) => whys.includes(why));
		const { unasked, machine, list, copied, sent } = index.census(acc);
		console.log(`\nCuenta ${at + 1} de ${accs.length}${" ".repeat(27)}conversaciones  remitentes`);
		say("CUENTAN EN ROJO", of("written", "reply", "person"));
		say("escrito antes", of("written"), 2);
		say("respuesta a un hilo suyo", of("reply"), 2);
		say("parece persona", of("person"), 2);
		say("DUDA: primer contacto", of("doubt"));
		// Una puede tener más de una señal.
		const signs = of("doubt").map((each) => ({ each, ...each.signs! }));
		const some = (fn: (sign: (typeof signs)[number]) => boolean) => signs.filter(fn).map(({ each }) => each);
		say(
			"con dirección genérica",
			some(({ marks }) => marks.post),
			2,
		);
		say(
			"con nombre de empresa",
			some(({ marks }) => marks.company),
			2,
		);
		say(
			"enviado por una plataforma",
			some(({ traces }) => (traces & PLATFORM) !== 0),
			2,
		);
		say(
			`${REPEATED} o más sin respuesta`,
			some(({ times }) => times >= REPEATED),
			2,
		);
		say(
			"ninguna de esas señales",
			some(
				({ marks, traces, times }) =>
					!marks.post && !marks.company && (traces & PLATFORM) === 0 && times < REPEATED,
			),
			2,
		);
		say("NO CUENTAN", of("platform", "repeated", "quiet"));
		say("plataforma", of("platform"), 2);
		say("repetido", of("repeated"), 2);
		say("sacado por la persona", of("quiet"), 2);
		const generic = of("platform", "repeated").filter(({ signs }) => signs?.marks.post === true);
		say("(de esas, con dirección genérica)", generic, 2);
		console.log(
			`Mails del mes que ni se miran: ${machine} avisos, ${list} de listas o boletines, ${copied} en copia.`,
		);
		console.log(`Enviados en la copia: ${sent}.`);
		if (unasked > 0)
			console.log(`Estimado: a ${unasked} mails del mes todavía no se les pidieron los encabezados nuevos.`);
	}
	index.close();
} finally {
	rmSync(folder, { recursive: true, force: true });
}

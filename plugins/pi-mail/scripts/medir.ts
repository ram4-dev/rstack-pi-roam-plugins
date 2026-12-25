// Cuántas conversaciones de una copia del correo necesitan atención, y por qué, si se miran los últimos 2, 7 o 30 días.
// Solo números: ni direcciones, ni nombres, ni asuntos. No toca la base que se le da: la lee, hace una copia en una
// carpeta temporal y la borra al terminar.
//
//   npm run medir -- <carpeta>/index.db
//
// Con el Node que trae Pi, parado en plugins/pi-mail. Sirve una copia de 0.4.1 en adelante; lo que esa versión no había
// preguntado al servidor se estima con lo que hay, y se dice cuánto es.

import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backup, DatabaseSync } from "node:sqlite";
import { type Case, Index } from "../index-db.ts";

const DAYS = [2, 7, 30] as const;
const [path] = process.argv.slice(2);
if (path === undefined || !existsSync(path)) {
	console.error("Uso: npm run medir -- <carpeta>/index.db");
	process.exit(64);
}
const folder = mkdtempSync(join(tmpdir(), "medir-"));
try {
	const source = new DatabaseSync(path, { readOnly: true });
	await backup(source, join(folder, "index.db"));
	source.close();
	const index = new Index(folder);
	const accs = index.accounts();
	const row = (name: string, numbers: readonly (number | string)[]) =>
		console.log(`${name.padEnd(44)}${numbers.map((each) => String(each).padStart(9)).join("")}`);
	const table = (title: string, by: readonly (readonly Case[])[]) => {
		const say = (name: string, is: (one: Case) => boolean) =>
			row(
				name,
				by.map((all) => all.filter(is).length),
			);
		const of =
			(...whys: Case["why"][]) =>
			(one: Case) =>
				whys.includes(one.why);
		console.log("");
		row(
			title,
			DAYS.map((days) => `${days} días`),
		);
		say("NECESITAN ATENCIÓN", of("always", "reply", "written", "person", "gmail"));
		say("  solo porque Gmail lo marca", of("gmail"));
		say("    de esas, avisos o boletines", (one) => one.why === "gmail" && one.by !== "person");
		say("  persona", of("reply", "written", "person"));
		say("    respuesta a un hilo suyo", of("reply"));
		say("    le escribió antes", of("written"));
		say("    parece persona", of("person"));
		say("    de esas, Gmail también las marca", (one) => one.important && of("reply", "written", "person")(one));
		say("  siempre de este remitente", of("always"));
		say("PRIMER CONTACTO", of("doubt"));
		say("SIN AVISAR", of("platform", "repeated", "quiet"));
		say("  servicio que envía por plataforma", of("platform"));
		say("  servicio que repite", of("repeated"));
		say("  nunca de este remitente", of("quiet"));
	};
	const all = accs.map((acc) => {
		const inbox = index
			.folders(acc)
			.filter(({ role }) => role === "inbox")
			.map(({ id }) => id);
		return DAYS.map((days) => index.cases(acc, inbox, accs, { guess: true, from: Date.now() - days * 86_400_000 }));
	});
	for (const [at, by] of all.entries()) {
		table(`Cuenta ${at + 1} de ${accs.length}`, by);
		const { unasked, sent } = index.census(accs[at]!);
		console.log(`Enviados en la copia: ${sent}.`);
		if (unasked > 0) console.log(`Estimado: a ${unasked} mails del mes no se les pidieron todos los encabezados.`);
	}
	if (accs.length > 1)
		table(
			"Todas",
			DAYS.map((_, at) => all.flatMap((by) => by[at]!)),
		);
	console.log(
		"\nConversaciones con algo sin abrir. Al instalar entran las de 7 días; después, cada una dura hasta 30.",
	);
	index.close();
} finally {
	rmSync(folder, { recursive: true, force: true });
}

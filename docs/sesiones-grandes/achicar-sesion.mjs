// Mira cuánto pesa la conversación de una sesión de Pi Roam y, si se pide, saca las imágenes viejas de su archivo.
//   node achicar-sesion.mjs <store.sqlite>                              solo mira, no cambia nada
//   node achicar-sesion.mjs <store.sqlite> --resumidas                  saca las imágenes anteriores al último resumen
//   node achicar-sesion.mjs <store.sqlite> --dejar 20                   además, de lo que sigue en contexto deja las 20 últimas
// Solo escribe con la sesión parada: si otro proceso tiene el archivo abierto, se niega. Antes copia el archivo entero.
import { existsSync, realpathSync, statfsSync, statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

const E = '"pi.harness.durable:entries"';
const NOTE = "[Imagen quitada para achicar la sesión. Si hace falta, vuelve a leer el archivo.]";
const args = process.argv.slice(2);
const keepAt = args.indexOf("--dejar");
const keep = keepAt < 0 ? undefined : Number(args[keepAt + 1]);
const write = keep !== undefined || args.includes("--resumidas");
const path = args[0];
const stop = (why) => {
	console.error(why);
	process.exit(1);
};
if (path === undefined || !existsSync(path)) stop("Falta el archivo: node achicar-sesion.mjs <store.sqlite> [--resumidas | --dejar N]");
if (keep !== undefined && !(Number.isSafeInteger(keep) && keep >= 0)) stop("--dejar lleva un número entero, 0 o más");
const file = realpathSync(path);
const mb = (n) => `${((n ?? 0) / 1e6).toFixed(1)} MB`;

const db = new DatabaseSync(file, { readOnly: !write, timeout: 2000 });
if (write) {
	// En modo exclusivo la primera escritura falla si cualquier otro proceso tiene abierto el archivo.
	try {
		db.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN EXCLUSIVE; COMMIT;");
	} catch (error) {
		stop(`La sesión está en uso: párala primero (${error.message}). No cambié nada.`);
	}
	if (db.prepare("SELECT outbox FROM chord_meta").get().outbox !== 0)
		stop("Esta sesión tiene la copia de seguridad de Pi encendida: su copia quedaría distinta. No cambié nada.");
	const newer = db.prepare(`SELECT count(*) AS n FROM ${E} WHERE "record$v" <> 1`).get().n;
	if (newer > 0) stop("El formato de los mensajes es más nuevo que el que conozco. No cambié nada.");
}

// Desde qué mensaje lee cada conversación: el que nombra su último resumen o traspaso; sin ninguno, desde el primero.
const conversations = new Map(
	db.prepare('SELECT id, record FROM "pi.harness.durable:conversations"').all().map((row) => [row.id, JSON.parse(row.record)]),
);
const headOf = db.prepare('SELECT max(id) AS id FROM "pi.harness.durable:entry_heads" WHERE conversation_id = ? AND id <= ?');
const entry = db.prepare(`SELECT record FROM ${E} WHERE id = ?`);
const ALL = Number.MAX_SAFE_INTEGER;
/** Primer mensaje que alguna conversación todavía lee, por conversación dueña del mensaje. */
const from = new Map([...conversations.keys()].map((id) => [id, ALL]));
for (const [id] of conversations) {
	const chain = [];
	for (let at = id, upper = ALL; at !== undefined; ) {
		chain.push({ id: at, upper });
		const parent = conversations.get(at)?.parent;
		if (parent !== undefined) upper = Math.min(upper, parent.at);
		at = parent?.conversationId;
	}
	let start = 0;
	for (const each of chain) {
		const head = headOf.get(each.id, each.upper).id;
		if (head === null) continue;
		start = JSON.parse(entry.get(head).record).head;
		break;
	}
	for (const each of chain) from.set(each.id, Math.min(from.get(each.id), start));
}

/** Cambia cada imagen de `value` por la nota; cuenta las que cambió. */
function without(value, count) {
	if (Array.isArray(value)) return value.map((each) => without(each, count));
	if (value === null || typeof value !== "object") return value;
	if (value.type === "image" && typeof value.data === "string") {
		count.images++;
		return { type: "text", text: NOTE };
	}
	return Object.fromEntries(Object.entries(value).map(([key, each]) => [key, without(each, count)]));
}

const totals = { old: { images: 0, bytes: 0 }, live: { images: 0, bytes: 0 }, text: 0 };
const todo = [];
const live = new Map();
const rows = db.prepare(`SELECT id, conversation_id AS c, length(CAST(record AS BLOB)) AS bytes, instr(record, '"type":"image"') AS image FROM ${E} ORDER BY id DESC`);
for (const row of rows.all()) {
	if (row.image === 0) {
		totals.text += row.bytes;
		continue;
	}
	const count = { images: 0 };
	const { model } = JSON.parse(entry.get(row.id).record);
	without(model, count);
	if (count.images === 0) {
		totals.text += row.bytes;
		continue;
	}
	const old = row.id < (from.get(row.c) ?? 0);
	const kind = old ? totals.old : totals.live;
	kind.images += count.images;
	kind.bytes += row.bytes;
	if (old) todo.push(row.id);
	else {
		const seen = live.get(row.c) ?? 0;
		live.set(row.c, seen + count.images);
		if (keep !== undefined && seen + count.images > keep) todo.push(row.id);
	}
}
console.log(`Archivo: ${mb(statSync(file).size)}`);
console.log(`Imágenes ya resumidas (el modelo no las lee): ${totals.old.images}, ${mb(totals.old.bytes)}`);
console.log(`Imágenes en contexto (se cargan al despertar): ${totals.live.images}, ${mb(totals.live.bytes)}`);
console.log(`Mensajes sin imagen: ${mb(totals.text)}`);
if (!write) process.exit(0);
if (todo.length === 0) stop("No hay nada que sacar. No cambié nada.");

const disk = statfsSync(file);
if (disk.bavail * disk.bsize < 2.5 * statSync(file).size) stop("No hay disco para la copia y la limpieza. No cambié nada.");
const copy = `${file}.antes-${new Date().toISOString().replace(/[:.]/g, "-")}`;
db.prepare("VACUUM INTO ?").run(copy);
const kept = new DatabaseSync(copy, { readOnly: true });
const same = kept.prepare("PRAGMA integrity_check").get().integrity_check === "ok" &&
	kept.prepare(`SELECT count(*) AS n FROM ${E}`).get().n === db.prepare(`SELECT count(*) AS n FROM ${E}`).get().n;
kept.close();
if (!same) stop("La copia no quedó bien. No cambié nada.");
console.log(`Copia de antes: ${copy}`);

const update = db.prepare(`UPDATE ${E} SET record = ? WHERE id = ?`);
const count = { images: 0 };
db.exec("BEGIN IMMEDIATE");
try {
	for (const id of todo) {
		const record = JSON.parse(entry.get(id).record);
		record.model = without(record.model, count);
		update.run(JSON.stringify(record), id);
	}
	db.exec("COMMIT");
} catch (error) {
	db.exec("ROLLBACK");
	stop(`No cambié nada: ${error.message}`);
}
db.exec("VACUUM; PRAGMA wal_checkpoint(TRUNCATE);");
const fine = db.prepare("PRAGMA integrity_check").get().integrity_check;
db.close();
console.log(`Saqué ${count.images} imágenes. Archivo: ${mb(statSync(file).size)}. Revisión de SQLite: ${fine}`);

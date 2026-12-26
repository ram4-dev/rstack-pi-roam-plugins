// Mide, sin tocar nada, qué le cuesta a una sesión de Pi Roam abrirse. No muestra textos: solo cantidades, tamaños y tiempos.
//   node mirar-despertar.mjs <store.sqlite> <node_modules de Pi>
// Trabaja sobre una copia en la carpeta temporal, que borra al terminar. Abre la copia en pausa: no corre ninguna
// herramienta ni llama al modelo.
import { mkdtempSync, rmSync } from "node:fs";
import { Session } from "node:inspector/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const [, , path, modules] = process.argv;
if (modules === undefined) {
	console.error("Uso: node mirar-despertar.mjs <store.sqlite> <node_modules de Pi>");
	process.exit(1);
}
const folder = mkdtempSync(join(tmpdir(), "mirar-despertar-"));
process.on("exit", () => rmSync(folder, { recursive: true, force: true }));
const copy = join(folder, "store.sqlite");
{
	const source = new DatabaseSync(resolve(path), { readOnly: true, timeout: 5000 });
	source.prepare("VACUUM INTO ?").run(copy);
	source.close();
}
const kb = (n) => `${Math.round((n ?? 0) / 1000)} KB`;
const D = "pi.harness.durable:";
{
	const db = new DatabaseSync(copy, { readOnly: true });
	const all = (sql, ...params) => db.prepare(sql).all(...params);
	const title = (text) => console.log(`\n== ${text}`);
	title("Tareas por clase y estado");
	for (const r of all(`SELECT kind, status, count(*) n, sum(length(record)) b, max(length(record)) m FROM "${D}tasks" GROUP BY 1, 2 ORDER BY b DESC LIMIT 12`))
		console.log(`${r.kind} ${r.status}: ${r.n}, ${kb(r.b)}, la mayor ${kb(r.m)}`);
	title("Tareas sin terminar");
	const live = all(`SELECT record FROM "${D}tasks" WHERE status <> 'terminal' ORDER BY id`).map((r) => JSON.parse(r.record));
	const calls = new Map();
	for (const task of live) {
		const { kind, state, input } = task;
		const from = input?.assistant;
		if (typeof from === "number" && !calls.has(from)) {
			const row = all(`SELECT record FROM "${D}entries" WHERE id = ?`, from)[0];
			calls.set(from, row === undefined ? [] : JSON.parse(row.record).model.flatMap((m) => (Array.isArray(m.content) ? m.content : [])));
		}
		const tool = calls.get(from)?.find((part) => part.id === input.callId)?.name;
		console.log(
			`${task.id} conversación ${task.conversationId} ${kind}${tool ? ` (${tool})` : ""}: ${state.status}, fase ${state.checkpoint?.phase ?? "-"}, ` +
				`cortes ${task.restarts ?? 0}, empezó ${task.startedAt ? new Date(task.startedAt).toISOString() : "-"}, detener ${task.abortRequested}, ${kb(JSON.stringify(task).length)}`,
		);
	}
	title("Mensajes en cola");
	for (const r of all(`SELECT status, count(*) n, sum(length(record)) b FROM "${D}submissions" GROUP BY 1`)) console.log(`${r.status}: ${r.n}, ${kb(r.b)}`);
	title("Documentos: los más pesados y los de más cambios");
	const docs = all(`SELECT d.kind, substr(d.namespace, 1, instr(d.namespace || ':', ':') - 1) scope, d.history, count(DISTINCT d.id) docs, count(r.seq) changes, sum(length(r.content)) b, max(length(r.content)) m
		FROM chord_documents d JOIN chord_revisions r ON r.document_id = d.id GROUP BY 1, 2, 3 ORDER BY b DESC LIMIT 15`);
	for (const r of docs) console.log(`${r.scope}/${r.kind} (${r.history}): ${r.docs} documentos, ${r.changes} cambios, ${kb(r.b)}, el mayor ${kb(r.m)}`);
	title("Conversaciones");
	for (const { c, n, b, m } of all(`SELECT conversation_id c, count(*) n, sum(length(record)) b, max(length(record)) m FROM "${D}entries" GROUP BY 1 ORDER BY b DESC LIMIT 12`)) {
		const head = all(`SELECT e.record FROM "${D}entry_heads" h JOIN "${D}entries" e ON e.id = h.id WHERE h.conversation_id = ? ORDER BY h.id DESC LIMIT 1`, c)[0];
		const from = head === undefined ? 0 : JSON.parse(head.record).head;
		const inside = all(`SELECT count(*) n, sum(length(record)) b FROM "${D}entries" WHERE conversation_id = ? AND id >= ?`, c, from)[0];
		const last = all(`SELECT sum(b) b FROM (SELECT length(record) b FROM "${D}entries" WHERE conversation_id = ? ORDER BY id DESC LIMIT 100)`, c)[0];
		console.log(`${c}: ${n} mensajes, ${kb(b)}, el mayor ${kb(m)}; en contexto ${inside.n}, ${kb(inside.b)}; los 100 últimos ${kb(last.b)}`);
	}
	db.close();
}

console.log("\n== Abrir la copia, en pausa");
const load = (name) => import(pathToFileURL(join(resolve(modules), "@earendil-works", name)).href);
const { openStore } = await load("chord/dist/index.js");
const { openNodeSqliteDatabase } = await load("chord/dist/sqlite/node.js");
const { sqliteBackend } = await load("chord/dist/index.js").then((m) => (m.sqliteBackend ? m : load("chord/dist/store/index.js")));
const { BACKGROUND_CONTEXT: context } = await load("chord/dist/context/index.js");
const { Harness, createRegistry, LiveDoc, AgentDoc } = await load("pi-durable/dist/index.js");
const { createModels } = await load("pi-ai/dist/index.js");
const { StoreStorage } = await load("pi-durable/dist/storage/store/index.js");
const inspector = new Session();
inspector.connect();
await inspector.post("Profiler.enable");
await inspector.post("Profiler.start");
let last = performance.now();
let blocked = 0;
setInterval(() => {
	const now = performance.now();
	blocked = Math.max(blocked, now - last - 10);
	last = now;
}, 10).unref();
async function step(name, work) {
	await new Promise((done) => setTimeout(done, 30));
	blocked = 0;
	const at = performance.now();
	let failed = "";
	const value = await work().catch((error) => {
		failed = ` FALLÓ: ${error.message.slice(0, 200)}`;
	});
	const took = performance.now() - at;
	await new Promise((done) => setTimeout(done, 30));
	console.log(`${name}: ${Math.round(took)} ms, bloqueo ${Math.round(blocked)} ms, memoria ${Math.round(process.memoryUsage().rss / 1e6)} MB${failed}`);
	return value;
}
const store = await step("abrir la base", async () => openStore(sqliteBackend(await openNodeSqliteDatabase(copy)), context));
const storage = await step("tablas de Durable", () => StoreStorage.open(store, "pi.harness.durable", context));
const harness = await step("Durable y sus tareas", () =>
	Harness.open(storage, { registry: createRegistry(), models: createModels(), onReport: () => {} }, context),
);
const root = await step("conversación principal", () => harness.root(context));
await step("documento en vivo", () => harness.snapshot(LiveDoc, root.id, context));
await step("agente", () => harness.snapshot(AgentDoc, root.id, context));
await step("ventana de la página", async () => (await root.watch(context)).stop?.());
await step("contexto del modelo", () => root.context(context));
await step("tareas en vivo", () => harness.inspect(context));
const { profile } = await inspector.post("Profiler.stop");
const self = new Map();
const names = new Map(profile.nodes.map((node) => [node.id, node.callFrame]));
profile.samples.forEach((id, i) => {
	const { functionName, url, lineNumber } = names.get(id);
	const key = `${functionName || "(anónima)"} ${url.split("/").slice(-3).join("/")}:${lineNumber + 1}`;
	self.set(key, (self.get(key) ?? 0) + profile.timeDeltas[i] / 1000);
});
console.log("\n== Dónde se fue el tiempo");
for (const [key, ms] of [...self].sort((a, b) => b[1] - a[1]).filter(([key]) => !key.startsWith("(idle)")).slice(0, 12)) console.log(`${Math.round(ms)} ms ${key}`);
process.exit(0);

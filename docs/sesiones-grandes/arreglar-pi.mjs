// Tres arreglos para Pi Roam 1.10.0 (build 202612211633), juntos, para un solo reinicio (issue #99).
//   node arreglar-pi.mjs <carpeta de pi-roam>             aplica
//   node arreglar-pi.mjs <carpeta de pi-roam> --mirar     dice cómo está, no cambia nada
//   node arreglar-pi.mjs <carpeta de pi-roam> --deshacer  vuelve atrás
// 1. altas: prender un plugin con una clase nueva les llega a las sesiones abiertas (si no, caen al actualizarlo).
// 2. latido: un freno del equipo no corta sesiones sanas.
// 3. espera: al despertar espera 30 s a sus partes, no 10, y dice cuál falta. PI_ROAM_READY_MS lo cambia.
// Revisa todo antes de tocar nada; si algo no es como lo conoce, no cambia ningún archivo.
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const COST = ["jsonCost=value2=>{if(value2===null)return 4;", "jsonCost=value2=>{if(value2==null)return 4;"];
const rest = (now) => [
	`paused>0&&(this.#lastReceived=Math.min(this.#lastReceived+paused,${now}-ping));`,
	`paused>0&&(this.#lastReceived=${now},this.#pinged=!1);`,
];
const CHANGES = {
	"dist/main.js": [
		COST,
		rest("now2"),
		["each2.tick(now2,paused,ping,close)},every)", 'each2.tick(now2,paused,ping,each2.role==="route"?Math.max(close,3e5):close)},every)'],
	],
	"dist/worker.js": [COST, rest("now")],
	"plugins/harness/runtime.ts": [
		[
			"export const READY_MS = 10_000;",
			`export const READY_MS = readyMs(process.env.PI_ROAM_READY_MS);

/** The bound \`value\` sets, in ms: a whole number from 1 s to 5 minutes; anything else gives 30 s. */
export function readyMs(value: string | undefined): number {
	const ms = Number(value);
	return Number.isInteger(ms) && ms >= 1_000 && ms <= 300_000 ? ms : 30_000;
}`,
		],
		[
			"reportError(`pi-roam harness: ${runtime.value.session}: ${waiting} ${why}`, error, BACKGROUND_CONTEXT);",
			`const late = waiting === "the parts" ? opened.value.parts.late : [];
			const which = late.length === 0 ? "" : \` (waiting for \${late.join(", ")})\`;
			reportError(\`pi-roam harness: \${runtime.value.session}: \${waiting} \${why}\${which}\`, error, BACKGROUND_CONTEXT);`,
		],
	],
	"plugins/harness/agent-parts.ts": [
		[
			"type Readiness = { readonly done: Completion; readonly cancel: () => void; readonly settings: unknown };",
			`type Readiness = {
	readonly done: Completion;
	readonly cancel: () => void;
	readonly settings: unknown;
	/** Whether its \`ready\` settled, for \`late\`. */
	ended: boolean;
};`,
		],
		[
			`	/**
	 * Ends what the parts follow (\`again\`), their effects and the waits for gives: the harness these parts were given to`,
			`	/** The slots whose \`ready\` or effect has not ended yet, by name: what \`ready\` still waits for. */
	get late(): readonly string[] {
		const late = [...this.#given].filter(([, { readiness }]) => readiness?.ended === false).map(([kind]) => kind);
		for (const [kind, { ran }] of this.#running) if (!ran && !late.includes(kind)) late.push(kind);
		return late;
	}

	/**
	 * Ends what the parts follow (\`again\`), their effects and the waits for gives: the harness these parts were given to `.trimEnd(),
		],
		[
			"		given.readiness = { done, cancel, settings };",
			"		const readiness: Readiness = { done, cancel, settings, ended: false };\n		given.readiness = readiness;",
		],
		[
			'this.#reports.worked(kind, "ready");\n				done.complete();',
			'this.#reports.worked(kind, "ready");\n				readiness.ended = true;\n				done.complete();',
		],
		[
			'this.#reports.failed(kind, "ready", error);\n				done.complete();',
			'this.#reports.failed(kind, "ready", error);\n				readiness.ended = true;\n				done.complete();',
		],
	],
};
const COPY = ".antes-arreglar-pi";

const [, , root, mode] = process.argv;
const stop = (why) => {
	console.error(why);
	process.exit(1);
};
if (root === undefined || ![undefined, "--mirar", "--deshacer"].includes(mode))
	stop("Uso: node arreglar-pi.mjs <carpeta de pi-roam> [--mirar | --deshacer]");

const times = (text, part) => text.split(part).length - 1;
/** El texto con los cambios puestos (`to` 1) o sacados (`to` 0); `undefined` si algún trozo no está justo una vez. */
function turned(text, changes, to) {
	let next = text;
	for (const change of changes) {
		if (times(next, change[1 - to]) !== 1) return undefined;
		next = next.replace(change[1 - to], () => change[to]);
	}
	return next;
}
const files = Object.entries(CHANGES).map(([name, changes]) => {
	const file = join(root, name);
	if (!existsSync(file)) stop(`Falta ${file}: no es la carpeta de pi-roam. No cambié nada.`);
	const text = readFileSync(file, "utf8");
	const on = turned(text, changes, 1);
	const off = turned(text, changes, 0);
	// Cada estado se reconoce por ida y vuelta: poner y sacar tiene que dar el mismo archivo.
	const state =
		on !== undefined && turned(on, changes, 0) === text ? "sin arreglar" : off !== undefined && turned(off, changes, 1) === text ? "arreglado" : "desconocido";
	return { name, file, text, state, on, off };
});
for (const { name, state } of files) console.log(`${name}: ${state}`);
if (mode === "--mirar") process.exit(files.every(({ state }) => state === "arreglado") ? 0 : 2);
if (files.some(({ state }) => state === "desconocido")) stop("Hay archivos que no conozco. No cambié nada.");

const undo = mode === "--deshacer";
const todo = files.filter(({ state }) => state === (undo ? "arreglado" : "sin arreglar"));
if (todo.length === 0) {
	console.log("Ya estaba así. No cambié nada.");
	process.exit(0);
}
const done = [];
try {
	for (const each of todo) {
		const { file, text } = each;
		if (!undo) copyFileSync(file, file + COPY);
		// Un archivo nuevo en su lugar, con los permisos del viejo.
		writeFileSync(`${file}.nuevo`, undo ? each.off : each.on, { mode: statSync(file).mode });
		renameSync(`${file}.nuevo`, file);
		done.push({ file, text });
	}
} catch (error) {
	for (const { file, text } of done) writeFileSync(file, text);
	for (const { file } of todo) rmSync(`${file}.nuevo`, { force: true });
	stop(`Falló y dejé todo como estaba: ${error.message}`);
}
if (undo) for (const { file } of files) rmSync(file + COPY, { force: true });
console.log(undo ? "Listo: volvió a como vino. Reinicia Pi." : "Listo. Reinicia Pi para que lo tome.");

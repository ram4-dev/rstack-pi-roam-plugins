// Tres arreglos para Pi Roam, juntos, para un solo reinicio (issue #99). Probado en las versiones de TESTED.
//   node arreglar-pi.mjs <carpeta de pi-roam>             aplica
//   node arreglar-pi.mjs <carpeta de pi-roam> --mirar     dice cómo está, no cambia nada
//   node arreglar-pi.mjs <carpeta de pi-roam> --deshacer  vuelve atrás
// 1. altas: prender un plugin con una clase nueva les llega a las sesiones abiertas (si no, caen al actualizarlo).
// 2. latido: un freno del equipo no corta sesiones sanas.
// 3. espera: al despertar espera 30 s a sus partes, no 10, y dice cuál falta. PI_ROAM_READY_MS lo cambia.
// Revisa todo antes de tocar nada; si algo no es como lo conoce, no cambia ningún archivo. También reconoce los tres
// puestos por separado, con los programas de antes: los deshace, o los completa si falta alguno.
import { copyFileSync, existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TESTED = ["1.10.0"];
const COST = ["jsonCost=value2=>{if(value2===null)return 4;", "jsonCost=value2=>{if(value2==null)return 4;"];
const rest = (now) => [
	`paused>0&&(this.#lastReceived=Math.min(this.#lastReceived+paused,${now}-ping));`,
	`paused>0&&(this.#lastReceived=${now},this.#pinged=!1);`,
];
/** La espera, con `fallback` cuando la variable no dice otra cosa. */
const bound = (words, fallback) => `export const READY_MS = readyMs(process.env.PI_ROAM_READY_MS);

/** The bound \`value\` sets, in ms: a whole number from 1 s to 5 minutes; anything else ${words}. */
export function readyMs(value: string | undefined): number {
	const ms = Number(value);
	return Number.isInteger(ms) && ms >= 1_000 && ms <= 300_000 ? ms : ${fallback};
}`;
// Por archivo, cada cambio: cómo viene, cómo queda y, si la hubo, la forma de cuando se aplicaba por separado.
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
			bound("gives 30 s", "30_000"),
			bound("keeps 10 s", "10_000"),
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

const { version } = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
if (!TESTED.includes(version)) stop(`Es Pi Roam ${version}, y esto se probó en ${TESTED.join(", ")}. No cambié nada.`);

const times = (text, part) => text.split(part).length - 1;
/** El texto con cada forma que tenga de cada cambio llevada a la `to`; `undefined` si no hay justo una de ellas. */
function turned(text, changes, to) {
	let next = text;
	for (const change of changes) {
		const found = formOf(next, change);
		if (found === undefined) return undefined;
		next = next.replace(change[found], () => change[to]);
	}
	return next;
}
/** Qué forma del cambio tiene el texto (0 como viene, 1 arreglado, 2 el de antes); `undefined`: ninguna, o más de una vez. */
function formOf(text, change) {
	// Una forma puede contener a otra: manda la más larga que esté.
	const forms = change.map((_, form) => form).sort((a, b) => change[b].length - change[a].length);
	const found = forms.find((form) => text.includes(change[form]));
	return found !== undefined && times(text, change[found]) === 1 ? found : undefined;
}
const STATES = ["sin arreglar", "arreglado", "arreglado, con 10 s si no está PI_ROAM_READY_MS"];
const files = Object.entries(CHANGES).map(([name, changes]) => {
	const file = join(root, name);
	if (!existsSync(file)) stop(`Falta ${file}: no es la carpeta de pi-roam. No cambié nada.`);
	const text = readFileSync(file, "utf8");
	const forms = changes.map((change) => formOf(text, change));
	const states = [...new Set(forms)].map((form) => STATES[form] ?? "desconocido");
	const known = !forms.includes(undefined);
	const state = !known ? "desconocido" : states.length === 1 ? states[0] : forms.includes(0) ? "a medias" : STATES[2];
	return { name, file, text, state, works: known && !forms.includes(0), on: turned(text, changes, 1), off: turned(text, changes, 0) };
});
for (const { name, state } of files) console.log(`${name}: ${state}`);
if (mode === "--mirar") process.exit(files.every(({ works }) => works) ? 0 : 2);
if (files.some(({ on, off }) => on === undefined || off === undefined)) stop("Hay archivos que no conozco. No cambié nada.");

const undo = mode === "--deshacer";
const todo = files.filter(({ text, on, off }) => text !== (undo ? off : on));
if (todo.length === 0) {
	console.log("Ya estaba así. No cambié nada.");
	process.exit(0);
}
const done = [];
try {
	for (const each of todo) {
		const { file, text } = each;
		// Copia de cómo estaba al llegar: con arreglos sueltos, ya no es como vino Pi.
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
console.log(undo ? "Listo: volvió a como vino Pi. Reinicia Pi." : "Listo. Reinicia Pi para que lo tome.");

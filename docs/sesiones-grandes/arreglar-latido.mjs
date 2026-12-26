// Evita que Pi Roam 1.10.0 corte sesiones sanas cuando el equipo se frena (issue #99).
//   node arreglar-latido.mjs <carpeta de pi-roam>             aplica
//   node arreglar-latido.mjs <carpeta de pi-roam> --deshacer  vuelve atrás
// Dos cambios: después de un freno propio, cada enlace vuelve a tener su plazo entero; y el servidor espera 5 minutos,
// no 30 segundos, a un proceso de sesión callado, como ya hace el proceso con el servidor. Uno que muere se nota igual
// en el acto, porque se cierra su canal. Las páginas siguen con 30 segundos.
import { copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , root, mode] = process.argv;
if (root === undefined || (mode !== undefined && mode !== "--deshacer")) {
	console.error("Uso: node arreglar-latido.mjs <carpeta de pi-roam> [--deshacer]");
	process.exit(1);
}
const rest = (now) => [
	`paused>0&&(this.#lastReceived=Math.min(this.#lastReceived+paused,${now}-ping));`,
	`paused>0&&(this.#lastReceived=${now},this.#pinged=!1);`,
];
const CHANGES = {
	"main.js": [
		rest("now2"),
		["each2.tick(now2,paused,ping,close)},every)", 'each2.tick(now2,paused,ping,each2.role==="route"?Math.max(close,3e5):close)},every)'],
	],
	"worker.js": [rest("now")],
};
const [from, to] = mode === undefined ? [0, 1] : [1, 0];
const times = (text, part) => text.split(part).length - 1;
// Todo se revisa antes de tocar nada.
const files = Object.entries(CHANGES).map(([name, changes]) => {
	const file = join(root, "dist", name);
	return { file, changes, text: readFileSync(file, "utf8") };
});
const every = (check) => files.every(({ text, changes }) => changes.every((change) => check(text, change)));
if (every((text, change) => times(text, change[to]) === 1 && times(text, change[from]) === 0)) {
	console.log("Ya estaba así. No cambié nada.");
	process.exit(0);
}
if (!every((text, change) => times(text, change[from]) === 1 && times(text, change[to]) === 0)) {
	console.error("No es la versión que conozco. No cambié nada.");
	process.exit(1);
}
for (const { file, changes, text } of files) {
	const copy = `${file}.antes-latido`;
	if (mode === undefined && !existsSync(copy)) copyFileSync(file, copy);
	// Un archivo nuevo en su lugar: los otros enlaces al mismo archivo quedan como estaban.
	const next = changes.reduce((all, change) => all.replace(change[from], () => change[to]), text);
	writeFileSync(`${file}.nuevo`, next, { mode: statSync(file).mode });
	renameSync(`${file}.nuevo`, file);
}
console.log("Listo. Reinicia Pi para que lo tome.");

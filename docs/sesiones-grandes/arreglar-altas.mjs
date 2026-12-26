// Arregla en Pi Roam 1.10.0 el cambio que se pierde al sumar una clase con sesiones abiertas (issue #99).
//   node arreglar-altas.mjs <carpeta de pi-roam>             aplica
//   node arreglar-altas.mjs <carpeta de pi-roam> --deshacer  vuelve atrás
// Al medir un cambio, Chord recorre un campo sin valor y tira; el cambio no llega a ningún proceso de sesión.
import { copyFileSync, existsSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [, , root, mode] = process.argv;
const OLD = "jsonCost=value2=>{if(value2===null)return 4;";
const NEW = "jsonCost=value2=>{if(value2==null)return 4;";
if (root === undefined || (mode !== undefined && mode !== "--deshacer")) {
	console.error("Uso: node arreglar-altas.mjs <carpeta de pi-roam> [--deshacer]");
	process.exit(1);
}
const [from, to] = mode === undefined ? [OLD, NEW] : [NEW, OLD];
const files = ["main.js", "worker.js"].map((name) => join(root, "dist", name));
// Los dos se revisan antes de tocar ninguno.
const texts = files.map((file) => readFileSync(file, "utf8"));
if (texts.every((text) => text.split(to).length === 2 && !text.includes(from))) {
	console.log("Ya estaba así. No cambié nada.");
	process.exit(0);
}
if (!texts.every((text) => text.split(from).length === 2)) {
	console.error("No es la versión que conozco. No cambié nada.");
	process.exit(1);
}
for (const [i, file] of files.entries()) {
	const copy = `${file}.antes-99`;
	if (!existsSync(copy)) copyFileSync(file, copy);
	// Un archivo nuevo en su lugar: los otros enlaces al mismo archivo quedan como estaban.
	writeFileSync(`${file}.nuevo`, texts[i].replace(from, to), { mode: statSync(file).mode });
	renameSync(`${file}.nuevo`, file);
}
console.log("Listo. Reinicia Pi para que lo tome.");

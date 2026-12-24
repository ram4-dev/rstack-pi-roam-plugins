// Makes `vendor/motion.js`: what the map uses of Motion, at the version package.json pins, in one file. A plugin's
// script may have no `import()`, and Motion's package has some it never runs here; and this way whoever installs the
// plugin runs no `npm install`. React stays out: a page has one. Run: npm run vendor
import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const pi = createRequire(realpathSync(join(root, "node_modules/@earendil-works/pi-roam/package.json")));
const { build } = pi("esbuild");
const outfile = join(root, "vendor/motion.js");
const { metafile } = await build({
	stdin: {
		contents: `export { AnimatePresence, MotionConfig, motion, useReducedMotion, useSpring } from "motion/react";`,
		resolveDir: root,
	},
	...{ bundle: true, platform: "browser", format: "esm", target: "es2022", legalComments: "none", minifySyntax: true },
	define: { "process.env.NODE_ENV": '"production"' },
	external: ["react", "react/jsx-runtime", "react-dom"],
	metafile: true,
	outfile,
});
if (/\bimport\(/.test(readFileSync(outfile, "utf8"))) throw new Error("vendor/motion.js has an import()");
const [output] = Object.values(metafile.outputs);
const used = new Set(
	Object.entries(output.inputs).flatMap(([path, { bytesInOutput }]) => {
		const folder = /^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/.exec(path)?.[1];
		return folder === undefined || bytesInOutput === 0 ? [] : [folder];
	}),
);
const licences = [...used].sort().map((folder) => {
	const { name, version, license } = JSON.parse(readFileSync(join(root, folder, "package.json"), "utf8"));
	const file = readdirSync(join(root, folder)).find((each) => /^licen[cs]e/i.test(each));
	const text = file === undefined ? "" : readFileSync(join(root, folder, file), "utf8").trim();
	return `${name} ${version} (${license})\n\n${text}\n`;
});
writeFileSync(join(root, "vendor/LICENSES.txt"), licences.join(`\n${"-".repeat(80)}\n\n`));

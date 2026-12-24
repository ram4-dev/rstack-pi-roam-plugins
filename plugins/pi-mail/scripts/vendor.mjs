// Makes `vendor/mail-libs.cjs`: the two libraries, at the versions package.json pins, in one file. A plugin's script may
// have no `import()`, and imapflow has some; and this way whoever installs the plugin runs no `npm install`.
// Run after `npm install --ignore-scripts`: node scripts/vendor.mjs
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const pi = createRequire(realpathSync(join(root, "node_modules/@earendil-works/pi-roam/package.json")));
const { build } = pi("esbuild");
const used = new Set();
await build({
	stdin: {
		contents: `export { ImapFlow } from "imapflow"; export { default as sanitize } from "sanitize-html"; export { parse as parseCss } from "postcss";`,
		resolveDir: root,
	},
	...{ bundle: true, platform: "node", format: "cjs", target: "node24", legalComments: "none" },
	outfile: join(root, "vendor/mail-libs.cjs"),
	plugins: [
		{
			name: "vendor",
			setup(made) {
				// Its own log, which this plugin turns off: nothing of it is brought.
				made.onResolve({ filter: /^pino$/ }, () => ({ path: "pino", namespace: "none" }));
				made.onLoad({ filter: /.*/, namespace: "none" }, () => ({
					contents:
						"const no = () => {}; const log = { trace: no, debug: no, info: no, warn: no, error: no, fatal: no }; log.child = () => log; module.exports = () => log; module.exports.default = module.exports; module.exports.pino = module.exports;",
				}));
				made.onLoad({ filter: /node_modules.*\.[cm]?js$/ }, ({ path }) => {
					used.add(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/.exec(path)[1]);
					return {
						contents: readFileSync(path, "utf8").replace(
							/\bimport\((["'])(node:[a-z_/]+)\1\)/g,
							"Promise.resolve({ default: require($1$2$1) })",
						),
						loader: "js",
						resolveDir: dirname(path),
					};
				});
			},
		},
	],
});
const licences = [...used].sort().map((at) => {
	const { name, version, license } = JSON.parse(readFileSync(join(at, "package.json"), "utf8"));
	const file = readdirSync(at).find((each) => /^licen[cs]e/i.test(each));
	return `${name} ${version} (${license})\n\n${file !== undefined && existsSync(join(at, file)) ? readFileSync(join(at, file), "utf8").trim() : ""}\n`;
});
writeFileSync(join(root, "vendor/LICENSES.txt"), licences.join(`\n${"-".repeat(80)}\n\n`));

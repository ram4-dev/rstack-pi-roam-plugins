// Makes `vendor/whatsapp-libs.cjs`: Baileys and the QR, at the versions package.json pins, in one file. A plugin's
// script may have no `import()`, and Baileys has some; and this way whoever installs the plugin runs no `npm install`.
// Run after `npm ci --ignore-scripts`, which brings what package-lock.json pins, the indirect ones too: npm run vendor.
// The same versions give the same file, byte for byte. `npm run vendor:check` makes it again and compares.
import { existsSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const pi = createRequire(realpathSync(join(root, "node_modules/@earendil-works/pi-roam/package.json")));
const { build } = pi("esbuild");
const used = new Set();
/** What Baileys uses only if it is there: pictures made small, previews of links, other databases. Not here. */
const ABSENT = /^(jimp|sharp|link-preview-js|audio-decode|better-sqlite3|bufferutil|utf-8-validate)$/;
const { outputFiles } = await build({
	stdin: {
		contents: `export * from "baileys"; export { default as qrcode } from "qrcode-generator";`,
		resolveDir: root,
	},
	...{ bundle: true, platform: "node", format: "cjs", target: "node24", legalComments: "none", minifySyntax: true },
	...{ minifyWhitespace: true, define: { "import.meta.url": "undefined" } },
	...{ outfile: join(root, "vendor/whatsapp-libs.cjs"), absWorkingDir: root, write: false },
	plugins: [
		{
			name: "vendor",
			setup(made) {
				// Its own log, which could name people and keys: nothing of it is brought.
				made.onResolve({ filter: /^pino$/ }, () => ({ path: "pino", namespace: "none" }));
				made.onLoad({ filter: /^pino$/, namespace: "none" }, () => ({
					contents:
						"const no = () => {}; const log = { level: 'silent', trace: no, debug: no, info: no, warn: no, error: no, fatal: no }; log.child = () => log; module.exports = () => log; module.exports.default = module.exports; module.exports.pino = module.exports;",
				}));
				made.onResolve({ filter: ABSENT }, ({ path }) => ({ path, namespace: "absent" }));
				made.onLoad({ filter: /.*/, namespace: "absent" }, ({ path }) => ({
					contents: `throw new Error(${JSON.stringify(`${path} is not here`)});`,
				}));
				made.onLoad({ filter: /node_modules.*\.[cm]?js$/ }, ({ path }) => {
					// Its WebAssembly, read from a file beside it, goes inside: the one with SIMD, which any Node 26 runs.
					if (/baileys-core\/dist\/index\.js$/.test(path)) {
						// As it is, not compressed: what gzip gives changes with Node.
						const wasm = readFileSync(join(dirname(path), "wasm/simd.wasm"));
						const source = readFileSync(path, "utf8");
						const read = "return readFileSync(location);";
						const where = /var wasmLocations = \{[^}]*\};/;
						if (!source.includes(read) || !where.test(source))
							throw new Error("baileys-core changed: look at how it reads its WebAssembly");
						used.add(/^(.*node_modules\/[^/]+)/.exec(path)[1]);
						return {
							contents: source
								.replace(read, `return Buffer.from("${wasm.toString("base64")}", "base64");`)
								.replace(where, 'var wasmLocations = { simd: "simd", nosimd: "simd" };'),
							loader: "js",
							resolveDir: dirname(path),
						};
					}
					// WhatsApp answers bad-request to a code asked as "Desktop (Mac OS)", and gives it to "Chrome (Mac OS)" (seen
					// on 2026-12-24). Only that request says Chrome: the device is still linked as Desktop, for its history.
					if (/baileys\/lib\/Utils\/companion-reg-client-utils\.js$/.test(path)) {
						const source = readFileSync(path, "utf8");
						const desktop = "const name = browserName === 'Desktop' || ";
						if (!source.includes(desktop)) throw new Error("Baileys changed: look at getPairingCodePlatform");
						return {
							contents: source.replace(desktop, "const name = "),
							loader: "js",
							resolveDir: dirname(path),
						};
					}
					used.add(/^(.*node_modules\/(?:@[^/]+\/)?[^/]+)/.exec(path)[1]);
					return {
						contents: readFileSync(path, "utf8")
							.replace(
								/\bimport\((["'])((?:node:)?[a-z0-9_/-]+)\1\)/g,
								"Promise.resolve().then(() => require($1$2$1))",
							)
							.replace(/\bimport\(specifier\)/g, 'Promise.reject(new Error("not here"))'),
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
const made = {
	"whatsapp-libs.cjs": Buffer.from(outputFiles[0].contents),
	"LICENSES.txt": Buffer.from(licences.join(`\n${"-".repeat(80)}\n\n`)),
};
for (const [name, bytes] of Object.entries(made)) {
	const path = join(root, "vendor", name);
	if (!process.argv.includes("--check")) writeFileSync(path, bytes);
	else if (!readFileSync(path).equals(bytes)) {
		console.error(`vendor/${name} isn't what package-lock.json gives: npm ci --ignore-scripts && npm run vendor`);
		process.exitCode = 1;
	}
}

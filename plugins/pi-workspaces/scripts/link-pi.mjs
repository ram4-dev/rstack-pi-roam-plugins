// Points the development dependency `@earendil-works/pi-roam` at the Pi Roam of this machine: package.json names the
// folder of one Mac. Run after `npm ci`: npm run link-pi -- <a Pi Roam install, or its package's folder>
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const plugin = realpathSync(fileURLToPath(new URL("..", import.meta.url)));
const fail = (why) => {
	console.error(`link-pi: ${why}`);
	process.exit(1);
};

const given = process.argv[2];
if (given === undefined) fail("say where Pi Roam is: npm run link-pi -- ~/.local/share/pi/install/current");
const found = [given, join(given, "node_modules/@earendil-works/pi-roam")].find((folder) => {
	const file = join(folder, "package.json");
	return existsSync(file) && JSON.parse(readFileSync(file, "utf8")).name === "@earendil-works/pi-roam";
});
if (found === undefined) fail(`no @earendil-works/pi-roam in ${given}`);
const pi = realpathSync(found);
// Pi builds a plugin with its parent folder as the root, and refuses files of its own that lie in that root.
const fromRoot = relative(dirname(plugin), pi);
if (fromRoot !== ".." && !fromRoot.startsWith(`..${sep}`))
	fail(
		`Pi Roam (${pi}) is inside the plugin's parent folder (${dirname(plugin)}), where Pi can't build the plugin ` +
			'("a package\'s file, imported by path"). Clone the plugin into a folder of its own, away from Pi Roam.',
	);

const link = (at, to) => {
	mkdirSync(dirname(at), { recursive: true });
	rmSync(at, { force: true, recursive: true });
	symlinkSync(to, at);
};
const { bin, version } = JSON.parse(readFileSync(join(pi, "package.json"), "utf8"));
link(join(plugin, "node_modules/@earendil-works/pi-roam"), pi);
link(join(plugin, "node_modules/@earendil-works/elanor-react"), join(pi, "../elanor-react"));
link(join(plugin, "node_modules/.bin/pi-roam"), join(pi, typeof bin === "string" ? bin : bin["pi-roam"]));
console.log(`Pi Roam ${version}: ${pi}`);

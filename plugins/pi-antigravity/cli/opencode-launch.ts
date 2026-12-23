// What starts OpenCode, run on the machine by OpenCode's own runtime (Bun, `BUN_BE_BUN=1`). The person's configuration
// may allow everything, start MCP servers and load plugins, so a turn gets a configuration folder of its own with only
// their model providers in it: they never leave the machine, and the copy (0600) goes with the turn.
//
// `PI_HARNESS_ARGS`: `[folder, variables, needsNoProjectPlugins, ...arguments]`; an empty folder: one of its own.
export const OPENCODE_LAUNCH = String.raw`
const { spawn } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const [given, variables, plain, ...args] = JSON.parse(process.env.PI_HARNESS_ARGS);
const read = (file) => { try { return fs.readFileSync(file, "utf8"); } catch { return undefined; } };
const names = (folder) => { try { return fs.readdirSync(folder); } catch { return []; } };
if (plain) {
	// OpenCode 1.x loads a project's plugins whatever it is told.
	const has = (file) => { const text = read(file); if (text === undefined) return false;
		try { const { plugin, plugins } = Bun.JSONC.parse(text); return [plugin, plugins].some((each) => Array.isArray(each) && each.length > 0); } catch { return true; } };
	for (let at = process.cwd(); ; at = path.dirname(at)) {
		const own = path.join(at, ".opencode");
		if (["plugin", "plugins"].some((each) => names(path.join(own, each)).some((file) => /\.[cm]?[jt]s$/.test(file))) ||
			[at, own].some((folder) => ["opencode.json", "opencode.jsonc"].some((file) => has(path.join(folder, file))))) {
			console.error("pi-harness: plugins in " + at);
			process.exit(125);
		}
		if (fs.existsSync(path.join(at, ".git")) || path.dirname(at) === at) break;
	}
}
const folder = given || fs.mkdtempSync(path.join(os.tmpdir(), "pi-harness-"));
const from = path.join(os.homedir(), ".config", "opencode");
const kept = {};
const merge = (into, more) => {
	for (const [key, value] of Object.entries(more)) {
		const both = [into[key], value].every((each) => each && typeof each === "object" && !Array.isArray(each));
		into[key] = both ? merge(into[key], value) : value;
	}
	return into;
};
for (const name of ["config.json", "opencode.json", "opencode.jsonc"]) {
	const text = read(path.join(from, name));
	if (text === undefined) continue;
	try {
		const all = Bun.JSONC.parse(text.replace(/\{file:(\.\.?\/[^}]*)\}/g, (_, file) => "{file:" + path.join(from, file) + "}"));
		for (const key of ["provider", "providers", "disabled_providers", "enabled_providers"])
			if (all[key] !== undefined) merge(kept, { [key]: all[key] });
	} catch { console.error("pi-harness: " + name + " could not be read"); }
}
const own = path.join(folder, "opencode");
fs.mkdirSync(own, { recursive: true, mode: 0o700 });
fs.writeFileSync(path.join(own, "opencode.json"), JSON.stringify(kept), { mode: 0o600 });
const env = { ...process.env, ...variables, XDG_CONFIG_HOME: folder, OPENCODE_TEST_HOME: folder };
delete env.BUN_BE_BUN;
delete env.PI_HARNESS_ARGS;
const child = spawn(process.execPath, args, { stdio: "inherit", env });
const end = (code) => { fs.rmSync(folder, { recursive: true, force: true }); process.exit(code); };
child.on("error", (error) => { console.error(String(error)); end(1); });
child.on("exit", (code, signal) => end(signal ? 1 : code));
`;

/** The launcher's exit code when an OpenCode 1.x would load the project's plugins. */
export const PLUGINS = 125;

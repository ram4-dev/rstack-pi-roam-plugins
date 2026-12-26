// npm i @earendil-works/chord@1.12.0 && node stall.mjs   (Linux or macOS, about a minute)
import { fork, spawn } from "node:child_process";
import { createHost, ipcLink } from "@earendil-works/chord";
import { BACKGROUND_CONTEXT as context } from "@earendil-works/chord/context";

const child = process.argv[2] === "child";
const port = child ? process : fork(import.meta.filename, ["child"], { serialization: "advanced" });
const host = createHost({
	principal: "me",
	principalKey: String,
	heartbeat: child ? { close: 300_000 } : {}, // the parent keeps the defaults: ping 15 s, close 30 s
	onError: (error) => !child && console.log(seconds(), error.kind, error.reason ?? ""),
});
const start = Date.now();
const seconds = () => `${((Date.now() - start) / 1000).toFixed(1)} s`;
host.connect(ipcLink(port), { principal: "me", trusted: true }, context);

if (!child) {
	port.on("exit", () => process.exit());
	setTimeout(() => {
		// The child is stopped for 53 s. After 20 of them the parent stalls too, for 20 s.
		spawn("sh", ["-c", `kill -STOP ${port.pid}; sleep 53; kill -CONT ${port.pid}`]);
		setTimeout(() => {
			console.log(seconds(), "parent stalls");
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20_000);
			console.log(seconds(), "parent runs again");
		}, 20_000);
		setTimeout(() => {
			console.log(seconds(), port.connected ? "link still open" : "link closed");
			port.kill("SIGKILL");
		}, 60_000);
	}, 1000);
}

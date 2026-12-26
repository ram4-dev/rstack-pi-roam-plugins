Written by an AI agent, which also found the cause while looking into restarts on a real installation. A person
reviewed it before posting.

**Cause.** `Channel.tick`, `packages/chord/src/link/channel.ts:168` (v1.12.0, same on `main` at 8af3093b):

```ts
if (paused > 0) this.#lastReceived = Math.min(this.#lastReceived + paused, now - ping);
```

A peer that was silent for 20 s before the pause is still at 20 s after it, so it is closed 10 s later. A ping sent
before the pause is not sent again either, because `#pinged` stays set.

**Repro with Chord alone**, 1.12.0, default 15 s / 30 s heartbeat. The parent stalls for 20 s; its child is stopped
from 20 s before that until 13 s after:

<details><summary>stall.mjs</summary>

```js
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
```

</details>

```
21.0 s parent stalls
41.0 s parent runs again
51.5 s link_closed heartbeat
```

**Possible change.** After a pause, start every open link at `ping` ms of silence and ping it again:

```ts
if (paused > 0) {
	this.#lastReceived = now - ping;
	this.#pinged = false;
}
```

A dead peer is still found `close - ping` ms after the pause, as the comment above `tick` says. A live one always gets
those 15 s. The cost: a host that keeps stalling takes longer to notice a dead peer.

**Tested:** the script above on 1.12.0, with and without this change; with it the link stays open. The `kill`
steps in the issue, which close the link on Pi Roam 1.10.0 and 1.12.0. **Not tested:** Chord's own test suite, or this exact change inside
Pi Roam. There we run a stronger one on 1.10.0: silence starts at zero, and worker links get 5 minutes.

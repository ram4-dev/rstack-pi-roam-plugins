# Notes for upstream (Pi Roam)

Draft, not posted anywhere. Three independent bugs, found on Pi Roam 1.10.0 (build 202612211633). On 1.12.0 we also
reproduced the crash in 1 and the closed link in 2. Bug 3 was reproduced on 1.10.0 only; 1.12.0 has the same code.

## 1. A diff over an `undefined` property throws, and the change is lost for good

**What happens.** `jsonCost` (`chord/dist/delta/diff.js`) calls `Object.keys(undefined)` when a revision has a property
whose value is `undefined`. `Batch.commit` catches the error and reports `delivery_failed`, but the derive has already
moved on to the new value. Its watchers never get that change, and nothing sends it again.

In 1.10.0 and 1.11.0, `kindView` sets `implements: undefined` for every kind without an interface. So:

1. Turn on a plugin with a new kind while session workers run. The server logs `delivery_failed`, once per worker.
2. Update the plugin to a version that evolves that kind.
3. Every worker that was up in step 1 gets a change to a key it does not have, logs `PathError: unresolvable path`, and
   closes its link. They all go down at once, whether or not they use the plugin.

1.12.0 leaves `implements` out in `kindView`, which removes this trigger. The crash in Chord is still there for any
other derive, a plugin's included.

**Reproduce the crash.**

```js
import { diffRevisions } from "@earendil-works/chord/delta";
diffRevisions({}, { kind: { implements: undefined } });
// TypeError: Cannot convert undefined or null to object
```

**Change.** In `jsonCost`:

```diff
-    if (value === null)
+    if (value == null)
```

The cost is only an estimate, and the JSON sent drops the property. With this alone on 1.10.0, turning the plugin on,
three kind version changes and removing it left every worker up. A separate question is whether a source whose delivery
failed should send its whole value next time, so that one error cannot leave its watchers out of step.

## 2. After the server itself stalls, the heartbeat closes links to healthy workers

**What happens.** `Channel.tick` (`chord/dist/link/channel.js`) does not count the server's own pause as silence, but it
keeps the silence from before it. On a machine short of disk or memory, the worker and the server stall together. A
worker that was quiet for 20 s before the pause has about 10 s left after it, while it is still recovering.

The log shows `the event loop was blocked for N s`, then `link_closed` with reason `heartbeat` and role `route`, then
`lost its link (closed by the server)`.

**Reproduce.** With one session worker up and idle:

1. `kill -STOP <worker>`, wait 20 s.
2. `kill -STOP <server>`, wait 20 s, `kill -CONT <server>`.
3. Wait 13 s, `kill -CONT <worker>`.

The link closes about 4.5 s after the server resumes.

**Change.** Start each link's time over after a pause:

```diff
         if (paused > 0)
-            this.#lastReceived = Math.min(this.#lastReceived + paused, now - ping);
+        {
+            this.#lastReceived = now;
+            this.#pinged = false;
+        }
```

We also give links with role `route` 5 minutes instead of 30 s. That matches `SERVER_SILENCE_MS`, which the worker
already uses towards the server for the same reason: the link is IPC on one machine, so a worker that dies is seen at
once. The cost is that a worker that truly hangs is noticed after 5 minutes. With both changes on 1.10.0, the worker
survived the steps above and 45 s stopped on its own; a killed worker was still seen at once, and one stopped for 320 s
was closed.

## 3. `OpenHarness.env` fails on Radius machines when called outside a request

**What happens.** The AGENTS.md loads call `harness.env(location, BACKGROUND_CONTEXT)` (`#warm` in
`plugins/prompt/loads.ts`), and the MCP plugin's worker calls `env` in the same way. The Radius machine's environment
looks up its target with `chord(…, context)`, which needs the worker's host in the context, so it throws:

```
pi.environments.machine@environments: Error: chord: this context carries no worker host (not a harness context)
```

The error is caught and logged. AGENTS.md files on that machine are not read ahead or watched until a request reads
them. Any machine kind whose environment calls `chord` has the same problem.

**Reproduce.** Open a session on a Radius machine and read the server's log. Without Radius: a machine kind whose
`MachineEnvs` entry does `await chord(async () => undefined, context)` in `env`.

**Change.** In `plugins/harness/runtime.ts`, give every caller the host (`withChordHost` is already imported there):

```diff
-		env: (location, context) => opened.value.parts.env(location, context),
+		env: (location, context) => opened.value.parts.env(location, withChordHost(runtime.value.host, context)),
```

The error is gone with it, tested with the stand-in machine kind, not with Radius.

**Worth deciding first:** the prompt part's `ready` waits for these reads. Today they fail at once. Once they work, a
session on a slow machine waits for it at each start, up to `READY_MS` (10 s). With a machine that took 25 s to answer
we got `the parts not ready in 10000 ms`. That message would help more if it named the parts it still waits for.

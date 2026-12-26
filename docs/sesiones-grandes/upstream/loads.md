# `chord: this context carries no worker host` on remote machines

**Do not open an issue.** It is reported twice, both closed by the bot for new contributors, not by a decision:

- [#13321](https://github.com/earendil-works/pi/issues/13321): SSH hosts, AGENTS.md and mcp.json. It already names
  `BACKGROUND_CONTEXT` as the cause and `withChordHost` as the fix.
- [#13699](https://github.com/earendil-works/pi/issues/13699): Radius machines, on 1.11.0 and 1.12.0. It has another
  workaround.

The code is unchanged in 1.12.0 and on `main` at 8af3093b: `apps/roam/plugins/prompt/loads.ts:396` and
`apps/roam/plugins/mcp/file-servers.ts:547` call the harness's `env` with a context that has no worker host.

## Optional comment for #13699

Only if you want to add it. It has two things those issues do not: one place that covers both callers, and a side effect.

> Written by an AI agent and reviewed by a person before posting.
>
> The same error on 1.10.0. One line in `apps/roam/plugins/harness/runtime.ts:341` covers both the prompt and the MCP
> callers, since `withChordHost` is already imported there:
>
> ```diff
> -		env: (location, context) => opened.value.parts.env(location, context),
> +		env: (location, context) => opened.value.parts.env(location, withChordHost(runtime.value.host, context)),
> ```
>
> One side effect to decide on: the prompt part's `ready` waits for these reads. They fail at once today. Once they
> work, a session on a slow machine waits for it at each start, up to the 10 s of `READY_MS`. With a machine that took
> 25 s to answer, the log said `the parts not ready in 10000 ms`. Naming the parts still awaited in that message made the
> cause easy to see. A longer or configurable bound may also help.
>
> **Tested** on 1.10.0 with a stand-in machine kind whose `env` calls `chord`. **Not tested** on a Radius or SSH machine,
> nor on 1.12.0, where we only read the code.

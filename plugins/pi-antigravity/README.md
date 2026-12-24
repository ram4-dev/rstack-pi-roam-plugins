# Harnesses

Runs a conversation's turns in another coding agent's CLI instead of Pi's own harness: **Claude Code**, **Codex**, **OpenCode** or Google's **Antigravity**. Each turn runs on the machine the session works on, with the sign-in that CLI has there. The model picker is one card with every provider and harness; picking a model decides which harness answers the next message. The chat, its history and its folder stay.

The plugin's name is still `ram4.antigravity`, from when that was its only harness: what is stored is under it.

## Setup
On each machine, install the CLI and sign in there, as the user Pi works as. Nothing is signed in from Pi, and nothing of a sign-in passes through it.

| Harness | Program | Sign in | Its models |
|---|---|---|---|
| Claude Code | `claude` | `claude auth login` | the aliases `opus`, `sonnet`, `haiku` and, where it knows it, `fable`: it has no list |
| Codex | `codex` | `codex login --device-auth` | the visible ones of `codex debug models` |
| OpenCode 1.x, 2.x | `opencode` | `~/.opencode/bin/opencode auth login`; its free models need none | `opencode models`, custom providers too |
| Antigravity | `agy` | `agy login --no-browser` | `agy models` |

The programs are looked for in `~/.local/bin`, `~/.opencode/bin`, `~/.claude/local`, the usual folders of Bun, Volta, asdf, npm, nvm, fnm and Homebrew, and the machine's `PATH`. macOS and Linux only.

A keyring can hide a sign-in made in a desktop session: with Antigravity on Linux, sign in with `env -u DBUS_SESSION_BUS_ADDRESS agy login --no-browser`.

## The picker
One card, from the composer, a form or Settings:

- **The rail:** favorites, then each company that makes or offers a model, once: Anthropic, OpenAI, Google, Radius… Browsing it changes nothing.
- **Under each company, its models.** Each row says what runs it: `Pi`, or the harness (`Claude Code`, `Codex`…). A harness's model goes under its maker: Claude Code's under Anthropic, Codex's under OpenAI, and OpenCode's and Antigravity's under the maker their id names (`Others` when it doesn't say). The same model by two paths is two rows, and the button of the chosen model says which one it is.
- **Marks:** a company's logo, or its initials where it has none, so no two marks of the rail look alike. Pi's own providers keep their own mark. The company under the pointer or the focus is named above the list; on a phone, the one browsed.
- **Harness** above the models narrows the rail and the list to Pi's own, or to one harness. A harness that can't be used on the session's machine stays in that list, marked with its status, and says why.
- **The models** of the one browsed, newest first. Typing searches every company at once, within the Harness filter. The star keeps a model in favorites, per device. `Alt`/`⌥` + `1`…`9` picks one of the first nine and closes; a click leaves the card open, to set the rest.
- **Thinking:** the levels, for a model that has them. A harness uses its CLI's own.
- **Standard / Fast:** Pi has no fast switch, but some providers offer a faster way to run a model as another model with `-fast` at the end of its id. The card shows the pair as one model. Off where there is no such pair. A fast model may cost more.
- **Access:** below.

### Access modes
Pi never asks before a command, so there is no mode that does. A mode is which of Pi's own tools the session's agents get, and it holds for the harnesses too (see the table below).

| Mode | Coding tools | Terminal tools |
|---|---|---|
| Read only | `read` | can't open, write to or close one |
| Edit files | `read`, `write`, `edit` | the same |
| Full access | all | as they are; back on if a mode had switched them off here |

- Choosing one gives the session its own **Coding tools** and **Terminal tools**, the same you find in its Settings; the place above is never changed. Any other mix shows as **Custom**.
- It counts from the agent's next request. A command already running ends.
- **It is no sandbox:** MCP servers, other sessions and other plugins' tools keep their own switches.
- Codex has no level that edits without commands: in **Edit files** it only reads.
- On the start screen it shows what a new session gets there, and can't be changed: the session doesn't exist yet.

### Machines
On the start screen, the button beside the access names the machine the session will work on, and changes it before the first message: a new scratch folder there or, on the machine a project works on by default, the project's folder. An offline machine can't be chosen. For another folder, use the "Work in…" sentence above the composer, which shows the choice too. Untouched, a session starts where the place's session defaults say.

Every harness is always listed. In a session, the picker says what is wrong on the session's machine (not installed, sign-in missing, offline) and offers only the models that machine has. On the start screen, where the machine may still change, it offers all, each with its machines. A subagent's picker reads the main conversation's machine. Each harness's Settings show every machine.

Machines are asked when a picker opens: again after 10 minutes where ready, after 20 seconds where not. **Refresh models** asks at once. Each question ends after 30 seconds, and one machine never holds another; each change of what a harness is on a machine is a line of the server's log (`harnesses: …`). Whatever the picker shows, a turn checks the machine again.

The models offered are every asked machine's together. So the names of a machine's models are seen by whoever may use the provider, also where they may not use that machine.

## What it may do
Only what the session's agent may, by its `read`, `edit`/`write` and `bash` tools. Nobody is asked: what would need a person is denied. No CLI's bypass mode is ever used.

| | Read | Edit | Commands |
|---|---|---|---|
| Claude Code | `Read`, `Grep`, `Glob` | `Edit`, `Write`, in the folder | `Bash`: any command as the user, as Pi's `bash` |
| Codex | always, the whole machine, with commands in its read-only sandbox | only together with commands | its sandbox: writes in the folder and the temporary folders, no network |
| OpenCode | `read`, `glob`, `grep`, in the folder | `edit`, in the folder | its shell: any command as the user |
| Antigravity | its read tools | its write tools | its sandbox: writes in the folder, no network |

- **Codex** has no level that edits without running commands: with `edit` but no `bash`, or the reverse, it only reads. Without `read` it is refused. In every level it can read files outside the folder.
- **Your own MCP servers, plugins, hooks and permission rules are not loaded**, nor Pi's own tools (Pi's MCP servers, subagents, widgets).
- **OpenCode's model providers** in `~/.config/opencode` do work: for each turn, OpenCode's own runtime copies only those, on the machine, to a private temporary folder that goes with the turn. Keys written there as `{env:NAME}` don't work: a CLI gets none of the environment it is started from. Its commands see that folder as `XDG_CONFIG_HOME`, so a program that keeps its settings there (`gh`) doesn't find them.
- **OpenCode 1.x** runs a project's plugins (`.opencode/plugin`) whatever it is told, so such a project is refused: use 2.x there.

## A turn
- Each starts a new CLI conversation with the chat so far: messages, answers, tool calls and shortened tool results. Pi's prompt, private reasoning and images are left out; the oldest entries go first when the chat is very long. This text is sent to the harness's provider. Its answer and the tools it used are written in the chat, so the next harness sees them.
- A request without tools (a title, a summary) runs on the same machine in an empty temporary folder, with no tools.
- Stopping ends the CLI and all it started.
- **One that fails after using tools is never run again by itself**, nor one whose machine went away while it could change things. If Pi's worker itself is killed during a turn, Pi may run that turn again.
- Claude Code, Codex and OpenCode 1.x keep no session. OpenCode 2.x and Antigravity have no switch for it: the turn's own session is deleted after it, unless the machine goes away first.
- Two machines of one name working in the same folder can't be told apart: the turn is refused.
- Context sizes are cautious guesses (200,000 tokens; OpenCode 128,000; Codex what it says, up to 272,000), and Pi's context figure is an estimate. A CLI's reasoning level is its own default.

## The code
`harnesses.ts` names them; `cli/` has one file for each (how to ask about it, how to start it, how to read it) and `cli/launch.ts`, how any of them starts; `turn.ts` runs a turn; `prober.ts` asks the machines. To add one: its facts, its `Cli`, its kind in `contract.ts`, and its line in `server.ts`, `worker.ts` and `web.tsx`.

`picker/` started as Pi Roam 1.10.0's model picker (MIT, `picker/LICENSE`): `model-card.tsx` is the card, `companies.ts` the companies and the runners, `access.ts` the modes, `fast.ts` the pairs, `start-machine.tsx` the start screen's machine. That one reads the screen's location from what Pi's own Change location… command answers, the only way a plugin has to it: if a later Pi changes that shape, the button goes away and nothing else breaks (`test/machine.browser.ts` tells). It replaces the built-in one, so a later Pi Roam's picker changes don't show until it is updated.

Tests: `test/*.test.ts` with `node --import @earendil-works/pi-roam/v1/testing/register --test`, `test/*.test.tsx` with `/v1/testing/page`, `test/*.browser.ts` with `PI_ROAM_BROWSER_TESTS=1`. `test/captured/` has real turns of each CLI.

# Changelog

## [0.3.0]

- **A queue.** A session a collie, an automation or an agent asks for while no machine has room waits, and opens by itself on the first that has: in order, the urgent first, one at a time with a minute between. Whoever asked gets a message when it opens, when a day went by, or when it can't open any more. It outlives a restart, with none lost and none opened twice. One no rule lets in, or that never fits, is still refused at once.
- The Settings show who waits, for what and why, on a phone too; an Admin moves or cancels one.
- **Room counts what was promised.** `ramGb` says what a session's work will need: only a machine it fits in takes it, and keeps that for it. What rstack's `heavy-turn` let commands have and they don't use yet counts too.
- **The minimums are what is left free after opening:** a machine needs its minimum and 1 GB more, or `ramGb`, to take a session. Where nobody set it, that is 1 GB of RAM on a machine of up to 8, 1.5 on a larger one, and 3 of disk; also with a `dispatch.json` that gives no `minFree`. `0` is none. A minimum a machine set here already has stays.
- A machine more than half into its swap with little memory left takes none. One that says what can't be is taken as not answering, and one where a session could not be opened rests 5 minutes.
- `dispatch.json` may give each machine its own `minFree` and `max`, and say how long the queue waits (`queue`).
- Pi's owner is told once when a machine sessions work on is past its limits, with what takes the most memory and of which session where that can be told.
- More than 50 sessions at work no longer hang the count of them.
- What to do to keep agents off a machine is said with what Pi has: the agents' role at the place, or Disable here.

## [0.2.1]

- Captains are called collies, and their crew the flock, as in their own plugin (0.10.0).

## [Unreleased]

- **CPU and RAM decide, not a number of sessions.** A machine with no number set, or without `maxSessions` in rstack's file, takes sessions while it has both. The number worked out from its cores and memory is gone; one a person set still holds.
- **A machine for some repos alone:** `*/*` among the repos says the only machines everything else uses, repos without a line of their own and work that names none.
- **Don't use a machine while it is busy:** in its sheet, more CPU in use than a percent, less RAM available than some GB, or both. It stops being used while all that is set holds at once, also for the sessions a person opens with no machine chosen. It is set here with rstack's file too, which has no such rule. Agents set it too, with `set_busy`, when a person asks; the other settings stay people's alone. `machines` answers each machine's `busy`.
- Sessions opened with no machine chosen, a person's too, start on the machine with the most room: every minute the balancer sets where Pi's session defaults start them. Roles don't count there, and a full machine is used rather than refusing a person. A folder set in the defaults, and a project's own, stay. A switch in the Settings, on, takes it off and puts This device back.
- With the Automations plugin (`ram4.automations`), it chooses the machine of the sessions a person's automations open; while none has room, they wait. Without that plugin nothing changes; Pi's log says once `registry_undeclared` for `ram4.automations.placers`, with no consequence.

## [0.2.0]

- **rstack's `dispatch.json` decides** where there is one on the machine Pi runs on: which machines receive sessions, for which roles, how many, with what free, the exceptions by repo and the verifiers' rule. It is followed as it changes. Priority, pause, CPU and holding back stay in the Settings, and a person's never wins over it. A file broken, half written or deleted holds with what it said last; one that never was valid opens nothing. Without a file, all is set in the Settings as before. The import is gone.
- **Automatic** limit of sessions at once, a new machine's from now on: from its cores and memory, two a core and 1.5 GB each past the first GB, between 1 and 8. The Settings show the number and where it comes from. A limit set before stays; a machine still off and untouched becomes automatic.
- A machine takes no more while its CPU has been saturated, or its memory short, for the last minute; a switch per machine takes that off. The choice weighs it too, so work this Pi doesn't count shows.
- `machines` answers `{ file, machines }`: what the file is and what is wrong with it, and each machine's `limit`.
- Memory held to a limit of its own no longer counts as a machine short of memory.

## [0.1.1]

- Two machines are no longer taken for one after a Pi moves to another computer: who a machine is is asked again at each measure and as the server starts, and what it said to an earlier server joins it with no other.
- A machine that another one answers for now goes off, unless it was never, and its Settings say so until a person chooses again. Its places being kept are given back; the settings of the other machines stay.
- A place kept by a clock that was ahead expires too.

## [0.1.0]

- Chooses the machine a session opens on: the machines a person lets in, by priority, then the one whose CPU, memory and places are the least full, measured at most 30 seconds ago.
- Limits of sessions at once, of free RAM and disk and of CPU per machine, roles, exceptions by repo, and verifiers on another machine than their worker, all in its Settings.
- A place is kept from the choice until the session works; it lasts through a restart and expires by itself.
- Agents open sessions with `open` and see the machines with `machines`. Captains uses it for its crews when both are installed.
- Imports rstack's `dispatch.json`, shown before it is applied.

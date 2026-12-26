# Changelog

## [0.3.0]

- With Balancer 0.3.0, a run that opens a session and finds no room waits in the balancer's queue, in order with those of collies and agents. The run says its number there and why.
- A run that waited a day for room fails, and its owner is told. That doesn't count towards pausing it.
- An automation made in the first moments of a new Pi no longer makes it look like a copy, with none running until a person confirmed it.

## [0.2.4]

- With the Inbox on, an automation that failed, paused by itself or waits for room shows there, with the notices you asked for: one row for each automation. The sign in the sidebar's entry goes away meanwhile.

## [0.2.3]

- The sidebar's entry shows with the sidebar when Pi is opened again, without waiting for the server.

## [0.2.2]

- Captains are called collies, and their crew the flock, as in their own plugin (0.10.0).

## [0.2.1]

- The sidebar's entry has no **+** any more: a new automation starts from the section's tabs or a captain's panel.

## [0.2.0]

- An automation is tried, paused or resumed from the list: near a row, its buttons take the place of its next time.
- The time zone is searched by typing, among all of them. Units are picked in Pi's own list.
- How a run ended is its color and its word together, and one under way blinks. No lines between rows.

## [0.1.1]

- The sidebar has one entry, **Automations**, and lists none below it. A sign on it says when one paused by itself, failed since you last looked at it, or has waited long for room.
- The section is a page of tabs: the list, always first, and each automation you open, or a new one, beside it. A reload and a link keep the tab, Back goes to the one before, and what you typed is kept until you save it or close its tab, which asks first. On a phone each fills the screen, with a way back.
- Those that won't run again are folded under **Finished**, where they can be removed together.
- A run's answer shows formatted, with none of its HTML run and no picture fetched.

## [0.1.0]

- Automations of a person or a captain: once, every so often, by days and time, or cron, in a time zone of their own. Each sends a message or opens a session.
- A section in the sidebar, one in a captain's panel, tools for captains, notes in the Inbox, limits in the Settings.
- Nothing is lost or repeated over a restart. A restored or copied Pi runs nothing until a person confirms it.

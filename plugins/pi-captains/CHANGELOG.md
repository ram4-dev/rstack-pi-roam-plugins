# Changelog

## [0.9.1]

- Another plugin may hear what the crew reports before the captain does, with the role each session was started in, and add a line to it (`CrewListeners`, `contract.server.ts`). With Verdicts installed, a verifier's verdict goes on GitHub as a check.

## [0.9.0]

- **A map of the captain's issues**, beside its chat: the stages work goes through, joined by arrows, each with the issues in it now. What was handed back, failed or skipped shows as such, and a design where the pull request brings a signed one (rstack's AEL).
- **It moves.** Play shows how the issues got where they are; dragging along the line goes back and forth in time; pressing an issue follows it alone, with its history. While the map is open, what changes on GitHub goes its way by itself, read again every minute and soon after a crew session starts or ends a run.
- **What waits for you** is on top, with the issues it holds: a question, a failure, or checks GitHub did not run because a payment failed.
- A verdict of rstack's verifier in a pull request (`VEREDICTO: PASS` or `FAIL`, with its commit) moves its issue, if who wrote it may write in the repository. A pass counts only on the commit that would be merged.
- The map is in the address (`map`), so a reload or a link shows it again.


# Changelog

## [0.10.0]

- A captain's notes are pages now, one per topic. Its mission, its rules, its open issues and an index of the pages come with every request; it reads the text of a page when it needs it. The index is made from the pages, so it names every one and none that isn't there.
- The notes there were become pages, cut at their `##` titles, with not a letter lost. Nothing has to be done. Going back to an older version gives them back as one text, with what was written since; the history and the descriptions show again on the next update.
- The captain changes a part of a page and leaves the rest. A page that changed since it was read is not written over: the change is refused, with what the page says now.
- Every change of a page, and of the mission and the rules, is kept with who made it and when. The panel's new **Memory** tab shows the pages, edits them, compares versions and goes back to one; a deleted page can be brought back.
- The index marks pages nobody touched in a month, very long ones, ones much like another and ones with no description. Nothing is deleted by itself.
- A page says where the text came from that neither the captain nor its owner wrote, and the captain takes it as data.
- After a compaction the captain is told which pages it was using.
- The crew's rules no longer come with the captain's own requests: it reads them as a page. The crew gets them as before.
- `write` works as before for the rules. Of the notes, it leaves the pages its text doesn't name.

## [0.9.1]

- Another plugin may hear what the crew reports before the captain does, with the role each session was started in, and add a line to it (`CrewListeners`, `contract.server.ts`). With Verdicts installed, a verifier's verdict goes on GitHub as a check.

## [0.9.0]

- **A map of the captain's issues**, beside its chat: the stages work goes through, joined by arrows, each with the issues in it now. What was handed back, failed or skipped shows as such, and a design where the pull request brings a signed one (rstack's AEL).
- **It moves.** Play shows how the issues got where they are; dragging along the line goes back and forth in time; pressing an issue follows it alone, with its history. While the map is open, what changes on GitHub goes its way by itself, read again every minute and soon after a crew session starts or ends a run.
- **What waits for you** is on top, with the issues it holds: a question, a failure, or checks GitHub did not run because a payment failed.
- A verdict of rstack's verifier in a pull request (`VEREDICTO: PASS` or `FAIL`, with its commit) moves its issue, if who wrote it may write in the repository. A pass counts only on the commit that would be merged.
- The map is in the address (`map`), so a reload or a link shows it again.


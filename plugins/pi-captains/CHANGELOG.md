# Changelog

## [0.17.0]

- A report of the flock is kept as pending from the moment its run ends until the collie attends to it. Reading it is not that: the collie says so with `attend` (done, or it waits for its owner, for a session or for a date), or does it by telling or releasing that session once it had the report.
- What is pending goes to the collie again after 10 minutes, then less and less often, all in one short message, four times at most; then the panel and its owner's notice have it. A new report doesn't bring the others again sooner. Never while it works, nor while a message with it waits in its queue. With nothing pending nothing is sent.
- One that never reached the collie is not lost when its session reports again, is archived or goes to another collie: all go to it, in order, also with sending again turned off.
- A Stop of the collie loses no report. While it is stopped its flock's reports, new ones too, are kept until somebody writes to it; then all it never had goes to it in one message, whole. What Collies tells it of merged pull requests and of the queue for a machine waits too. If its process went down, it is started again when a report is due.
- If a report has waited for an hour, the collie's owner gets one notice in Pi's Inbox, which says what the collie is doing.
- The **Flock** tab says which reports wait, for whom and since when, and an editor can mark them as attended. What waits for the owner shows in the Inbox plugin too.
- A session that has work and shows no signs of it no longer goes unnoticed: the collie gets one message when its process went down, when it is at work with nothing new for an hour, or when it stopped without a report. A fallen one is started again once, one each minute where several fell together and not while the server itself just froze, and the message says what came of it; if it falls again within the hour, or gives no answer for 15 minutes, it is left so and told; if it answers after all, the collie is told that too. A command that runs, however long, is not that. Looking starts no process and asks the session nothing.
- `list_crew` and the **Flock** tab say when anything new last came of a session at work.
- The three times are in the collie's setup, and can be turned off, as starting fallen sessions again can.
- Reports from before the update are not sent again.

## [0.16.0]

- With Balancer 0.3.0, a session there is no machine for now waits in its queue instead of being refused: `start` answers `queued`, with its place and why. It opens by itself with its brief, its role and its issue, and the collie gets a message then, or when it can't open any more.
- The flock shows those that wait, on a phone too. The collie lists them with `list_waiting` and takes one out with `cancel_waiting`.
- `start` takes `ramGb`, what the work will need, and `priority`. Without a balancer they do nothing.

## [0.15.0]

- **The Lobby:** a page with every collie you can see, herding its sheep in a field, live. It opens from a button beside **+** in the sidebar's **Collies** title.
- Each session is the sheep the sidebar shows, and does what its state says. What waits for you comes to the front with a red mark; what failed stands apart; what is done goes into the pen. A change is a walk, never a jump.
- Press a collie or a sheep for its card: its state in words, role, issue, last report, and a link to its session. The row of collies at the foot says how many sheep wait for you in each flock, for the keyboard and a screen reader too.
- It only looks: nothing is archived, stopped or answered from there. It follows Pi's dark theme as night, stands still under reduced motion, and can be paused.
- Closed, it asks for nothing, and the sidebar asks for no more than before.

## [0.14.1]

- With the Inbox on, a collie whose own session failed or answered shows there; and a session of a flock that failed, once its collie hasn't looked at it for half an hour. Nothing else of a flock is told.

## [0.14.0]

- When a pull request is merged, the issue it closes, or the one its session was on, is closed by itself. The collie gets one message for all that happened together: what was merged, what was closed, and which sessions it may release.
- An issue with boxes left unchecked, or with another pull request open, is not closed: the collie is told why. Where it isn't sure (the pull request only names the issue, it went into another branch, its session is on several), the collie is asked.
- No session is archived. A sleeping collie is not woken for what it did itself: that goes with the next report.
- GitHub is read every 3 minutes, once for each repository, and less often while it fails. What was merged before the update doesn't count.
- It is on for every collie. **Close issues on merge**, in its setup, turns it off.

## [0.13.0]

- In the sidebar too, each session under its collie is its sheep: the same one the **Flock** tab shows, by the same rule. What it says shows under the pointer and is read by a screen reader, with why it failed; what waits for you has the red edge.
- There, the sheep takes the place of Pi's marks for working and failed. An answer you haven't read keeps its mark, and a quiet session its time. Sessions of no collie are as they were.

## [0.12.0]

- In the **Flock** tab each session is a sheep that shows what it does and how far it got: a bell while it waits for you, black when it failed, a helmet, glasses, a headset or a lamp at work by its role, shorn when its issue is done, asleep, or grazing. The state is said in words beside it, and what waits for you has a red edge.
- What waits for you there are the questions and permissions of Pi you can answer, and an issue left with a question.
- Pi's own mark stays in that tab only for an answer you haven't read: the sheep says the rest.

## [0.11.2]

- Collies' faces are 20% larger in the sidebar.

## [0.11.1]

- Collies' faces are larger again: 30% in the sidebar, and a little above the chat.

## [0.11.0]

- A collie's notes are pages now, one per topic. Its mission, its rules, its open issues and an index of the pages come with every request; it reads the text of a page when it needs it. The index is made from the pages, so it names every one and none that isn't there.
- The notes there were become pages, cut at their `##` titles, with not a letter lost. Nothing has to be done. Going back to an older version gives them back as one text, with what was written since; the history and the descriptions show again on the next update.
- The collie changes a part of a page and leaves the rest. A page that changed since it was read is not written over: the change is refused, with what the page says now.
- Every change of a page, and of the mission and the rules, is kept with who made it and when. The panel's new **Memory** tab shows the pages, edits them, compares versions and goes back to one; a deleted page can be brought back.
- The index marks pages nobody touched in a month, very long ones, ones much like another and ones with no description. Nothing is deleted by itself.
- A page says where the text came from that neither the collie nor its owner wrote, and the collie takes it as data.
- After a compaction the collie is told which pages it was using.
- The flock's rules no longer come with the collie's own requests: it reads them as a page. The flock gets them as before.
- A page can be pinned, by the collie or by a person: it comes whole with every request, while all that always comes fits in 12,000 characters. One there is no room for is not cut: it stays in the index, which says so. Nothing is pinned by itself, and a page with others' words doesn't come.
- Its owner's rules are not lost without a word. In the panel, saving over what the collie wrote meanwhile asks first. The collie's change of a part is refused if the rules are not as it read them, when it says which version that was; writing them whole tells it what it took the place of, if a person had changed them and it hadn't seen it.
- `write` works as before for the rules, but for that. Of the notes, it leaves the pages its text doesn't name.

## [0.10.1]

- Collies' faces are larger in the sidebar and above the chat. On a phone they show in the sidebar too, where the fold's arrow took their place.

## [0.10.0]

- Captains are now **Collies**, and their crew the **flock** (in Spanish, el rebaño), wherever a person reads it and in what the agents are told. The plugin, its tools and what is stored keep their names, so what was made before goes on as it was.
- A collie has a face: one of 14 drawings over a color, any color. A new one starts with one at random, large and in the middle of the form; press it to pick another, or an emoji, or an icon of the library as before. One made before with no icon gets a collie, always the same.
- Agents that make a collie may choose its face too.

## [0.9.1]

- Another plugin may hear what the crew reports before the captain does, with the role each session was started in, and add a line to it (`CrewListeners`, `contract.server.ts`). With Verdicts installed, a verifier's verdict goes on GitHub as a check.

## [0.9.0]

- **A map of the captain's issues**, beside its chat: the stages work goes through, joined by arrows, each with the issues in it now. What was handed back, failed or skipped shows as such, and a design where the pull request brings a signed one (rstack's AEL).
- **It moves.** Play shows how the issues got where they are; dragging along the line goes back and forth in time; pressing an issue follows it alone, with its history. While the map is open, what changes on GitHub goes its way by itself, read again every minute and soon after a crew session starts or ends a run.
- **What waits for you** is on top, with the issues it holds: a question, a failure, or checks GitHub did not run because a payment failed.
- A verdict of rstack's verifier in a pull request (`VEREDICTO: PASS` or `FAIL`, with its commit) moves its issue, if who wrote it may write in the repository. A pass counts only on the commit that would be merged.
- The map is in the address (`map`), so a reload or a link shows it again.

## [0.8.1]

- With the Agent access plugin installed, a captain may have readers: agents that read some of its person's mail for it (`list_readers`, `ask_reader`). What they find reaches it once the person lets it through.

## [0.8.0]

- The title of the sidebar's **Captains** section folds and unfolds it, and a reload keeps it as you left it.
- Where the Balancer is set up the crew size doesn't count: the machines' CPU and memory decide. Without it, it holds as before. No captain has more than 50 sessions.

## [0.7.0]

- The panel has three tabs: issues, crew and setup. Issues of every repository and local ones are one list, with what needs a person first (blocked, failed, in review), then what is in progress and what waits; the done ones are folded. Each has the sign and color of its state, who is on it and when it changed; nine or more can be searched.
- An open issue says first its state, what blocks it, the session on it with its last report and a button to it, and its pull requests with their state. What it does not have is not listed. Refresh and Open in GitHub are in its bar.
- The crew shows what each session is on and the start of its last report as plain words.
- The panel keeps its tab when it is hidden and shown, and its ground is a shade off the chat's.
- Agents make captains too, when a person asks: `make` of `ram4__captains__captain`, for a session with Editor at the place. The captain acts for the person who made that session; with no single such person it is refused.
- The panel beside a captain's chat slides away and back as the sidebar does, the chat keeping its place. A reload keeps it hidden.
- Hidden, the mouse at the window's edge brings it over the chat, and leaving it takes it away unless it is in use. The header's button fixes it, as before.
- Escape and Back leave an issue's full screen, as its button does.
- With the Automations plugin (`ram4.automations`) a captain can wake itself or its crew at a time: its tools come with the captain's own, and its automations show in the panel. Another plugin may add a section to the panel (`contract.web.ts`) and tools for captains (`contract.worker.ts`). Without it nothing changes; Pi's log says once `registry_undeclared` for `ram4.automations.hosts`, with no consequence.

## [0.6.0]

- With the Balancer plugin (`ram4.balancer`) installed and set up, it chooses the machine of each crew session: `start` takes `repo`, `complexity` and `workerMachine` for it, and answers where the session went, why, and what was left out. With no room, no session is made and the issue stays as it was. Without it, `start` works as before.
- A crew session can be an `architect`, which takes no place in the Balancer's limits.

## [0.5.0]

- A captain chooses the machine (by id or name) and folder of each crew session, and says its role: worker, verifier or validation. `list_crew` shows its role and machine.
- `start` takes an issue of the logbook or of GitHub in one step, and undoes everything when it fails half way: no session, no role kept, the issue as it was. Two starts at once no longer pass the crew size.
- Other server code reads every crew session's role in `CrewPosts` (`./contract`).
- Sessions still on 0.2 to 0.4's code go on leading and reporting while the update is applied.

## [0.4.0]

- Issues live in GitHub: a captain is linked to one or more repositories, when it is made or later in its panel. The list and an issue are read from there: description, labels, author, comments, what blocks it and its pull requests; when GitHub can't be read, the last known shows with its time and why.
- The captain's `issue` tool creates, changes and reads issues of GitHub, with a description. New: `list_issues`.
- Issues of the logbook stay there, marked as local; a person can move one at a time to GitHub.
- `agent:ready` is put on only when it is asked for by that name, and no label is ever created.

## [0.3.4]

- An issue opens in the panel beside the chat, with its state, its session and its last report, and can take the whole screen. Before, pressing one left the captain for its session, or for an empty page once that session was released.

## [0.3.3]

- A folded captain shows only the crew session that is selected, at work or not.

## [0.3.2]

- A folded captain still shows the crew sessions at work.

## [0.3.1]

- One header on a captain's screen, in the window's title row, with its own icon.

## [0.3.0]

- The machine the captain and its crew work on is chosen in the make form.

## [0.2.1]

- The icon can be chosen in the make form, by pressing it.

## [0.2.0]

- An icon per captain, from the whole Lucide library, with search in English and Spanish.

## [0.1.0]

- Captains: a sidebar section, a persistent logbook per captain, and a crew that reports back by itself.

# Changelog

## [0.9.0]

- With Inbox 0.8.0, **Ask a session for changes** opens the Inbox's own sheet: the same as everywhere, with the review in sight before it goes, a collie or a new session to choose, and who has it told in the Inbox. Without the Inbox it is as before.
- Each pull request in the Inbox suggests what to ask of an agent by why it is there: fix the checks, make the changes, solve the conflicts or review it.

## [0.8.0]

- With the Inbox on (0.5.0), the open pull requests that need you show there: a review asked of you, changes requested, conflicts or failed checks. One opened by a collie's flock only once it is stuck for a day.
- GitHub is asked at most once every ten minutes for all of them together, only while a page of Pi is open, and never with the Inbox off.

## [0.7.0]

- A pull request opens in less than half the time: it is read with two requests to GitHub at once instead of nine in three rounds. One too big for that is read as before.
- One seen before, and the list of the ones open now, show at once and refresh behind, also after a reload of the page.
- Whether it can be merged is asked with it, no longer after it.

## [0.6.0]

- A draft can be marked ready for review from Overview, without going to GitHub.

## [0.5.0]

- The first line of a comment is picked in Pi's own list, no longer the browser's.

## [0.4.0]

- The panel is drawn with Pi's own buttons and colors, so it follows the theme. A button says what it does by its color: merging and approving are green, asking for changes and throwing away are red.
- Overview says in one box whether it can be merged and what it waits for, a line each with its sign; what this pull request does not have is not listed. Descriptions and comments are read with their format, and a comment's place opens its file.
- Files are a list, each opening its changes under it and staying in sight while they are read. Checks that failed come first.
- The review bar stays in sight only while there is something in it or a diff is read.
- Refresh and Open on GitHub are in the panel's bar.
- Beside the chat, the panel's ground is a shade off it.

## [0.3.0]

- A pull request opens from anywhere Pi names one: any link, and plain text with its address or `owner/repo#N` (messages, steps, a captain's logbook, an issue).
- In a captain it opens in a panel with room, beside the chat, instead of a strip inside it; Back and a reload keep the captain.
- Open one without a link: its address, `owner/repo#N`, the ones seen lately or the ones open now.
- Full screen, keeping what is being written.
- Every failure says what happened and tries again; a slow load says so and can be stopped. A repository that changed its name offers the new one.
- Loads faster: what does not depend on the commit is asked for at once, and one seen before shows while it refreshes.
- Spanish and English for every text.

## [0.2.0]

- Comment on lines or ranges of the diff as drafts that survive a reload, and send them all in one GitHub review.
- Outdated drafts are kept and can be moved; a retried send never duplicates a review.
- Hand a sent review to a session of your choice.
- Merge, or add to the merge queue, after a confirmation, pinned to the commit shown and never past a rule.
- Agents read PRs and send comment-only reviews with tools a place can switch off.

## [0.1.0]

- Open GitHub PR links from Pi Roam answers in a native session pane.
- Inspect the description, CI, changed files, diffs and discussion.
- Send a line-specific request to the session's agent, or explicitly publish a GitHub comment.

# Changelog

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

# Working sessions

Adds an expandable **Working** section immediately above **Archive** at the bottom of the Coding sidebar, with its disclosure arrow aligned with Archive’s. Both sections remain reachable by scrolling when the sidebar is full. The list uses Pi Roam’s live session attention status, respects the viewer’s workspace access, and lists the most recently active sessions first.

The Coding sidebar shows an Archive shortcut for every non-archived session you have permission to archive, including idle sessions, pinned sessions, and rows in Working or Sleep. It asks for confirmation before moving the session to Archive. Once confirmed, the request goes on even if the confirmation closes, as it does on a phone when the session is the one on screen; if it is refused, the confirmation opens again and says why.

Pi's **Archive** row reads as Working and Sleep do: its name, how many sessions are archived and the arrow, with no icon. The number counts the sessions its list shows you. Archived projects and other places are not counted, nor the sessions inside them: they come back with their place. The server counts them, so no list is loaded while the row is folded, and there is no number until it is known. If a Pi Roam update builds the row differently, it stays as Pi draws it.

Sessions of a collie (the Collies plugin), its own included, never show in Working: they show in their collie’s section.

While the live list is available, working sessions appear only there. When they stop working, their ordinary project or pinned rows come back. Project membership and pins do not change.

Placement and duplicate suppression use the default Coding rail’s DOM markers; alternate rails or a Pi Roam update that changes these markers may require adjusting the plugin.

![The Archive row on a computer, with RAM4 look and on a phone](docs/archivar.png)

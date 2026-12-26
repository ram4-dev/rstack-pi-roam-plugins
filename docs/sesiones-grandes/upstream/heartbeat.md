# Heartbeat after a stall of both sides

## Facts for the issue

Write the issue from these in your own words; do not paste them. The headings are the fields of the Bug Report form.

**What happened?**

- Pi Roam 1.10.0, a machine whose disk was too slow at times. Healthy session workers lost their link and restarted.
- The server's log, in this order: `the event loop was blocked for N s`, `link_closed` (`heartbeat`, `route`),
  `lost its link (closed by the server)`.
- The worker and the server stall together. The heartbeat leaves out the server's own pause, but adds the worker's
  silence from before it. So the worker can have only a few seconds left when the server runs again.
- Their design doc describes this rule, so it is a request to change a decision, not a slip.

**Steps to reproduce**

1. With one session worker up and idle: `kill -STOP <worker>`, wait 20 s.
2. `kill -STOP <server>`, wait 20 s, `kill -CONT <server>`.
3. The link closes a few seconds later. `kill -CONT <worker>` at 13 s is too late.

**Expected behavior**

- After its own stall, the server gives each worker enough time to answer before it closes the link.

**Version**

- Pi Roam 1.12.0 and 1.10.0, Node 26.15.1, Linux.

## Comment to post after it

[`heartbeat-comment.md`](heartbeat-comment.md): the cause, a reproduction with Chord alone and a possible change, already
labeled as written by an AI. It says a person reviewed it, so post it only once that is true. Its script is also in
[`stall.mjs`](stall.mjs).

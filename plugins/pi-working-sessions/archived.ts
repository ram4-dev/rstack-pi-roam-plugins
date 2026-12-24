// How many archived sessions a person can see (`ArchivedSessions`).
//
// Pi's archive list is paged and has no count. What it pages over is one server object per person and place, which holds
// the rows Pi already judged for that person and reads them again after each archive or restore. This counts that one:
// the same rows and the same access, and with the person's Archive open, or another of their tabs, no read of its own.
import {
  allow,
  ArchivedRow,
  CallerKey,
  constant,
  deny,
  type FacetHost,
  ordered,
  type PiRoamPrincipal,
  plugin,
  WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, callerOfPrincipal } from "@earendil-works/pi-roam/v1/server";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { ArchivedSessions } from "./contract.ts";

/**
 * Pi's own object (`things/list-objects.ts`), bound by name and version because no entry of its API exports it. On a Pi
 * without it the count stays unknown, and the row shows no number.
 */
const ArchivedRows = plugin("pi.things").local("archived-rows", {
  version: 1,
  params: { workspace: WorkspaceId, callerKey: CallerKey },
  members: {
    rows: ordered(ArchivedRow, { key: ["workspace"], order: ["archivedAt", "workspace"], direction: "desc" }),
  },
});

/** A page loaded again, or opened within this time, finds the count without reading the archive. */
const LINGER_MS = 5 * 60_000;

const ONLY_PEOPLE = constant(deny("only a person has an Archive"));
const PERSON = constant(allow({}));

export function serveArchivedSessions(host: FacetHost<PiRoamPrincipal>): void {
  host.serve(
    ArchivedSessions,
    ({ workspace }, principal, _admitted, self) => {
      const source = self.get(ArchivedRows, { workspace, callerKey: callerKey(principal) });
      const archived = self.list("rows", source.rows);
      const sessions = self.derive([archived.value], ([{ rows }]) =>
        rows.reduce((count, row) => (row.kind === SessionWorkspace.name ? count + 1 : count), 0),
      );
      // Followed for as long as this object lives, its linger included: a member read by nobody would let go of the rows.
      self.on(sessions, () => {});
      return { sessions };
    },
    {
      linger: LINGER_MS,
      // Any place may be asked about: the rows are only those this person can see, none where they can't.
      admit: (_params, principal) => (callerOfPrincipal(principal).kind === "person" ? PERSON : ONLY_PEOPLE),
    },
  );
}

import { Button, IconButton, SideNavigation } from "@earendil-works/elanor-react";
import { type Context, defineFacet, MyMarks, Translations, type SelectionRow, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
  ArchiveIcon,
  ConfirmSheet,
  ErrorLine,
  KeyboardArrowDownIcon,
  plugin as webPlugin,
  Popover,
  slotOf,
  useAction,
  useHeld,
  useHost,
  useMessages,
  usePageSlot,
  usePopup,
  useSelection,
  useWorkspace,
} from "@earendil-works/pi-roam/v1/web";
import {
  CodingRailRowControls,
  CodingRailSections,
  type RailModel,
  type RailRow,
  RailRowView,
} from "@earendil-works/pi-roam/v1/web/coding";
import { useRoute } from "@earendil-works/pi-roam/v1/web/kit";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { memo, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArchiveRow } from "./archive-row.tsx";
import { CaptainPlaces, Sleeping, SleepingSessions, SleepUntil, workingSessions, WorkingSessions } from "./contract.ts";
import { messages } from "./messages.ts";
import { useOthers } from "./others.ts";
import styles from "./working.module.css";

const section = workingSessions.id("sidebar");
const sleepScreen = workingSessions.id("sleep-sidebar");
const sleepControl = workingSessions.id("row-sleep");
const archiveControl = workingSessions.id("row-archive");
const Archives = webPlugin(workingSessions.name).pageSlot<readonly Archive[]>("archives", { initial: [] });

type Props = { readonly root: WorkspaceId; readonly model: RailModel };
type SessionRow = Extract<RailRow, { kind: "workspace" }>;
/**
 * A session being archived, from its button to the server's answer: `sent` once confirmed, `shown` while its
 * confirmation is on the page (the request goes on without it), `error` why the last try failed.
 */
type Archive = {
  readonly row: SessionRow;
  readonly sent: boolean;
  readonly shown: boolean;
  readonly error: string | undefined;
};
type Unit = "minutes" | "hours" | "days";
const UNIT_MS: Record<Unit, number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000 };
const MAX_SLEEP_MS = 3650 * UNIT_MS.days;
const NO_READ = [] as const;

export default defineFacet((_host, self) => {
  self.contribute(Translations, messages.translations);
  self.contribute(CodingRailSections, [{ slot: "body", part: section, order: 60, component: WorkingSectionSlot }]);
  self.contribute(CodingRailRowControls, [
    { part: sleepControl, order: 20, component: RowSleepControl },
    { part: archiveControl, order: 30, component: RowArchiveControl },
  ]);
});

function WorkingSectionSlot(props: Props) {
  const marker = useRef<HTMLSpanElement>(null);
  const [slot, setSlot] = useState<HTMLDivElement | null>(null);
  const [rail, setRail] = useState<Element | null>(null);

  useLayoutEffect(() => {
    const rail = marker.current?.closest("[data-coding-rail]");
    if (!rail) return;
    setRail(rail);
    // Working and Sleep sit at the bottom, after places and before Archive. Mount both into a separate host kept
    // beside Archive, so they keep that visual order and remain reachable by scrolling when the rail is full.
    const host = document.createElement("div");
    host.dataset.workingSessionsBottom = "";
    const sync = () => {
      if (host.parentElement && host.nextElementSibling?.matches("[data-coding-archive]")) return;
      const archive = rail.querySelector("[data-coding-places] [data-coding-archive]");
      if (archive) {
        archive.before(host);
        setSlot(host);
      } else {
        host.remove();
        setSlot(null);
      }
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(rail, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      host.remove();
    };
  }, []);

  const content = (
    <>
      <WorkingSection {...props} />
      <SleepSection {...props} />
    </>
  );
  return (
    <>
      <span data-working-sessions-anchor="" hidden ref={marker} />
      {slot ? createPortal(content, slot) : content}
      <ArchiveRow rail={rail} root={props.root} />
      <ArchiveConfirmations model={props.model} />
    </>
  );
}

function SectionHeading({
  id,
  title,
  count,
  open,
  onToggle,
  marker,
}: {
  readonly id: string;
  readonly title: string;
  readonly count: string | null;
  readonly open: boolean;
  readonly onToggle: () => void;
  readonly marker: string;
}) {
  return (
    <Button aria-controls={id} aria-expanded={open} className={styles.heading} hierarchy="tertiary" onClick={onToggle}>
      <span>{title}</span>
      <span className={styles.headingEnd} {...{ [marker]: "" }}>
        {count !== null && <span className={styles.count}>{count}</span>}
        <KeyboardArrowDownIcon aria-hidden="true" className={styles.chevron} />
      </span>
    </Button>
  );
}

function useOwnRows(selection: typeof WorkingSessions, root: WorkspaceId, screen: string) {
  const all = useSelection(selection, { workspace: root, screen });
  const { others, waits: finding } = useOthers(root);
  // The same list, in the same order: what the others have in Root's first pages is in theirs.
  const theirs = useSelection(selection, { workspace: others ?? root, screen });
  const waits = finding || (others !== undefined && theirs.kind === "loading");
  const out = others !== undefined && theirs.kind === "ready" ? theirs.rows : EMPTY_ROWS;
  const listed = all.kind === "ready" ? all.rows : EMPTY_ROWS;
  const rows = useMemo(() => {
    if (out.length === 0) return listed;
    const ids = new Set(out.map((row) => row.row));
    return listed.filter((row) => !ids.has(row.row));
  }, [listed, out]);
  const more = async (ctx: Context) => {
    if (theirs.kind === "ready" && others !== undefined && theirs.moreAfter) await theirs.more(ctx);
    if (all.kind === "ready") await all.more(ctx);
  };
  return { selection: all, rows, waits, more };
}

function WorkingSection({ root, model }: Props) {
  const { t } = useMessages(messages);
  const id = useId();
  const [open, setOpen] = useState(true);
  // Keep the live selection held while folded so the count stays current.
  const { selection, rows: allRows, waits, more } = useOwnRows(WorkingSessions, root, section);
  const captains = useSelection(CaptainPlaces, { workspace: root, screen: section });
  const action = useAction();
  const captainRows = captains.kind === "ready" ? captains.rows : EMPTY_ROWS;
  const rows = useMemo(() => {
    const places = new Set(captainRows.map((row) => row.row));
    return allRows.filter((row) => !places.has(row.parent));
  }, [allRows, captainRows]);
  // Wait for the captains too, so their sessions never flash here.
  if (selection.kind === "unavailable" || selection.kind === "loading" || captains.kind === "loading" || waits) return null;
  const count = selection.kind === "ready" ? `${rows.length}${selection.moreAfter ? "+" : ""}` : null;
  return (
    <div className={styles.group} data-working-sessions={selection.kind}>
      <SectionHeading
        id={id}
        title={t("title")}
        count={count}
        open={open}
        onToggle={() => setOpen(!open)}
        marker="data-working-sessions-heading"
      />
      <div hidden={!open} id={id}>
        {open && (selection.kind === "failed" ? (
          <ErrorLine text={selection.error} />
        ) : rows.length === 0 && !selection.moreAfter ? (
          <p className={styles.empty}>{t("empty")}</p>
        ) : (
          <SideNavigation.Root aria-label={t("title")}>
            <SideNavigation.Group>
              <SideNavigation.List>
                {rows.map((row) => <SelectionItem key={row.row} model={model} row={row} />)}
                {selection.moreAfter && (
                  <SideNavigation.Item>
                    <Button hierarchy="tertiary" pending={action.pending} onClick={() => action.run(more)}>
                      {t("more")}
                    </Button>
                    <ErrorLine text={action.error} />
                  </SideNavigation.Item>
                )}
              </SideNavigation.List>
            </SideNavigation.Group>
          </SideNavigation.Root>
        ))}
      </div>
    </div>
  );
}

function SectionItem({
  model,
  row,
  sleeping = false,
}: {
  readonly model: RailModel;
  readonly row: SelectionRow<WorkspaceId>;
  readonly sleeping?: boolean;
}) {
  const railRow = useMemo<RailRow>(() => ({
    kind: "workspace",
    workspace: row.row,
    workspaceKind: row.kind,
    name: row.name,
    path: [row.parent, row.row],
    presence: { kind: "present", touchedAt: row.touchedAt, attention: row.attention, summary: row.summary, marks: row.marks },
    access: undefined,
  }), [row]);
  return (
    <SideNavigation.Item {...(sleeping ? { "data-sleeping-item": row.row } : {})}>
      <RailRowView model={model} row={railRow} />
    </SideNavigation.Item>
  );
}

const SelectionItem = memo(SectionItem);

function sleepUntilOf(row: SelectionRow<WorkspaceId>): number {
  const value = row.marks[SleepUntil.name];
  return typeof value === "number" ? value : 0;
}

function SleepSection({ root, model }: Props) {
  const { t } = useMessages(messages);
  const id = useId();
  // Folded unless the person opens it; never stored, so a reload folds it too.
  const [open, setOpen] = useState(false);
  const { selection, rows, waits } = useOwnRows(SleepingSessions, root, sleepScreen);
  const [now, setNow] = useState(() => Date.now());
  const group = useRef<HTMLDivElement>(null);
  const active = useMemo(() => rows.filter((row) => sleepUntilOf(row) > now), [rows, now]);
  const activeKey = active.map((row) => row.row).join(",");

  // Going to anything but a sleeping chat folds the section. Only a move does: opening it over an ordinary chat, or a
  // chat waking while it shows, leaves the fold alone.
  const route = useRoute();
  const focused = route.kind === "target" || route.kind === "at" ? route.target.workspace : undefined;
  const [seen, setSeen] = useState(focused);
  if (seen !== focused) {
    setSeen(focused);
    if (!active.some((row) => row.row === focused)) setOpen(false);
  }
  const nextUntil = active.reduce<number | undefined>((next, row) => {
    const until = sleepUntilOf(row);
    return next === undefined || until < next ? until : next;
  }, undefined);

  useEffect(() => {
    const update = () => setNow(Date.now());
    document.addEventListener("visibilitychange", update);
    window.addEventListener("focus", update);
    return () => {
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("focus", update);
    };
  }, []);

  useEffect(() => {
    if (nextUntil === undefined) return;
    const delay = Math.min(Math.max(0, nextUntil - Date.now()) + 50, 2_000_000_000);
    const timer = window.setTimeout(() => setNow(Date.now()), delay);
    return () => window.clearTimeout(timer);
  }, [nextUntil, now]);

  const marks = useHeld(MyMarks, {}, NO_READ);
  const plain = marks.kind === "ready" ? marks.held.plain : undefined;
  const action = useAction(marks.kind === "ready" ? marks.held : undefined);
  const clearing = useRef(new Set<WorkspaceId>());

  // Once the chosen time is over, clear the marks so the chat returns to its ordinary place in the rail.
  useEffect(() => {
    if (plain === undefined || rows.length === 0) return;
    const due = rows.filter((row) => sleepUntilOf(row) <= now && !clearing.current.has(row.row));
    if (due.length === 0) return;
    for (const row of due) clearing.current.add(row.row);
    void action.overlap(async (ctx) => {
      for (const row of due) {
        await plain.set(markChange(row.row, Sleeping.name, false), ctx);
        await plain.set(markChange(row.row, SleepUntil.name, 0), ctx);
      }
    }).finally(() => {
      for (const row of due) clearing.current.delete(row.row);
    });
  }, [action, now, plain, rows]);

  // Hide the ordinary copies of sleeping chats (places, pinned, working) through a data attribute, because the page's
  // CSP doesn't allow a dynamic style element. The cleanup gives them back when their time ends.
  useEffect(() => {
    const rail = group.current?.closest("[data-coding-rail]");
    if (!rail || activeKey === "") return;
    const selector = activeKey
      .split(",")
      .map((id) => `li:not([data-sleeping-item]):has(> div [data-coding-row="${id}"])`)
      .join(",");
    const hide = () => {
      for (const item of rail.querySelectorAll(selector)) item.setAttribute("data-sleeping-hidden", "");
    };
    hide();
    const observer = new MutationObserver(hide);
    observer.observe(rail, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      for (const item of rail.querySelectorAll("[data-sleeping-hidden]")) item.removeAttribute("data-sleeping-hidden");
    };
  }, [activeKey]);

  if (selection.kind === "unavailable" || selection.kind === "loading" || waits) return null;
  // Folded, the section still shows the chat the person is in, highlighted as anywhere in the rail.
  const shown = open ? active : active.filter((row) => row.row === focused);
  const count = selection.kind === "ready" ? `${active.length}${selection.moreAfter ? "+" : ""}` : null;
  return (
    <div className={styles.sleepGroup} data-sleeping-sessions={selection.kind} ref={group}>
      <SectionHeading
        id={id}
        title={t("sleepTitle")}
        count={count}
        open={open}
        onToggle={() => setOpen(!open)}
        marker="data-sleeping-sessions-heading"
      />
      <div hidden={!open && shown.length === 0} id={id}>
        {(open || shown.length > 0) && (selection.kind === "failed" ? (
          <ErrorLine text={selection.error} />
        ) : active.length === 0 ? (
          <p className={styles.empty}>{t("sleepEmpty")}</p>
        ) : (
          <SideNavigation.Root aria-label={t("sleepTitle")}>
            <SideNavigation.Group>
              <SideNavigation.List>
                {shown.map((row) => <SelectionItem key={row.row} model={model} row={row} sleeping />)}
              </SideNavigation.List>
            </SideNavigation.Group>
          </SideNavigation.Root>
        ))}
      </div>
    </div>
  );
}

const EMPTY_ROWS: readonly SelectionRow<WorkspaceId>[] = [];

function markChange(session: WorkspaceId, mark: string, value: boolean | number) {
  return { workspace: session, row: session, mark, value };
}

/** The live-row slot covers ordinary, pinned, Working and Sleep sessions without duplicating buttons. */
function RowArchiveControl({ row }: { readonly row: RailRow }) {
  if (row.kind !== "workspace" || row.workspaceKind !== SessionWorkspace.name || row.presence.kind !== "present") return null;
  return <ArchiveButton row={row} />;
}

function ArchiveButton({ row }: { readonly row: SessionRow }) {
  const { t } = useMessages(messages);
  const host = useHost();
  const parent = useWorkspace(row.path.at(-2), NO_READ);
  if (parent.kind !== "ready" || parent.held.can.move === undefined) return null;
  const label = t("archiveNamed", row.name);
  return (
    <IconButton
      aria-label={label}
      title={label}
      data-coding-row-control=""
      data-session-archive-button=""
      hierarchy="tertiary"
      onClick={() =>
        // One already on its way isn't asked about again.
        slotOf(host, Archives).set((all) =>
          all.some((each) => each.row.workspace === row.workspace)
            ? all
            : [...all, { row, sent: false, shown: true, error: undefined }],
        )
      }
    >
      <ArchiveIcon aria-hidden="true" />
    </IconButton>
  );
}

/** The rail owns the confirmations so a session can move between sections while its own is open. */
function ArchiveConfirmations({ model }: { readonly model: RailModel }) {
  const [archives] = usePageSlot(Archives);
  return archives.map((archive) => <ConfirmArchive archive={archive} key={archive.row.workspace} model={model} />);
}

/**
 * Asks, then archives. Pi's Archive leaves the session first when it's the one on screen, and on a phone that closes the
 * drawer with every sheet over it, this one too. `ConfirmSheet` takes that for Back and aborts its context, so the
 * request runs on the page's own, and a refusal that finds the sheet gone opens it again to say so.
 */
function ConfirmArchive({ model, archive: { row, shown, error } }: {
  readonly model: RailModel;
  readonly archive: Archive;
}) {
  const { t } = useMessages(messages);
  const slot = slotOf(useHost(), Archives);
  const request = useAction();
  const { menus } = model;
  const levels = menus.levelsOf(row);
  const own = menus.source.useFacts(levels.own);
  const parent = menus.source.useFacts(levels.parent);
  const menu = menus.menu(row, { own, parent, sessions: { kind: "loading" } });
  // A slow network answers what the menu reads after the sheet shows: a confirmation given before then waits for it.
  const latest = useRef(menu);
  const [known] = useState(() => Promise.withResolvers<void>());
  useLayoutEffect(() => {
    latest.current = menu;
    if (menu.kind !== "loading") known.resolve();
  });
  const mine = () => slot.read().find((each) => each.row.workspace === row.workspace);
  const change = (next: Partial<Archive>) =>
    slot.set((all) => all.map((each) => (each.row.workspace === row.workspace ? { ...each, ...next } : each)));
  const forget = () => slot.set((all) => all.filter((each) => each.row.workspace !== row.workspace));

  const confirm = async () => {
    change({ error: undefined });
    await known.promise;
    // Back while it waited: nothing was sent.
    if (mine() === undefined) return;
    const now = latest.current;
    const archive = now.kind === "ready" ? now.end.find((item) => item.id === "pi.coding.archive") : undefined;
    if (archive?.kind !== "run") throw new Error(t("archiveUnavailable"));
    change({ sent: true });
    const result = await request.run(archive.run);
    if (result.kind !== "failed") return forget();
    const reopens = mine()?.shown === false;
    change({ sent: false, shown: true, error: reopens ? result.error : undefined });
    // Still open: the sheet says it.
    if (!reopens) throw new Error(result.error);
  };

  if (!shown) return null;
  return (
    <ConfirmSheet
      act={t("archive")}
      danger={false}
      title={t("archiveTitle", row.name)}
      text={t("archiveText")}
      onClose={() => (mine()?.sent ? change({ shown: false }) : forget())}
      onConfirm={confirm}
    >
      <ErrorLine text={error} />
    </ConfirmSheet>
  );
}

/** The clock button every present chat row gets: open it, choose a time, and the chat moves to Sleep until then. */
function RowSleepControl({ row }: { readonly row: RailRow }) {
  if (row.kind !== "workspace" || row.workspaceKind !== SessionWorkspace.name || row.presence.kind !== "present") return null;
  return <SleepButton name={row.name} session={row.workspace} />;
}

function SleepButton({ name, session }: { readonly name: string; readonly session: WorkspaceId }) {
  const { t } = useMessages(messages);
  const popup = usePopup();
  const [amount, setAmount] = useState("1");
  const [unit, setUnit] = useState<Unit>("hours");
  const [invalid, setInvalid] = useState<string | undefined>(undefined);
  const marks = useHeld(MyMarks, {}, NO_READ);
  const action = useAction(marks.kind === "ready" ? marks.held : undefined);
  const units: readonly Unit[] = ["minutes", "hours", "days"];
  const labelOf: Record<Unit, string> = { minutes: t("sleepMinutes"), hours: t("sleepHours"), days: t("sleepDays") };

  const submit = async () => {
    const trimmed = amount.trim();
    const value = Number(trimmed);
    if (!/^\d+$/.test(trimmed) || !Number.isSafeInteger(value) || value <= 0) {
      setInvalid(t("sleepInvalid"));
      return;
    }
    const duration = value * UNIT_MS[unit];
    if (duration > MAX_SLEEP_MS) {
      setInvalid(t("sleepTooLong"));
      return;
    }
    if (marks.kind !== "ready") return;
    setInvalid(undefined);
    const held = marks.held;
    const result = await action.run(async (ctx) => {
      // Write the time first: the selection starts listing the chat only once both marks are in place.
      await held.plain.set(markChange(session, SleepUntil.name, Date.now() + duration), ctx);
      await held.plain.set(markChange(session, Sleeping.name, true), ctx);
    });
    if (result.kind === "done") popup.onOpenChange(false);
  };

  return (
    <Popover.Root popup={popup}>
      <Popover.Trigger
        render={
          <IconButton
            aria-label={t("sleepFor", name)}
            className={styles.sleepButton}
            data-coding-row-control=""
            data-sleep-button=""
            density="compact"
            hierarchy="tertiary"
          />
        }
      >
        <svg aria-hidden="true" fill="currentColor" focusable="false" height="20" viewBox="0 -960 960 960" width="20">
          <path d="m614-310 51-51-149-149v-210h-72v240l170 170ZM480-96q-79.38 0-149.19-30T208.5-208.5Q156-261 126-330.96t-30-149.5Q96-560 126-630q30-70 82.5-122t122.46-82q69.96-30 149.5-30t149.55 30.24q70 30.24 121.79 82.08 51.78 51.84 81.99 121.92Q864-559.68 864-480q0 79.38-30 149.19T752-208.5Q700-156 629.87-126T480-96Zm0-384Zm.48 312q129.47 0 220.5-91.5Q792-351 792-480.48q0-129.47-91.02-220.5Q609.95-792 480.48-792 351-792 259.5-700.98 168-609.95 168-480.48 168-351 259.5-259.5T480.48-168Z" />
        </svg>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner align="start" side="right" sideOffset={6}>
          <Popover.Popup className={styles.popover} data-sleep-popover="">
            <Popover.Title className={styles.popoverTitle}>{t("sleepTitle")}</Popover.Title>
            <label className={styles.fieldLabel} htmlFor={`${session}-sleep-duration`}>{t("sleepDuration")}</label>
            <div className={styles.durationRow}>
              <input
                aria-invalid={invalid !== undefined}
                aria-label={t("sleepDuration")}
                className={styles.input}
                data-sleep-duration=""
                id={`${session}-sleep-duration`}
                inputMode="numeric"
                onChange={(event) => setAmount(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submit();
                  }
                }}
                pattern="[0-9]*"
                type="text"
                value={amount}
              />
            </div>
            <div aria-label={t("sleepDuration")} className={styles.units} role="group">
              {units.map((value) => (
                <button
                  aria-pressed={unit === value}
                  className={styles.unit}
                  data-sleep-unit={value}
                  key={value}
                  onClick={() => setUnit(value)}
                  type="button"
                >
                  {labelOf[value]}
                </button>
              ))}
            </div>
            <ErrorLine text={invalid ?? action.error} />
            <div className={styles.buttons}>
              <Popover.Close render={<Button density="compact" hierarchy="secondary" />}>{t("sleepCancel")}</Popover.Close>
              <Button
                data-sleep-submit=""
                density="compact"
                disabled={marks.kind !== "ready"}
                onClick={() => void submit()}
                pending={action.pending}
              >
                {t("sleepSubmit")}
              </Button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

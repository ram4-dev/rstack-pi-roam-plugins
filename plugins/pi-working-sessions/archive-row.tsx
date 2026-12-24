// Pi's Archive row as Working and Sleep look: its name, a number and the arrow, with no icon. The row stays Pi's (its
// button, its fold, its list): this adds the number before its arrow, and the stylesheet does the rest while the number's
// place is there. A row that isn't built as expected, or that already says a number, is left as Pi draws it.
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArchivedSessions } from "./contract.ts";
import { messages } from "./messages.ts";
import { useOthers } from "./others.ts";
import styles from "./working.module.css";

const SESSIONS = ["sessions"] as const;

type Row = { readonly fold: Element; readonly name: Element; readonly end: Element; readonly arrow: Element };

/** Pi's row when it is an icon, its name and an end holding only the arrow (`place`, ours, aside). */
function rowOf(rail: Element, place: Element): Row | undefined {
  const fold = rail.querySelector("[data-coding-places] [data-coding-archive-fold]");
  if (fold === null || fold.children.length !== 3) return undefined;
  const [icon, name, end] = fold.children as unknown as [Element, Element, Element];
  if (!name.matches("[data-coding-archive-name]") || icon.textContent !== "" || icon.querySelector("svg") === null)
    return undefined;
  const [arrow, ...more] = [...end.children].filter((each) => each !== place);
  if (arrow === undefined || more.length > 0 || arrow.textContent !== "") return undefined;
  return { fold, name, end, arrow };
}

export function ArchiveRow({ rail, root }: { readonly rail: Element | null; readonly root: WorkspaceId }) {
  const { t } = useMessages(messages);
  const count = useArchivedCount(root);
  const [place, setPlace] = useState<HTMLElement | null>(null);
  const [row, setRow] = useState<Row | undefined>(undefined);

  useLayoutEffect(() => {
    if (rail === null) return;
    const place = document.createElement("span");
    place.dataset.archivedSessions = "";
    setPlace(place);
    const sync = () => {
      const found = rowOf(rail, place);
      if (found === undefined) place.remove();
      else if (place.nextElementSibling !== found.arrow) found.end.insertBefore(place, found.arrow);
      setRow((before) => (before?.fold === found?.fold && before?.name === found?.name ? before : found));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(rail, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      place.remove();
    };
  }, [rail]);

  // "Archive, 34 sessions": the name Pi gives the row, in its words, and what the number counts.
  useLayoutEffect(() => {
    if (row === undefined || count === undefined) return;
    const { fold, name } = row;
    const label = () => fold.setAttribute("aria-label", t("archivedCount", name.textContent ?? "", count));
    label();
    const renamed = new MutationObserver(label);
    renamed.observe(name, { characterData: true, childList: true, subtree: true });
    return () => {
      renamed.disconnect();
      fold.removeAttribute("aria-label");
    };
  }, [row, count, t]);

  if (place === null || row === undefined || count === undefined) return null;
  return createPortal(<span className={styles.count}>{count}</span>, place);
}

/** How many sessions the Archive of `root` lists; `undefined` while it isn't known. */
function useArchivedCount(root: WorkspaceId): number | undefined {
  const { others, waits } = useOthers(root);
  const all = useHeld(ArchivedSessions, { workspace: root }, SESSIONS);
  // The Workspaces plugin leaves out of Root's Archive what is in the others.
  const theirs = useHeld(ArchivedSessions, { workspace: others ?? root }, SESSIONS);
  const listed = all.kind === "ready" ? all.held.data.sessions : undefined;
  const elsewhere = theirs.kind === "ready" ? theirs.held.data.sessions : undefined;
  if (waits || listed === undefined || elsewhere === undefined) return undefined;
  return others === undefined ? listed : Math.max(0, listed - elsewhere);
}

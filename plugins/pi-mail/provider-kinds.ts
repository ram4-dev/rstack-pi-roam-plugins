export const KINDS = ["gmail", "icloud"] as const;
export type Kind = (typeof KINDS)[number];
/** The address iCloud signs in with is Apple's own, never one of the person's domain. */
export const APPLE = /@(icloud|me|mac)\.com$/i;

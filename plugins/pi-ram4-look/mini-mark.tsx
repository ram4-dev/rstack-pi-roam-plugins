import type { WorkingMarkProps } from "@earendil-works/pi-roam/v1/web/transcript";

/** The sign of an agent: the mini collie, walking while it works and asleep at rest, one size for both. */
export function MiniMark({ working, className }: WorkingMarkProps) {
	return <span aria-hidden className={className} data-ram4-mini="" data-working={working ? "" : undefined} />;
}

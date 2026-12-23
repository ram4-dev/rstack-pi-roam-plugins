import { Tooltip } from "@earendil-works/elanor-react";
import type { ReactElement, ReactNode } from "react";

/** `children`, a button, with `tip` beside it. */
export function Tip({
	tip,
	side,
	children,
}: {
	readonly tip: ReactNode;
	readonly side: "top" | "inline-end";
	readonly children: ReactElement;
}) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={children} />
			<Tooltip.Portal>
				<Tooltip.Positioner side={side}>
					<Tooltip.Popup>{tip}</Tooltip.Popup>
				</Tooltip.Positioner>
			</Tooltip.Portal>
		</Tooltip.Root>
	);
}

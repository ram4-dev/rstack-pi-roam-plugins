// One of a list, in Pi's own dropdown: an icon, groups, and the tick on the one chosen. Closed it has no arrow: its
// ground says it can be pressed.

import { Dropdown } from "@earendil-works/elanor-react";
import { type ComponentType, Fragment } from "react";
import styles from "./mail.module.css";

export type Option = { readonly value: string; readonly name: string };
/** `label`: over its options, for a group that needs a name. */
export type OptionGroup = {
	readonly id: string;
	readonly label?: string;
	readonly Icon?: ComponentType;
	readonly options: readonly (Option & { readonly Icon?: ComponentType })[];
};

export function Choice({
	label,
	groups,
	value,
	onChange,
	...marks
}: {
	readonly label: string;
	readonly groups: readonly OptionGroup[];
	readonly value: string;
	readonly onChange: (value: string) => void;
	readonly [mark: `data-${string}`]: string;
}) {
	const all = groups.flatMap(({ Icon, options }) => options.map((each) => ({ Icon, ...each })));
	const chosen = all.find((each) => each.value === value);
	const items = Object.fromEntries(all.map((each) => [each.value, each.name]));
	return (
		<Dropdown.Root items={items} onValueChange={(next) => next !== null && onChange(next)} value={value}>
			<Dropdown.Trigger aria-label={label} className={styles.select!} {...marks}>
				<span className={styles.chosen}>
					{chosen?.Icon === undefined ? null : <chosen.Icon />}
					<Dropdown.Value className={styles.chosenName!} />
				</span>
			</Dropdown.Trigger>
			<Dropdown.Portal>
				<Dropdown.Positioner>
					<Dropdown.Popup>
						<Dropdown.List>
							{groups.map(({ id, label: head, Icon: common, options }) => {
								const rows = options.map(({ value: each, name, Icon = common }) => (
									<Dropdown.Item data-mail-option={name} key={each} value={each}>
										{Icon === undefined ? null : <Icon />}
										<Dropdown.ItemText>{name}</Dropdown.ItemText>
										<Dropdown.ItemIndicator />
									</Dropdown.Item>
								));
								return head === undefined ? (
									<Fragment key={id}>{rows}</Fragment>
								) : (
									<Dropdown.Group key={id}>
										<Dropdown.GroupLabel>{head}</Dropdown.GroupLabel>
										{rows}
									</Dropdown.Group>
								);
							})}
						</Dropdown.List>
					</Dropdown.Popup>
				</Dropdown.Positioner>
			</Dropdown.Portal>
		</Dropdown.Root>
	);
}

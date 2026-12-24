// Every component the look dresses, together on a page: `components.ts` makes a plugin of it.
import {
	Button,
	Checkbox,
	Chip,
	Dropdown,
	Field,
	IconButton,
	Input,
	Menu,
	Modal,
	Radio,
	Search,
	SegmentedControl,
	Skeleton,
	Switch,
	TextArea,
	Tooltip,
} from "@earendil-works/elanor-react";
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { ArchiveIcon, pageHold } from "@earendil-works/pi-roam/v1/web";
import { type ReactNode, useState } from "react";
import { createPortal } from "react-dom";

export default defineFacet((_host, self) => {
	pageHold(self, Page);
});

const PLACES = { inbox: "Bandeja", starred: "Destacados", bin: "Papelera" };

function Page() {
	return location.search.includes("components") ? createPortal(<Components />, document.body) : null;
}

const Line = ({ children }: { readonly children: ReactNode }) => (
	<div style={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: 12 }}>{children}</div>
);

function Components() {
	const [place, setPlace] = useState("inbox");
	const [part, setPart] = useState("all");
	const [on, setOn] = useState(true);
	const [open, setOpen] = useState(false);
	return (
		<main
			data-components=""
			style={{
				background: "var(--semantic-color-background-canvas)",
				boxSizing: "border-box",
				display: "grid",
				gap: 20,
				inset: 0,
				overflow: "auto",
				padding: 20,
				placeContent: "start stretch",
				position: "fixed",
			}}
		>
			<Line>
				<Button data-try="primary">Guardar</Button>
				<Button data-try="secondary" hierarchy="secondary">
					Editar
				</Button>
				<Button hierarchy="tertiary">Cancelar</Button>
				<Button data-try="remove" hierarchy="secondary" semantic="negative">
					Quitar
				</Button>
				<Button semantic="negative">Quitar cuenta</Button>
				<Button data-try="pending" pending>
					Conectar
				</Button>
				<Button disabled hierarchy="secondary">
					Sin permiso
				</Button>
				<Button density="compact" hierarchy="secondary">
					Chico
				</Button>
			</Line>
			<Line>
				<div style={{ inlineSize: 220 }}>
					<Dropdown.Root items={PLACES} onValueChange={(next) => next !== null && setPlace(next)} value={place}>
						<Dropdown.Trigger data-try="list">
							<Dropdown.Value />
							<Dropdown.Icon />
						</Dropdown.Trigger>
						<Dropdown.Portal>
							<Dropdown.Positioner>
								<Dropdown.Popup data-try="list-popup">
									<Dropdown.List>
										<Dropdown.Group>
											<Dropdown.GroupLabel>Todas</Dropdown.GroupLabel>
											{Object.entries(PLACES).map(([id, name]) => (
												<Dropdown.Item key={id} value={id}>
													<Dropdown.ItemText>{name}</Dropdown.ItemText>
													<Dropdown.ItemIndicator />
												</Dropdown.Item>
											))}
										</Dropdown.Group>
									</Dropdown.List>
								</Dropdown.Popup>
							</Dropdown.Positioner>
						</Dropdown.Portal>
					</Dropdown.Root>
				</div>
				<Menu.Root>
					<Menu.Trigger render={<Button data-try="menu" hierarchy="secondary" />}>Más</Menu.Trigger>
					<Menu.Portal>
						<Menu.Positioner>
							<Menu.Popup>
								<Menu.Item icon={<ArchiveIcon />}>Archivar</Menu.Item>
								<Menu.Item>Destacar</Menu.Item>
							</Menu.Popup>
						</Menu.Positioner>
					</Menu.Portal>
				</Menu.Root>
				<SegmentedControl.Root
					aria-label="Cuenta"
					data-try="segments"
					onValueChange={([next]) => next !== undefined && setPart(next)}
					value={[part]}
				>
					<SegmentedControl.Item value="all">Todas</SegmentedControl.Item>
					<SegmentedControl.Item value="one">iCloud</SegmentedControl.Item>
					<SegmentedControl.Item data-try="segment-last" value="two">
						Personal
					</SegmentedControl.Item>
				</SegmentedControl.Root>
				<Tooltip.Root>
					<Tooltip.Trigger render={<IconButton aria-label="Archivar" data-try="hint" />}>
						<ArchiveIcon />
					</Tooltip.Trigger>
					<Tooltip.Portal>
						<Tooltip.Positioner>
							<Tooltip.Popup>Archivar</Tooltip.Popup>
						</Tooltip.Positioner>
					</Tooltip.Portal>
				</Tooltip.Root>
			</Line>
			<Line>
				<Switch.Root aria-label="Encendida" checked={on} data-try="switch" onCheckedChange={setOn}>
					<Switch.Thumb />
				</Switch.Root>
				<Switch.Root aria-label="Apagada">
					<Switch.Thumb />
				</Switch.Root>
				<Checkbox.Root aria-label="Familia" data-try="box" defaultChecked>
					<Checkbox.Indicator />
				</Checkbox.Root>
				<Checkbox.Root aria-label="Código">
					<Checkbox.Indicator />
				</Checkbox.Root>
				<Radio.Group aria-label="Si se pisan" defaultValue="wait" style={{ display: "flex", gap: 8 }}>
					<Radio.Root aria-label="Esperar" value="wait">
						<Radio.Indicator />
					</Radio.Root>
					<Radio.Root aria-label="Saltear" value="skip">
						<Radio.Indicator />
					</Radio.Root>
				</Radio.Group>
				<Chip.Root semantic="positive" variant="soft">
					<Chip.Label>Terminó</Chip.Label>
				</Chip.Root>
				<Chip.Root semantic="warning" variant="soft">
					<Chip.Label>Te espera</Chip.Label>
				</Chip.Root>
				<Chip.Root data-try="failed" semantic="negative" variant="soft">
					<Chip.Label>Falló</Chip.Label>
				</Chip.Root>
				<Chip.Root variant="soft">
					<Chip.Label>Pausada</Chip.Label>
				</Chip.Root>
			</Line>
			<div style={{ display: "grid", gap: 14, maxInlineSize: 380 }}>
				<Field.Root>
					<Field.Label>Nombre</Field.Label>
					<Input data-try="field" defaultValue="Personal" />
					<Field.Description>Para distinguirla en la lista.</Field.Description>
				</Field.Root>
				<Field.Root invalid>
					<Field.Label>Tu dirección</Field.Label>
					<Input defaultValue="nadie@icloud" />
					<Field.Error match>Falta el final.</Field.Error>
				</Field.Root>
				<Search aria-label="Buscar" placeholder="Buscar" />
				<TextArea aria-label="Nota" placeholder="Una nota" rows={2} />
				<Skeleton>Una línea que todavía no llegó</Skeleton>
			</div>
			<Line>
				<Button data-try="window" hierarchy="secondary" onClick={() => setOpen(true)}>
					Abrir la ventana
				</Button>
			</Line>
			<Modal.Root onOpenChange={setOpen} open={open}>
				<Modal.Portal>
					<Modal.Backdrop />
					<Modal.Viewport>
						<Modal.Popup data-try="window-open">
							<Modal.Title>¿Quitar la cuenta Personal?</Modal.Title>
							<Modal.Description>Se borran de este Pi su contraseña y su copia.</Modal.Description>
							<Modal.Actions>
								<Button hierarchy="secondary" onClick={() => setOpen(false)}>
									Cancelar
								</Button>
								<Button onClick={() => setOpen(false)} semantic="negative">
									Quitar cuenta
								</Button>
							</Modal.Actions>
						</Modal.Popup>
					</Modal.Viewport>
				</Modal.Portal>
			</Modal.Root>
		</main>
	);
}

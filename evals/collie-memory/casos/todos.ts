// The sets of cases there are, by the name `--casos` takes.

import type { World } from "../types.ts";
import { ajuste } from "./ajuste.ts";
import { editorial } from "./nuevos/editorial.ts";
import { hosteria } from "./nuevos/hosteria.ts";
import { lacteos } from "./nuevos/lacteos.ts";
import { museo } from "./nuevos/museo.ts";
import { remises } from "./nuevos/remises.ts";
import { vivero } from "./nuevos/vivero.ts";
import { prueba } from "./prueba.ts";

export const SETS: Readonly<Record<string, readonly World[]>> = {
	ajuste: [ajuste],
	prueba: [prueba],
	nuevos: [lacteos, museo, remises, editorial, hosteria, vivero],
};
export const WORLDS = Object.values(SETS).flat();

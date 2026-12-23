// The picker's texts.
import type { HarnessStatus } from "../harnesses.ts";
import { antigravityPlugin } from "../plugin.ts";

type Why = Exclude<HarnessStatus, "ready">;

export const messages = antigravityPlugin.messages({
	en: {
		model: "Model",
		modelSkeleton: "Model name",
		chooseModel: "Choose a model",
		noModel: "No model chosen",
		noModelRow: "No model",
		search: "Search models",
		noneFound: "No models found.",
		notAvailable: "Not available here",
		noProviders: "No models here: a model provider in this workspace or above gives them",
		noModelsHere: "No models here: a model provider in this place or above gives them.",
		addProvider: "Add a model provider",
		thinkingLevel: "Thinking level",
		thinking: "Thinking",
		pickedModel: (name: string, provider: string) => `Model: ${name} (${provider})`,
		pickedLevel: (level: string) => `Thinking level: ${level}`,
		modelsTitle: "Models",
		harness: "Harness",
		provider: "Provider",
		allProviders: "All providers",
		statusShort: (status: Why) =>
			({ notInstalled: "not installed", signedOut: "sign-in missing", offline: "offline", failed: "not usable" })[status],
		unusable: (status: Why, harness: string, machine: string, signIn: string, detail: string) =>
			({
				notInstalled: `${harness} is not installed on ${machine}.`,
				signedOut: `${harness} is not signed in on ${machine}. Run there: ${signIn}`,
				offline: `${machine} is offline.`,
				failed: `${harness} can't be used on ${machine}: ${detail}`,
			})[status],
		checking: (harness: string, machine: string) => `Checking ${harness} on ${machine}…`,
		noneListed: (harness: string) => `No machine has told its ${harness} models yet.`,
		ready: (version: string) => (version === "" ? "Ready" : `Ready · ${version}`),
		checkingShort: "Checking…",
		claudeKind: "Claude Code",
		codexKind: "Codex",
		openCodeKind: "OpenCode",
		antigravityKind: "Antigravity",
		settingsHint: (harness: string, signIn: string) =>
			`Turns run in ${harness} on the machine each session works on, with the sign-in it has there. To sign in, run on that machine: ${signIn}`,
	},
	es: {
		model: "Modelo",
		modelSkeleton: "Nombre del modelo",
		chooseModel: "Elegir un modelo",
		noModel: "Ningún modelo elegido",
		noModelRow: "Ningún modelo",
		search: "Buscar modelos",
		noneFound: "No se encontraron modelos.",
		notAvailable: "No disponible aquí",
		noProviders: "No hay modelos aquí: los da un proveedor en este espacio o más arriba",
		noModelsHere: "No hay modelos aquí: los da un proveedor en este lugar o más arriba.",
		addProvider: "Agregar un proveedor de modelos",
		thinkingLevel: "Nivel de razonamiento",
		thinking: "Razonamiento",
		pickedModel: (name: string, provider: string) => `Modelo: ${name} (${provider})`,
		pickedLevel: (level: string) => `Nivel de razonamiento: ${level}`,
		modelsTitle: "Modelos",
		harness: "Harness",
		provider: "Proveedor",
		allProviders: "Todos los proveedores",
		statusShort: (status: Why) =>
			({ notInstalled: "no instalado", signedOut: "falta iniciar sesión", offline: "sin conexión", failed: "no se puede usar" })[
				status
			],
		unusable: (status: Why, harness: string, machine: string, signIn: string, detail: string) =>
			({
				notInstalled: `${harness}: no instalado en ${machine}.`,
				signedOut: `${harness}: falta iniciar sesión en ${machine}. Ejecuta allí: ${signIn}`,
				offline: `${machine} está sin conexión.`,
				failed: `${harness} no se puede usar en ${machine}: ${detail}`,
			})[status],
		checking: (harness: string, machine: string) => `Comprobando ${harness} en ${machine}…`,
		noneListed: (harness: string) => `Ninguna máquina ha dicho aún sus modelos de ${harness}.`,
		ready: (version: string) => (version === "" ? "Listo" : `Listo · ${version}`),
		checkingShort: "Comprobando…",
		claudeKind: "Claude Code",
		codexKind: "Codex",
		openCodeKind: "OpenCode",
		antigravityKind: "Antigravity",
		settingsHint: (harness: string, signIn: string) =>
			`Los turnos corren en ${harness}, en la máquina donde trabaja cada sesión y con el inicio de sesión que tenga allí. Para iniciar sesión, ejecuta en esa máquina: ${signIn}`,
	},
});

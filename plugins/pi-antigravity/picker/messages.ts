// The picker's texts.

import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import type { HarnessStatus } from "../harnesses.ts";
import { antigravityPlugin } from "../plugin.ts";
import type { Mode } from "./access.ts";

type Why = Exclude<HarnessStatus, "ready">;
type Level = ModelChoice["thinking"];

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
		providers: "Providers",
		harness: "Harness",
		allHarnesses: "All harnesses",
		piOnly: "Pi's own only",
		others: "Others",
		favorites: "Favorites",
		noFavorites: "Mark a model with its star to keep it here.",
		addFavorite: (name: string) => `Add ${name} to favorites`,
		removeFavorite: (name: string) => `Remove ${name} from favorites`,
		level: (level: Level) =>
			({
				off: "Off",
				minimal: "Minimal",
				low: "Low",
				medium: "Medium",
				high: "High",
				xhigh: "Extra high",
				max: "Max",
			})[level],
		ownLevel: (name: string) => `${name} uses its own level.`,
		noLevels: "This model has no levels.",
		chooseFirst: "Choose a model first.",
		speed: "Speed",
		standard: "Standard",
		fast: "Fast",
		noFast: "This model has no fast version here.",
		access: "Access",
		mode: (mode: Mode | "custom") =>
			({ read: "Read only", edit: "Edit files", full: "Full access", custom: "Custom" })[mode],
		modeHint: (mode: Mode | "custom") =>
			({
				read: "Reads files. Changes nothing and runs no commands.",
				edit: "Reads, writes and edits files. Runs no commands.",
				full: "Reads, edits and runs commands without asking.",
				custom: "A mix of its own, from Coding tools or Terminal tools in Settings.",
			})[mode],
		othersApart: "MCP servers and other plugins' tools keep their own switches.",
		codexReads: "In this mode Codex only reads.",
		accessPlace: "This is what a new session starts with here. Change it in the session, once it exists.",
		accessRole: "You can't change it in this session.",
		statusShort: (status: Why) =>
			({ notInstalled: "not installed", signedOut: "sign-in missing", offline: "offline", failed: "not usable" })[
				status
			],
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
		providers: "Proveedores",
		harness: "Harness",
		allHarnesses: "Todos los harness",
		piOnly: "Solo los de Pi",
		others: "Otros",
		favorites: "Favoritos",
		noFavorites: "Marca un modelo con su estrella para tenerlo aquí.",
		addFavorite: (name: string) => `Agregar ${name} a favoritos`,
		removeFavorite: (name: string) => `Quitar ${name} de favoritos`,
		level: (level: Level) =>
			({
				off: "Sin razonar",
				minimal: "Mínimo",
				low: "Bajo",
				medium: "Medio",
				high: "Alto",
				xhigh: "Muy alto",
				max: "Máximo",
			})[level],
		ownLevel: (name: string) => `${name} usa su propio nivel.`,
		noLevels: "Este modelo no tiene niveles.",
		chooseFirst: "Elige antes un modelo.",
		speed: "Velocidad",
		standard: "Estándar",
		fast: "Rápido",
		noFast: "Este modelo no tiene versión rápida aquí.",
		access: "Acceso",
		mode: (mode: Mode | "custom") =>
			({ read: "Solo lectura", edit: "Editar archivos", full: "Acceso total", custom: "Personalizado" })[mode],
		modeHint: (mode: Mode | "custom") =>
			({
				read: "Lee archivos. No cambia nada ni ejecuta comandos.",
				edit: "Lee, crea y edita archivos. No ejecuta comandos.",
				full: "Lee, edita y ejecuta comandos sin preguntar.",
				custom: "Una combinación propia, hecha en Ajustes con las herramientas de código o de terminal.",
			})[mode],
		othersApart: "Los servidores MCP y las herramientas de otros plugins tienen sus propios permisos.",
		codexReads: "En este modo Codex solo lee.",
		accessPlace: "Con esto empieza aquí una sesión nueva. Se cambia en la sesión, una vez creada.",
		accessRole: "No puedes cambiarlo en esta sesión.",
		statusShort: (status: Why) =>
			({
				notInstalled: "no instalado",
				signedOut: "falta iniciar sesión",
				offline: "sin conexión",
				failed: "no se puede usar",
			})[status],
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

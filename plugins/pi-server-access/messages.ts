import { formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { accessPlugin } from "./plugin.ts";

const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();
const when = (at: number) =>
	formatTime(at, {
		...(isToday(at) ? {} : { day: "numeric", month: "short" }),
		...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
	});
/** `las 14:05`; on another day, `el 25 dic, 14:05`. */
const sinceWhen = (at: number) => `${isToday(at) ? (new Date(at).getHours() === 1 ? "la" : "las") : "el"} ${when(at)}`;
const list = (names: readonly string[], more: (count: number) => string) =>
	names.length <= 4 ? names.join(", ") : `${names.slice(0, 3).join(", ")} ${more(names.length - 3)}`;

export const messages = accessPlugin.messages({
	en: {
		title: "Server access",
		tickRead: "See",
		loading: "Asking Pi who may use this machine…",
		notYours: "Only an owner of this Pi sees and changes this.",
		intro: "With this, a session's agents run commands on the machine Pi runs on, read what Pi keeps, your mail and chats included, and install plugins.",
		cutAll: "Take it from everyone now",
		cut: "Take it back",
		give: "Give it",
		lend: "For one hour",
		end: "End",
		endNamed: (name: string) => `End ${name}`,
		cutNamed: (name: string) => `Take it back from ${name}`,
		giveNamed: (name: string) => `Give it to ${name}`,
		lendNamed: (name: string) => `Lend it to ${name} for one hour`,
		newHeading: "New sessions",
		newLabel: "May use this machine",
		newAll: "All of them",
		newChosen: "None",
		newAllHint: "As Pi does on its own. One that a session without access could have opened is born without it too.",
		newChosenHint:
			"Only those you choose may: each is born without it. One that opens on this machine can't run commands until you give it. The MCP servers of this machine that it could use are turned off too. While this plugin is off, new ones are born with it.",
		mayHeading: (count: number) => `May use it (${count})`,
		mayNone: "No session's agents may use this machine.",
		cutHeading: (count: number) => `Without access (${count})`,
		leftHeading: "Still running",
		looseHint:
			"Nobody answers for these: an agent may have left them, or you. They go on when a session's access is taken back.",
		logHeading: "What was done here",
		sinceMade: (at: number) => `Since it was opened, ${when(at)}`,
		sinceGiven: (at: number) => `Given ${when(at)}`,
		sinceCut: (at: number) => `Since ${when(at)}`,
		lentLeft: (minutes: number) => `Lent: ${minutes} min left`,
		working: "Working",
		admin: "Admin of all of Pi",
		adminHint: "Taking it back is not enough: that role passes over it. You are asked whether to take the role too.",
		cutState: "Without access: it can't start anything new on this machine.",
		leftState: "Without access, but something it started is still running:",
		notCutAdmin: "NOT taken back: it is Admin of all of Pi, and that role passes over this.",
		notCut: (why: string) => `NOT taken back: ${why}`,
		notStopped: (why: string) => `Without access, but not everything could be stopped: ${why}`,
		hiddenThere: "Pi doesn't give it: it was not taken here, or this machine is disabled in its place.",
		terminal: (name: string) => (name === "" ? "Terminal" : `Terminal ${name}`),
		command: (name: string) => `Command: ${name}`,
		program: (name: string) => `Program left running: ${name}`,
		startedAt: (at: number) => `since ${when(at)}`,
		noPrograms: "This system doesn't let Pi look for programs left running.",
		noTerminals: "Pi couldn't look at the terminals of this machine: one may still be open.",
		undoHeading: "What this doesn't undo",
		undo: "A plugin an agent installed, a key it copied, a scheduled task, or a program it hid go on. If you distrust an agent, restart the whole machine too, and look at your plugins, people and signed-in devices.",
		pluginsAdded: (names: readonly string[]) =>
			`Plugins added to this Pi: ${list(names, (count) => `and ${count} more`)}.`,
		cutTitle: (name: string) => `Take the machine back from “${name}”?`,
		cutAllTitle: "Take the machine back from everyone?",
		cutText: "It can't start anything new there, and what it has running there is ended now.",
		cutAllText:
			"No agent will be able to start anything there, new sessions included, and what they have running there is ended now.",
		stops: "What stops working",
		stopsHere: (names: readonly string[]) =>
			`Work on this machine, and are left without commands: ${list(names, (count) => `and ${count} more`)}.`,
		stopsHereOne: "It works on this machine, and is left without commands.",
		stopsRunning: (commands: number, terminals: number) =>
			`Ended now: ${commands} ${commands === 1 ? "command" : "commands"} and ${terminals} ${terminals === 1 ? "terminal" : "terminals"}.`,
		stopsPrograms: (names: readonly string[]) =>
			`Programs left running, ended too: ${list(names, (count) => `and ${count} more`)}.`,
		stopsPlugins:
			"Agents can't install or update plugins, a collie included: you do it in Plugins, or lend it for an hour.",
		stopsReviews: "Agents can't comment on pull requests through this machine's GitHub account. You still can.",
		stopsNot: "Backups, mail, chats and automations go on: Pi does those itself. No session is archived.",
		lowerOneHint: (name: string) =>
			`“${name}” administers all of Pi. With that role nothing is taken back; without it, it also stops seeing the rest of your Pi.`,
		lowerAllHint: (names: readonly string[]) =>
			`${list(names, (count) => `and ${count} more`)}: Admin of all of Pi. With that role the machine is kept, and can be given to others.`,
		giveTitle: (name: string) => `Give the machine to “${name}”?`,
		giveText:
			"Its agents will be able to do on it what you can: read what Pi keeps, install plugins and get in as you.",
		lendText: "In an hour it is taken back by itself and what it has running there is ended.",
		adminBack: "Also give its Admin role back",
		adminBackHint: "It had it until you took it here. With it, taking the machine back is not enough.",
		everyoneCut: (at: number) => `Taken from everyone since ${when(at)}`,
		everyoneBut: (at: number, count: number) => `Taken from everyone since ${when(at)}, but ${count} may use it now`,
		everyoneSome: (at: number, done: number, all: number) =>
			`NOT everyone yet: taken from ${done} of ${all} since ${when(at)}`,
		everyoneMissing: (names: readonly string[]) =>
			`Missing: ${list(names, (count) => `and ${count} more`)}. It is tried again by itself, but not from those that administer Pi.`,
		everyonePartly: (at: number, done: number) =>
			`Taken from ${done} since ${when(at)}, but Pi hasn't told all its sessions yet: it goes on`,
		everyoneEnding: (at: number) => `Nobody has access since ${when(at)}. What they have running is being ended…`,
		everyoneLeft: (at: number) =>
			`Nobody has access since ${when(at)}, but something of theirs is still running: see it below`,
		everyoneDoors: (at: number, names: readonly string[]) =>
			`Taken from everyone since ${when(at)}, but these MCP servers still run programs here: ${list(names, (count) => `and ${count} more`)}`,
		partly: (count: number) => `Pi hasn't told all its sessions yet: these are ${count}. It goes on asking.`,
		mcpOff: (names: readonly string[]) =>
			`MCP servers turned off for everyone, until no session without access could use them: ${list(names, (count) => `and ${count} more`)}.`,
		stopsMcp: (names: readonly string[]) =>
			`MCP servers that run programs here, turned off for every session: ${list(names, (count) => `and ${count} more`)}.`,
		doorState: (names: readonly string[]) =>
			`Without access, but it can still make programs here do things, through MCP: ${list(names, (count) => `and ${count} more`)}. They can't be turned off from here.`,
		endingState: "Without access. What it has running is being ended…",
		maybeState: "Without access: it can't start anything new. This is still open, and may not be its own:",
		unsure: "may be yours",
		opened: (count: number) =>
			`Also from ${count === 1 ? "one it could have opened" : `${count} it could have opened`}`,
		openedHint: (names: readonly string[]) =>
			`They keep access otherwise: ${list(names, (count) => `and ${count} more`)}.`,
		lower: "Take that role too",
		everyoneNew: "Sessions opened from now on are born without it too, until you give it back.",
		everyoneChoose: "Or choose below whom to give it to.",
		restore: "Give it back to everyone",
		restoreTitle: "Leave it as it was before?",
		restoreText: (at: number) => `Each session has again what it had before ${when(at)}, and nobody gets more.`,
		restoreStay: (names: readonly string[]) =>
			`Still without it, as before: ${list(names, (count) => `and ${count} more`)}.`,
		restoreAdmins: (names: readonly string[]) =>
			`Administer all of Pi again: ${list(names, (count) => `and ${count} more`)}.`,
		restoreNewAll: "Those opened meanwhile, and new ones, may use it.",
		restoreNewChosen: "Those opened meanwhile, and new ones, are without it until you choose them, as before.",
		restoreLent: "An Admin role that was lent for a while doesn't come back.",
		giveAll: "Give it to all of these",
		giveAllTitle: "Give the machine to all of these?",
		giveAllText:
			"Also to those you took it from one by one. New sessions may use it too, as Pi is without this plugin.",
		endTitle: (name: string) => `End “${name}”?`,
		endText: "It is closed at once. What it hadn't saved is lost.",
		showAll: (count: number) => `Show all ${count}`,
		act: (act: string, name: string) => actWords(act, name, EN),
		byWhom: (who: string, at: number) => `${who === "" ? "Pi, by itself" : who} · ${when(at)}`,
	},
	es: {
		title: "Acceso al servidor",
		tickRead: "Ver",
		loading: "Preguntándole a Pi quién puede usar este equipo…",
		notYours: "Solo un dueño de este Pi ve y cambia esto.",
		intro: "Con este permiso, los agentes de una sesión corren comandos en el equipo donde corre Pi, leen lo que Pi guarda, también tu correo y tus chats, e instalan plugins.",
		cutAll: "Cortar todo ahora",
		cut: "Cortar",
		give: "Devolver",
		lend: "Por una hora",
		end: "Cerrar",
		endNamed: (name: string) => `Cerrar ${name}`,
		cutNamed: (name: string) => `Cortar a ${name}`,
		giveNamed: (name: string) => `Devolver a ${name}`,
		lendNamed: (name: string) => `Prestar a ${name} por una hora`,
		newHeading: "Sesiones nuevas",
		newLabel: "Pueden usar este equipo",
		newAll: "Todas",
		newChosen: "Ninguna",
		newAllHint: "Como hace Pi solo. Si la pudo abrir una sesión sin permiso, nace sin permiso también.",
		newChosenHint:
			"Solo las que vos elijas: cada una nace sin permiso. Si se abre en este equipo, no corre comandos hasta que se lo des. También se apagan los servidores MCP de este equipo que puedan usar. Con este plugin apagado, las nuevas nacen con permiso.",
		mayHeading: (count: number) => `Pueden usarlo (${count})`,
		mayNone: "Los agentes de ninguna sesión pueden usar este equipo.",
		cutHeading: (count: number) => `Sin permiso (${count})`,
		leftHeading: "Sigue en marcha",
		looseHint:
			"No sé de quién son: los pudo dejar un agente, o vos. Siguen aunque le cortes el permiso a una sesión.",
		logHeading: "Qué se hizo acá",
		sinceMade: (at: number) => `Desde que se abrió, ${when(at)}`,
		sinceGiven: (at: number) => `Desde ${when(at)}`,
		sinceCut: (at: number) => `Desde ${when(at)}`,
		lentLeft: (minutes: number) => `Prestado: le quedan ${minutes} min`,
		working: "Trabajando",
		admin: "Administra todo Pi",
		adminHint:
			"Cortarle el permiso no alcanza: ese rol pasa por encima. Al cortar te pregunto si también se lo saco.",
		cutState: "Sin permiso: no puede empezar nada nuevo en este equipo.",
		leftState: "Sin permiso, pero algo que empezó sigue en marcha:",
		notCutAdmin: "NO quedó cortada: administra todo Pi, y ese rol pasa por encima de esto.",
		notCut: (why: string) => `NO quedó cortada: ${why}`,
		notStopped: (why: string) => `Sin permiso, pero no pude detener todo: ${why}`,
		hiddenThere: "Pi no se lo da: no se cortó desde acá, o este equipo está deshabilitado en su lugar.",
		terminal: (name: string) => (name === "" ? "Terminal" : `Terminal ${name}`),
		command: (name: string) => `Comando: ${name}`,
		program: (name: string) => `Programa suelto: ${name}`,
		startedAt: (at: number) => `desde ${when(at)}`,
		noPrograms: "Este sistema no deja que Pi busque programas sueltos.",
		noTerminals: "Pi no pudo mirar las terminales de este equipo: puede quedar alguna abierta.",
		undoHeading: "Lo que cortar no deshace",
		undo: "Siguen un plugin que un agente haya instalado, una clave que haya copiado, una tarea programada o un programa que haya escondido. Si desconfiás de un agente, además reiniciá el equipo entero y revisá tus plugins, personas y dispositivos.",
		pluginsAdded: (names: readonly string[]) =>
			`Plugins agregados a este Pi: ${list(names, (count) => `y ${count} más`)}.`,
		cutTitle: (name: string) => `¿Cortarle el permiso a «${name}»?`,
		cutAllTitle: "¿Cortarle el permiso a todos?",
		cutText: "No va a poder empezar nada nuevo en este equipo, y lo que tiene en marcha ahí se cierra ahora.",
		cutAllText:
			"Ningún agente va a poder empezar nada en este equipo, tampoco los de sesiones nuevas, y lo que tienen en marcha ahí se cierra ahora.",
		stops: "Qué deja de andar",
		stopsHere: (names: readonly string[]) =>
			`Trabajan en este equipo y se quedan sin comandos: ${list(names, (count) => `y ${count} más`)}.`,
		stopsHereOne: "Trabaja en este equipo: se queda sin comandos.",
		stopsRunning: (commands: number, terminals: number) =>
			`Se cierran ahora: ${commands} ${commands === 1 ? "comando" : "comandos"} y ${terminals} ${terminals === 1 ? "terminal" : "terminales"}.`,
		stopsPrograms: (names: readonly string[]) =>
			`Programas que dejaron sueltos, se cierran también: ${list(names, (count) => `y ${count} más`)}.`,
		stopsPlugins:
			"Los agentes no pueden instalar ni actualizar plugins, tampoco un collie: lo hacés vos en Plugins, o le prestás el permiso una hora.",
		stopsReviews: "Los agentes no pueden comentar PRs con la cuenta de GitHub de este equipo. Vos sí.",
		stopsNot:
			"Los respaldos, el correo, los chats y las automatizaciones siguen: los hace Pi. No se archiva ninguna sesión.",
		lowerOneHint: (name: string) =>
			`«${name}» administra todo Pi. Con ese rol no se corta nada; sin él, tampoco ve el resto de tu Pi.`,
		lowerAllHint: (names: readonly string[]) =>
			`${list(names, (count) => `y ${count} más`)}: administra todo Pi. Con ese rol no se corta, y le puede dar permiso a otros.`,
		giveTitle: (name: string) => `¿Devolverle el permiso a «${name}»?`,
		giveText:
			"Sus agentes van a poder hacer en este equipo lo mismo que vos: leer lo que Pi guarda, instalar plugins y entrar como vos.",
		lendText: "En una hora se corta solo y se cierra lo que tenga en marcha ahí.",
		adminBack: "Devolverle también el rol de administrar todo Pi",
		adminBackHint: "Lo tenía hasta que se lo sacaste acá. Con ese rol, cortarle el permiso no alcanza.",
		everyoneCut: (at: number) => `Cortado para todos desde ${sinceWhen(at)}`,
		everyoneBut: (at: number, count: number) =>
			`Cortado para todos desde ${sinceWhen(at)}, menos ${count} que ahora ${count === 1 ? "puede" : "pueden"} usarlo`,
		everyoneSome: (at: number, done: number, all: number) =>
			`Todavía NO está cortado para todos: corté a ${done} de ${all} desde ${sinceWhen(at)}`,
		everyoneMissing: (names: readonly string[]) =>
			`Me faltan: ${list(names, (count) => `y ${count} más`)}. Sigo intentando solo, salvo con las que administran Pi.`,
		everyonePartly: (at: number, done: number) =>
			`Corté a ${done} desde ${sinceWhen(at)}, pero Pi todavía no me dijo todas sus sesiones: sigo`,
		everyoneEnding: (at: number) => `Nadie tiene permiso desde ${sinceWhen(at)}. Cerrando lo que tienen en marcha…`,
		everyoneLeft: (at: number) =>
			`Nadie tiene permiso desde ${sinceWhen(at)}, pero algo de ellos sigue en marcha: miralo abajo`,
		everyoneDoors: (at: number, names: readonly string[]) =>
			`Cortado para todos desde ${sinceWhen(at)}, pero estos servidores MCP siguen corriendo programas en este equipo: ${list(names, (count) => `y ${count} más`)}`,
		partly: (count: number) => `Pi todavía no me dijo todas sus sesiones: estas son ${count}. Sigo preguntando.`,
		mcpOff: (names: readonly string[]) =>
			`Servidores MCP apagados para todos, mientras los pueda usar una sesión sin permiso: ${list(names, (count) => `y ${count} más`)}.`,
		stopsMcp: (names: readonly string[]) =>
			`Servidores MCP que corren programas en este equipo, se apagan para todas las sesiones: ${list(names, (count) => `y ${count} más`)}.`,
		doorState: (names: readonly string[]) =>
			`Sin permiso, pero todavía puede hacer que corran cosas en este equipo por MCP: ${list(names, (count) => `y ${count} más`)}. No pude apagarlo desde acá.`,
		endingState: "Sin permiso. Cerrando lo que tiene en marcha…",
		maybeState: "Sin permiso: no puede empezar nada nuevo. Esto sigue abierto, y no sé si es suyo:",
		unsure: "puede ser tuyo",
		opened: (count: number) => `Cortar también a ${count === 1 ? "una que pudo abrir" : `${count} que pudo abrir`}`,
		openedHint: (names: readonly string[]) =>
			`Si no, siguen con permiso: ${list(names, (count) => `y ${count} más`)}.`,
		lower: "Sacarle también ese rol",
		everyoneNew: "Las sesiones que se abran también nacen sin permiso, hasta que lo devuelvas.",
		everyoneChoose: "O elegí abajo a cuáles devolverlo.",
		restore: "Devolver a todos",
		restoreTitle: "¿Dejarlo como estaba antes?",
		restoreText: (at: number) =>
			`Cada sesión vuelve a tener lo que tenía antes de ${sinceWhen(at)}, y ninguna recibe de más.`,
		restoreStay: (names: readonly string[]) =>
			`Siguen sin permiso, como antes: ${list(names, (count) => `y ${count} más`)}.`,
		restoreAdmins: (names: readonly string[]) =>
			`Vuelven a administrar todo Pi: ${list(names, (count) => `y ${count} más`)}.`,
		restoreNewAll: "Las que se abrieron mientras tanto, y las nuevas, pueden usarlo.",
		restoreNewChosen:
			"Las que se abrieron mientras tanto, y las nuevas, siguen sin permiso hasta que las elijas, como antes.",
		restoreLent: "Un rol de administrar prestado por un rato no vuelve.",
		giveAll: "Devolver a todas estas",
		giveAllTitle: "¿Devolverles el permiso a todas estas?",
		giveAllText:
			"También a las que cortaste una por una. Las sesiones nuevas van a poder usarlo, como es Pi sin este plugin.",
		endTitle: (name: string) => `¿Cerrar «${name}»?`,
		endText: "Se cierra ahora. Lo que no haya guardado se pierde.",
		showAll: (count: number) => `Ver las ${count}`,
		act: (act: string, name: string) => actWords(act, name, ES),
		byWhom: (who: string, at: number) => `${who === "" ? "Pi solo" : who} · ${when(at)}`,
	},
});

type Words = Readonly<Record<string, (name: string) => string>>;
const EN: Words = {
	cut: (name) => `Taken back from “${name}”`,
	cutAll: () => "Taken back from everyone",
	given: (name) => `Given to “${name}”`,
	lent: (name) => `Lent to “${name}” for one hour`,
	loanOver: (name) => `The hour of “${name}” ended`,
	bornCut: (name) => `“${name}” was born without access`,
	heirCut: (name) => `“${name}” was born without access: one without it could have opened it`,
	heirLent: (name) => `“${name}” has it only as long as the loan of one that could have opened it`,
	mcpOff: (name) => `MCP server turned off: ${name}`,
	mcpOn: (name) => `MCP server on again: ${name}`,
	cutAgain: (name) => `“${name}” had got it back some other way: taken again`,
	adminGone: (name) => `“${name}” no longer administers all of Pi`,
	adminBack: (name) => `“${name}” administers all of Pi again`,
	restored: () => "Given back to everyone, as it was before",
	newAll: () => "New sessions may use it",
	newChosen: () => "New sessions are born without access",
	ended: (name) => `Ended: ${name}`,
};
const ES: Words = {
	cut: (name) => `Cortado a «${name}»`,
	cutAll: () => "Cortado a todos",
	given: (name) => `Devuelto a «${name}»`,
	lent: (name) => `Prestado a «${name}» por una hora`,
	loanOver: (name) => `Se terminó la hora de «${name}»`,
	bornCut: (name) => `«${name}» nació sin permiso`,
	heirCut: (name) => `«${name}» nació sin permiso: la pudo abrir una que no lo tiene`,
	heirLent: (name) => `«${name}» lo tiene solo mientras dure el préstamo de una que la pudo abrir`,
	mcpOff: (name) => `Servidor MCP apagado: ${name}`,
	mcpOn: (name) => `Servidor MCP prendido de nuevo: ${name}`,
	cutAgain: (name) => `«${name}» lo había recuperado por otro lado: cortado de nuevo`,
	adminGone: (name) => `«${name}» ya no administra todo Pi`,
	adminBack: (name) => `«${name}» vuelve a administrar todo Pi`,
	restored: () => "Devuelto a todos, como estaba antes",
	newAll: () => "Las sesiones nuevas pueden usarlo",
	newChosen: () => "Las sesiones nuevas nacen sin permiso",
	ended: (name) => `Cerrado: ${name}`,
};
const actWords = (act: string, name: string, all: Words) => all[act]?.(name) ?? act;

export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

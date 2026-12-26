import { formatTime, type Messages, type Translator } from "@earendil-works/pi-roam/v1";
import { accessPlugin } from "./plugin.ts";

const isToday = (at: number) => new Date(at).toDateString() === new Date().toDateString();
const when = (at: number) =>
	formatTime(at, {
		...(isToday(at) ? {} : { day: "numeric", month: "short" }),
		...{ hour: "2-digit", minute: "2-digit", hourCycle: "h23" },
	});
/** `las 14:05`; on another day, `el 25 dic, 14:05`. */
const desde = (at: number) => `${isToday(at) ? (new Date(at).getHours() === 1 ? "la" : "las") : "el"} ${when(at)}`;
const list = (names: readonly string[], more: string) =>
	names.length <= 4
		? names.join(", ")
		: `${names.slice(0, 3).join(", ")} ${more.replace("#", String(names.length - 3))}`;
const en = (names: readonly string[]) => list(names, "and # more");
const es = (names: readonly string[]) => list(names, "y # más");
type Names = readonly string[];

export const messages = accessPlugin.messages({
	en: {
		title: "Server access",
		tickRead: "See",
		loading: "Asking Pi who may use this machine…",
		notYours: "Only an owner of this Pi sees and changes this.",
		intro: "With this, a session's agents run commands on the machine Pi runs on, read what Pi keeps, your mail and chats included, and install plugins.",
		cutAll: "Take it from everyone now",
		cut: "Take it back",
		give: "Give it back",
		restore: "Give it back to everyone",
		end: "End",
		endNamed: (name: string) => `End ${name}`,
		cutNamed: (name: string) => `Take it back from ${name}`,
		giveNamed: (name: string) => `Give it back to ${name}`,
		mayHeading: (count: number) => `May use it (${count})`,
		mayNone: "No session's agents may use this machine.",
		cutHeading: (count: number) => `Without access (${count})`,
		leftHeading: "Still running",
		looseHint: "Nobody answers for these: an agent may have left them, or you. Taking access back doesn't end them.",
		logHeading: "What was done here",
		since: (at: number) => `Since ${when(at)}`,
		sinceMade: (at: number) => `Since it was opened, ${when(at)}`,
		working: "Working",
		admin: "Admin of all of Pi",
		adminHint: "Taking it back is not enough: that role passes over it. You are asked whether to take the role too.",
		cutState: "Without access: it can't start anything new on this machine.",
		heirState: (names: string) =>
			`Without access: it can't start anything new on this machine. ${names} could have opened it, and had none.`,
		awayState: "It was left without access: it was in the archive when you gave it back to everyone.",
		leftState: "Without access, but something it started is still running:",
		maybeState: "Without access: it can't start anything new. This is still open, and may not be its own:",
		endingState: "Without access. What it may still use on this machine is being looked at and ended…",
		doorState: (names: Names) =>
			`Without access, but it can still make programs here do things, through MCP: ${en(names)}. They couldn't be turned off from here.`,
		notMine:
			"Pi doesn't give it access, and nothing here says that it was taken. If it should have it, give it in Pi.",
		deniedState:
			"It was without access before everyone was cut: giving it back to everyone doesn't give it any. If you want, give it in Pi afterwards.",
		givingState: "You gave it back. It is being written in Pi…",
		notGiven: (why: string) => `You gave it back, but that isn't done yet: ${why}. It is tried again by itself.`,
		notCutStill: "NOT taken back yet: Pi still lets it in. It is tried again by itself.",
		notCutAdmin: "NOT taken back: it is Admin of all of Pi, and that role passes over this.",
		notCut: (why: string) => `NOT taken back: ${why}`,
		notStopped: (why: string) => `Without access, but not everything could be stopped: ${why}`,
		everyoneCut: (at: number) => `Taken from everyone since ${when(at)}`,
		everyoneBut: (at: number, count: number) => `Taken from everyone since ${when(at)}, but ${count} may use it now`,
		everyoneSome: (at: number, done: number, all: number) =>
			`NOT everyone yet: taken from ${done} of ${all} since ${when(at)}`,
		everyoneMissing: (names: Names) => `Missing: ${en(names)}. It is tried again by itself.`,
		everyoneAbove: (names: Names) =>
			`Not taken from those that administer Pi: ${en(names)}. To take it, cut them below with that role too.`,
		everyonePartly: (at: number, done: number) =>
			`Taken from ${done} since ${when(at)}, but Pi hasn't told all its sessions yet: it goes on`,
		everyoneEnding: (at: number) =>
			`Nobody has access since ${when(at)}. What they may still use on this machine is being looked at and ended…`,
		everyoneLeft: (at: number) =>
			`Nobody has access since ${when(at)}, but something of theirs is still running: see it below`,
		everyoneDoors: (at: number, names: Names) =>
			`Taken from everyone since ${when(at)}, but these MCP servers still run programs here: ${en(names)}`,
		everyoneNew: "Sessions opened from now on are born without it too, until you give it back.",
		everyoneChoose: "Or choose below whom to give it back to.",
		partly: (count: number) => `Pi hasn't told all its sessions yet: these are ${count}. It goes on asking.`,
		mcpOff: (names: Names) =>
			`MCP servers turned off for everyone, until you give access back to those that could use them: ${en(names)}.`,
		mcpFree: (name: string) =>
			`The MCP server “${name}” is still off, and nobody without access is left who could use it.`,
		mcpOn: "Turn it on",
		mcpStuck: (name: string, why: string) =>
			`The MCP server “${name}” couldn't be turned on again: ${why}. It is tried again by itself.`,
		mcpRetry: "Try again",
		terminal: (name: string) => (name === "" ? "Terminal" : `Terminal ${name}`),
		command: (name: string) => `Command: ${name}`,
		program: (name: string) => `Program left running: ${name}`,
		unsure: "may be yours",
		startedAt: (at: number) => `since ${when(at)}`,
		noPrograms: "This system doesn't let Pi look for programs left running.",
		noTerminals: "Pi couldn't look at the terminals of this machine: one may still be open.",
		undoHeading: "What this doesn't undo",
		undo: "A plugin an agent installed, a key it copied, a scheduled task, or a program it hid go on. If you distrust an agent, restart the whole machine too, and look at your plugins, people and signed-in devices.",
		pluginsAdded: (names: Names) => `Plugins added to this Pi: ${en(names)}.`,
		cutTitle: (name: string) => `Take the machine back from “${name}”?`,
		cutText: "It can't start anything new there, and what it has running there is ended now.",
		cutAllTitle: "Take the machine back from everyone?",
		cutAllText:
			"No agent will be able to start anything there, new sessions included, and what they have running there is ended now.",
		stops: "What stops working",
		stopsHere: (names: Names) => `Work on this machine, and are left without commands: ${en(names)}.`,
		stopsHereOne: "It works on this machine, and is left without commands.",
		stopsRunning: (commands: number, terminals: number) =>
			`Ended now: ${commands} ${commands === 1 ? "command" : "commands"} and ${terminals} ${terminals === 1 ? "terminal" : "terminals"}.`,
		stopsPrograms: (names: Names) => `Programs left running, ended too: ${en(names)}.`,
		stopsMcp: (names: Names) => `MCP servers that run programs here, turned off for every session: ${en(names)}.`,
		stopsPlugins: "Agents can't install or update plugins, a collie included: you do it in Plugins.",
		stopsReviews: "Agents can't comment on pull requests through this machine's GitHub account. You still can.",
		stopsNot: "Backups, mail, chats and automations go on: Pi does those itself. No session is archived.",
		opened: (count: number) =>
			`Also from ${count === 1 ? "one it could have opened" : `${count} it could have opened`}`,
		openedHint: (names: Names) => `They keep access otherwise: ${en(names)}.`,
		lower: "Take that role too",
		lowerOneHint: (name: string) =>
			`“${name}” administers all of Pi. With that role nothing is taken back; without it, it also stops seeing the rest of your Pi. If it was lent for a while, it doesn't come back.`,
		lowerAllHint: (names: Names) =>
			`${en(names)}: Admin of all of Pi. With that role the machine is kept, and can be given to others.`,
		giveTitle: (name: string) => `Give the machine back to “${name}”?`,
		giveText:
			"It has again what it had when it was taken, and no more. Whatever it was given since, by anyone, is not added.",
		giveAdmin: "It administers all of Pi again.",
		giveOpener: (names: string) =>
			`${names} could have opened it, and has no access: it could work through this one.`,
		restoreTitle: "Leave it as it was before?",
		restoreText: (at: number) =>
			`Each session has again what was taken from it at ${when(at)}, and nobody gets more. Whatever changed since, by anyone, is not added.`,
		restoreStay: (names: Names) => `Still without it, cut by hand or opened by one that was: ${en(names)}.`,
		restoreAway: (names: Names) =>
			`In the archive, where nothing can be given back: ${en(names)}. When you restore them they say so, with a button to give it back.`,
		restoreAdmins: (names: Names) => `Administer all of Pi again: ${en(names)}.`,
		restoreNew: "Those opened meanwhile, and new ones, may use it.",
		endTitle: (name: string) => `End “${name}”?`,
		endText: "It is closed at once. What it hadn't saved is lost.",
		showAll: (count: number) => `Show all ${count}`,
		act: (act: string, name: string) => EN[act]?.(name) ?? act,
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
		restore: "Devolver a todos",
		end: "Cerrar",
		endNamed: (name: string) => `Cerrar ${name}`,
		cutNamed: (name: string) => `Cortar a ${name}`,
		giveNamed: (name: string) => `Devolver a ${name}`,
		mayHeading: (count: number) => `Pueden usarlo (${count})`,
		mayNone: "Los agentes de ninguna sesión pueden usar este equipo.",
		cutHeading: (count: number) => `Sin permiso (${count})`,
		leftHeading: "Sigue en marcha",
		looseHint: "No sé de quién son: los pudo dejar un agente, o vos. Cortar el permiso no los cierra.",
		logHeading: "Qué se hizo acá",
		since: (at: number) => `Desde ${desde(at)}`,
		sinceMade: (at: number) => `Desde que se abrió, ${when(at)}`,
		working: "Trabajando",
		admin: "Administra todo Pi",
		adminHint:
			"Cortarle el permiso no alcanza: ese rol pasa por encima. Al cortar te pregunto si también se lo saco.",
		cutState: "Sin permiso: no puede empezar nada nuevo en este equipo.",
		heirState: (names: string) =>
			`Sin permiso: no puede empezar nada nuevo en este equipo. La pudo abrir ${names}, que no lo tenía.`,
		awayState: "Quedó sin permiso: estaba archivada cuando devolviste a todos.",
		leftState: "Sin permiso, pero algo que empezó sigue en marcha:",
		maybeState: "Sin permiso: no puede empezar nada nuevo. Esto sigue abierto, y no sé si es suyo:",
		endingState: "Sin permiso. Todavía reviso y cierro lo que puede usar en este equipo…",
		doorState: (names: Names) =>
			`Sin permiso, pero todavía puede hacer que corran cosas en este equipo por MCP: ${es(names)}. No pude apagarlo desde acá.`,
		notMine:
			"Pi no le da permiso, y no tengo anotado que se lo haya quitado yo. Si tiene que tenerlo, dáselo desde Pi.",
		deniedState:
			"Ya estaba sin permiso antes del corte: Devolver a todos no se lo da. Si querés, dáselo después desde Pi.",
		givingState: "Se lo devolviste. Lo estoy escribiendo en Pi…",
		notGiven: (why: string) => `Se lo devolviste, pero todavía no quedó: ${why}. Sigo intentando solo.`,
		notCutStill: "Todavía NO quedó cortada: Pi la sigue dejando. Sigo intentando solo.",
		notCutAdmin: "NO quedó cortada: administra todo Pi, y ese rol pasa por encima de esto.",
		notCut: (why: string) => `NO quedó cortada: ${why}`,
		notStopped: (why: string) => `Sin permiso, pero no pude detener todo: ${why}`,
		everyoneCut: (at: number) => `Cortado para todos desde ${desde(at)}`,
		everyoneBut: (at: number, count: number) =>
			`Cortado para todos desde ${desde(at)}, menos ${count} que ahora ${count === 1 ? "puede" : "pueden"} usarlo`,
		everyoneSome: (at: number, done: number, all: number) =>
			`Todavía NO está cortado para todos: corté a ${done} de ${all} desde ${desde(at)}`,
		everyoneMissing: (names: Names) => `Me faltan: ${es(names)}. Sigo intentando solo.`,
		everyoneAbove: (names: Names) =>
			`No corté a las que administran Pi: ${es(names)}. Para cortarlas, tocá Cortar abajo y sacales también ese rol.`,
		everyonePartly: (at: number, done: number) =>
			`Corté a ${done} desde ${desde(at)}, pero Pi todavía no me dijo todas sus sesiones: sigo`,
		everyoneEnding: (at: number) =>
			`Nadie tiene permiso desde ${desde(at)}. Todavía reviso y cierro lo que pueden usar en este equipo…`,
		everyoneLeft: (at: number) =>
			`Nadie tiene permiso desde ${desde(at)}, pero algo de ellos sigue en marcha: miralo abajo`,
		everyoneDoors: (at: number, names: Names) =>
			`Cortado para todos desde ${desde(at)}, pero estos servidores MCP siguen corriendo programas en este equipo: ${es(names)}`,
		everyoneNew: "Las sesiones que se abran también nacen sin permiso, hasta que lo devuelvas.",
		everyoneChoose: "O elegí abajo a cuáles devolverlo.",
		partly: (count: number) => `Pi todavía no me dijo todas sus sesiones: estas son ${count}. Sigo preguntando.`,
		mcpOff: (names: Names) =>
			`Servidores MCP apagados para todos, hasta que les devuelvas el permiso a las sesiones que los pueden usar: ${es(names)}.`,
		mcpFree: (name: string) =>
			`El servidor MCP «${name}» sigue apagado, y ya no queda ninguna sin permiso que lo pueda usar.`,
		mcpOn: "Prenderlo",
		mcpStuck: (name: string, why: string) =>
			`No pude volver a prender el servidor MCP «${name}»: ${why}. Sigo intentando solo.`,
		mcpRetry: "Reintentar",
		terminal: (name: string) => (name === "" ? "Terminal" : `Terminal ${name}`),
		command: (name: string) => `Comando: ${name}`,
		program: (name: string) => `Programa suelto: ${name}`,
		unsure: "puede ser tuyo",
		startedAt: (at: number) => `desde ${desde(at)}`,
		noPrograms: "Este sistema no deja que Pi busque programas sueltos.",
		noTerminals: "Pi no pudo mirar las terminales de este equipo: puede quedar alguna abierta.",
		undoHeading: "Lo que cortar no deshace",
		undo: "Siguen un plugin que un agente haya instalado, una clave que haya copiado, una tarea programada o un programa que haya escondido. Si desconfiás de un agente, además reiniciá el equipo entero y revisá tus plugins, personas y dispositivos.",
		pluginsAdded: (names: Names) => `Plugins agregados a este Pi: ${es(names)}.`,
		cutTitle: (name: string) => `¿Cortarle el permiso a «${name}»?`,
		cutText: "No va a poder empezar nada nuevo en este equipo, y lo que tiene en marcha ahí se cierra ahora.",
		cutAllTitle: "¿Cortarle el permiso a todos?",
		cutAllText:
			"Ningún agente va a poder empezar nada en este equipo, tampoco los de sesiones nuevas, y lo que tienen en marcha ahí se cierra ahora.",
		stops: "Qué deja de andar",
		stopsHere: (names: Names) => `Trabajan en este equipo y se quedan sin comandos: ${es(names)}.`,
		stopsHereOne: "Trabaja en este equipo: se queda sin comandos.",
		stopsRunning: (commands: number, terminals: number) =>
			`Se cierran ahora: ${commands} ${commands === 1 ? "comando" : "comandos"} y ${terminals} ${terminals === 1 ? "terminal" : "terminales"}.`,
		stopsPrograms: (names: Names) => `Programas que dejaron sueltos, se cierran también: ${es(names)}.`,
		stopsMcp: (names: Names) =>
			`Servidores MCP que corren programas en este equipo, se apagan para todas las sesiones: ${es(names)}.`,
		stopsPlugins: "Los agentes no pueden instalar ni actualizar plugins, tampoco un collie: lo hacés vos en Plugins.",
		stopsReviews: "Los agentes no pueden comentar PRs con la cuenta de GitHub de este equipo. Vos sí.",
		stopsNot:
			"Los respaldos, el correo, los chats y las automatizaciones siguen: los hace Pi. No se archiva ninguna sesión.",
		opened: (count: number) => `Cortar también a ${count === 1 ? "una que pudo abrir" : `${count} que pudo abrir`}`,
		openedHint: (names: Names) => `Si no, siguen con permiso: ${es(names)}.`,
		lower: "Sacarle también ese rol",
		lowerOneHint: (name: string) =>
			`«${name}» administra todo Pi. Con ese rol no se corta nada; sin él, tampoco ve el resto de tu Pi. Si era prestado por un rato, no vuelve.`,
		lowerAllHint: (names: Names) =>
			`${es(names)}: administra todo Pi. Con ese rol no se corta, y le puede dar permiso a otros.`,
		giveTitle: (name: string) => `¿Devolverle el permiso a «${name}»?`,
		giveText:
			"Vuelve a tener lo que tenía cuando se lo quité, y nada más. Lo que le hayan dado después, quien sea, no se suma.",
		giveAdmin: "Vuelve a administrar todo Pi.",
		giveOpener: (names: string) => `La pudo abrir ${names}, que no tiene permiso: podría trabajar a través de esta.`,
		restoreTitle: "¿Dejarlo como estaba antes?",
		restoreText: (at: number) =>
			`Cada sesión vuelve a tener lo que le quité desde ${desde(at)}, y ninguna recibe de más. Lo que haya cambiado después, por quien sea, no se suma.`,
		restoreStay: (names: Names) =>
			`Siguen sin permiso, porque las cortaste a mano o las pudo abrir una cortada: ${es(names)}.`,
		restoreAway: (names: Names) =>
			`Están archivadas, y ahí no se les puede devolver: ${es(names)}. Cuando las restaures te lo van a decir, con un botón para devolvérselo.`,
		restoreAdmins: (names: Names) => `Vuelven a administrar todo Pi: ${es(names)}.`,
		restoreNew: "Las que se abrieron mientras tanto, y las nuevas, pueden usarlo.",
		endTitle: (name: string) => `¿Cerrar «${name}»?`,
		endText: "Se cierra ahora. Lo que no haya guardado se pierde.",
		showAll: (count: number) => `Ver las ${count}`,
		act: (act: string, name: string) => ES[act]?.(name) ?? act,
		byWhom: (who: string, at: number) => `${who === "" ? "Pi solo" : who} · ${when(at)}`,
	},
});

type Acts = Readonly<Record<string, (name: string) => string>>;
const EN: Acts = {
	cut: (name) => `Taken back from “${name}”`,
	cutAll: () => "Taken back from everyone",
	bornCut: (name) => `“${name}” was born without access`,
	heirCut: (name) => `“${name}” was born without access: one without it could have opened it`,
	cutAgain: (name) =>
		`“${name}” was given access some other way while cut: taken again, and not added to what is given back`,
	adminGone: (name) => `“${name}” no longer administers all of Pi`,
	given: (name) => `Given back to “${name}”`,
	restored: () => "Given back to everyone, as it was before",
	changed: (name) =>
		`“${name}” was given access some other way while cut, and still has it: it is not added to what is given back`,
	adminBack: (name) => `“${name}” administers all of Pi again`,
	ended: (name) => `Ended: ${name}`,
	mcpOff: (name) => `MCP server turned off: ${name}`,
	mcpOn: (name) => `MCP server on again: ${name}`,
	mcpChanged: (name) => `MCP server ${name}: it was changed in Pi, so it was left as it is`,
};
const ES: Acts = {
	cut: (name) => `Cortado a «${name}»`,
	cutAll: () => "Cortado a todos",
	bornCut: (name) => `«${name}» nació sin permiso`,
	heirCut: (name) => `«${name}» nació sin permiso: la pudo abrir una que no lo tiene`,
	cutAgain: (name) =>
		`«${name}» recibió permiso por otro lado estando cortada: cortada de nuevo, y Devolver no lo suma`,
	adminGone: (name) => `«${name}» ya no administra todo Pi`,
	given: (name) => `Devuelto a «${name}»`,
	restored: () => "Devuelto a todos, como estaba antes",
	changed: (name) =>
		`«${name}» recibió permiso por otro lado estando cortada, y todavía lo tiene: Devolver no lo suma`,
	adminBack: (name) => `«${name}» vuelve a administrar todo Pi`,
	ended: (name) => `Cerrado: ${name}`,
	mcpOff: (name) => `Servidor MCP apagado: ${name}`,
	mcpOn: (name) => `Servidor MCP prendido de nuevo: ${name}`,
	mcpChanged: (name) => `Servidor MCP ${name}: lo cambiaron desde Pi, así que no lo toqué`,
};

export type T = typeof messages extends Messages<infer N, infer M> ? Translator<N, M> : never;

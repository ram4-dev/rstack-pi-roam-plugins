// Why a machine takes nothing, in Spanish: agents read it in English, as it is made (`choose.ts`, `limits.ts`,
// `gauge.ts`), and people in their language. One table, for the pages: Collies, Automations and Inbox show these too,
// from a copy of this file (`test/reasons.test.ts` keeps them the same). What isn't here shows as it came.

type Say = (...found: string[]) => string;

const COMPLEXITY: Record<string, string> = { low: "baja", medium: "media", high: "alta" };
const ROLE: Record<string, string> = { worker: "workers", verifier: "verifiers", validation: "validaciones" };

const TABLE: readonly (readonly [RegExp, Say])[] = [
	[/^only a collie's, by dispatch\.json$/, () => "solo es de los collies, según dispatch.json"],
	[/^not in dispatch\.json$/, () => "no figura en dispatch.json"],
	[/^dispatch\.json was never valid: .*$/, () => "dispatch.json nunca fue válido: no se abre nada hasta que lo sea"],
	[/^excluded$/, () => "excluida"],
	[
		/^another machine answers under this name now: .*$/,
		() => "ahora responde otra máquina con ese nombre: una persona tiene que habilitarla de nuevo",
	],
	[/^not let in yet$/, () => "todavía no está habilitada"],
	[/^paused$/, () => "en pausa"],
	[/^its agents may not work there from here$/, () => "los agentes de acá no pueden trabajar ahí"],
	[/^takes no (\w+)$/, (role) => `no recibe ${ROLE[role] ?? role}`],
	[/^only for the repos that name it$/, () => "solo para los repos que la nombran"],
	[/^not a machine for (\S+)$/, (repo) => `no es una máquina para ${repo}`],
	[
		/^takes (other work|\S+) up to (\w+) complexity$/,
		(what, most) =>
			`recibe ${what === "other work" ? "lo demás" : what} hasta complejidad ${COMPLEXITY[most] ?? most}`,
	],
	[/^its worker ran there$/, () => "ahí corrió su worker"],
	[
		/^([\d.]+) GB never fit there: it has ([\d.]+) and keeps ([\d.]+) free$/,
		(needs, total, kept) => `${needs} GB no entran nunca: tiene ${total} y deja ${kept} libres`,
	],
	[/^full: (\d+) of (\d+) sessions$/, (now, most) => `llena: ${now} de ${most} sesiones`],
	[
		/^([\d.]+) GB of RAM available(?: of ([\d.]+), the rest promised)?, needs ([\d.]+): ([\d.]+) for it and ([\d.]+) left free$/,
		(has, all, least, needs, kept) =>
			`${has} GB de RAM disponibles${all === "" ? "" : ` de ${all}, el resto está prometido`}; hacen falta ${least}: ${needs} para la sesión y ${kept} libres`,
	],
	[
		/^([\d.]+)% of its swap in use, up to ([\d.]+)%, with ([\d.]+) GB of RAM available$/,
		(used, most, ram) => `usa ${used} % del swap, hasta ${most} %, y le quedan ${ram} GB de RAM`,
	],
	[/^([\d.]+) GB of disk free, needs ([\d.]+)$/, (has, needs) => `${has} GB de disco libres, hacen falta ${needs}`],
	[/^busy: CPU at ([\d.]+)% \(over ([\d.]+)%\)$/, (cpu, most) => `ocupada: CPU al ${cpu} % (más de ${most} %)`],
	[
		/^busy: ([\d.]+) GB of RAM available \(under ([\d.]+)\)$/,
		(ram, least) => `ocupada: ${ram} GB de RAM disponibles (menos de ${least})`,
	],
	[
		/^busy: CPU at ([\d.]+)% \(over ([\d.]+)%\) and ([\d.]+) GB of RAM available \(under ([\d.]+)\)$/,
		(cpu, most, ram, least) =>
			`ocupada: CPU al ${cpu} % (más de ${most} %) y ${ram} GB de RAM disponibles (menos de ${least})`,
	],
	[
		/^short of memory for the last minute \(([\d.]+) GB available\)$/,
		(ram) => `le faltó memoria en el último minuto (${ram} GB disponibles)`,
	],
	[
		/^its CPU has been saturated for the last minute: ([\d.]+) tasks per core$/,
		(tasks) => `CPU saturada en el último minuto: ${tasks} tareas por núcleo`,
	],
	[
		/^its CPU has been saturated for the last minute: work waited for it ([\d.]+)% of the time$/,
		(share) => `CPU saturada en el último minuto: el trabajo la esperó el ${share} % del tiempo`,
	],
	[/^CPU at ([\d.]+)%, takes more up to ([\d.]+)%$/, (cpu, most) => `CPU al ${cpu} %, recibe hasta ${most} %`],
	[/^another session waits for it first$/, () => "otra sesión la espera desde antes"],
	[/^kept for one that has waited long$/, () => "guardada para una que espera hace mucho"],
	[/^a session could not be opened there a moment ago$/, () => "hace un momento no se pudo abrir una sesión ahí"],
	[/^can't open (.+?): (.+)$/, (folder, why) => `no se puede abrir ${folder}: ${why}`],
	[/^it could not be measured$/, () => "no se pudo medir"],
	[/^no answer in time$/, () => "no contestó a tiempo"],
	[/^no answer in ([\d.]+) s$/, (seconds) => `no contestó en ${seconds} s`],
	[/^it can't be reached$/, () => "no se llega a ella"],
	[/^connection refused$/, () => "rechazó la conexión"],
	[
		/^it says what can't be: ([\d.]+) GB of RAM available of ([\d.]+), (\d+) cores$/,
		(ram, total, cores) => `dice algo imposible: ${ram} GB de RAM disponibles de ${total}, ${cores} núcleos`,
	],
	[
		/^([\d.]+) GB of RAM available, under the ([\d.]+) to be left free$/,
		(has, least) => `${has} GB de RAM disponibles, menos de los ${least} que deben quedar libres`,
	],
	[
		/^([\d.]+) GB of disk free, under the ([\d.]+) to be left$/,
		(has, least) => `${has} GB de disco libres, menos de los ${least} que deben quedar`,
	],
	[/^nobody opened it on the machine it was given$/, () => "nadie la abrió en la máquina que le tocó"],
	[/^no machine can take it now$/, () => "ninguna máquina puede tomarla ahora"],
	[/^no machine here may take it$/, () => "ninguna máquina de acá puede tomarla"],
	[/^a person cancelled it$/, () => "la canceló una persona"],
	[/^the Balancer is off$/, () => "el Balanceador está apagado"],
	[/^the Balancer has it no more$/, () => "el Balanceador ya no la tiene"],
	[
		/^no machine had room for it in ([\d.]+) h\. The last: (.*)$/,
		(hours, last) => `ninguna máquina tuvo lugar en ${hours} h. Lo último: ${inSpanish(last)}`,
	],
	[
		/^it could not be opened in (\d+) tries\. The last: (.*)$/,
		(tries, last) => `no se pudo abrir en ${tries} intentos. Lo último: ${inSpanish(last)}`,
	],
	[
		/^(?:number|it waits in the queue, place) (\d+)(?: in the queue)?: (.*)$/,
		(place, why) => `número ${place} en la cola: ${inSpanish(why)}`,
	],
	[
		/^balancer: no machine can take it now, so nothing was opened(?: \((.*)\))?$/,
		(why) => `ninguna máquina puede tomarla${why === "" ? "" : `: ${inSpanish(why)}`}`,
	],
];

const NUMBER = /^[\d.]+$/;

function one(text: string): string | undefined {
	for (const [found, say] of TABLE) {
		const groups = found.exec(text)?.slice(1);
		if (groups !== undefined)
			return say(...groups.map((each = "") => (NUMBER.test(each) ? each.replace(".", ",") : each)));
	}
	return undefined;
}

/** A reason in Spanish, or several machines', each `name: reason`, joined by `; `. */
export function inSpanish(text: string): string {
	const whole = one(text);
	if (whole !== undefined) return whole;
	return text
		.split("; ")
		.map((part) => {
			const alone = one(part);
			if (alone !== undefined) return alone;
			const at = part.indexOf(": ");
			const why = at === -1 ? undefined : one(part.slice(at + 2));
			return why === undefined ? part : `${part.slice(0, at)}: ${why}`;
		})
		.join("; ");
}

// A flock with a session in each state, for the browser tests of its sheep: in the panel's tab and in the sidebar.
import { BACKGROUND_CONTEXT as context } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { callAnswer, ids, testModelProvider } from "@earendil-works/pi-roam/v1/testing";
import type { CrewRole } from "../contract.ts";
import { fakeGithub, fakeIssue } from "./fake-github.ts";
import type { captainPage } from "./issue-page.ts";

export const APP = "octocat/tienda";
/** The folders of the looks and plugins to have beside, RAM4's for one. */
export const BESIDE = (process.env.SHEEP_LOOK ?? "").split(":").filter(Boolean);
const WORK = callAnswer("bash", { command: "sleep 200" });
const ASK = callAnswer("codemode", {
	code: `return await tools.pi__things__workspace__ask({ question: "¿Cobramos en pesos o en dólares?", choices: ["Pesos", "Dólares"] });`,
});
/** Cut off: the test model can't read it, so the run fails. */
const BROKEN = "\u0001call bash {";

type Made = {
	name: string;
	script: string[];
	role?: CrewRole;
	issue?: string;
	stop?: true;
	sheep: string;
	says: RegExp;
};
export const FLOCK: readonly Made[] = [
	{
		name: "Pago con tarjeta",
		script: [ASK, "Pregunté la moneda."],
		sheep: "campana",
		says: /^(Te espera|Waits for you)$/,
	},
	{ name: "Migrar la base", script: [BROKEN], sheep: "negra", says: /^(Falló|Failed)$/ },
	{
		...{ name: "Carrito nuevo", script: [WORK], role: "worker", issue: `${APP}#12` },
		...{ sheep: "casco", says: /^(Trabajando|Working) · Worker$/ },
	},
	{ name: "Probar el carrito", script: [WORK], role: "verifier", sheep: "lentes", says: / · (Verificador|Verifier)$/ },
	{ name: "Compra en un celular", script: [WORK], role: "validation", sheep: "soporte", says: / · Valid/ },
	{ name: "Diseño de envíos", script: [WORK], role: "architect", sheep: "minera", says: / · (Arquitecto|Architect)$/ },
	{ name: "Ordenar las fotos", script: [WORK], sheep: "clasica", says: /^(Trabajando|Working)$/ },
	{
		...{ name: "Buscador", script: ["Listo: busca por nombre y por marca."], role: "worker", issue: `${APP}#7` },
		...{ sheep: "esquilada", says: /^(Terminó: lista para archivar|Done: ready to archive)$/ },
	},
	{ name: "Reseñas", script: [WORK], stop: true, sheep: "dormida", says: /^(Detenida|Stopped)$/ },
	{
		name: "Textos de la portada",
		script: ["Los textos están listos: 3 títulos y 12 descripciones, revisados con la guía de estilo de la tienda."],
		...{ sheep: "pastando", says: /^(Libre|Free) / },
	},
];
/** The issues its sessions are on; and one left at a question, which nobody is on. */
export const flockGithub = () =>
	fakeGithub({
		[APP]: {
			issues: [
				fakeIssue(APP, 12, { title: "Carrito nuevo", labels: ["agent:running"] }),
				fakeIssue(APP, 7, { title: "Buscador", state: "CLOSED" }),
				fakeIssue(APP, 9, { title: "Cupones", labels: ["agent:question"] }),
			],
		},
	});

/** Starts them all, each on a model of its own that answers by its script. */
export async function startFlock(page: Awaited<ReturnType<typeof captainPage>>): Promise<void> {
	const { server } = page;
	const pi = await server.host.root(async (ctx) => (await ctx.get(Things, {})).pi({}, ctx), context);
	await page.lead((book, ctx) => book.refresh({ force: true }, ctx));
	await page.limit(20);
	for (const [at, { name, script, role, issue, stop }] of FLOCK.entries()) {
		const provider = await testModelProvider(
			server,
			{ workspace: pi, by: page.as, script, name: `Faux ${at}` },
			context,
		);
		const model = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
		const asked = { name, brief: "Work.", call: `sheep-${at}`, model, role, issue };
		const { session } = await page.lead((book, ctx) => book.start(asked, ctx));
		if (stop) await page.lead((book, ctx) => book.stopCrew({ session }, ctx));
	}
}

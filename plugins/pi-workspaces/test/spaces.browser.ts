// The spaces in a browser, with the real Captains and Working sessions beside them. Run: npm run test:browser.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, MyMarks, Question } from "@earendil-works/pi-roam/v1";
import { Things } from "@earendil-works/pi-roam/v1/server";
import { ReadAt } from "@earendil-works/pi-roam/v1/sessions";
import { BROWSER_SKIP, DESKTOP, PHONE, person } from "@earendil-works/pi-roam/v1/testing";
import { facts, start, three } from "./browser.ts";
import { NO_REAL } from "./real.ts";

const skip = BROWSER_SKIP || NO_REAL;

const NAME = "[data-space-name] input, input[data-space-name]";

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`has the main workspace from the start, Root as one more, ${name}`, { skip }, async () => {
		const p = await start(viewport, async (w) => {
			const plot = await w.captain(w.root, "Plot Manager");
			const crew = await w.session(plot.home, "Worker #57");
			const pan = await w.session(w.root, "Receta de pan");
			const old = await w.session(w.root, "Archivada de Root");
			await w.archive(w.root, old as never, true);
			await facts(w, pan as never, "working");
			return { made: { plot, crew, pan } };
		});
		const { browser, w, made, has, gone, says, inRail, notInRail, act, shot } = p;
		const label = (space: string) => `document.querySelector('[data-space="${space}"]').getAttribute("aria-label")`;
		const acts = `[...document.querySelectorAll("[data-spaces-act]")].map((each) => each.dataset.spacesAct)`;
		const root = await w.rootName();
		try {
			// Just installed: there, current, named, with what is in Root; nothing was made for it.
			await p.openCoding();
			await p.openRail();
			await p.isAt(w.root);
			await inRail("Plot Manager");
			await inRail("Receta de pan");
			await browser.wait(`${label(w.root)} === "Principal, workspace actual: 1 trabajando"`);
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-space][aria-current]").innerText.trim()`),
				"Principal",
			);
			await shot(`01-${name}-recien-instalado`);
			await browser.click("[data-spaces-menu]");
			await has("[data-spaces-act]");
			assert.deepEqual(await browser.evaluate(acts), ["create", "edit"], "neither archived nor deleted");
			await shot(`02-${name}-recien-instalado-menu`);
			if (viewport.phone) await browser.back();
			else await browser.escape();
			await gone("[data-spaces-act]");
			await p.openRail();

			// Its name, icon and colour change; Root's name doesn't.
			await act("edit");
			await has(NAME);
			await p.retype(NAME, "General");
			await browser.click('[data-icon="stars"]');
			await browser.click('[aria-pressed][data-color="teal"]');
			await browser.click("[data-space-save]");
			await gone("[data-space-save]");
			await browser.wait(`document.querySelector("[data-space][aria-current]").innerText.trim() === "General"`);
			await has('[data-space][aria-current] [data-color="teal"]');
			assert.equal(await w.rootName(), root);

			// With others: only what is in none of them, in every list.
			const at = await three(w);
			await w.asPerson(p.as, async (ctx) => {
				const marks = await ctx.get(MyMarks, {});
				for (const row of [at.compras, made.crew] as never[])
					await marks.set({ workspace: row, row, mark: "pi.coding.pinned", value: true }, ctx);
			});
			await w.archive(at.casa, at.pan as never, true);
			await w.archive(at.hub, at.estudio, true);
			await browser.reload();
			await p.openRail();
			await p.isAt(w.root);
			await browser.wait(`document.querySelectorAll("[data-space]").length === 3`);
			await inRail("Plot Manager");
			await notInRail("Hogar");
			await notInRail("Revisar el deploy");
			assert.equal(
				(await p.rail()).split("Plot Manager").length - 1,
				1,
				"the other captain of that name isn't here",
			);
			await browser.wait(
				`document.querySelector("[data-working-sessions-heading]").innerText.trim().startsWith("1")`,
			);
			await browser.wait(`${label(w.root)} === "General, workspace actual: 1 trabajando"`);
			await browser.wait(`${label(at.casa)} === "Casa: 1 trabajando"`);
			await shot(`03-${name}-con-otros-dos`);
			await browser.click("[data-coding-archive-fold]");
			await inRail("Archivada de Root");
			await notInRail("Receta de pan\nen Casa");
			assert.ok(!(await p.rail()).includes("Estudio"));
			assert.equal(
				await browser.evaluate(
					`[...document.querySelectorAll("[data-coding-archived-row]")].filter((row) => row.checkVisibility()).length`,
				),
				1,
			);
			await shot(`04-${name}-archivo`);
			await browser.click("[data-coding-archive-fold]");

			// Made here, it is in Root.
			await browser.click("[data-coding-new]");
			await browser.wait(`location.href.includes("~new/${w.root}")`);
			if (viewport.phone) {
				await says("Captains y proyectos");
				await shot("05-celular-inicio");
				await p.openRail();
			}
			await p.isAt(w.root);

			// A captain goes from here to a workspace and back, and so does a session, from their own menus.
			const move = async (row: string, to: string) => {
				await p.rowAct(row, "ram4.workspaces.move");
				await has(`[data-space-to="${to}"]`);
				await browser.click(`[data-space-to="${to}"]`);
				await browser.wait(`document.querySelector("[data-space-move-go]")?.disabled === false`);
				if (to === w.root) await shot(`06-${name}-mover-de-vuelta`);
				await browser.click("[data-space-move-go]");
				await gone("[data-space-move-go]");
			};
			const captain = `[data-captains] [data-coding-row="${made.plot.home}"]`;
			await move(captain, at.casa);
			await notInRail("Plot Manager");
			assert.equal((await w.path(made.crew as never))[2], at.casa);
			await browser.click(`[data-space="${at.casa}"]`);
			await browser.wait(`location.pathname.endsWith("${at.casa}")`);
			await p.openRail();
			await p.isAt(at.casa);
			await inRail("Plot Manager");
			await move(captain, w.root);
			await notInRail("Plot Manager");
			assert.deepEqual(await w.path(made.crew as never), [w.root, made.plot.home, made.crew]);
			await browser.click(`[data-space="${w.root}"]`);
			await browser.wait(`location.pathname.endsWith("${w.root}")`);
			await p.openRail();
			await p.isAt(w.root);
			await inRail("Plot Manager");
			assert.deepEqual(p.errors(), []);
		} finally {
			await p.end();
		}
	});

it(
	"takes a Pi with everything in Root to its first workspace, then edits, archives and deletes",
	{ skip },
	async () => {
		const p = await start(DESKTOP, async (w) => {
			const plot = await w.captain(w.root, "Plot Manager");
			const crew = await w.session(plot.home, "Worker #57");
			await w.captain(w.root, "Hogar");
			const pan = await w.session(w.root, "Receta de pan");
			await facts(w, pan, "working");
			return { made: { plot, crew, pan } };
		});
		const { browser, w, made, has, gone, says, inRail, notInRail, act, shot } = p;
		const name = NAME;
		try {
			await p.openCoding();
			await p.isAt(w.root);
			await inRail("Plot Manager");
			await act("create");
			await has(name);
			await browser.type(name, "Oficina");
			await browser.click('[data-icon="robot"]');
			await browser.settled("[data-space-save]");
			await shot("02-escritorio-crear");
			await browser.click("[data-space-save]");
			await browser.wait(`document.querySelector("[data-space][aria-current]")?.dataset.space !== "${w.root}"`);
			await notInRail("Plot Manager");
			const first = (await p.current())!;
			assert.deepEqual((await w.path(made.pan as never)).length, 2, "creating moves nothing");

			await act("bring");
			await has("[data-space-bring]");
			await shot("03-escritorio-traer-lo-existente");
			await browser.click("[data-space-bring]");
			await gone("[data-space-bring]");
			await inRail("Plot Manager");
			await inRail("Hogar");
			await browser.wait(`document.querySelector("[data-working-sessions]").innerText.includes("Receta de pan")`);
			assert.equal((await w.path(made.crew as never))[2], first);
			await browser.click("[data-spaces-menu]");
			await has('[data-spaces-act="create"]');
			assert.equal(
				await browser.evaluate(`document.querySelector('[data-spaces-act="bring"]')`),
				null,
				"nothing left",
			);
			await shot("04-escritorio-todo-en-el-primero");
			await browser.escape();
			await gone("[data-spaces-act]");

			// Edited: its name, icon and colour, seen at once.
			await act("edit");
			await has(name);
			await p.retype(name, "Trabajo");
			await browser.click('[data-icon="code"]');
			await browser.click('[aria-pressed][data-color="violet"]');
			await browser.click("[data-space-save]");
			await gone("[data-space-save]");
			await browser.wait(`document.querySelector("[data-space][aria-current]").innerText.includes("Trabajo")`);
			await has('[data-space][aria-current] [data-color="violet"]');

			// A full one is not deleted: it says why.
			await act("remove");
			await has('[data-space-confirm="remove"]');
			await browser.evaluate(
				`[...document.querySelectorAll('[data-space-confirm="remove"] button')].find((b) => b.innerText.trim() === "Eliminar").setAttribute("data-yes", "")`,
			);
			await browser.click("[data-yes]");
			await says("Este workspace no está vacío");
			await shot("05-escritorio-eliminar-con-cosas");
			await browser.escape();
			await gone("[data-space-confirm]");

			// Another from the menu; empty, it is deleted, and the page goes to the one left.
			await act("create");
			await has(name);
			await browser.type(name, "Prueba");
			await browser.click("[data-space-save]");
			await browser.wait(
				`document.querySelector("[data-space][aria-current]")?.innerText.includes("Prueba") === true`,
			);
			await notInRail("Plot Manager");
			const confirm = async (kind: "remove" | "archive", label: string) => {
				await act(kind);
				await has(`[data-space-confirm="${kind}"]`);
				await browser.evaluate(
					`[...document.querySelectorAll('[data-space-confirm] button')].find((b) => b.innerText.trim() === "${label}").setAttribute("data-yes", "")`,
				);
				await browser.settled("[data-yes]");
				if (kind === "archive") await shot("06-escritorio-archivar");
				await browser.click("[data-yes]");
				await gone("[data-space-confirm]");
			};
			await confirm("remove", "Eliminar");
			await p.isAt(first as never);
			assert.equal(await browser.evaluate(`document.querySelectorAll("[data-space]").length`), 2);

			// Archived with all it holds, and back.
			await confirm("archive", "Archivar");
			await p.isAt(w.root);
			await notInRail("Plot Manager");
			await act("archived");
			await has(`[data-space-restore="${first}"]`);
			await shot("07-escritorio-archivados");
			await browser.click(`[data-space-restore="${first}"]`);
			await p.isAt(first as never);
			await inRail("Plot Manager");
			assert.deepEqual(p.errors(), []);
		} finally {
			await p.end();
		}
	},
);

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`shows each workspace its own, follows links and remembers the last, ${name}`, { skip }, async () => {
		const p = await start(viewport, async (w) => ({ made: await three(w) }));
		const { browser, w, made, has, says, inRail, notInRail, shot } = p;
		try {
			await p.openAt(made.deploy as never);
			await p.openRail();
			await p.isAt(made.trabajo);
			await inRail("Plot Manager");
			await notInRail("Hogar");
			await browser.wait(
				`document.querySelector("[data-working-sessions]").innerText.includes("Revisar el deploy")`,
			);
			assert.ok(!(await p.rail()).includes("Compras"));
			// Never by colour alone: each icon is named, says what its space asks for, and marks it with a shape.
			const label = (space: string) =>
				browser.evaluate<string>(`document.querySelector('[data-space="${space}"]').getAttribute("aria-label")`);
			await browser.wait(`document.querySelector('[data-space="${made.estudio}"]').dataset.status === "failed"`);
			assert.equal(await label(made.casa), "Casa: 1 trabajando");
			assert.equal(await label(made.trabajo), "Trabajo, workspace actual: 1 falló · 1 trabajando");
			assert.equal(
				await browser.evaluate(`document.querySelector('[data-space="${made.estudio}"]').innerText.trim()`),
				"!",
			);
			await shot(`10-${name}-tres`);
			await browser.click("[data-spaces-menu]");
			await has("[data-spaces-act]");
			await shot(`11-${name}-menu`);
			await browser.click(`[data-space-item="${made.casa}"]`);
			await browser.wait(`location.pathname.endsWith("${made.casa}")`);
			if (viewport.phone) {
				await has(`[data-space-start="${made.casa}"]`);
				// The drawer closed: its start screen says what is in it.
				await says("Receta de pan");
				await says("Hogar");
				await shot("12-celular-inicio-del-workspace");
				await browser.click(`[data-space-inside="${made.hogar.home}"]`);
				await browser.wait(`location.pathname.endsWith("${made.hogar.home}")`);
				await browser.back();
				await has(`[data-space-start="${made.casa}"]`);
			}
			await p.openRail();
			await inRail("Hogar");
			await notInRail("Plot Manager");
			await shot(`13-${name}-casa`);

			// Reloaded, and opened again with no address: still there.
			await browser.reload();
			await p.openRail();
			await p.isAt(made.casa);
			await p.openCoding();
			await browser.wait(`location.pathname.endsWith("${made.casa}")`);

			if (!viewport.phone) {
				// What is made from the sidebar is made here.
				await browser.click("[data-coding-new]");
				await browser.wait(`location.pathname.includes("~new") || location.href.includes("~new")`);
				assert.ok((await browser.evaluate<string>("location.href")).includes(`~new/${made.casa}`));
				await p.isAt(made.casa);

				// Another tab in another workspace: neither moves the other, reloaded or not.
				await p.openAt(made.casa);
				await p.isAt(made.casa);
				await browser.evaluate(
					`void (window.other = window.open("/at/w/${made.estudio}?app=pi.coding.app", "other", "width=1200,height=800"))`,
				);
				const other = (code: string) =>
					`window.other.document.querySelector("[data-space][aria-current]")?.dataset.space ${code}`;
				await browser.wait(other(`=== "${made.estudio}"`));
				assert.equal(await p.current(), made.casa);
				await browser.evaluate("window.other.before = true; void window.other.location.reload()");
				await browser.wait("window.other.before === undefined");
				await browser.wait(other(`=== "${made.estudio}"`));
				await browser.click(`[data-space="${made.trabajo}"]`);
				await p.isAt(made.trabajo);
				await browser.wait(other(`=== "${made.estudio}"`));
				await browser.evaluate("void window.other.close()");

				// Global settings are Root's: the way back is to the workspace.
				await browser.click("[data-coding-pi-settings]");
				await has("[data-coding-pi-settings=on]");
				await browser.click("[data-coding-pi-settings]");
				await browser.wait(`location.pathname.endsWith("${made.trabajo}")`);

				// The main one, a press away like any other, and the page goes on in it.
				await browser.click(`[data-space="${w.root}"]`);
				await browser.wait(`location.pathname.endsWith("${w.root}")`);
				await p.isAt(w.root);
				await notInRail("Hogar");
				await notInRail("Plot Manager");
				await p.openCoding();
				await p.isAt(w.root);
				await browser.wait(`document.querySelector("[data-spaces-hub]") !== null`);
				assert.equal(
					await browser.evaluate(`document.querySelector("[data-spaces-hub]").checkVisibility()`),
					false,
				);

				// The keyboard alone.
				await browser.evaluate(`document.querySelector('[data-space="${made.estudio}"]').focus()`);
				await browser.enter();
				await p.isAt(made.estudio);
			}
			assert.deepEqual(p.errors(), []);
		} finally {
			await p.end();
		}
	});

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`holds many workspaces with long names, ${name}`, { skip }, async () => {
		const p = await start(
			viewport,
			async (w) => {
				const names = ["Casa", "Trabajo", "Estudio", "Plataforma de datos", "Clientes", "Finanzas", "Viajes"];
				const looks = [
					["home", "green"],
					["code", "violet"],
					["book", "amber"],
					["chart", "teal"],
					["people", "pink"],
					["key", "gray"],
					["world", "blue"],
				] as const;
				const spaces = [];
				for (const [at, each] of names.entries()) spaces.push(await w.space(each, ...looks[at]!));
				const long = await w.space(
					"Migración de la infraestructura del cliente más grande de todo el año",
					"bolt",
					"red",
				);
				const last = await w.space("Archivo histórico", "calendar", "gray");
				await facts(w, (await w.session(last, "Algo que falló")) as never, "failed");
				return { made: { spaces, long, last } };
			},
			"dark",
		);
		const { browser, made, has, shot } = p;
		try {
			await p.openAt(made.long);
			await p.openRail();
			await p.isAt(made.long);
			const nav = "nav:has(> ul [data-space])";
			await browser.wait(`document.querySelector("[data-spaces-menu]").innerText.includes("+")`);
			assert.ok(await p.wide(nav), "nothing is wider than the sidebar");
			const shown = await browser.evaluate<number>(`document.querySelectorAll("[data-space]").length`);
			assert.equal(
				await browser.evaluate(`document.querySelector("[data-spaces-menu]").innerText.trim().split(/\\s/)[0]`),
				`+${10 - shown}`,
			);
			await browser.wait(
				`document.querySelector("[data-spaces-menu]").getAttribute("aria-label").includes("1 falló")`,
			);
			const names = await browser.evaluate<string[]>(
				`[...document.querySelectorAll("${nav.replace(/"/g, '\\"')} button")].map((b) => b.getAttribute("aria-label") ?? "")`,
			);
			assert.ok(names.every((each) => each !== ""));
			await shot(`20-${name}-muchos`);
			await browser.click("[data-spaces-menu]");
			await has("[data-spaces-act]");
			assert.equal(await browser.evaluate(`document.querySelectorAll("[data-space-item]").length`), 10);
			await shot(`21-${name}-muchos-menu`);
			await browser.click(`[data-space-item="${made.last}"]`);
			await browser.wait(`location.pathname.endsWith("${made.last}")`);
			await p.openRail();
			await p.isAt(made.last);
			if (!viewport.phone) {
				await browser.click("[data-coding-rail-collapse]");
				if (p.changed) {
					// Hidden whole; the pointer at the edge brings it back over the page, with the spaces in their row.
					await browser.wait(
						`!document.querySelector("[data-space]").checkVisibility({ visibilityProperty: true })`,
					);
					await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 400, y: 400 });
					await browser.call("Input.dispatchMouseEvent", { type: "mouseMoved", x: 2, y: 400 });
					await browser.wait(
						`document.querySelector("[data-space]").checkVisibility({ visibilityProperty: true })`,
					);
					await browser.settled("[data-spaces-menu]");
					assert.equal(await browser.evaluate(`document.querySelectorAll("[data-space]").length`), shown);
					assert.ok(await p.wide(nav));
				} else await browser.wait(`document.querySelectorAll("[data-space]").length === 5`);
				await p.isAt(made.last);
				await shot("22-escritorio-contraida");
			}
			assert.deepEqual(p.errors(), []);
		} finally {
			await p.end();
		}
	});

for (const [name, viewport] of [
	["escritorio", DESKTOP],
	["celular", PHONE],
] as const)
	it(`leaves the foot and the row buttons as this Pi has them, ${name}`, { skip }, async (test) => {
		const p = await start(viewport, async (w) => ({ made: await three(w) }));
		const { browser, made, has, inRail, notInRail, shot } = p;
		try {
			await p.openAt(made.casa);
			await p.openRail();
			await p.isAt(made.casa);
			// Pi's own foot, whole and above the spaces; its things switch goes through its three states.
			assert.ok(
				await browser.evaluate(
					`document.querySelector("[data-coding-rail-foot]").nextElementSibling === document.querySelector("[data-spaces-slot]")`,
				),
			);
			const things = `document.querySelector("[data-coding-things-switch]").dataset.codingThingsSwitch`;
			const first = await browser.evaluate<string>(things);
			const turns = ["none", "content", "all"];
			for (let at = 1; at <= 3; at++) {
				await browser.click("[data-coding-things-switch]");
				await browser.wait(`${things} === "${turns[(turns.indexOf(first) + at) % 3]}"`);
			}
			if (!p.changed) return test.diagnostic("no row controls in this Pi");
			// Working sessions as Rama has it: a chat put to sleep and one archived from their rows.
			const row = `[data-coding-places] [data-coding-item="${made.pan}"]`;
			if (!viewport.phone) await p.hover(`${row} a`);
			await has(`${row} [data-sleep-button]`);
			await shot(`16-${name}-botones-de-fila`);
			await browser.click(`${row} [data-sleep-button]`);
			await browser.type("[data-sleep-duration]", "");
			await browser.click("[data-sleep-submit]");
			await browser.wait(`document.querySelector("[data-sleeping-sessions-heading]").innerText.includes("1")`);
			await browser.wait(`document.querySelector('${row}')?.checkVisibility() !== true`);
			await browser.click(`[data-sleeping-sessions] button[aria-expanded]`);
			await has(`[data-sleeping-item="${made.pan}"]`);
			await shot(`17-${name}-durmiendo`);
			await browser.click(`[data-space="${made.trabajo}"]`);
			await browser.wait(`location.pathname.endsWith("${made.trabajo}")`);
			await p.openRail();
			await p.isAt(made.trabajo);
			await inRail("Revisar el deploy");
			await browser.wait(
				`document.querySelector("[data-sleeping-sessions-heading]").innerText.trim().startsWith("0")`,
			);
			const deploy = `[data-working-sessions] [data-coding-row="${made.deploy}"]`;
			await browser.evaluate(
				`document.querySelector('${deploy}').closest("li").querySelector('[aria-label^="Archivar"]').setAttribute("data-archive-it", "")`,
			);
			if (!viewport.phone) await p.hover(deploy);
			await browser.click("[data-archive-it]");
			await browser.wait(`document.body.innerText.includes("¿Archivar «Revisar el deploy»?")`);
			await browser.evaluate(
				`[...document.querySelectorAll("[role=dialog] button, [role=alertdialog] button")].findLast((b) => b.innerText.trim() === "Archivar").setAttribute("data-yes", "")`,
			);
			await browser.click("[data-yes]");
			await notInRail("Revisar el deploy");
			assert.deepEqual(p.errors(), []);
		} finally {
			await p.end();
		}
	});

it("counts what waits for the person: a question in the Inbox and an answer not read", { skip }, async () => {
	const p = await start(DESKTOP, async (w) => {
		const made = await three(w);
		await w.asServer(async (ctx) =>
			(await ctx.get(Things, {})).raise(
				{
					type: Question.name,
					input: { question: "¿Compro pan?" },
					why: "Falta para mañana.",
					workspace: made.hogar.home,
					by: { kind: "plugin", plugin: "ram4.workspaces" as never },
				},
				ctx,
			),
		);
		return { made };
	});
	const { browser, w, made, shot } = p;
	const label = (space: string) => `document.querySelector('[data-space="${space}"]').getAttribute("aria-label")`;
	try {
		await p.openAt(made.trabajo);
		await browser.wait(`${label(made.casa)} === "Casa: 1 te necesita · 1 trabajando"`);
		// Seen once, then answered again while the person is elsewhere.
		await w.asPerson(p.as, async (ctx) =>
			(await ctx.get(MyMarks, {})).set({ workspace: made.pan, row: made.pan, mark: ReadAt.name, value: 1 }, ctx),
		);
		await w.say(made.pan, "¿Cuánta harina?");
		await browser.wait(`${label(made.casa)} === "Casa: 2 te necesitan · 1 trabajando"`);
		assert.equal(
			await browser.evaluate(`document.querySelector('[data-space="${made.casa}"]').innerText.trim()`),
			"2",
		);
		await shot("14-escritorio-te-necesita");
		assert.deepEqual(p.errors(), []);
	} finally {
		await p.end();
	}
});

it("leads a captain inside a workspace: made from its sidebar, its panel, its crew", { skip }, async () => {
	const p = await start(DESKTOP, async (w) => {
		const made = await three(w);
		await made.plot.lead((work, ctx) => work.issue({ title: "Pantalla de login" }, ctx));
		return { made };
	});
	const { browser, w, made, has, says, shot } = p;
	try {
		await p.openAt(made.plot.home);
		await p.isAt(made.trabajo);
		await has(`[data-captain-screen="${made.plot.home}"]`);
		await says("Pantalla de login");
		// Once in the sidebar: in its own section, not in the tree too.
		assert.equal((await p.rail()).split("Plot Manager").length - 1, 1);
		await shot("30-escritorio-captain-en-workspace");
		await browser.click('[data-captain-issue-row="1"]');
		await has("[data-captain-issue]");
		await browser.click("[data-captain-issue-full]");
		await browser.reload();
		await has('[data-captain-issue-full="on"]');
		await p.isAt(made.trabajo);
		await browser.click("[data-captain-issue-back]");
		await has('[data-captain-issue-row="1"]');
		if (p.real.side.length > 0) {
			await p.openAt(made.deploy as never);
			await browser.click("[data-coding-add]");
			await browser.wait(`document.querySelector("[data-coding-add-item]") !== null`);
			await browser.evaluate(`document.querySelector("[data-coding-add-item]").click()`);
			await browser.click("[data-side-full-button]");
			await has('[data-side-full-button="on"]');
			await p.isAt(made.trabajo);
			await shot("31-escritorio-pantalla-completa");
			await browser.escape();
			await has('[data-side-full-button="off"]');
			await p.openAt(made.plot.home);
			await p.isAt(made.trabajo);
		}
		await browser.click("[data-captains-new]");
		await has("[data-captain-make] textarea");
		await browser.settled("[data-captain-make]");
		await browser.type("[data-captain-make] textarea", "Prepara el lanzamiento.");
		await browser.click("[data-things-make-go]");
		await browser.wait(`document.querySelector("[data-captain-screen]") !== null`);
		const shown = `document.querySelector("[data-captain-screen]")?.dataset.captainScreen`;
		await browser.wait(`(${shown} ?? "${made.plot.home}") !== "${made.plot.home}"`);
		const home = await browser.evaluate<string>(shown);
		assert.deepEqual((await w.path(home as never)).slice(0, 3), [w.root, made.hub, made.trabajo]);
		await p.isAt(made.trabajo);
		assert.deepEqual(p.errors(), []);
	} finally {
		await p.end();
	}
});

it("gives a guest of one workspace that one, and offers nothing they may not do", { skip }, async () => {
	const p = await start(DESKTOP, async (w, server) => {
		const made = await three(w);
		return { made, as: await person(server, { name: "Ana", in: [made.casa] }, context) };
	});
	const { browser, made, has, inRail, shot } = p;
	try {
		await p.openAt(made.casa);
		await p.isAt(made.casa);
		await inRail("Hogar");
		assert.equal(await browser.evaluate(`document.querySelectorAll("[data-space]").length`), 1);
		await browser.click("[data-spaces-menu]");
		await has('[data-spaces-act="edit"]');
		assert.deepEqual(
			await browser.evaluate(
				`[...document.querySelectorAll("[data-spaces-act]")].map((each) => each.dataset.spacesAct)`,
			),
			["edit", "settings"],
		);
		await shot("40-escritorio-invitada");
		await browser.escape();
		await p.openAt(made.trabajo);
		await browser.wait(`document.body.innerText.includes("disponible")`);
		assert.ok(!(await browser.evaluate<string>("document.body.innerText")).includes("Plot Manager"));
	} finally {
		await p.end();
	}
});

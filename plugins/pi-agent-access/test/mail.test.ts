// With the real Mail of this repository and its server gone: a message whose text didn't come isn't one that was read.
// Mail says so only with the words it puts there (`onlyStart` in `reading.ts`): changed in one place, this fails.
import assert from "node:assert/strict";
import { it } from "node:test";
import { BACKGROUND_CONTEXT as context, idOf, ThingsList, until, withTicks } from "@earendil-works/pi-roam/v1";
import { ids, TEST_MODEL_PROVIDER, testModelProvider, testServer, within } from "@earendil-works/pi-roam/v1/testing";
import { SOURCE, scopeOf } from "../../pi-mail/scope.ts";
import { mail } from "../../pi-mail/test/imap-server.ts";
import { APP_PASSWORD, inside, ROOT as MAIL, outside } from "../../pi-mail/test/world.ts";
import { AccessKind } from "../contract.ts";
import { inEnglish } from "../reading.ts";
import { setWorld } from "../world.ts";
import { calls, model, ROOT, results, says } from "./world.ts";

it("counts as read only the messages that came", { timeout: 170_000 }, async () => {
	const out = await outside();
	const server = await testServer({ plugins: [MAIL, ROOT, TEST_MODEL_PROVIDER] }, context);
	try {
		const to = { To: "nadie.de.prueba@icloud.com" };
		for (let n = 0; n < 520; n++)
			out.icloud.arrive(mail("Ana <ana@x.example>", `Asunto ${n}`, `Texto ${n}, entero`, to));
		const w = await inside(server);
		const { kind } = await w.connect((connect, ctx) =>
			connect.password(
				{ kind: "icloud", name: "iCloud", address: to.To, others: [], password: APP_PASSWORD, from: w.pi },
				ctx,
			),
		);
		assert.equal(kind, "done");
		const { accounts } = await w.mine((all) => all[0]?.unread === 520 && !all[0].filling, "the mail");
		const inbox = { source: SOURCE, scope: scopeOf({ kind: "place", account: accounts[0]!.id, id: "inbox" }) };
		const read = (limit: number) => calls(["read", { ...inbox, unread: false, limit }]);
		let got = "";
		const faux = model(read(5), says("Leí cinco."));
		setWorld({ provider: faux.provider as never });
		const provider = await testModelProvider(server, { workspace: w.pi, by: w.owner }, context);
		await (await server.client(w.owner, context)).root(async (ctx) => {
			const { list } = await ctx.get(ThingsList, { workspace: w.pi, kind: AccessKind.name, from: "" });
			const { rows } = await until(list, (now) => now.rows.length > 0, within("the access", ctx));
			const held = await ctx.get(AccessKind.contract, { workspace: w.pi, thing: idOf(AccessKind, rows[0]!)! });
			const own = withTicks(held, "own")!;
			const line = async (answers: number) => {
				const done = await until(
					own.desk,
					({ readers }) =>
						readers[0]?.busy === false &&
						readers[0].turns.filter(({ who }) => who === "reader").length === answers,
					{ ...ctx, abortSignal: AbortSignal.timeout(90_000) },
				);
				return inEnglish(done.readers[0]!.turns.at(-1)!.reading);
			};
			const using = { provider, model: ids.model("faux-1"), thinking: "off" } as const;
			const { reader } = await own.start(
				{ captain: "", scopes: [inbox], once: false, days: 0, daily: null, ask: "Leé.", model: using },
				ctx,
			);
			const FROM = "of the 500 newest messages that Mail hands over from «Bandeja» (iCloud)";
			assert.equal(await line(1), `Read: 5 ${FROM}.`);

			out.offline(true);
			out.icloud.cutAll();
			faux.set(read(40), (asked) => {
				got = results(asked).read!;
				return says("Leí cuarenta.");
			});
			await own.say({ reader, text: "Leé cuarenta" }, ctx);
			assert.equal(
				await line(2),
				`For this question: 5 ${FROM}; of 35 others only the subject or the beginning: Mail couldn't bring them. Before: 5 ${FROM}.`,
			);
			const texts = (JSON.parse(got).messages as { text: string }[]).map(({ text }) => text);
			assert.equal(texts.length, 40);
			assert.equal(texts.filter((text) => /entero$/.test(text)).length, 5);
		}, context);
	} finally {
		setWorld(undefined);
		await server.close(context);
		await out.close();
	}
});

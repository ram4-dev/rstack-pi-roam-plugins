import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import type { ComponentProps } from "react";
import { AccessSource } from "../../pi-agent-access/source.web.ts";
import { AutomationsSource } from "../../pi-automations/source.web.ts";
import { CaptainsSource } from "../../pi-captains/source.web.ts";
import { PrsSource } from "../../pi-github-prs/source.web.ts";
import { LimitsSource } from "../../pi-limits/source.web.ts";
import { MailSource } from "../../pi-mail/source.web.ts";
import { type Source as Published, WhatsappSource } from "../../pi-whatsapp/source.web.ts";
import { ACCESS, AUTOMATIONS, CAPTAINS, LIMITS, MAIL, PRS, WHATSAPP } from "../services.ts";
import type { Source } from "../source.web.ts";

// Checked by its types (npm run check): what WhatsApp serves since 0.2.0 is a service of the Inbox as it is. Piece by
// piece, as React's types make a component's props exact.
type FeedOf<S extends Published | Source> = ComponentProps<S["Feed"]>;
type AnswerOf<S extends Published | Source> = Parameters<FeedOf<S>["onAnswer"]>[0];
const fits = {
	answer: (answer: AnswerOf<Published>): AnswerOf<Source> => answer,
	ask: (ask: Omit<FeedOf<Source>, "onAnswer">): Omit<FeedOf<Published>, "onAnswer"> => ask,
	view: (props: ComponentProps<Source["View"]>): ComponentProps<Published["View"]> => props,
	names: ({ id, name, Icon }: Published): Pick<Source, "id" | "name" | "Icon"> => ({ id, name, Icon }),
};

it("looks for WhatsApp where 0.2.0 already is, and for Mail in the same way", () => {
	assert.equal(Object.keys(fits).length, 4);
	assert.deepEqual([WHATSAPP.Registry.name, WHATSAPP.Registry.version], [WhatsappSource.name, WhatsappSource.version]);
	assert.deepEqual([MAIL.Registry.name, MAIL.Registry.version], ["ram4.mail.source", 1]);
});

const SOURCES = [
	[MAIL, MailSource, "pi-mail"],
	[CAPTAINS, CaptainsSource, "pi-captains"],
	[AUTOMATIONS, AutomationsSource, "pi-automations"],
	[LIMITS, LimitsSource, "pi-limits"],
	[ACCESS, AccessSource, "pi-agent-access"],
	[PRS, PrsSource, "pi-github-prs"],
] as const;
for (const [known, served, folder] of SOURCES)
	it(`the contract's copy in ${folder} is this one, and is looked for where it is`, () => {
		const piece = (path: string) => {
			const text = readFileSync(new URL(path, import.meta.url), "utf8");
			return text.slice(
				text.indexOf("export type SourceAct"),
				text.indexOf("\n};\n", text.indexOf("export type Source = {")),
			);
		};
		assert.ok(piece("../source.web.ts").length > 1_000);
		assert.equal(piece(`../../${folder}/source.web.ts`), piece("../source.web.ts"));
		assert.deepEqual([served.name, served.version], [known.Registry.name, known.Registry.version]);
	});

for (const folder of ["pi-mail", "pi-whatsapp"])
	it(`the server's contract in ${folder} is this one`, () => {
		const piece = (path: string) => {
			const text = readFileSync(new URL(path, import.meta.url), "utf8");
			return text.slice(text.indexOf("import { type PersonId"));
		};
		assert.ok(piece("../incoming.ts").length > 1_000);
		assert.equal(piece(`../../${folder}/inbox.contract.ts`), piece("../incoming.ts"));
	});

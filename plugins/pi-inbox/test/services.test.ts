import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { it } from "node:test";
import type { ComponentProps } from "react";
import { MailSource } from "../../pi-mail/source.web.ts";
import { type Source as Published, WhatsappSource } from "../../pi-whatsapp/source.web.ts";
import { MAIL, WHATSAPP } from "../services.ts";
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

it("Mail's copy of the contract is this one", () => {
	const piece = (path: string) => {
		const text = readFileSync(new URL(path, import.meta.url), "utf8");
		return text.slice(
			text.indexOf("export type SourceAct"),
			text.indexOf("\n};\n", text.indexOf("export type Source = {")),
		);
	};
	assert.ok(piece("../source.web.ts").length > 1_000);
	assert.equal(piece("../../pi-mail/source.web.ts"), piece("../source.web.ts"));
	assert.deepEqual([MailSource.name, MailSource.version], [MAIL.Registry.name, MAIL.Registry.version]);
});

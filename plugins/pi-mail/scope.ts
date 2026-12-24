// The name of something of a person's mail, as Agent access keeps it: `thread:<account>:<thread>` or
// `place:<account>:<place>`, the place as the page names it (a role, or `folder:<id>`).

export const SOURCE = "mail";
export type MailScope = { readonly kind: "thread" | "place"; readonly account: string; readonly id: string };

export const scopeOf = ({ kind, account, id }: MailScope): string => `${kind}:${account}:${id}`;
export function parsed(scope: string): MailScope | undefined {
	const [, kind, account, id] = /^(thread|place):([^:]+):([\s\S]+)$/.exec(scope) ?? [];
	return kind === undefined ? undefined : { kind: kind as MailScope["kind"], account: account!, id: id! };
}

// What an address is, for the page and for the server alike: one form, checked whole. What a stranger wrote in a header
// becomes one of these or nothing.

export type Someone = { readonly name: string; readonly address: string };

const LOCAL = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/;
const DOMAIN = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])$/;
/** Controls, direction marks and what doesn't show: they make a text lie about itself. */
const UNSEEN =
	// biome-ignore lint/suspicious/noControlCharactersInRegex: they are what it takes out.
	/\u034f|[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff\ufff9-\ufffb]/g;

/** `text` as an address, its domain as servers write it; `undefined`: it isn't one. */
export function addressOf(text: string): string | undefined {
	const given = text.trim().replace(/^<|>$/g, "");
	const at = given.lastIndexOf("@");
	const local = given.slice(0, at);
	const written = given.slice(at + 1);
	if (at < 1 || local.length > 64 || !LOCAL.test(local) || /[^\p{L}\p{N}\p{M}.-]/u.test(written)) return undefined;
	let domain: string;
	try {
		// Letters of another alphabet come out as `xn--…`: what looks like another name doesn't any more.
		domain = new URL(`http://${written}`).hostname;
	} catch {
		return undefined;
	}
	return DOMAIN.test(domain) && !/^[\d.]+$/.test(domain) ? `${local}@${domain}` : undefined;
}
/** A name fit to stand beside an address; `""` when it plays at being another address. */
export function nameOf(name: string, address: string): string {
	const said = name.replace(/\s+/g, " ").replace(UNSEEN, "").trim().slice(0, 100);
	return /[@<>\uff20\ufe6b]/.test(said) || said.toLowerCase() === address.toLowerCase() ? "" : said;
}
export function someoneOf({ name, address }: Someone): Someone | undefined {
	const known = addressOf(address);
	return known === undefined ? undefined : { name: nameOf(name, known), address: known };
}

/** People as they are typed or pasted: `Ana <ana@x.com>, b@y.com`; `wrong`: what is no address. */
export function peopleIn(text: string): { readonly people: Someone[]; readonly wrong: string[] } {
	const people: Someone[] = [];
	const wrong: string[] = [];
	// A comma inside quotes is of a name.
	for (const piece of text.match(/(?:"[^"]*"|[^,;\n])+/g) ?? []) {
		const each = piece.trim();
		if (each === "") continue;
		const [, name = "", inside] = /^(.*?)\s*<([^<>]*)>$/.exec(each) ?? [];
		const found = someoneOf({ name: name.replace(/^"|"$/g, ""), address: inside ?? each });
		if (found === undefined) wrong.push(each.replace(UNSEEN, "").slice(0, 200));
		else people.push(found);
	}
	return { people, wrong };
}

export const domainOf = (address: string): string => address.slice(address.lastIndexOf("@") + 1).toLowerCase();
/** Written with letters of another alphabet: it may look like one it isn't. */
export const isForeign = (address: string): boolean => /(^|\.)xn--/.test(domainOf(address));
export const isSame = (one: string, other: string): boolean => one.toLowerCase() === other.toLowerCase();
/** Each once, but for those in `not`. */
export function unlike(people: readonly Someone[], not: readonly string[] = []): Someone[] {
	const known = new Set(not.map((each) => each.toLowerCase()));
	return people.filter(({ address }) => {
		const key = address.toLowerCase();
		return known.has(key) ? false : known.add(key) !== undefined;
	});
}
export const shown = ({ name, address }: Someone): string => (name === "" ? address : `${name} <${address}>`);

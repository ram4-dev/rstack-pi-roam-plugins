// Which of a person's addresses a mail came to: what the answer will be sent from.

/** Those anyone may have one at: another address there is somebody else's. */
const EVERYONES = /^(icloud|me|mac|gmail|googlemail)\.com$/;
/** `name+tag@x` is `name@x`. */
export const plain = (address: string): string => address.toLowerCase().replace(/\+[^@]*(?=@)/, "");
export const sameAddress = (one: string, other: string): boolean => plain(one) === plain(other);
const domainOf = (address: string): string => address.split("@")[1] ?? "";

/**
 * `heard`: the addresses the mail names, the surest first (`Delivered-To`, then `To` and `Cc`). One the person wrote
 * down wins; then any other at a domain of theirs, as iCloud can take in everything sent to it; `""`: it doesn't say.
 */
export function gotAt(heard: readonly string[], mine: readonly string[]): string {
	const own = new Set(mine.map(plain));
	const domains = new Set(mine.map((address) => domainOf(plain(address))).filter((domain) => !EVERYONES.test(domain)));
	return (
		heard.find((address) => own.has(plain(address)))?.toLowerCase() ??
		heard.find((address) => domains.has(domainOf(plain(address))))?.toLowerCase() ??
		""
	);
}

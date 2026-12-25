// Where a tab has what was written and isn't kept yet: apart for each sign-in, so never another person's, and gone as
// the page is shown signed out (`server.ts`), however that came to be.

export const STASH = "ram4.mail.letter.";
/** Run by a page with no sign-in, before anything else of it. */
export const FORGET_SCRIPT = `(() => {
	try {
		for (const key of Object.keys(sessionStorage)) if (key.startsWith(${JSON.stringify(STASH)})) sessionStorage.removeItem(key);
	} catch {
		return;
	}
})();`;

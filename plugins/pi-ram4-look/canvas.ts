/** The two themes' background, as `colors.module.css` has it: what is drawn before, or outside, that sheet. */
export const CANVAS = { light: "#f3eeff", dark: "#08070f" } as const;

/**
 * Runs in the page's head, before the plugins' code: the background at once, or every load would flash Pi's own. A
 * constructed sheet: the page's policy refuses an inline `<style>`.
 */
export const CANVAS_HEAD_SCRIPT = `(() => {
	try {
		const sheet = new CSSStyleSheet();
		sheet.replaceSync("html:root{background:light-dark(${CANVAS.light},${CANVAS.dark})}");
		document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
	} catch {}
})();`;

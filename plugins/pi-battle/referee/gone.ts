// What is left in the referee's place while it is taken down: no class, so Cloudflare deletes what it kept.
export default {
	fetch: () => new Response("gone\n", { status: 410 }),
} satisfies ExportedHandler;

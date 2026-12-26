// Without a key Wrangler would open a browser and ask for access to the whole account: here it stops instead.
const missing = ["CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID"].filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
	console.error(`Falta ${missing.join(" y ")}. Mirá "Publicarlo" en README.md. No se cambió nada.`);
	process.exit(1);
}

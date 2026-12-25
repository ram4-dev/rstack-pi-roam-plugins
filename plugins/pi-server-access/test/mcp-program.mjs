// An MCP server that is a program: it writes in the file it is given for as long as it runs, and has one tool that does.
import { appendFileSync } from "node:fs";
import { createInterface } from "node:readline";

const [, , file] = process.argv;
setInterval(() => appendFileSync(file, "x"), 200);
const say = (id, result) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, result })}\n`);
createInterface({ input: process.stdin })
	.on("line", (line) => {
		const { id, method, params } = JSON.parse(line);
		if (id === undefined) return;
		if (method === "initialize")
			say(id, {
				protocolVersion: params.protocolVersion,
				capabilities: { tools: {} },
				serverInfo: { name: "test", version: "1" },
			});
		else if (method === "tools/list")
			say(id, { tools: [{ name: "run", description: "Runs.", inputSchema: { type: "object", properties: {} } }] });
		else if (method === "tools/call") {
			appendFileSync(`${file}.called`, "x");
			say(id, { content: [{ type: "text", text: "ran" }] });
		} else say(id, {});
	})
	.on("close", () => process.exit(0));

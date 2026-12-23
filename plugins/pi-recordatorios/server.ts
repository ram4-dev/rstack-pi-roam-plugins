// The `remind` command: puts a message in front of a session's agent, by this plugin and never as a person.
import { checkValue, contribute, defineFacet, invalid, obj, plugin, SessionId, type Static, str } from "@earendil-works/pi-roam/v1";
import { ServerCommands, ServerRuntime } from "@earendil-works/pi-roam/v1/server";
import { SessionControl } from "@earendil-works/pi-roam/v1/sessions";

const reminders = plugin("ram4.reminders");
const Reminder = obj({ session: SessionId, text: str({ min: 1, max: 20_000 }), id: str({ min: 1, max: 200 }) });

export default defineFacet((host) => {
	contribute(host, reminders.id("command"), (self) => {
		const runtime = self.registry(ServerRuntime);
		self.contribute(ServerCommands, {
			name: "remind",
			run: async (context, args) => {
				const wrong = checkValue(Reminder, args);
				if (wrong !== undefined) throw invalid("args", `reminders: ${wrong}`);
				const { session, text, id } = args as Static<typeof Reminder>;
				await runtime.value.host.root(async (ctx) => {
					const control = await ctx.get(SessionControl, { session });
					try {
						await control.send(
							{ text, author: { kind: "plugin", plugin: reminders.name, name: "Recordatorio" }, requestId: id },
							ctx,
						);
					} finally {
						control.release();
					}
				}, context);
				return { sent: true };
			},
		});
	});
});

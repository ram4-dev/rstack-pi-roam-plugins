// The page: the model picker with its harness and provider filters, and the Settings of each harness's provider.
import { Stack, Text } from "@earendil-works/elanor-react";
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import {
	Components, componentOf, ErrorLine, NeurologyIcon, RowList, type ThingSettingsProps, thingPage, useAction, useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, ModelsRefreshedRow, ModelsRow } from "@earendil-works/pi-roam/v1/web/providers";
import { AntigravityProvider, ClaudeCodeProvider, CodexProvider, OpenCodeProvider } from "./contract.ts";
import { ANTIGRAVITY, CLAUDE, CODEX, type HarnessFacts, OPENCODE } from "./harnesses.ts";
import { messages } from "./picker/messages.ts";
import { ModelPickerView } from "./picker/model-picker.tsx";
import { useHarnesses } from "./picker/where.ts";

const READ = ["info", "models", "modelsRefreshedAt"] as const;

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	self.contribute(Components, [componentOf(ModelPicker, ModelPickerView, { replaces: true })]);
	const page = { icon: NeurologyIcon, views: [], configuration: true } as const;
	thingPage(self, ClaudeCodeProvider, {
		...page,
		title: messages.message("claudeKind"),
		settings: { component: (props) => <Settings {...props} facts={CLAUDE} />, read: READ },
	});
	thingPage(self, CodexProvider, {
		...page,
		title: messages.message("codexKind"),
		settings: { component: (props) => <Settings {...props} facts={CODEX} />, read: READ },
	});
	thingPage(self, OpenCodeProvider, {
		...page,
		title: messages.message("openCodeKind"),
		settings: { component: (props) => <Settings {...props} facts={OPENCODE} />, read: READ },
	});
	thingPage(self, AntigravityProvider, {
		...page,
		title: messages.message("antigravityKind"),
		settings: { component: (props) => <Settings {...props} facts={ANTIGRAVITY} />, read: READ },
	});
});

/** What the four kinds' Settings share: all but whose thing it is. */
type Props = Omit<ThingSettingsProps<typeof AntigravityProvider, typeof READ>, "thing"> & { readonly facts: HarnessFacts };

function Settings({
	held,
	readOnly,
	workspace,
	facts,
}: Props) {
	const { t } = useMessages(messages);
	const { info, models, modelsRefreshedAt } = held.data;
	const refresh = readOnly ? undefined : held.can.manage?.refreshModels;
	const action = useAction(held.can.manage);
	const { machines } = useHarnesses(workspace);
	return (
		<Stack align="stretch" gap="small">
			<Text>{t("settingsHint", facts.name, facts.signIn)}</Text>
			<RowList>
				{(machines ?? []).map(({ machine, name, harnesses }) => {
					const there = harnesses.find(({ harness }) => harness === facts.id);
					return (
						<ValueRow
							key={machine}
							label={name}
							value={
								there === undefined
									? t("checkingShort")
									: there.status === "ready"
										? t("ready", there.version)
										: there.status === "failed"
											? there.detail
											: t("statusShort", there.status)
							}
						/>
					);
				})}
			</RowList>
			<RowList>
				<ModelsRow models={models.rows} providerName={info.providerName} />
				<ModelsRefreshedRow
					refreshedAt={modelsRefreshedAt}
					refresh={refresh && { pending: action.pending, run: () => action.run((ctx) => refresh({}, ctx)) }}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

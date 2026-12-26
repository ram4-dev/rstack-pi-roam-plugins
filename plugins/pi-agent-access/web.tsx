import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { type ThingViewProps, thingPage } from "@earendil-works/pi-roam/v1/web";
import { AccessKind, AccessView } from "./contract.ts";
import { MailAgentParts } from "./mail.web.ts";
import { messages } from "./messages.ts";
import { AccessIcon, Overview, PARTS } from "./parts.tsx";
import { SOURCE } from "./source.tsx";
import { AccessSource } from "./source.web.ts";

/** The same as a message plugin shows, for who comes by the thing itself. */
const Whole = ({ workspace }: ThingViewProps<typeof AccessKind, readonly []>) => <Overview workspace={workspace} />;

export default defineFacet((host, self) => {
	host.serve(AccessSource, { compose: ([first]) => first?.value });
	self.contribute(AccessSource, SOURCE);
	thingPage(self, AccessKind, {
		title: messages.message("access"),
		icon: AccessIcon,
		views: [{ id: AccessView, title: messages.message("access"), area: "main", component: Whole, read: [] }],
	});
	self.contribute(MailAgentParts, PARTS);
	self.contribute(Translations, messages.translations);
});

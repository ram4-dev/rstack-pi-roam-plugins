// What a workspace is in the tree: Pi › Workspaces (the hub, one) › Casa (a space) › its captains, projects and
// sessions. The hub opens with this plugin's app and a space with the coding app: an app is rooted at the top of the
// run of places naming it, and the hub ends Pi's run, so the coding app roots its whole sidebar at the space.
import {
	anyOf,
	attention,
	bool,
	defineSummary,
	editor,
	int,
	method,
	nul,
	obj,
	opt,
	Server,
	str,
	union,
	unread,
	viewer,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { ReadAt, SessionSummary, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { workspacesPlugin } from "./plugin.ts";

export const WorkspacesApp = workspacesPlugin.app("app");
export const SpaceView = workspacesPlugin.view("space");

/** A space's icon and colour, by name (`looks.tsx`); a name the page doesn't know draws the first. */
export const LookFields = { icon: str({ max: 40 }), color: str({ max: 40 }) };
const LookInput = obj({ icon: opt(LookFields.icon), color: opt(LookFields.color) });

/** The one place holding every space. No one makes it or a space by hand: `Spaces` does, so each is where it belongs. */
export const Hub = workspacesPlugin.workspace("hub", {
	leaf: false,
	input: obj({}),
	showsThings: true,
});

/** A space: what the person calls a workspace. Its row carries its look, so no list holds anything per space. */
export const Space = workspacesPlugin.workspace("space", {
	leaf: false,
	input: LookInput,
	showsThings: true,
	summary: defineSummary({ version: 1, schema: obj(LookFields), fields: [] }),
});

/** Where a space's look lives: a fixed thing in it, so Pi's roles decide who changes it and it goes with the space. */
export const LookKind = workspacesPlugin.thing("look", {
	version: 1,
	input: LookInput,
	state: LookFields,
	methods: { set: method(obj(LookFields)) },
	ticks: {
		read: { label: messages.message("tickRead"), gives: ["icon", "color"], atLeast: viewer },
		edit: { label: messages.message("tickEdit"), gives: ["read", "set"], atLeast: editor },
	},
});

/** The sessions below a place that work, failed, or answered something the viewer hasn't read. */
export const Asking = workspacesPlugin.selection("asking", {
	kinds: [SessionWorkspace],
	depth: "below",
	where: anyOf(attention("working", "failed", "needs-you"), unread(ReadAt, SessionSummary.field("answeredAt"))),
	sort: [{ by: "touchedAt", dir: "desc" }],
});

/** What the page asks the server for, as the person asking: their roles decide. */
export const Spaces = workspacesPlugin.remote("spaces", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	methods: {
		/** Whether this person may make a space (Editor of the hub, of Root while there is none). */
		mayCreate: method(obj({}), bool()),
		/** Makes a space, and first the hub that holds them all if there is none. */
		create: method(obj({ name: str({ min: 1, max: 200 }), ...LookFields }), obj({ space: WorkspaceId })),
		/** Deletes a space with nothing in it; with anything, archived or not theirs to see included, it is refused. */
		remove: method(obj({ space: WorkspaceId })),
	},
});

const MainLook = obj({ name: str({ max: 200 }), ...LookFields });
/**
 * The space that is always there: Root itself, for what is in no other. Its name (`""`: the word for it in the
 * reader's language), icon and colour are this plugin's own, so Root stays as Pi has it.
 */
export const MainSpace = workspacesPlugin.remote("main", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	/** Moves with each change; what changed is asked for, since it is for those let in on Root alone. */
	state: { changed: int() },
	methods: {
		/** `null`: this person isn't let in on Root. */
		read: method(obj({}), union([MainLook, nul()])),
		set: method(MainLook),
	},
});

// Pi's server between the page and the machine that has Hex. A take belongs to the person who began it and lives in
// memory: it ends with its text, with a failure (the page keeps the recording and asks again), or when they leave.
import { randomUUID } from "node:crypto";
import {
	type Admission,
	type AdmitSelf,
	allow,
	BACKGROUND_CONTEXT,
	type Context,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	type Host,
	invalid,
	type PiRoamPrincipal,
	type Watchable,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { callerOfPrincipal, givesTo, ServerRuntime, Things } from "@earendil-works/pi-roam/v1/server";
import {
	MachineConnections,
	type MachineKeep,
	machineAnswer,
	machineAvailable,
	reachMachine,
} from "@earendil-works/pi-roam/v1/server/environments";
import { Preferences } from "@earendil-works/pi-roam/v1/server/preferences";
import { braked } from "./brake.ts";
import { Dictation, type Heard, MOST_SECONDS, RATE, Setup, Vocabulary, type Why } from "./contract.ts";
import { type Env, modelsOf, NoDictation, Take } from "./machine.ts";
import { dictationPlugin } from "./plugin.ts";
import { withTerms } from "./vocabulary.ts";
import { wavOf } from "./wav.ts";

type Root = Ctx<PiRoamPrincipal>;
type Pi = { readonly host: Pick<Host<PiRoamPrincipal>, "root">; readonly keep: MachineKeep };
type Open = { readonly machine: MachineId; readonly take: Take };
type Recording = {
	readonly machines: readonly MachineId[];
	readonly clean: boolean;
	readonly parts: Buffer[];
	samples: number;
	/** The machine that answered, or why the first didn't. */
	open: Promise<Open | NoDictation>;
	/** A take nobody finished or dropped goes. */
	readonly forget: ReturnType<typeof setTimeout>;
};

/** A person records one thing at a time; a second page of theirs may too. */
const MOST_OPEN = 3;
const FORGET_MS = (MOST_SECONDS + 5 * 60) * 1_000;
const whyOf = (error: unknown): Exclude<Why, "none"> => (error instanceof NoDictation ? error.why : "failed");

export default defineFacet((host, facet) => {
	facet.contribute(Preferences, [Setup, Vocabulary]);
	let pi: (() => Pi) | undefined;
	contribute(host, dictationPlugin.id("server"), (self) => {
		const runtime = self.registry(ServerRuntime);
		const connections = self.registry(MachineConnections);
		pi = () => ({ host: runtime.value.host, keep: connections.value });
	});

	host.serve(
		Dictation,
		({ workspace }, principal, _admitted, self) => {
			/** Connects to `machine`, once more checked: only one the caller may use here. */
			const reach = (machine: MachineId) => async (context: Context) => {
				if (pi === undefined) return undefined;
				const { host, keep } = pi();
				return host.root(async (root: Root) => {
					const things = await root.get(Things, {});
					const caller = callerOfPrincipal(principal);
					const answer = await machineAnswer(things, workspace, machine, caller, root);
					if (!machineAvailable(caller, answer)) throw new NoDictation("noAccess");
					const there = await reachMachine(things, keep, workspace, machine, root);
					return there?.platform === "posix" ? (there.env as unknown as Env) : undefined;
				}, context);
			};
			const recordings = new Map<string, Recording>();
			const opening = async (machines: readonly MachineId[], clean: boolean): Promise<Open | NoDictation> => {
				let first: NoDictation | undefined;
				for (const machine of machines)
					try {
						return { machine, take: await Take.open(reach(machine), clean, BACKGROUND_CONTEXT) };
					} catch (error) {
						first ??= new NoDictation(whyOf(error));
					}
				return first!;
			};
			const end = async (id: string): Promise<void> => {
				const recording = recordings.get(id);
				if (recording === undefined) return;
				recordings.delete(id);
				clearTimeout(recording.forget);
				recording.parts.length = 0;
				const open = await recording.open;
				if (!(open instanceof NoDictation)) await open.take.close(BACKGROUND_CONTEXT);
			};
			self.open(
				async () => undefined,
				() => {
					for (const id of recordings.keys()) void end(id);
				},
			);
			const recordingOf = (id: string) => {
				const recording = recordings.get(id);
				if (recording === undefined) throw invalid("args", "dictation: no such take");
				return recording;
			};
			const heard = (machine: MachineId, given: Partial<Heard>): Heard => ({
				...{ why: "none", machine, raw: "", text: "", removed: [] },
				...given,
			});
			return {
				begin: async ({ machines, clean }) => {
					if (recordings.size >= MOST_OPEN) await end(recordings.keys().next().value!);
					const take = randomUUID();
					const forget = setTimeout(() => void end(take), FORGET_MS);
					forget.unref();
					const open = opening(machines, clean);
					recordings.set(take, { machines, clean, parts: [], samples: 0, open, forget });
					return { take };
				},
				opened: async ({ take }) => {
					const { open, machines } = recordingOf(take);
					const there = await open;
					return there instanceof NoDictation
						? { why: there.why, machine: machines[0]! }
						: { why: "none", machine: there.machine };
				},
				record: async ({ take, from, samples }) => {
					const recording = recordingOf(take);
					const part = Buffer.from(samples, "base64");
					if (from !== recording.samples || part.length % 2 === 1)
						throw invalid("args", "dictation: samples missing");
					if (from + part.length / 2 > (MOST_SECONDS + 5) * RATE) throw invalid("args", "dictation: too long");
					recording.parts.push(part);
					recording.samples += part.length / 2;
					return null;
				},
				finish: async ({ take, model, language, terms }, ctx) => {
					const recording = recordingOf(take);
					const { machines, clean } = recording;
					const wav = wavOf(recording.parts, RATE);
					try {
						// One that fell asleep since is asked once more, and then the other.
						let open = await recording.open;
						if (open instanceof NoDictation || !open.take.alive) {
							recording.open = opening(machines, clean);
							open = await recording.open;
						}
						if (open instanceof NoDictation) return heard(machines[0]!, { why: open.why });
						let raw: string;
						try {
							raw = await open.take.hear(wav, model, language, ctx);
						} catch (error) {
							const rest = machines.slice(machines.indexOf(open.machine) + 1);
							if (rest.length === 0) throw error;
							await open.take.close(BACKGROUND_CONTEXT);
							recording.open = opening(rest, clean);
							open = await recording.open;
							if (open instanceof NoDictation) throw error;
							// The model chosen is of the first; the other uses its own.
							raw = await open.take.hear(wav, "", language, ctx);
						}
						const said = withTerms(raw, terms);
						const actions =
							clean && language === "es" && said !== "" ? await open.take.actions(said, ctx) : undefined;
						const cleaned = actions === undefined ? { text: said, removed: [] } : braked(said, actions);
						return heard(open.machine, { raw: said, text: cleaned.text, removed: [...cleaned.removed] });
					} catch (error) {
						return heard(machines[0]!, { why: whyOf(error) });
					} finally {
						void end(take);
					}
				},
				drop: async ({ take }) => {
					void end(take);
					return null;
				},
				models: async ({ machine }, ctx) => {
					try {
						const env = await reach(machine)(ctx);
						if (env === undefined) throw new NoDictation("asleep");
						const models = await modelsOf(env, ctx);
						return { why: "none", models: models.map((each) => ({ ...each, languages: [...each.languages] })) };
					} catch (error) {
						return { why: whyOf(error), models: [] };
					}
				},
			};
		},
		{ admit: admitPerson },
	);
});

const HERE: Admission<Record<string, never>> = allow({});
const NOT_HERE: Admission<never> = deny("dictation: people present here only");

function admitPerson(
	{ workspace }: { readonly workspace: WorkspaceId },
	principal: PiRoamPrincipal,
	self: AdmitSelf,
): Watchable<Admission<Record<string, never>>> {
	if (principal.kind !== "person") return constant(NOT_HERE);
	const answers = givesTo(self, workspace, callerOfPrincipal(principal));
	return self.derive([answers], ([answers]) => (Object.hasOwn(answers, workspace) ? HERE : NOT_HERE));
}

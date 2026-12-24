// What choosing a machine on the start screen does, and what is taken for that screen's location.
import assert from "node:assert/strict";
import { it } from "node:test";
import { createElement } from "react";
import { machineOf, pickOf, type StartChoice, sameStart, startChoiceOf } from "../picker/start-choice.ts";

const onChange = () => {};
const onPick = () => {};
const scratch = (machine: string) => ({ kind: "scratch", machine });
const folder = (machine: string, path = "/repo") => ({ kind: "folder", location: { machine, folder: path } });
const start = (value: unknown, preset?: unknown) =>
	({
		workspace: "w1",
		value,
		onChange,
		...(preset === undefined ? {} : { preset: { value: preset, onPick } }),
	}) as unknown as StartChoice;
const pick = (from: StartChoice, machine: string) => pickOf(from, machine as never, "casa" as never);

it("a machine gives a new folder, and the project's own machine its folder back", () => {
	assert.equal(machineOf(null, "casa" as never), "casa");
	assert.equal(pick(start(null), "casa"), "current");
	assert.equal(pick(start(null), "taller"), "scratch");
	assert.equal(pick(start(folder("casa", "/otra"), folder("casa")), "casa"), "current");
	assert.equal(pick(start(scratch("taller"), folder("casa")), "casa"), "preset");
	assert.equal(pick(start(scratch("taller"), null), "casa"), "preset");
	assert.equal(pick(start(scratch("taller"), folder("casa")), "patio"), "scratch");
});

it("only the start screen's own location is taken from Change location…", () => {
	const page = (holder: unknown) => ({ page: createElement(() => null, { holder } as never) });
	const holder = { takes: "choice", ...start(null) };
	assert.equal(startChoiceOf(page(holder)), holder);
	assert.equal(startChoiceOf(page({ ...holder, takes: "folder" })), undefined);
	assert.equal(startChoiceOf(page({ takes: "choice" })), undefined);
	assert.equal(startChoiceOf(page(undefined)), undefined);
	for (const answer of [undefined, null, Promise.resolve(), {}, { page: "x" }])
		assert.equal(startChoiceOf(answer), undefined);
});

it("the same location read again is no change", () => {
	assert.ok(sameStart(start(folder("casa"), null), start(folder("casa"), null)));
	assert.ok(!sameStart(start(folder("casa")), start(folder("casa", "/otra"))));
	assert.ok(!sameStart(start(scratch("casa")), start(folder("casa"))));
	assert.ok(!sameStart(undefined, start(null)));
});

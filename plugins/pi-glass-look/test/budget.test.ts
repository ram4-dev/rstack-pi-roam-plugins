import assert from "node:assert/strict";
import { it } from "node:test";
import { automatic, gather, middle } from "../budget.ts";

const PACE = 16.7;
type Machine = ReturnType<typeof automatic>;
/** So many looks at a chat, and the pause after them. */
const scroll = (says: Machine, gap: number, time: number, { code = false, looks = 4, pace = PACE } = {}) => {
	for (let n = 0; n < looks; n += 1) says.look({ gap, code });
	return says.pause(pace, time);
};

it("goes down one step where the frames don't keep up for a while, and only then", () => {
	const says = automatic(true);
	assert.equal(scroll(says, PACE, 0), "lens");
	assert.equal(scroll(says, 200, 1000, { looks: 1 }), "lens", "a lone jerk");
	assert.equal(scroll(says, PACE, 2000), "lens");
	assert.equal(scroll(says, 200, 3000, { looks: 2 }), "lens");
	assert.equal(scroll(says, 30, 4000), "frost");
	assert.equal(scroll(says, 25, 5000), "frost", "it helped");
	assert.equal(scroll(says, 25, 6000), "still");
	assert.equal(scroll(says, 17, 7000), "still");
	assert.equal(scroll(says, 200, 8000), "still", "there is no other step");
});

it("over code it stops sooner, and at once", () => {
	assert.equal(scroll(automatic(true), 20, 0), "lens");
	assert.equal(scroll(automatic(true), 22, 0, { code: true }), "still");
	assert.equal(scroll(automatic(true), PACE, 0, { code: true }), "lens");
});

it("a browser that draws 30 a second to save battery is not slow", () => {
	for (const code of [false, true]) {
		const says = automatic(false);
		for (const time of [0, 1000, 2000]) assert.equal(scroll(says, 33.4, time, { code, pace: 33.3 }), "lens");
		assert.equal(scroll(says, 60, 3000, { code, pace: 33.3 }), "still", "slower than its own pace is");
	}
});

it("comes back where the glass was not to blame, and doesn't ask again at once", () => {
	const says = automatic(true);
	assert.equal(scroll(says, 40, 0), "frost");
	assert.equal(scroll(says, 39, 1000), "lens");
	assert.equal(scroll(says, 40, 2000), "lens");
	assert.equal(scroll(says, 40, 400_000), "frost");
});

it("goes up again after a rest, and rests longer where it was soon needed", () => {
	const says = automatic(false);
	assert.equal(scroll(says, 40, 0), "still");
	assert.equal(says.back(), 20_000);
	assert.equal(scroll(says, 17, 1000), "still", "it helped");
	assert.equal(says.raise(19_000), "still");
	assert.equal(says.raise(20_000), "lens");
	assert.equal(says.back(), Number.POSITIVE_INFINITY);
	assert.equal(scroll(says, 40, 30_000), "still");
	assert.equal(says.back(), 70_000);
	assert.equal(says.raise(70_000), "lens");
	assert.equal(scroll(says, 40, 900_000), "still");
	assert.equal(says.back(), 920_000, "long after, a rest is short again");
});

it("a browser with no lens has no step between", () => {
	assert.equal(scroll(automatic(false), 40, 0), "still");
	assert.equal(middle([50, 16, 17]), 17);
});

it("the still frames at the end of a gesture don't hide the slow ones, and short gestures add up", () => {
	const told = gather();
	const looks: number[] = [];
	const frame = (gap: number, sinceScroll: number) => {
		const look = told(gap, sinceScroll);
		if (look !== undefined) looks.push(look);
	};
	for (let gesture = 0; gesture < 2; gesture += 1) {
		for (let n = 0; n < 3; n += 1) frame(80, 10);
		for (let quiet = 110; quiet < 250; quiet += 17) frame(17, quiet);
	}
	assert.deepEqual(looks, [80]);
});

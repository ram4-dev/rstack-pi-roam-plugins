// The Lobby's field on the page: its size, its clock, the names over the collies and who is under the pointer. React
// draws the elements once and tells it what changed; from there on it goes by itself, so nothing of the page is drawn
// again at every frame. It runs only while it is seen, and `stop` lets go of all it took.

import { Drawing, type Sheets } from "./lobby-draw.ts";
import { scaleFor, type View, viewAt } from "./lobby-field.ts";
import { type Animal, type FieldFlock, World } from "./lobby-world.ts";

export type Elements = {
	/** What scrolls; in it `ground`, as large as the field; in that the drawing and the names. */
	readonly field: HTMLElement;
	readonly ground: HTMLElement;
	readonly canvas: HTMLCanvasElement;
	readonly names: HTMLElement;
};
export type Shown = {
	/** Reduced motion: each one is at its place, and the drawing changes only as something does. */
	readonly still: boolean;
	/** Stopped as it is, until it goes on. */
	readonly paused: boolean;
	readonly night: boolean;
	readonly chosen: string | undefined;
	/** How much of the field the page's own parts cover at its foot, in pixels. */
	readonly foot: number;
};

/** Where nobody walks, only a tail wags and a sheep bites: so often is enough. */
const CALM_MS = 125;
/** A frame that takes so long leaves the page little time: then every other one is drawn. */
const SLOW_MS = 9;
/** How long a size has to stay for the field to be made for it. */
const SETTLES_MS = 120;
/** A step is never longer, in seconds: after a while away they go on from where they were. */
const STEP = 1 / 30;
/** Above a collie's head, and above the mark of one that waits, in the drawing's pixels from its feet. */
const NAME = 52;
const NAME_WAITS = 70;
/** How high a name is, in the page's. */
const LINE = 22;

export class Stage {
	readonly #elements: Elements;
	readonly #world: World;
	readonly #drawing: Drawing;
	readonly #sized: ResizeObserver;
	/** Told of each new field: everybody stands elsewhere in it. */
	readonly #onField: () => void;
	#shown: Shown = { still: false, paused: false, night: false, chosen: undefined, foot: 0 };
	#scale = 1;
	/** The field as it was last put on the page. */
	#laid: World["field"] | undefined;
	#sizeWas = "";
	#settles: ReturnType<typeof setTimeout> | undefined;
	/** Of which flocks it was told last; `undefined`: of none yet, and there is nothing to draw. */
	#known: ReadonlySet<string> | undefined;
	#request = 0;
	#last = 0;
	#cost = 0;
	/** What the names are, read once as they change: where each stands is set at every frame. */
	#names: readonly { readonly element: HTMLElement; readonly id: string; readonly width: number }[] = [];

	constructor(elements: Elements, sheets: Sheets, onField: () => void) {
		this.#elements = elements;
		this.#onField = onField;
		this.#drawing = new Drawing(elements.canvas, sheets);
		this.#world = new World(viewAt(this.#size(), 1));
		// Once it stays: a window's edge being dragged has a hundred sizes, and each is a field.
		this.#sized = new ResizeObserver(() => {
			clearTimeout(this.#settles);
			this.#settles = setTimeout(() => this.#resize(), SETTLES_MS);
		});
		this.#sized.observe(elements.field);
		document.addEventListener("visibilitychange", this.#run);
	}

	stop(): void {
		cancelAnimationFrame(this.#request);
		this.#sized.disconnect();
		clearTimeout(this.#settles);
		document.removeEventListener("visibilitychange", this.#run);
	}

	/** Who is there and what each does. */
	tell(flocks: readonly FieldFlock[]): void {
		// A flock that was there and is known only now makes the field anew, as when it opens.
		const late = flocks.some(({ id, arrives }) => !arrives && !this.#known?.has(id));
		this.#known = new Set(flocks.map(({ id }) => id));
		this.#world.set(flocks);
		this.#names = [...this.#elements.names.children].map((each) => {
			const element = each as HTMLElement;
			return { element, id: element.dataset.lobbyName ?? "", width: element.offsetWidth };
		});
		if (late) this.#resize(true);
		else this.#draw();
	}

	show(shown: Shown): void {
		const before = this.#shown;
		this.#shown = shown;
		this.#world.still = shown.still || shown.paused;
		if (shown.still && !before.still) this.#world.settle();
		if (shown.foot !== before.foot) this.#resize();
		else this.#draw();
		this.#run();
	}

	/** Who is at a point of the window. */
	at(clientX: number, clientY: number): Animal | undefined {
		const { left, top } = this.#elements.canvas.getBoundingClientRect();
		const spot = { x: (clientX - left) / this.#scale, y: ((clientY - top) / this.#scale) * 2 };
		return this.#world.near(spot, 30 / this.#scale);
	}

	/** Brings `id` in view, clear of what covers the field's foot; answers the side of the field it is on. */
	reveal(id: string, foot: number): "left" | "right" | undefined {
		const animal = this.#world.animals.find((each) => each.id === id);
		if (animal === undefined) return undefined;
		const side = animal.x < this.#world.field.width / 2 ? "left" : "right";
		const { field } = this.#elements;
		const y = (animal.y / 2) * this.#scale;
		const [first, last] = [y - 90, y + 24 + foot];
		if (first >= field.scrollTop && last <= field.scrollTop + field.clientHeight) return side;
		const behavior = this.#shown.still ? "instant" : "smooth";
		field.scrollTo({ top: first < field.scrollTop ? first : last - field.clientHeight, behavior });
		return side;
	}

	#size(): View {
		const { clientWidth: width, clientHeight: height } = this.#elements.field;
		return { width: Math.max(1, width), height: Math.max(1, height), top: 0, bottom: this.#shown.foot };
	}

	#resize(anew = false): void {
		if (this.#known === undefined) return;
		const size = this.#size();
		// Its box also changes with what the page puts under the field: that is no other size.
		const is = [size.width, size.height, size.bottom, devicePixelRatio].join();
		if (is === this.#sizeWas && !anew) return;
		this.#sizeWas = is;
		this.#scale = scaleFor(size, devicePixelRatio || 1, this.#world.needs);
		this.#world.resize(viewAt(size, this.#scale));
		this.#draw();
	}

	/** Puts a new field on the page: at first its front in view, where those that wait stand; then what was. */
	#lay(): void {
		const { field, ground, canvas } = this.#elements;
		const hidden = field.scrollHeight - field.clientHeight;
		const seen = hidden > 0 ? field.scrollTop / hidden : 1;
		const { width, depth } = this.#world.field;
		const [wide, high] = [width * this.#scale, Math.ceil(depth / 2) * this.#scale];
		const least = this.#scale + 1;
		// What is less than a pixel of the drawing over the view is no reason to scroll.
		ground.style.inlineSize = wide > field.clientWidth + least ? `${wide}px` : "100%";
		ground.style.blockSize = `${high > field.clientHeight + least ? high : field.clientHeight}px`;
		canvas.style.inlineSize = `${wide}px`;
		canvas.style.blockSize = `${high}px`;
		field.scrollTop = seen * (field.scrollHeight - field.clientHeight);
	}

	#draw(): void {
		if (this.#known === undefined) return;
		const world = this.#world;
		const anew = world.field !== this.#laid;
		if (anew) {
			this.#laid = world.field;
			this.#lay();
			this.#onField();
		}
		const { scrollTop, clientHeight } = this.#elements.field;
		const rows = Math.ceil(world.field.depth / 2);
		const { still, paused, night, chosen } = this.#shown;
		// While it goes on, what is out of view is drawn once it is seen.
		const { from, to } =
			anew || still || paused
				? { from: 0, to: rows }
				: {
						from: Math.max(0, Math.floor(scrollTop / this.#scale) - 40),
						to: Math.min(rows, Math.ceil((scrollTop + clientHeight) / this.#scale) + 40),
					};
		this.#drawing.draw(world, { night, chosen, from, to });
		this.#name();
	}

	/** Each name over its collie; two that would touch, one above the other. */
	#name(): void {
		const scale = this.#scale;
		const animals = new Map(this.#world.animals.map((each) => [each.id, each]));
		const most = this.#world.field.width * scale;
		const placed: { readonly x: number; readonly y: number; readonly half: number }[] = [];
		const all = this.#names.flatMap(({ element, id, width }) => {
			const animal = animals.get(id);
			return animal === undefined ? [] : [{ element, animal, half: width / 2 + 3 }];
		});
		for (const { element, animal, half } of all.sort((a, b) => b.animal.y - a.animal.y)) {
			const x = Math.max(half, Math.min(most - half, animal.x * scale));
			let y = Math.max(LINE, (animal.y / 2 - (animal.waits ? NAME_WAITS : NAME)) * scale);
			for (const other of placed)
				if (Math.abs(other.x - x) < other.half + half && Math.abs(other.y - y) < LINE) y = other.y - LINE;
			placed.push({ x, y, half });
			const at = `translate(${Math.round(x)}px, ${Math.round(y)}px) translate(-50%, -100%)`;
			if (element.style.transform !== at) element.style.transform = at;
		}
	}

	/** Goes on, or stops: it draws by itself only while it is seen and something may move. */
	readonly #run = (): void => {
		cancelAnimationFrame(this.#request);
		if (this.#shown.still || this.#shown.paused || document.visibilityState === "hidden") return;
		this.#last = performance.now();
		this.#request = requestAnimationFrame(this.#frame);
	};

	readonly #frame = (now: number): void => {
		this.#request = requestAnimationFrame(this.#frame);
		const passed = now - this.#last;
		if (passed < (this.#world.moves ? (this.#cost > SLOW_MS ? 28 : 0) : CALM_MS)) return;
		this.#last = now;
		const start = performance.now();
		for (let left = Math.min(passed / 1000, 0.12); left > 0; left -= STEP) this.#world.step(Math.min(left, STEP));
		this.#draw();
		this.#cost += (performance.now() - start - this.#cost) * 0.1;
	};
}

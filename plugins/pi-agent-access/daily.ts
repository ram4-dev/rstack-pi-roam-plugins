// The next time a clock on the wall in `zone` says `time`, after `after`. An hour a change of time skips comes just after
// it; one it repeats, once.

export function zoneKnown(zone: string): boolean {
	try {
		new Intl.DateTimeFormat("en", { timeZone: zone });
		return true;
	} catch {
		return false;
	}
}

const wall = (at: number, zone: string): number => {
	const parts = new Intl.DateTimeFormat("en-US", {
		...{ timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric" },
		...{ hour: "numeric", minute: "numeric", second: "numeric" },
	}).formatToParts(at);
	const of = (type: string) => Number(parts.find((part) => part.type === type)!.value);
	return Date.UTC(of("year"), of("month") - 1, of("day"), of("hour"), of("minute"), of("second"));
};

export function nextDaily(time: string, zone: string, after: number): number {
	const [hour, minute] = time.split(":").map(Number) as [number, number];
	const midnight = Math.floor(wall(after, zone) / 86_400_000) * 86_400_000;
	for (let day = 0; ; day += 1) {
		const wanted = midnight + day * 86_400_000 + (hour * 60 + minute) * 60_000;
		// Two looks: the first guess may stand on the other side of a change of time.
		let at = wanted - (wall(wanted, zone) - wanted);
		at = Math.max(at, wanted - (wall(at, zone) - at));
		if (wall(at, zone) < wanted) at += wanted - wall(at, zone);
		if (at > after) return at;
	}
}

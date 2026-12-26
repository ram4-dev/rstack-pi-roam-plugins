/** A recording as the file Hex reads: 16-bit samples of one channel at `rate`, in memory. */
export function wavOf(parts: readonly Uint8Array[], rate: number): Uint8Array {
	const size = parts.reduce((sum, { length }) => sum + length, 0);
	const file = new Uint8Array(44 + size);
	const view = new DataView(file.buffer);
	const word = (at: number, text: string) => {
		for (let i = 0; i < 4; i++) file[at + i] = text.charCodeAt(i);
	};
	word(0, "RIFF");
	view.setUint32(4, 36 + size, true);
	word(8, "WAVE");
	word(12, "fmt ");
	view.setUint32(16, 16, true);
	view.setUint16(20, 1, true);
	view.setUint16(22, 1, true);
	view.setUint32(24, rate, true);
	view.setUint32(28, rate * 2, true);
	view.setUint16(32, 2, true);
	view.setUint16(34, 16, true);
	word(36, "data");
	view.setUint32(40, size, true);
	let at = 44;
	for (const part of parts) {
		file.set(part, at);
		at += part.length;
	}
	return file;
}

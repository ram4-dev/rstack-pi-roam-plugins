// Opens a copy with this version's code in a process of its own, which dies, killed, at the step it is told.
import { Copy } from "../copy.ts";
import { probe } from "../shape.ts";

const [folder, id, at] = process.argv.slice(2);
probe.step = (step) => {
	if (step === at) process.kill(process.pid, "SIGKILL");
};
const copy = new Copy(folder!, id!);
console.log(copy.whole);
copy.close();

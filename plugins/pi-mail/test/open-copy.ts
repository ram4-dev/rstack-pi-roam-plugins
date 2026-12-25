// Opens a copy with this version's code in a process of its own, killed at the step it is told.
import { Index, probe } from "../index-db.ts";

const [folder, at] = process.argv.slice(2);
probe.step = (step) => {
	if (step === at) process.kill(process.pid, "SIGKILL");
};
const index = new Index(folder!);
console.log(index.whole);
index.close();

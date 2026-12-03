// Real cron owner: SIGINT while it is blocked in the stdin read, then a valid
// script plus EOF. The owner must never hand those bytes to the mutation step.
const arm = process.argv[2];
const fs = await import("node:fs");
const { Readable } = await import("node:stream");
const out = (l) => fs.appendFileSync(process.env.PROBE_OUT, l + "\n");
const { AsyncWorkScope } = await import(`${arm}/src/shared/async-work-scope.ts`);
const { readCronPayloadScript } = await import(`${arm}/src/cli/cron-cli/trigger-options.ts`);
const scope = new AsyncWorkScope();
let outcome = "read never settled";
await scope.run(async () => {
  const held = new Readable({ read() {} });
  const t0 = Date.now();
  const read = readCronPayloadScript("-", { stdin: held }).then(
    (script) => {
      outcome = "returned";
      out(`READ: returned ${script.length} bytes at ${Date.now() - t0}ms`);
    },
    (error) => {
      outcome = "rejected";
      out(`READ: rejected ${error?.name} at ${Date.now() - t0}ms`);
    },
  );
  // The CLI's cleanup aborts the scope signal when the signal arrives.
  process.once("SIGINT", () => {
    scope.beginClose(new DOMException("CLI stopping (SIGINT)", "AbortError"));
    out(`SIGNAL: SIGINT handled at ${Date.now() - t0}ms (stdin still open)`);
  });
  setTimeout(() => process.kill(process.pid, "SIGINT"), 300);
  setTimeout(() => {
    held.push('console.log("late payload that must never be stored");\n');
    held.push(null);
    out(`LATE+EOF: valid script + EOF written at ${Date.now() - t0}ms`);
  }, 600);
  // Judge the boundary only after both the read outcome and the late write are in.
  await Promise.all([read, new Promise((r) => setTimeout(r, 800))]);
  out(`MUTATION: ${outcome === "returned" ? "bytes handed to gateway cron.add" : `none (${outcome})`}`);
});
process.exit(0);

// Real cron stdin owner inside a real AsyncWorkScope (the ambient signal source
// the CLI uses), held-open native stdin, real SIGINT, late payload.
const arm = process.argv[2];
const fs = await import("node:fs");
const { Readable } = await import("node:stream");
const out = (line) => fs.appendFileSync(process.env.PROBE_OUT, line + "\n");
const { AsyncWorkScope } = await import(`${arm}/src/shared/async-work-scope.ts`);
const { installCliSignalExitHandlers } = await import(`${arm}/src/cli/signal-exit-barrier.ts`);
const { readCronPayloadScript } = await import(`${arm}/src/cli/cron-cli/trigger-options.ts`);
const t0 = Date.now();
const scope = new AsyncWorkScope();
let settled = "no";
installCliSignalExitHandlers();
await scope.run(async () => {
  const held = new Readable({ read() {} }); // native stream: never data, never EOF
  out(`SCOPE: ambient signal present=true (AsyncWorkScope)`);
  // The CLI's cleanup aborts the scope signal on SIGINT.
  process.once("SIGINT", () => scope.beginClose(new DOMException("CLI stopping (SIGINT)", "AbortError")));
  const read = readCronPayloadScript("-", { stdin: held })
    .then((script) => {
      settled = "returned";
      out(`RESULT: owner RETURNED ${script.length} bytes -> mutation path reached`);
    })
    .catch((error) => {
      settled = "rejected";
      out(`RESULT: owner rejected at ${Date.now() - t0}ms: ${error?.name}`);
    });
  setTimeout(() => {
    out(`SIGNAL: SIGINT at ${Date.now() - t0}ms (stdin still open)`);
    process.kill(process.pid, "SIGINT");
  }, 300);
  setTimeout(() => {
    held.push('console.log("late payload that must never be stored");\n');
    out(`LATE: valid script written at ${Date.now() - t0}ms`);
  }, 500);
  await Promise.race([read, new Promise((r) => setTimeout(r, 4000))]);
  await new Promise((r) => setTimeout(r, 300));
  out(`SETTLED: ${settled}`);
  out(`MUTATION: ${settled === "returned" ? "read returned bytes" : "none (no bytes reached the mutation)"}`);
});
process.exit(0);

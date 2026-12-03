// Post-read guard probe: the owner reads stdin while the ambient signal is still
// live, the cancellation lands *after* the read settles, and the owner must not
// return the bytes to the mutation boundary.
const arm = process.argv[2];
const fs = await import("node:fs");
const out = (l) => fs.appendFileSync(process.env.PROBE_OUT, l + "\n");
const { AsyncWorkScope } = await import(`${arm}/src/shared/async-work-scope.ts`);
const { readCronPayloadScript } = await import(`${arm}/src/cli/cron-cli/trigger-options.ts`);
const { PassThrough } = await import("node:stream");
const scope = new AsyncWorkScope();
let reached = false;
await scope.run(async () => {
  const stdin = new PassThrough();
  const t0 = Date.now();
  // Deliver the payload + EOF only after the read has been running a while, then
  // cancel in the same tick: the bytes are in hand and the guard has not run yet.
  setTimeout(() => {
    stdin.end('console.log("payload delivered before the cancellation");\n');
    out(`READ: payload + EOF delivered at ${Date.now() - t0}ms`);
    scope.beginClose(new DOMException("CLI stopping (SIGINT)", "AbortError"));
    out(`CANCEL: ambient signal aborted at ${Date.now() - t0}ms (same tick as EOF)`);
  }, 300);
  try {
    const script = await readCronPayloadScript("-", { stdin });
    reached = true;
    out(`RESULT: owner returned ${script.length} bytes`);
  } catch (e) {
    out(`RESULT: owner rejected ${e?.name}`);
  }
  out(`MUTATION: ${reached ? "bytes reached the mutation boundary" : "none (guard stopped it)"}`);
});
process.exit(0);

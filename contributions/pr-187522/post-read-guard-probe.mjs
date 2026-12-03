// Post-read guard probe: bytes are already delivered (EOF included) when the
// ambient cancellation lands, so only the guard before the mutation can stop it.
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
  stdin.end('console.log("payload already delivered, EOF included");\n');
  queueMicrotask(() => {
    scope.beginClose(new DOMException("CLI stopping (SIGINT)", "AbortError"));
    out("CANCEL: ambient signal aborted after the read produced its bytes");
  });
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

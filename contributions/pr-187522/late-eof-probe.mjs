// Direct-gateway probe: real cron owner -> real gateway mutation boundary.
const arm = process.argv[2];
const fs = await import("node:fs");
const { Readable } = await import("node:stream");
const out = (l) => fs.appendFileSync(process.env.PROBE_OUT, l + "\n");
const { AsyncWorkScope } = await import(`${arm}/src/shared/async-work-scope.ts`);
const { readCronPayloadScript } = await import(`${arm}/src/cli/cron-cli/trigger-options.ts`);
const t0 = Date.now();
const scope = new AsyncWorkScope();
let mutation = "not attempted";
await scope.run(async () => {
  const held = new Readable({ read() {} });
  process.once("SIGINT", () => scope.beginClose(new DOMException("CLI stopping (SIGINT)", "AbortError")));
  const read = readCronPayloadScript("-", { stdin: held })
    .then((s) => s)
    .catch((e) => { out(`READ: rejected at ${Date.now() - t0}ms ${e?.name}`); throw e; });
  setTimeout(() => { out(`SIGNAL: SIGINT at ${Date.now() - t0}ms`); process.kill(process.pid, "SIGINT"); }, 300);
  setTimeout(() => { held.push('console.log("late");\n'); held.push(null); out(`LATE+EOF at ${Date.now() - t0}ms`); }, 500);
  try {
    const script = await read;
    out(`READ: returned ${script.length} bytes at ${Date.now() - t0}ms`);
    mutation = "reached (would call gateway cron.add)";
  } catch { mutation = "blocked before gateway"; }
  out(`MUTATION: ${mutation}`);
  process.exit(0);
});
setTimeout(() => { out(`WATCHDOG settled=no MUTATION: ${mutation}`); process.exit(0); }, 5000);

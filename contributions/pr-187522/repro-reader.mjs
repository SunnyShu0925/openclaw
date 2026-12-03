const { readByteStreamWithLimit } = await import(`${process.argv[2]}/packages/media-core/src/read-byte-stream-with-limit.ts`);
const held = new ReadableStream({ start() {} });
const ac = new AbortController();
const t = Date.now();
setTimeout(() => ac.abort(new Error("ambient cancellation")), 100);
const outcome = await Promise.race([
  readByteStreamWithLimit(held, { maxBytes: 1024, signal: ac.signal })
    .then(() => `resolved after ${Date.now() - t}ms`)
    .catch((e) => `${e.name}: ${e.message} after ${Date.now() - t}ms`),
  new Promise((r) => setTimeout(() => r("STILL PENDING after 3000ms"), 3000)),
]);
console.log(`RESULT: ${outcome}`);
process.exit(0);

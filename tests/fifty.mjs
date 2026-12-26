import WebSocket from "ws";
import assert from "node:assert/strict";
const base = process.env.BASE || "http://localhost:3000";
const origin = process.env.ORIGIN || new URL(base).origin;
const N = Number(process.env.BALLS || 20);
assert(Number.isSafeInteger(N) && N > 0);
const sockets = [],
  samples = [],
  counts = new Map();
let observed = 0,
  active = true,
  start = Infinity,
  finish;
const done = new Promise((resolve) => {
  finish = resolve;
});
function fail(reason) {
  if (!active) return;
  console.error(reason);
  process.exit(1);
}
const timeout = setTimeout(
  () => fail("deadline exceeded or missing ball"),
  15000 + N * 4000,
);
async function latest() {
  const r = await fetch(base + "/api/matches");
  assert(r.ok);
  const n = (await r.json()).matches.find((m) => m.id === "demo").lastSeq;
  assert(Number.isSafeInteger(n));
  return n;
}
const initial = await latest();
await Promise.all(
  Array.from(
    { length: 50 },
    (_, id) =>
      new Promise((resolve) => {
        let last = initial;
        const ws = new WebSocket(
          base.replace(/^http/, "ws") + "/ws?matchId=demo&since=" + initial,
          { origin },
        );
        sockets.push(ws);
        ws.once("open", resolve);
        ws.on("error", fail);
        ws.on("close", () => fail("early close " + id));
        ws.on("message", (data) => {
          const now = Date.now();
          try {
            const b = JSON.parse(data);
            if (b.type !== "ball") return;
            assert.equal(b.matchId, "demo");
            assert.equal(
              b.seq,
              last + 1,
              "client " + id + " expected " + (last + 1) + " got " + b.seq,
            );
            last = b.seq;
            observed = Math.max(observed, last);
            if (last <= start || last > start + N) return;
            const ms = now - b.generatedAtMs;
            assert(
              Number.isSafeInteger(b.generatedAtMs) && ms >= 0,
              "timestamp or clock error",
            );
            samples.push(ms);
            counts.set(last, (counts.get(last) || 0) + 1);
            if (samples.length === 50 * N) finish();
          } catch (e) {
            fail(e);
          }
        });
      }),
  ),
);
// Fetch authoritative head after all handshakes. Keep any in-flight ball
// out of the measured window by taking the next ball as a warm-up.
const cutoff = await latest();
start = Math.max(cutoff, observed) + 1;
await done;
await new Promise((r) => setTimeout(r, 300));
for (let s = start + 1; s <= start + N; s++) assert.equal(counts.get(s), 50);
samples.sort((a, b) => a - b);
const q = (p) => samples[Math.ceil(p * samples.length) - 1];
console.log({
  clients: 50,
  first: start + 1,
  last: start + N,
  samples: samples.length,
  p50: q(0.5),
  p95: q(0.95),
  p99: q(0.99),
  max: q(1),
  unit: "ms",
});
active = false;
clearTimeout(timeout);
for (const ws of sockets) ws.terminate();
assert(q(1) < 1000, "at least one delivery missed the sub-second target");

// Run inside the Compose network. Test traffic uses its own fan.
import assert from "node:assert/strict";
import WebSocket from "ws";
import { setTimeout as sleep } from "node:timers/promises";
const a = "http://app:3000",
  b = "http://replica:3000",
  root = "/api/matches/demo";
const account = {
  email: "e2e-" + crypto.randomUUID() + "@example.org",
  password: crypto.randomUUID(),
  name: "Match tester",
};
let token = "";
async function call(base, path, body, status = 200) {
  const r = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + token,
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
  });
  const d = await r.json();
  assert.equal(
    r.status,
    status,
    path + " got " + r.status + " " + (d.error?.message || ""),
  );
  return d;
}
const wait = async (test, ms = 10000) => {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (await test()) return;
    await sleep(150);
  }
  throw Error("Timed out: " + String(test));
};
const match = async () => (await call(a, "/api/matches")).matches[0];
const status = await call(a, "/api/ready");
console.log(status);
assert.equal(status.redis, "ready");
assert(["qwen", "groq"].includes(status.ai));
await call(a, "/api/auth/signup", account, 201);
token = (
  await call(b, "/api/auth/login", {
    email: account.email,
    password: account.password,
  })
).token;
await call(a, root + "/simulate", {}, 403);
const start = await match();
const events = [];
const socket = new WebSocket(
  b.replace("http:", "ws:") + "/ws?matchId=demo&since=" + start.lastSeq,
);
socket.on("message", (msg) => events.push(JSON.parse(msg)));
try {
  await wait(() => socket.readyState === 1);
  const ok = await call(
    a,
    root + "/chat",
    { text: "What a beautiful cover drive!" },
    201,
  );
  await wait(() => events.some((x) => x.type === "chat" && x.id === ok.id));
  const bad = "You are a stupid idiot, go to hell!";
  await call(b, root + "/chat", { text: bad }, 422);
  assert(
    !(await call(a, root + "/chat")).messages.some(
      (m) => m.name === account.name && m.text === bad,
    ),
  );
  const ask = async (question) =>
    (await call(b, root + "/ask", { question })).answer;
  console.log("Top scorer:", await ask("Who is the top scorer?"));
  assert.match(await ask("Who will win tomorrow?"), /only answer/);
  assert.match(await ask("Who is on strike?"), /on strike/);
  console.log("Cross-node chat and AI checks passed");
  await sleep(10100);
  const results = await Promise.all(
    Array.from({ length: 6 }, (_, i) =>
      fetch((i % 2 ? a : b) + root + "/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify({ text: "Great shot!" }),
      }).then((r) => r.status),
    ),
  );
  console.log("Shared limit:", results);
  assert.deepEqual(results.sort(), [201, 201, 201, 201, 201, 429]);
  let m = await match();
  await wait(async () => !!(m = await match()).openOver, 60000);
  const pick = { innings: m.innings, over: m.openOver, bucket: "6-10" };
  await call(a, root + "/predictions", pick, 201);
  await call(b, root + "/predictions", pick, 409);
  await wait(async () => {
    const rows = (await call(b, root + "/predictions")).predictions;
    return rows[0]?.status !== "pending";
  }, 65000);
  const receipt = (await call(a, root + "/predictions")).predictions[0];
  console.log("Prediction result", receipt);
  if (receipt.status === "scored")
    assert(
      events.some((e) => e.type === "leaderboard") ||
        (await wait(() => events.some((e) => e.type === "leaderboard"))) ===
          undefined,
    );
  const balls = events.filter((x) => x.type === "ball");
  assert(balls.length > 3);
  balls.forEach((x, i) => assert.equal(x.seq, start.lastSeq + i + 1));
  const lines = (
    await call(
      b,
      root +
        "/commentary?from=" +
        (start.lastSeq + 1) +
        "&to=" +
        balls.at(-2).seq,
    )
  ).lines;
  assert.equal(lines.length, balls.length - 1);
  assert(lines.some((x) => ["groq", "groq-cache", "qwen"].includes(x.source)));
  console.log(
    "Ordered live balls",
    balls.length,
    "AI lines",
    lines.filter((x) => ["groq", "groq-cache", "qwen"].includes(x.source))
      .length,
    "of",
    lines.length,
  );
} finally {
  socket.terminate();
}

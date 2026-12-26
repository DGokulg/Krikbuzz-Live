import assert from "node:assert/strict";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import jwt from "jsonwebtoken";
import WebSocket from "ws";
const env = process.env,
  base = "http://127.0.0.1:3412";
delete env.DATABASE_URL;
delete env.REDIS_URL;
delete env.ALLOWED_ORIGINS;
Object.assign(env, {
  NODE_ENV: "test",
  PGPORT: "15436",
  PORT: "3412",
  LOCAL_DIR: mkdtempSync(join(tmpdir(), "krik-")),
  SIM_INTERVAL_MS: "60000",
  AI_API_KEY: "test-only",
  JWT_SECRET: "unit-test-only-not-a-deployment-secret",
});
delete env.LOCAL_AI_URL;
env.AI_MODEL = "primary";
env.AI_BACKUP_MODEL = "backup";
let throttle = false,
  attempts = [];
const native = fetch;
global.fetch = async (url, opts) => {
  if (!String(url).includes("groq.com")) return native(url, opts);
  const body = JSON.parse(opts.body),
    msg = body.messages[1].content;
  if (throttle) {
    attempts.push(body.model);
    if (body.model === "primary")
      return new Response("", {
        status: 429,
        headers: { "retry-after": "60" },
      });
  }
  const content = msg.includes("rejected")
    ? "block:abuse"
    : msg.includes("unavailable")
      ? "malformed"
      : body.messages[0].content.includes("Moderate")
        ? "allow"
        : "invented score 1234";
  return Response.json({
    choices: [{ message: { content: JSON.stringify({ choice: content }) } }],
  });
};
const { shutdown, listening } = await import("../server/main.ts");
if (!listening.listening) await once(listening, "listening");
const { db, seed, head, advance, current } = await import("../server/db.ts");
const { scoreOver } = await import("../server/jobs.ts");
let token = "";
async function call(path, status = 200, body, headers = {}) {
  const r = await fetch(
    base + "/api/" + (path.startsWith("/") ? "matches/demo" : "") + path,
    {
      method: body ? "POST" : "GET",
      body: body && JSON.stringify(body),
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        ...headers,
      },
    },
  );
  const d = await r.json();
  assert.equal(
    r.status,
    status,
    path + " " + r.status + " " + (d.error?.message || ""),
  );
  return d;
}
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    if (await fn()) return;
    await wait(100);
  }
  assert.fail("Wait timed out");
}
try {
  await seed();
  await until(async () => (await head()) === 1);
  assert.deepEqual(await call("health"), { status: "ok" });
  const account = {
    name: "Asha",
    email: "Fan@example.org",
    password: "test-password-12",
  };
  await call("auth/signup", 400, { ...account, role: "admin" });
  const user = await call("auth/signup", 201, account);
  token = user.token;
  await call("auth/signup", 409, account);
  await call("auth/login", 401, {
    email: account.email,
    password: "wrong-passphrase",
  });
  await call("auth/login", 200, {
    email: account.email,
    password: account.password,
  });
  assert.equal((await call("matches")).matches[0].id, "demo");
  await call("metrics", 403);
  await call("/simulate", 401, {}, { Authorization: "" });
  await call("/simulate", 403, {});
  const expired = jwt.sign({ version: 0 }, env.JWT_SECRET, {
    issuer: "krikbuzz",
    audience: "krikbuzz-web",
    subject: user.user.id,
    expiresIn: -5,
  });
  await call(
    "/ask",
    401,
    { question: "score" },
    { Authorization: "Bearer " + expired },
  );
  await call("/balls?since=10", 400);
  await call("/chat", 422, { text: "rejected" });
  await call("/chat", 503, { text: "unavailable" });
  assert.equal((await call("/chat")).messages.length, 0);
  for (let i = 0; i < 3; i++) await call("/chat", 201, { text: "hello" });
  await call("/chat", 429, { text: "hello" });
  assert.match(
    (await call("/ask", 200, { question: "previous over" })).answer,
    /No completed/,
  );
  assert.match(
    (await call("/ask", 200, { question: "Who will win?" })).answer,
    /only answer/,
  );
  assert.equal((await call("/chat")).messages.length, 3);
  const prediction = { innings: 1, over: 2, bucket: "6-10" };
  const race = await Promise.all(
    [1, 2].map(() =>
      fetch(base + "/api/matches/demo/predictions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(prediction),
      }),
    ),
  );
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  await db.user.update({
    where: { id: user.user.id },
    data: { role: "admin" },
  });
  const headers = { "Idempotency-Key": "single" };
  await call("metrics");
  assert.deepEqual(await call("/simulate", 200, {}, headers), {
    matchId: "demo",
    seq: 2,
  });
  await call("/simulate", 409, {}, headers);
  assert.equal(await head(), 2);
  while ((await current(db)).score.legal < 12)
    await advance("test", crypto.randomUUID());
  await call("/predictions", 409, prediction);
  await until(async () => !!(await call("/leaderboard")).leaders.length);
  const points = (await call("/leaderboard")).leaders[0].points;
  await db.$transaction((t) => scoreOver(t, 1, 1, 2));
  assert.equal((await call("/leaderboard")).leaders[0].points, points);
  const best = await db.ball.groupBy({
    by: ["striker"],
    where: { kind: { not: "wide" } },
    _sum: { bat: true },
    orderBy: { _sum: { bat: "desc" } },
  });
  const top = (await call("/ask", 200, { question: "Who is the top scorer?" }))
    .answer;
  assert(
    top.includes(best[0].striker) && top.includes(best[0]._sum.bat + " runs"),
  );
  const { summary } = await import("../server/ai.ts");
  const recap = await summary(1, 1);
  assert.equal(recap.highlights.length, 3);
  assert(!recap.highlights.join(" ").includes("1234"));
  const end = await head(),
    history = (await call("/balls?since=5")).balls;
  await until(
    async () =>
      (await call("/commentary?from=1&to=" + end)).lines.length === end,
  );
  assert(
    !(await call("/commentary?from=1&to=" + end)).lines.some((x) =>
      x.text.includes("1234"),
    ),
  );
  for (const start of [5, 8]) {
    const ws = new WebSocket(
        base.replace("http", "ws") + "/ws?matchId=demo&since=" + start,
        { origin: base },
      ),
      got = [];
    ws.on("message", (raw) => {
      const b = JSON.parse(raw);
      if (b.type === "ball") got.push(b);
    });
    await until(() => got.length === end - start);
    ws.terminate();
    assert.deepEqual(
      got,
      history.filter((b) => b.seq > start),
    );
  }
  const { moderate } = await import("../server/ai.ts");
  throttle = true;
  await moderate("This partnership could change the game");
  await moderate("I hope the chase is close");
  await assert.rejects(moderate("rejected by the backup"), { status: 422 });
  assert.deepEqual(attempts, ["primary", "backup", "backup", "backup"]);
  console.log("429 cooldown and secondary moderator verified");
  console.log("Integration checks passed, through seq", end, "points", points);
} finally {
  await shutdown();
}

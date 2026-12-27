import { health } from "./provider.ts";
import express, {
  type Request,
  type Response,
  type NextFunction,
} from "express";
import helmet from "helmet";
import { monitorEventLoopDelay } from "node:perf_hooks";
import jwt from "jsonwebtoken";
import argon from "argon2";
import { z } from "zod";
import { randomUUID, createHash } from "node:crypto";
import { createServer } from "node:http";

import { WebSocketServer } from "ws";
import {
  db,
  id,
  lock,
  current,
  job,
  secret,
  env,
  port,
  prod,
  metrics,
  head,
  page,
  error,
  advance,
  end,
  seed,
} from "./db.ts";
import { run, room, limit, stop, redis } from "./jobs.ts";
import { alertRoutes } from "./alerts.ts";
import { join } from "./replay.mjs";
import { answerMatch, moderate, presets, cheers, provider } from "./ai.ts";
for (let attempt = 0; ; attempt++) {
  try {
    await seed();
    break;
  } catch (e) {
    if (attempt >= 9) throw e;
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
}
const app = express(),
  server = createServer(app),
  wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
const origins = (
  env.ALLOWED_ORIGINS ||
  ["localhost:" + port, "127.0.0.1:" + port, "localhost:5173", "127.0.0.1:5173"]
    .map((h) => "http://" + h)
    .join(",")
).split(",");
const lag = monitorEventLoopDelay();
lag.enable();
let stopping = false;
if (env.TRUST_PROXY_HOPS) app.set("trust proxy", Number(env.TRUST_PROXY_HOPS));
app.use(
  helmet({
    strictTransportSecurity: prod ? undefined : false,
    contentSecurityPolicy: {
      directives: { "upgrade-insecure-requests": prod ? [] : null },
    },
  }),
);
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !origins.includes(origin)) throw error(403, "Origin denied");
  if (origin)
    res.set({
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers":
        "Authorization,Content-Type,If-Match,Idempotency-Key",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      Vary: "Origin",
    });
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});
app.use("/api", express.json({ limit: "8kb" }), (_, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});
app.get("/api/health", (_, r) => r.json({ status: "ok" }));
app.get("/api/ready", async (_, r) => {
  if (stopping) throw error(503, "Stopping");
  await head();
  r.json({ status: "ready", redis: redis?.status || "disabled", ai: provider });
});
const text = (n = 300) =>
  z
    .string()
    .trim()
    .min(1)
    .max(n)
    .refine((s) => !s.includes("\0"));
const login = z.strictObject({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(128),
});
const hash = (p: string) =>
  argon.hash(p, {
    type: argon.argon2id,
    memoryCost: 19456,
    timeCost: 2,
    parallelism: 1,
  });
const dummy = await hash(randomUUID()),
  options = { issuer: "krikbuzz", audience: "krikbuzz-web" };
let hashing = 0;
for (const signup of [true, false])
  app.post("/api/auth/" + (signup ? "signup" : "login"), async (q, r) => {
    const input = signup
      ? login.extend({ name: text(60) }).parse(q.body)
      : login.parse(q.body);
    const { email, password } = input;
    await limit("ip:" + q.ip, 30, 60000);
    await limit(
      "account:" + createHash("sha256").update(email).digest("hex"),
      10,
      60000,
    );
    if (hashing >= 6) throw error(503, "Try again shortly.");
    hashing++;
    try {
      const u = signup
        ? await db.user.create({
            data: {
              email,
              name: String("name" in input ? input.name : ""),
              passwordHash: await hash(password),
            },
          })
        : await db.user.findUnique({ where: { email } });
      if (
        (!signup &&
          !(await argon.verify(u?.passwordHash || dummy, password))) ||
        !u
      )
        throw error(401, "Incorrect email or password.");
      const token = jwt.sign({ version: u.version }, secret, {
        ...options,
        subject: u.id,
        algorithm: "HS256",
        expiresIn: "15m",
      });
      r.cookie("krik_session", token, {
        httpOnly: true,
        sameSite: "lax",
        secure: origins.some((o) => o.startsWith("https://")),
        path: "/api",
        maxAge: 15 * 60 * 1000,
      });
      r.status(signup ? 201 : 200).json({
        token,
        user: { id: u.id, email, name: u.name, role: u.role },
      });
    } finally {
      hashing--;
    }
  });
async function auth(q: Request, r: Response, next: NextFunction) {
  if (
    !q.get("Authorization") &&
    q.headers.cookie?.includes("krik_session=") &&
    q.method !== "GET" &&
    (!q.headers.origin || !origins.includes(q.headers.origin))
  )
    throw error(403, "Origin denied");
  let c: jwt.JwtPayload;
  const denied = error(401, "Please sign in again.");
  try {
    c = jwt.verify(
      q.get("Authorization")
        ? /^Bearer (\S+)$/.exec(q.get("Authorization") || "")?.[1] || ""
        : (q.headers.cookie || "")
            .split(";")
            .map((v) => v.trim())
            .find((v) => v.startsWith("krik_session="))
            ?.slice(13) || "",
      secret,
      { ...options, algorithms: ["HS256"] },
    ) as jwt.JwtPayload;
  } catch {
    throw denied;
  }
  if (!c.sub || !c.exp) throw denied;
  const u = await db.user.findUnique({
    where: { id: c.sub },
    select: { id: true, name: true, version: true, role: true },
  });
  if (!u || u.version !== c.version) throw denied;
  r.locals.user = u;
  next();
}
app.get("/api/auth/session", auth, (_, r) => {
  const { id, name, role } = r.locals.user;
  r.json({ user: { id, name, role } });
});
app.post("/api/auth/logout", (q, r) => {
  if (!q.headers.origin || !origins.includes(q.headers.origin))
    throw error(403, "Origin denied");
  r.clearCookie("krik_session", { path: "/api" });
  r.json({ status: "signed out" });
});
app.get("/api/metrics", auth, async (_, r) => {
  if (r.locals.user.role !== "admin") throw error(403, "Admin only");
  const oldest = await db.matchEvent.findFirst({
    where: { doneAt: null },
    orderBy: { availableAt: "asc" },
  });
  r.json({
    ...metrics,
    ai: health(),
    redis: redis?.status || "disabled",
    push: !!env.VAPID_PRIVATE,
    lagP99Ms: lag.percentile(99) / 1e6,
    oldestDueMs: oldest
      ? Math.max(0, Date.now() - Number(oldest.availableAt))
      : 0,
    sockets: room.size,
    buffered: [...wss.clients].reduce((n, w) => n + w.bufferedAmount, 0),
  });
});
app.get("/api/matches", async (_, r) =>
  r.json({
    matches: [await current(db)],
    ai: provider,
    cheers: presets ? cheers : [],
  }),
);
const api = express.Router();
alertRoutes(api, limit);
api.get("/voice", (_, r) => r.json({ enabled: !!env.SPEECH_URL }));
api.post(
  "/voice",
  auth,
  express.raw({ type: "application/octet-stream", limit: 384000 }),
  async (q, r) => {
    if (!env.SPEECH_URL) throw error(503, "Speech service unavailable.");
    if (!Buffer.isBuffer(q.body) || q.body.length < 3200 || q.body.length % 2)
      throw error(400, "Record a short question.");
    await limit("voice:" + r.locals.user.id, 6, 30000);
    let transcript = "";
    try {
      const service = await fetch(env.SPEECH_URL + "/transcribe", {
        method: "POST",
        body: new Uint8Array(q.body),
        signal: AbortSignal.timeout(8000),
      });
      if (!service.ok) throw Error();
      transcript = z
        .string()
        .max(300)
        .parse((await service.json()).text)
        .trim();
    } catch {
      throw error(
        503,
        "Speech recognition unavailable. Try typing your question.",
      );
    }
    if (!transcript) throw error(422, "No speech detected. Try again.");
    r.json({ text: transcript });
  },
);
app.use(
  "/api/matches/:id",
  (q, r, next) => {
    if (q.params.id !== id) throw error(404, "Unknown match");
    next();
  },
  api,
);
const num = z
  .string()
  .regex(/^\d+$/)
  .transform(Number)
  .pipe(z.number().int().nonnegative());
api.get("/balls", async (q, r) => {
  const { since, limit } = z
    .strictObject({
      since: num,
      limit: num.pipe(z.number().min(1).max(500)).optional(),
    })
    .parse(q.query);
  const n = await head();
  if (since > n) throw error(400, "Future sequence.");
  const last = Math.min(n, since + (limit || n));
  r.type("json").write('{"balls":[');
  for (let i = since; i < last && !r.destroyed;) {
    const rows = await page(i, last);
    if (!rows.length) throw error(503, "Incomplete history");
    if (!r.write((i === since ? "" : ",") + JSON.stringify(rows).slice(1, -1)))
      await new Promise<void>((done) => {
        function resume() {
          r.off("drain", resume);
          r.off("close", resume);
          done();
        }
        r.once("drain", resume);
        r.once("close", resume);
      });
    i += rows.length;
  }
  r.end("]}");
});
api.get("/commentary", async (q, r) => {
  const { from, to } = z.strictObject({ from: num, to: num }).parse(q.query);
  if (to < from || to - from >= 500 || to > 2147483647)
    throw error(400, "Invalid range.");
  const lines = await db.commentary.findMany({
    where: { matchId: id, seq: { gte: from, lte: to } },
  });
  r.json({
    lines: lines.map((b) => ({
      ballSeq: b.seq,
      text: b.text,
      source: b.source,
    })),
  });
});
api.get("/summaries/:seq", async (q, r) => {
  const seq = num.parse(q.params.seq);
  const event = await db.matchEvent.findUnique({
    where: {
      matchId_kind_key: { matchId: id, kind: "publish", key: "summary:" + seq },
    },
  });
  r.json({ summary: event?.payload ?? null });
});
const buckets = ["0-5", "6-10", "11+"] as const;
api.post("/predictions", auth, async (q, r) => {
  const p = z
    .strictObject({
      innings: z.number().int().min(1).max(2),
      over: z.number().int().min(1).max(20),
      bucket: z.enum(buckets),
    })
    .parse(q.body);
  await db.$transaction(async (t) => {
    await lock(t);
    const m = await current(t);
    if (
      m.openOver !== p.over ||
      m.innings !== p.innings ||
      (q.get("If-Match") && q.get("If-Match") !== String(m.cycle))
    )
      throw error(409, "Prediction window closed.", "OVER_STARTED");
    await t.prediction.create({
      data: {
        matchId: id,
        userId: r.locals.user.id,
        cycle: m.cycle,
        inningsNo: p.innings,
        over: p.over,
        bucket: buckets.indexOf(p.bucket),
      },
    });
  });
  r.status(201).json({ ...p, status: "accepted" });
});
api.get("/predictions", auth, async (_, r) => {
  const list = await db.prediction.findMany({
    where: { matchId: id, userId: r.locals.user.id },
    orderBy: { createdAt: "desc" },
    take: 20,
    include: { score: true, innings: true },
  });
  r.json({
    predictions: list.map((p) => ({
      cycle: p.cycle,
      innings: p.inningsNo,
      over: p.over,
      bucket: buckets[p.bucket],
      points: p.score?.points,
      status: p.score
        ? "scored"
        : p.innings.closed && p.innings.legal < p.over * 6
          ? "void"
          : "pending",
    })),
  });
});
api.get("/leaderboard", async (_, r) => {
  const { cycle } = await current(db);
  const key =
    "ranks:" +
    cycle +
    ":" +
    (
      await db.matchEvent.findFirst({
        where: { kind: "score", doneAt: { not: null } },
        orderBy: { doneAt: "desc" },
      })
    )?.id;
  const cached = await redis?.get(key).catch(() => null);
  if (cached) return r.json(JSON.parse(cached));
  const rows = await db.standing.findMany({
    where: { matchId: id, cycle },
    orderBy: [{ points: "desc" }, { userId: "asc" }],
    take: 50,
    include: { user: { select: { name: true } } },
  });
  let rank = 0;
  const data = {
    cycle,
    leaders: rows.map(({ points, user }, i) => ({
      points,
      name: user.name,
      rank: rows[i - 1]?.points === points ? rank : (rank = i + 1),
    })),
  };
  void redis?.set(key, JSON.stringify(data), "EX", 5).catch(() => {});
  r.json(data);
});
api.get("/chat", async (q, r) => {
  const { beforeId, limit } = z
    .strictObject({
      beforeId: z
        .string()
        .regex(/^\d{1,18}$/)
        .optional(),
      limit: num.pipe(z.number().min(1).max(50)).optional(),
    })
    .parse(q.query);
  const rows = await db.chatMessage.findMany({
    where: { matchId: id, id: beforeId ? { lt: BigInt(beforeId) } : undefined },
    take: limit || 50,
    orderBy: { id: "desc" },
    include: { user: { select: { name: true } } },
  });
  r.json({
    messages: rows.reverse().map((b) => ({
      id: String(b.id),
      name: b.user.name,
      text: b.text,
      createdAt: b.createdAt,
    })),
  });
});
api.post("/chat", auth, async (q, r) => {
  const b = z.strictObject({ text: text() }).parse(q.body),
    u = r.locals.user;
  await limit("chat:" + u.id);
  await moderate(b.text);
  r.status(201).json(
    await db.$transaction(async (t) => {
      const m = await t.chatMessage.create({
        data: { matchId: id, userId: u.id, text: b.text },
      });
      const data = {
        id: String(m.id),
        name: u.name,
        text: m.text,
        createdAt: m.createdAt.toISOString(),
      };
      await job(t, "publish", "chat:" + m.id, { type: "chat", ...data });
      return data;
    }),
  );
});
api.post("/ask", auth, async (q, r) => {
  const { question } = z.strictObject({ question: text() }).parse(q.body);
  await limit("ask:" + r.locals.user.id);
  r.json(await answerMatch(question));
});
api.post("/simulate", auth, async (q, r) => {
  if (r.locals.user.role !== "admin") throw error(403, "Admin only");
  z.strictObject({}).parse(q.body ?? {});
  r.json(
    await advance(
      r.locals.user.id,
      text(100).parse(q.get("Idempotency-Key") ?? randomUUID()),
    ),
  );
});
app.use("/api", () => {
  throw error(404, "Unknown endpoint");
});
app.get("/admin", (_, r) => r.sendFile("index.html", { root: "dist" }));
app.use(express.static("dist"));
app.use((e: any, _: Request, r: Response, next: NextFunction) => {
  if (r.headersSent) return next(e);
  const status =
    e instanceof z.ZodError
      ? 400
      : e.code === "P2002"
        ? 409
        : e.status || (/Prisma/.test(e.name) ? 503 : 500);
  const requestId = randomUUID();
  if (status >= 500) console.warn(requestId, e.name, e.code);
  if (e.retry) r.set("Retry-After", String(e.retry));
  const message =
    status === 400
      ? "Check the submitted fields."
      : status === 413
        ? "Body too large."
        : e.code === "P2002"
          ? "Already registered or submitted."
          : status >= 500 && !e.status
            ? "Service unavailable."
            : e.message;
  r.status(status).json({
    error: {
      code: (e.status && e.code) || "HTTP_" + status,
      message,
      requestId,
    },
  });
});
server.on("upgrade", async (req, socket, buf) => {
  socket.on("error", () => socket.destroy());
  function reject(n: number) {
    socket.end("HTTP/1.1 " + n + " Rejected\r\nConnection: close\r\n\r\n");
  }
  try {
    const u = new URL(req.url!, "http://localhost");
    if (req.headers.origin && !origins.includes(req.headers.origin))
      return reject(403);
    if (u.pathname !== "/ws" || u.searchParams.size !== 2) return reject(400);
    if (u.searchParams.get("matchId") !== id) return reject(404);
    const since = num.parse(u.searchParams.get("since"));
    if (since > (await head())) return reject(400);
    wss.handleUpgrade(req, socket, buf, (ws) => {
      ws.on("message", () => ws.close(1008, "Read only"));
      ws.on("pong", () => dead.delete(ws));
      join(ws, room, { head, page }, since);
    });
  } catch (e) {
    reject(e instanceof z.ZodError ? 400 : 503);
  }
});
const dead = new WeakSet();
const pulse = setInterval(() => {
  for (const ws of wss.clients) {
    if (dead.has(ws)) ws.terminate();
    else {
      dead.add(ws);
      ws.ping();
    }
  }
}, 25000);
run((data) => {
  for (const ws of wss.clients)
    if (ws.readyState === 1) {
      if (ws.bufferedAmount > 262144) ws.close(1013);
      else ws.send(data);
    }
});
export const listening = server.listen(
  port,
  prod ? "0.0.0.0" : "127.0.0.1",
  () => console.log("Krikbuzz Live  http://127.0.0.1:" + port),
);
export async function shutdown() {
  if (stopping) return;
  stopping = true;
  clearInterval(pulse);
  for (const ws of wss.clients) ws.close(1012);
  await new Promise<void>((resolve) => {
    const deadline = setTimeout(() => {
      for (const ws of wss.clients) ws.terminate();
      server.closeAllConnections();
    }, 3000);
    deadline.unref();
    server.close(() => {
      clearTimeout(deadline);
      resolve();
    });
  });
  await stop();
  await end();
}
process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

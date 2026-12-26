import { sendWicket } from "./alerts.ts";
import Redis from "ioredis";
import {
  db,
  job,
  id,
  page,
  head,
  env,
  error,
  metrics,
  advance,
  type Tx,
} from "./db.ts";
import { line, summary, provider } from "./ai.ts";
import { bucket } from "./engine.ts";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
export const redis = env.REDIS_URL
  ? new Redis(env.REDIS_URL, {
      enableOfflineQueue: false,
      maxRetriesPerRequest: 1,
      commandTimeout: 1500,
    })
  : null;
const sub = redis?.duplicate();
for (const client of [redis, sub]) client?.on("error", () => metrics.errors++);
const channel = "krikbuzz:demo";
const limits = new Map<string, number[]>();
setInterval(() => {
  for (const [k, a] of limits)
    if (a.at(-1)! < Date.now() - 60000) limits.delete(k);
}, 60000).unref();
export async function limit(key: string, n = 5, ms = 10000) {
  let ok;
  if (redis) {
    try {
      ok = await redis.eval(
        `local t=redis.call('TIME')
 local now=t[1]*1000+math.floor(t[2]/1000)
 redis.call('ZREMRANGEBYSCORE',KEYS[1],'-inf',now-ARGV[1])
 if redis.call('ZCARD',KEYS[1])>=tonumber(ARGV[2]) then return 0 end
 redis.call('ZADD',KEYS[1],now,ARGV[3])
 redis.call('PEXPIRE',KEYS[1],ARGV[1])
 return 1`,
        1,
        "limit:" + key,
        ms,
        n,
        randomUUID(),
      );
    } catch {
      throw error(503, "Rate limiter unavailable.");
    }
  } else {
    const now = Date.now(),
      a = (limits.get(key) || []).filter((x) => x > now - ms);
    ok = a.length < n;
    if (ok) {
      a.push(now);
      limits.set(key, a);
    }
  }
  if (!ok)
    throw Object.assign(error(429, "Too many attempts. Please wait."), {
      retry: ms / 1000,
    });
}
export async function scoreOver(
  t: Tx,
  cycle: number,
  inningsNo: number,
  over: number,
) {
  const where = { matchId: id, cycle, inningsNo, over };
  const sums = await t.ball.aggregate({
    where,
    _sum: { bat: true, extras: true },
  });
  const runs = sums._sum.bat! + sums._sum.extras!,
    actual = bucket(runs);
  await t.$executeRaw`WITH added AS (
 INSERT INTO "PredictionScore" ("predictionId","actualRuns",points)
 SELECT id,${runs}::int,CASE abs(bucket-${actual}::int) WHEN 0 THEN 10 WHEN 1 THEN 3 ELSE 0 END
 FROM "Prediction" WHERE "matchId"='demo' AND cycle=${cycle} AND "inningsNo"=${inningsNo} AND "over"=${over}
 ON CONFLICT DO NOTHING RETURNING "predictionId",points)
 INSERT INTO "Standing" ("matchId",cycle,"userId",points)
 SELECT p."matchId",p.cycle,p."userId",a.points FROM added a JOIN "Prediction" p ON p.id=a."predictionId"
 ON CONFLICT ("matchId",cycle,"userId") DO UPDATE SET points="Standing".points+EXCLUDED.points`;
}
export const room = new Set<any>();
let closing = false;
const tasks: Promise<void>[] = [];
function loop(fn: () => Promise<unknown>, wait: number) {
  tasks.push(
    (async () => {
      while (!closing) {
        try {
          await fn();
        } catch (e) {
          metrics.errors++;
          if (metrics.errors % 20 === 1)
            console.warn("Worker error", (e as Error).name);
          await delay(500);
        }
        await delay(wait);
      }
    })(),
  );
}
async function work(kind: string, broadcast: (data: any) => void) {
  const rows = await db.$queryRaw<
    { id: bigint; key: string; payload: any; attempts: number }[]
  >`
 UPDATE "MatchEvent" SET "availableAt"=now()+interval '10 seconds',attempts=attempts+1 WHERE id IN
 (SELECT id FROM "MatchEvent" WHERE "doneAt" IS NULL AND kind=${kind} AND "availableAt"<=now() ORDER BY CASE WHEN kind='line' THEN -id ELSE id END LIMIT ${kind === "line" ? 1 : 12} FOR UPDATE SKIP LOCKED)
 RETURNING id,key,payload,attempts`;
  for (const r of rows) {
    const p = r.payload;
    if (kind === "wicket") await sendWicket(p);
    if (kind === "publish") {
      const data =
        p.type === "ball" ? p : { ...p, matchId: id, seq: String(r.id) };
      if (redis) await redis.publish(channel, JSON.stringify(data));
      else broadcast(data);
    }
    const highlights =
      kind === "summary" ? await summary(p.cycle, p.inningsNo) : null;
    const comment = kind === "line" ? await line(p.seq) : undefined;
    if (comment?.source === "local" && provider === "qwen" && r.attempts < 3) {
      await db.matchEvent.updateMany({
        where: { id: r.id, attempts: r.attempts, doneAt: null },
        data: { availableAt: new Date(Date.now() + 1000 * r.attempts) },
      });
      continue;
    }
    await db.$transaction(async (t) => {
      if (
        !(
          await t.matchEvent.updateMany({
            where: { id: r.id, attempts: r.attempts, doneAt: null },
            data: { doneAt: new Date() },
          })
        ).count
      )
        return;
      if (highlights)
        await job(t, "publish", "summary:" + r.key, {
          type: "summary",
          ballSeq: p.seq,
          ...highlights,
        });
      if (comment) {
        await t.commentary.create({ data: comment });
        await job(t, "publish", "line:" + r.key, {
          type: "commentary",
          ballSeq: p.seq,
          text: comment.text,
          source: comment.source,
        });
      } else if (kind === "score") {
        await scoreOver(t, p.cycle, p.inningsNo, p.over);
        await job(t, "publish", "rank:" + r.key, {
          type: "leaderboard",
          cycle: p.cycle,
        });
      }
    });
  }
}
export function run(aux: (data: string) => void) {
  let last = 0;
  const broadcast = (data: any) => {
    if (data.type !== "ball") return aux(JSON.stringify(data));
    if (data.seq <= last) return;
    if (!last || data.seq === last + 1) last = data.seq;
    for (const peer of room) peer(data);
  };
  sub?.on("message", (_, s) => broadcast(JSON.parse(s)));
  sub?.on("ready", () => sub.subscribe(channel).catch(() => metrics.errors++));
  if (sub?.status === "ready")
    void sub.subscribe(channel).catch(() => metrics.errors++);
  loop(() => advance(), 95);
  for (const kind of ["publish", "line", "score", "summary", "wicket"])
    loop(
      () => work(kind, broadcast),
      kind === "publish" ? 45 : kind === "wicket" ? 550 : 225,
    );
  loop(async () => {
    if (!room.size) return;
    const n = await head();
    if (!last) last = n;
    if (last < n) {
      for (const b of await page(last, n)) broadcast(b);
    }
    for (const peer of room) peer.head(n);
  }, 450);
}
export async function stop() {
  closing = true;
  await Promise.allSettled(tasks);
  redis?.disconnect();
  sub?.disconnect();
}

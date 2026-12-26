import { PrismaClient, Prisma, type Ball } from "@prisma/client";
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { fresh, teams, view, play, sample } from "./engine.ts";
export const env = process.env,
  prod = env.NODE_ENV === "production",
  interval = Number(env.SIM_INTERVAL_MS || 2500),
  port = Number(env.PORT || 3000);
if (!env.ALLOWED_ORIGINS && env.RENDER_EXTERNAL_URL)
  env.ALLOWED_ORIGINS = new URL(env.RENDER_EXTERNAL_URL).origin;
if (
  prod &&
  (!env.REDIS_URL ||
    !env.DATABASE_URL ||
    !env.ALLOWED_ORIGINS ||
    !env.JWT_SECRET)
)
  throw Error("Missing production settings");
export const secret = env.JWT_SECRET || randomBytes(48).toString("hex");
if (
  secret.length < 32 ||
  !Number.isInteger(interval) ||
  interval < 100 ||
  !Number.isInteger(port) ||
  port < 1 ||
  port > 65535
)
  throw Error("Invalid configuration");
export const metrics = {
  missed: 0,
  errors: 0,
  fallbacks: 0,
  moderationFailures: 0,
  pushSent: 0,
  pushFailed: 0,
};
let pg: import("embedded-postgres").default | undefined;
if (!env.DATABASE_URL) {
  const { default: Postgres } = await import("embedded-postgres");
  const dir = resolve(env.LOCAL_DIR || ".local/data");
  mkdirSync(dir, { recursive: true });
  if (!existsSync(dir + "/key"))
    writeFileSync(dir + "/key", randomBytes(24).toString("hex"), {
      mode: 0o600,
    });
  const password = readFileSync(dir + "/key", "utf8"),
    databaseDir = dir + "/pg",
    port = Number(env.PGPORT || 15432);
  pg = new Postgres({
    databaseDir,
    user: "postgres",
    authMethod: "scram-sha-256",
    password,
    port,
    persistent: true,
    autoRehydrateSymlinks: true,
    onLog: env.PG_DEBUG ? console.log : () => {},
  });
  if (!existsSync(databaseDir + "/PG_VERSION")) await pg.initialise();
  await pg.start();
  env.DATABASE_URL =
    "postgresql://postgres:" +
    password +
    "@127.0.0.1:" +
    port +
    "/postgres?connection_limit=10";
  try {
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "migrate", "deploy"],
      { stdio: "inherit" },
    );
  } catch (e) {
    await pg.stop();
    throw e;
  }
}
export const db = new PrismaClient();
export async function end() {
  await db.$disconnect();
  await pg?.stop();
}
export type Tx = Prisma.TransactionClient;
export const id = "demo";
export function error(
  status: number,
  message: string,
  code = "REQUEST_FAILED",
) {
  return Object.assign(Error(message), { status, code });
}
export async function seed() {
  await db.$transaction(async (t) => {
    await t.$executeRawUnsafe("SELECT pg_advisory_xact_lock(68193)");
    if (!(await t.match.findUnique({ where: { id } }))) {
      await t.match.create({ data: { id, teams, nextDue: new Date() } });
      await t.innings.create({ data: fresh() });
    }
  });
}
export const lock = async (t: Tx) => {
  await t.$queryRaw`SELECT id FROM "Match" WHERE id='demo' FOR UPDATE`;
  const m = await t.match.findUniqueOrThrow({ where: { id } });
  if (m.status !== "LIVE") throw error(409, "Match inactive");
  return m;
};
export const current = async (t: Tx) => {
  const m = await t.match.findUniqueOrThrow({ where: { id } });
  if (!m.lastSeq) return view(fresh(), 0, 0);
  return (
    await t.ball.findUniqueOrThrow({
      where: { matchId_seq: { matchId: id, seq: m.lastSeq } },
    })
  ).snapshot as ReturnType<typeof view>;
};
export const head = async () =>
  (await db.match.findUniqueOrThrow({ where: { id } })).lastSeq;
export function wire(b: Ball) {
  const { generatedAt, inningsNo, ...rest } = b;
  return {
    ...rest,
    type: "ball",
    innings: inningsNo,
    generatedAtMs: generatedAt.getTime(),
  };
}
export async function page(start: number, end: number, take = 100) {
  return (
    await db.ball.findMany({
      where: { matchId: id, seq: { gt: start, lte: end } },
      orderBy: { seq: "asc" },
      take,
    })
  ).map(wire);
}
export const job = (
  t: Tx,
  kind: string,
  key: string,
  payload: Prisma.InputJsonValue,
) => t.matchEvent.create({ data: { matchId: id, kind, key, payload } });
export function advance(operator?: string, command?: string) {
  return db.$transaction(async (t) => {
    const m = await lock(t);
    const [{ now }] = await t.$queryRaw<
      { now: Date }[]
    >`SELECT clock_timestamp() AS now`;
    if (!operator && now < m.nextDue) return;
    if (+now - +m.nextDue + interval > 3000) metrics.missed++;
    const where = {
      matchId_cycle_number: {
        matchId: id,
        cycle: m.cycle,
        number: m.currentInnings,
      },
    };
    const s = await t.innings.findUniqueOrThrow({ where });
    const b = play(s, m.lastSeq + 1, sample()),
      next = b.snapshot.score,
      key = String(b.seq);
    const row = await t.ball.create({
      data: { ...b, generatedAt: new Date() },
    });
    await t.innings.update({ where, data: b.after });
    if (b.after.closed) await t.innings.create({ data: next });
    await t.match.update({
      where: { id },
      data: {
        lastSeq: b.seq,
        cycle: next.cycle,
        currentInnings: next.number,
        nextDue: new Date(+now + interval),
      },
    });
    await job(t, "publish", "ball:" + key, wire(row) as Prisma.InputJsonValue);
    await job(t, "line", key, { seq: b.seq });
    if (b.wicket && env.VAPID_PRIVATE)
      await job(t, "wicket", key, {
        seq: b.seq,
        title: "Wicket! " + b.striker + " is out",
        body:
          b.after.battingTeam +
          " • " +
          b.after.runs +
          "/" +
          b.after.wickets +
          " after " +
          Math.floor(b.after.legal / 6) +
          "." +
          (b.after.legal % 6) +
          " overs",
        at: row.generatedAt.getTime(),
      });
    if (b.after.closed)
      await job(t, "summary", key, {
        seq: b.seq,
        cycle: s.cycle,
        inningsNo: s.number,
      });
    if (b.snapshot.overDone)
      await job(t, "score", key, {
        cycle: s.cycle,
        inningsNo: s.number,
        over: b.over,
      });
    if (operator)
      await t.matchEvent.create({
        data: {
          matchId: id,
          kind: "audit",
          key: operator + ":" + command,
          payload: { operator, seq: b.seq },
          doneAt: new Date(),
        },
      });
    return { matchId: id, seq: b.seq };
  });
}

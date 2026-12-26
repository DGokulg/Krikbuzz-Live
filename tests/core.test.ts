import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setImmediate as tick } from "node:timers/promises";
import { join } from "../server/replay.mjs";
import { play, fresh, sample, bucket, rate } from "../server/engine";
const dot = { kind: "normal", bat: 0 },
  wide = { kind: "wide", bat: 0 },
  out = { kind: "bowled", bat: 0 };
test("extras, strike rotation and free hits", () => {
  const s = {
    ...fresh(),
    runs: 34,
    legal: 35,
    wickets: 1,
    striker: "A",
    partner: "B",
  };
  const a = play(s, 1, wide),
    b = play(a.after, 2, { kind: "noBall", bat: 1 }),
    c = play(b.after, 3, { ...dot, bat: 1 });
  assert.deepEqual(
    [
      a.over,
      b.over,
      c.over,
      c.after.runs,
      c.after.legal,
      c.after.striker,
      rate(c.after),
    ],
    [6, 6, 6, 38, 36, "B", "6.33"],
  );
  assert.equal(play(play(b.after, 3, wide).after, 4, out).wicket, false);
  assert.deepEqual([5, 6, 10, 11].map(bucket), [0, 1, 1, 2]);
  assert.equal(
    Array.from({ length: 100 }, (_, i) => sample(() => (i + 0.5) / 100)).filter(
      (p) => p.kind === "wide",
    ).length,
    4,
  );
});
test("two full games, tie, all out and wide to win", () => {
  let s = fresh();
  for (let i = 1; i <= 480; i++) {
    const b = play(s, i, dot);
    s = b.snapshot.score;
    if (i % 240 === 0) assert.equal(b.snapshot.result, "Match tied");
  }
  assert.equal(s.cycle, 3);
  const m = play({ ...s, wickets: 9 }, 481, out).snapshot;
  assert.equal(m.score.target, 1);
  const win = play(m.score, 482, wide);
  assert.equal(win.snapshot.cycle, 4);
  assert.equal(win.after.legal, 0);
});
test("overlapping replay, out of order hints and missed final notice", async () => {
  const room = new Set<any>(),
    sent: number[] = [];
  const ws = Object.assign(new EventEmitter(), {
    readyState: 1,
    bufferedAmount: 0,
    send: (s: string) => sent.push(JSON.parse(s).seq),
    close: () => assert.fail(),
  });
  let high = 10,
    reads = 0;
  const notify = (...ns: number[]) => {
    for (const seq of ns) {
      high = Math.max(high, seq);
      for (const p of room) p({ seq });
    }
  };
  const db = {
    head: async () => {
      reads++;
      if (reads === 2) notify(13, 14);
      if (reads === 3) notify(16, 15);
      return high;
    },
    page: async (n: number, end: number) => {
      if (n === 5) notify(12, 11, 8);
      return Array.from({ length: end - n }, (_, i) => ({ seq: n + i + 1 }));
    },
  };
  const peer = join(ws, room, db, 5);
  await tick();
  await tick();
  notify(17, 17);
  high = 18;
  peer.head(18);
  await tick();
  await tick();
  assert.deepEqual(
    sent,
    Array.from({ length: 13 }, (_, i) => i + 6),
  );
  ws.emit("close");
  assert.equal(room.size, 0);
});

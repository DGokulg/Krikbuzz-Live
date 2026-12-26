export const teams = [
  {
    name: "Mumbai Waves",
    code: "MUM",
    players: [
      "Aarav Shah",
      "Dev Malhotra",
      "Ishan Roy",
      "Rohan Desai",
      "Kabir Rao",
      "Arjun Patel",
      "Yash Mehta",
      "Rehan Ali",
      "Om Kulkarni",
      "Varun Das",
      "Sanjay Gill",
    ],
  },
  {
    name: "Chennai Kings",
    code: "CHE",
    players: [
      "Karthik Raj",
      "Sai Kumar",
      "Arun Nair",
      "Surya Mani",
      "Nikhil Rao",
      "Rahul Sen",
      "Pranav Iyer",
      "Jay Ravi",
      "Ajay Singh",
      "Aditya Paul",
      "Vijay Babu",
    ],
  },
];
export function fresh(cycle = 1, number = 1, target: number | null = null) {
  const t = teams[number - 1];
  return {
    matchId: "demo",
    cycle,
    number,
    battingTeam: t.name,
    runs: 0,
    wickets: 0,
    extras: 0,
    legal: 0,
    striker: t.players[0],
    partner: t.players[1],
    nextIndex: 2,
    target,
    freeHit: false,
    closed: false,
  };
}
export type Score = ReturnType<typeof fresh>;
export function sample(random = Math.random) {
  let n = Math.floor(random() * 100);
  for (const [weight, kind, bat] of [
    [28, "normal", 0],
    [32, "normal", 1],
    [10, "normal", 2],
    [2, "normal", 3],
    [12, "normal", 4],
    [6, "normal", 6],
    [4, "bowled", 0],
    [4, "wide", 0],
    [2, "noBall", 1],
  ] as const) {
    if (n < weight) return { kind, bat };
    n -= weight;
  }
  throw Error("Invalid draw");
}
export const bucket = (runs: number) => (runs <= 5 ? 0 : runs <= 10 ? 1 : 2);
export const rate = (s: Score) =>
  s.legal ? ((6 * s.runs) / s.legal).toFixed(2) : "—";
export const overs = (s: Score) =>
  Math.floor(s.legal / 6) + "." + (s.legal % 6);
export const view = (score: Score, lastSeq: number, lastOver: number) => ({
  id: "demo",
  cycle: score.cycle,
  innings: score.number,
  score,
  lastSeq,
  openOver: lastOver < 20 ? lastOver + 1 : null,
});
export function play(
  before: Score,
  seq: number,
  p: { kind: string; bat: number },
) {
  if (before.closed) throw Error("Closed innings");
  const s = { ...before },
    over = Math.floor(s.legal / 6) + 1;
  const kind = s.freeHit && p.kind === "bowled" ? "normal" : p.kind;
  const legal = !["wide", "noBall"].includes(kind),
    extras = legal ? 0 : 1,
    wicket = kind === "bowled",
    bat = p.bat;
  const swap = () => {
    [s.striker, s.partner] = [s.partner, s.striker];
  };
  s.runs += bat + extras;
  s.extras += extras;
  if (legal) s.legal++;
  s.freeHit = kind === "noBall" || (!legal && s.freeHit);
  if (bat % 2) swap();
  if (wicket && ++s.wickets < 10)
    s.striker = teams[s.number - 1].players[s.nextIndex++];
  const overDone = legal && s.legal % 6 === 0;
  s.closed =
    s.legal === 120 ||
    s.wickets === 10 ||
    (s.target !== null && s.runs >= s.target);
  if (overDone && !s.closed) swap();
  let result = "",
    next = s;
  if (s.closed) {
    if (s.number === 1) {
      next = fresh(s.cycle, 2, s.runs + 1);
      result = next.battingTeam + " need " + next.target + " to win";
    } else {
      const margin = s.target! - 1 - s.runs;
      result =
        margin === 0
          ? "Match tied"
          : margin < 0
            ? s.battingTeam + " won by " + (10 - s.wickets) + " wicket(s)"
            : teams[0].name + " won by " + margin + " run(s)";
      next = fresh(s.cycle + 1);
    }
  }
  return {
    matchId: "demo",
    seq,
    cycle: s.cycle,
    inningsNo: s.number,
    over,
    striker: before.striker,
    kind,
    bat,
    extras,
    wicket,
    legal,
    after: s,
    snapshot: { ...view(next, seq, s.closed ? 0 : over), result, overDone },
  };
}

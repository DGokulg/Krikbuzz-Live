import { db, current, env, metrics, error, prod, id } from "./db.ts";
import { factsFor, moderationGuard } from "./facts.ts";
import { type Score, overs } from "./engine.ts";
import { choose, provider } from "./provider.ts";
export { provider };
const key = env.AI_API_KEY || env.GROQ_API_KEY;
const local = env.LOCAL_AI_URL;
export const cheers = [
  "Great shot!",
  "Great catch!",
  "Come on Mumbai!",
  "Come on Chennai!",
  "What an over!",
];
export const presets = !prod && !key && !local;
export async function moderate(text: string) {
  if (presets && cheers.includes(text)) return;
  const guard = moderationGuard(text);
  if (guard === "block")
    throw error(
      422,
      "Message blocked. Please keep the chat respectful.",
      "MODERATION_BLOCKED",
    );
  if (guard === "safe") return;
  const decision = await choose(
    "chat",
    "Moderate a public cricket discussion. Allow greetings, cheering, cricket terms like shot, sporting criticism and normal conversation. Block insults, obscene language, threats, multilingual abuse, harassment, and spam. Examples: What a shot! = allow. You are an idiot = block:abuse.",
    text,
    ["allow", "block:abuse", "block:spam", "block:other"],
  );
  if (decision && decision.value !== "allow")
    throw error(
      422,
      "Message blocked. Please keep the chat respectful.",
      "MODERATION_BLOCKED",
    );
  if (!decision) {
    metrics.moderationFailures++;
    throw error(
      503,
      "The moderator is unavailable. Your message was not published. Please retry.",
    );
  }
}

// Constrain both clauses to facts from this delivery. The model writes a sentence
// with an outcome and an impact, without inventing a bowler, field position or shot.
export async function line(seq: number) {
  const b = await db.ball.findUniqueOrThrow({
    where: { matchId_seq: { matchId: id, seq } },
  });
  const s = b.after as unknown as Score,
    n = b.striker;
  const actions = b.wicket
    ? [
        "Bowled! " + n + " is out",
        "The stumps go down! " + n + " departs",
        n + " is bowled",
      ]
    : b.kind === "wide"
      ? [
          "Wide to " + n,
          n + " watches a wide go by",
          "One extra for a wide to " + n,
        ]
      : b.kind === "noBall"
        ? [
            "No-ball! " + n + " takes a single",
            n + " takes one off a no-ball",
            "A single for " + n + " plus a no-ball",
          ]
        : b.bat === 6
          ? [
              n + " clears the rope for six",
              "Six! " + n + " goes big",
              n + " hits a maximum",
            ]
          : b.bat === 4
            ? [
                n + " finds the boundary for four",
                "Four runs for " + n,
                "Four! " + n + " reaches the rope",
              ]
            : !b.bat
              ? ["No run for " + n, n + " plays out a dot", "Dot ball to " + n]
              : b.bat === 1
                ? [
                    n + " takes a single",
                    "One run for " + n,
                    n + " rotates the strike with a single",
                  ]
                : [
                    n + " picks up " + b.bat + " runs",
                    b.bat + " runs off the bat of " + n,
                    n + " adds " + b.bat + " runs",
                  ];
  const total = s.runs + "/" + s.wickets;
  const effects = [
    s.battingTeam + " " + total,
    total + " after " + overs(s) + " overs",
    "the score " +
      (b.bat + b.extras || b.wicket ? "moves to " : "stays at ") +
      total,
  ];
  if (s.closed) effects.unshift("the innings ends at " + total);
  else if (s.target)
    effects.unshift(
      s.target - s.runs + " needed from " + (120 - s.legal) + " balls",
    );
  else if (s.freeHit) effects.unshift("free hit coming up");
  else if (b.legal && s.legal % 6 === 0)
    effects.unshift("over " + b.over + " ends at " + total);
  else effects.unshift(s.striker + " on strike next");
  const rotate = (a: string[]) => [
    ...a.slice(seq % a.length),
    ...a.slice(0, seq % a.length),
  ];
  const lines = actions.flatMap((x) => effects.map((y) => x + " — " + y + "."));
  const input = {
    striker: n,
    pattern: [
      b.kind,
      b.bat,
      b.wicket,
      s.closed
        ? "closed"
        : s.target
          ? "chase"
          : s.freeHit
            ? "freehit"
            : b.legal && s.legal % 6 === 0
              ? "over"
              : "next",
    ].join(":"),
    outcome: b.kind,
    situation: effects[0],
    offBat: b.bat,
    extras: b.extras,
    overs: overs(s),
    score: total,
  };
  const selected = await choose(
    "line",
    "Write one lively cricket commentary sentence from the supplied facts only. Combine one valid action and one valid consequence using the specified punctuation. Return only the sentence.",
    input,
    lines,
  );
  if (!selected) metrics.fallbacks++;
  return {
    matchId: id,
    seq,
    text: selected?.value || rotate(lines)[0],
    source: selected?.source || "local",
  };
}
export async function answerMatch(question: string) {
  const { facts, intent, seq, cycle } = await db.$transaction(
    async (t) => {
      const m = await current(t);
      const all = await t.ball.findMany({
        where: { matchId: id, cycle: m.cycle, seq: { lte: m.lastSeq } },
        orderBy: { seq: "asc" },
        select: {
          inningsNo: true,
          over: true,
          striker: true,
          kind: true,
          bat: true,
          extras: true,
          wicket: true,
          legal: true,
        },
      });
      return {
        ...factsFor(m.score, m.lastSeq, all, question),
        seq: m.lastSeq,
        cycle: m.cycle,
      };
    },
    { isolationLevel: "RepeatableRead" },
  );
  const predicted =
    intent === "unsupported"
      ? undefined
      : await choose(
          "ask",
          "Classify a private cricket question. top means top scorer. boundaries counts fours and sixes. latest means last delivery. player means named player. Refuse unknown information as unsupported.",
          question,
          Object.keys(facts),
        );
  const resolved =
    intent || (predicted?.value as keyof typeof facts) || "unsupported";
  return {
    answer: facts[resolved] || facts.unsupported,
    seq,
    cycle,
    source: predicted?.value === resolved ? predicted.source : "records",
    intent: resolved,
  };
}
export async function ask(question: string) {
  return (await answerMatch(question)).answer;
}

export async function summary(cycle: number, inningsNo: number) {
  const balls = await db.ball.findMany({
    where: { matchId: id, cycle, inningsNo },
    orderBy: { seq: "asc" },
  });
  const overs = new Map<number, number>(),
    batters = new Map<string, number>();
  for (const b of balls) {
    overs.set(b.over, (overs.get(b.over) || 0) + b.bat + b.extras);
    if (b.kind !== "wide")
      batters.set(b.striker, (batters.get(b.striker) || 0) + b.bat);
  }
  const best = [...batters].sort((a, b) => b[1] - a[1])[0];
  const [over, runs] = [...overs].sort((a, b) => b[1] - a[1])[0];
  const total = balls.reduce((n, b) => n + b.bat + b.extras, 0);
  const wickets = balls.filter((b) => b.wicket).length;
  const facts = {
    score: total + " runs for " + wickets + " wickets.",
    batting: best
      ? best[0] + " made " + best[1] + " runs."
      : "All runs came from wides.",
    surge: "Over " + over + " produced " + runs + " runs.",
    boundaries:
      balls.filter((b) => b.bat === 4).length +
      " fours and " +
      balls.filter((b) => b.bat === 6).length +
      " sixes.",
  };
  const options = [
    "score,batting,surge",
    "score,boundaries,batting",
    "score,surge,boundaries",
  ];
  const choice = await choose(
    "summary",
    "Choose the best three highlights in order for this innings.",
    facts,
    options,
  );
  return {
    cycle,
    inningsNo,
    source: choice?.source || "local",
    highlights: (choice?.value || options[0])
      .split(",")
      .map((k) => facts[k as keyof typeof facts]),
  };
}

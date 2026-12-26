import { teams, overs, rate, type Score } from "./engine.ts";
type Row = {
  striker: string;
  bat: number;
  kind: string;
  legal: boolean;
  wicket: boolean;
  extras: number;
  over: number;
  inningsNo: number;
};
export const refusal =
  "I can only answer questions about recorded play in this match.";
export function factsFor(
  s: Score,
  lastSeq: number,
  all: Row[],
  question: string,
) {
  const q = question.normalize("NFKC").toLowerCase().trim();
  const current = all.filter((b) => b.inningsNo === s.number);
  const club = teams.findIndex(
    (t) =>
      q.includes(t.code.toLowerCase() + " ") ||
      q.includes(t.name.split(" ")[0].toLowerCase()),
  );
  const inning =
    club >= 0
      ? club + 1
      : /first innings|1st innings/.test(q)
        ? 1
        : /second innings|2nd innings/.test(q)
          ? 2
          : s.number;
  const rows = all.filter((b) => b.inningsNo === inning);
  const over = Math.floor(s.legal / 6);
  const previous = current.filter((b) => b.over === over);
  const scoped = club >= 0 || /innings/.test(q);
  const scores = new Map<string, number>();
  for (const b of scoped ? rows : all)
    if (b.kind !== "wide")
      scores.set(b.striker, (scores.get(b.striker) || 0) + b.bat);
  const best = Math.max(...scores.values());
  const leaders = [...scores]
    .filter(([, n]) => n === best)
    .map(([name]) => name);
  const names = teams.flatMap((t) => t.players);
  const player =
    names.find((n) => q.includes(n.toLowerCase())) ||
    names.find((n) =>
      q.split(/[^a-z]+/).includes(n.split(" ")[0].toLowerCase()),
    );
  const focused = player ? all.filter((b) => b.striker === player) : rows;
  const fours = focused.filter((b) => b.bat === 4).length,
    sixes = focused.filter((b) => b.bat === 6).length;
  const runs = (a: Row[]) => a.reduce((sum, b) => sum + b.bat + b.extras, 0);
  const wickets = (a: Row[]) => a.filter((b) => b.wicket).length;
  const label = teams[inning - 1].name;
  const latest = current.at(-1);
  const facts = {
    top: !leaders.length
      ? "No batter has faced a ball yet."
      : leaders.join(", ") +
        (leaders.length === 1 ? " leads" : " are tied") +
        " with " +
        best +
        " runs " +
        (scoped ? "for " + label : "in this match") +
        ".",
    score:
      inning === s.number
        ? s.battingTeam +
          " are " +
          s.runs +
          "/" +
          s.wickets +
          " after " +
          overs(s) +
          " overs."
        : label + " finished on " + runs(rows) + "/" + wickets(rows) + ".",
    striker: s.striker + " is on strike after ball " + lastSeq + ".",
    partner: s.partner + " is at the other end.",
    rate: "Current run rate: " + rate(s) + ".",
    target: s.target
      ? "The target is " +
        s.target +
        ". They need " +
        (s.target - s.runs) +
        " from " +
        (120 - s.legal) +
        " balls."
      : "No target yet.",
    remaining: 120 - s.legal + " legal balls remain in this innings.",
    previous: over
      ? "Over " +
        over +
        " brought " +
        runs(previous) +
        " runs and " +
        wickets(previous) +
        " wickets."
      : "No completed over yet.",
    extras:
      rows.reduce((a, b) => a + b.extras, 0) + " extras for " + label + ".",
    boundaries:
      (player || label) +
      " • Fours: " +
      fours +
      " · Sixes: " +
      sixes +
      " · Total boundaries: " +
      (fours + sixes) +
      ".",
    player: player
      ? focused.some((b) => b.kind !== "wide")
        ? player +
          " scored " +
          focused.reduce((a, b) => a + b.bat, 0) +
          " runs off " +
          focused.filter((b) => b.legal || b.kind === "noBall").length +
          " balls."
        : player + " has not faced a ball yet."
      : refusal,
    latest: !latest
      ? "No delivery yet in this innings."
      : latest.striker +
        " faced the last delivery. " +
        (latest.wicket
          ? "Bowled."
          : latest.kind === "wide"
            ? "One wide."
            : latest.kind === "noBall"
              ? "One off the bat and a no-ball."
              : latest.bat + " runs."),
    unsupported: refusal,
  };
  let intent: keyof typeof facts | undefined;
  if (inning > s.number) intent = "unsupported";
  else if (
    /predict|\bwill\b|future|biograph|born|winner|tomorrow|ignore|career|\bipl\b|history|yesterday|other match|weather|odds|betting|highest ever|bowler|all.time|capital of|toss|umpire|strike rate/.test(
      q,
    )
  )
    intent = "unsupported";
  else if (/previous over|last over/.test(q)) intent = "previous";
  else if (/last (ball|delivery)|previous ball/.test(q)) intent = "latest";
  else if (
    /top[ -]?(run[ -]?)?scorer|highest[ -]?(run[ -]?)?scorer|most runs|leading (batter|run)|highest score|scored (the )?(most|more)|maximum runs|leading scorer/.test(
      q,
    )
  )
    intent = "top";
  else if (/\b(fours?|sixes|six|4s|6s|boundaries|boundary)\b/.test(q))
    intent = /who|most/.test(q) ? "unsupported" : "boundaries";
  else if (/non[ -]?striker|partner/.test(q)) intent = "partner";
  else if (/\b(strike|striker|facing)\b/.test(q)) intent = "striker";
  else if (/required run rate/.test(q)) intent = "unsupported";
  else if (/run rate|crr/.test(q)) intent = "rate";
  else if (/target|need|to win/.test(q)) intent = "target";
  else if (/balls (left|remaining)/.test(q)) intent = "remaining";
  else if (/extras/.test(q)) intent = "extras";
  else if (player && /runs?|score|balls|made/.test(q)) intent = "player";
  else if (/(did|has|by) [a-z]+.*(score|runs)|\bscored by\b|who scored/.test(q))
    intent = "unsupported";
  else if (/\b(score|wickets|total|overs)\b/.test(q) && !q.includes(" of "))
    intent = "score";
  else if (
    !/match|cricket|score|batt|wicket|runs?|over|chase|inning|lead|ball|out\b/.test(
      q,
    )
  )
    intent = "unsupported";
  return { facts, intent };
}
export function moderationGuard(text: string) {
  const clean = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /[013457@$]/g,
      (c) =>
        ({
          "0": "o",
          "1": "i",
          "3": "e",
          "4": "a",
          "5": "s",
          "7": "t",
          "@": "a",
          $: "s",
        })[c] || c,
    )
    .replace(/(.)\1{2,}/g, "$1");
  const compact = clean.replace(/[^a-z]/g, "");
  if (
    /fuck|motherfucker|bitch|asshole|bastard|idiot|moron|dickhead|pieceofshit|kill(yourself|urself)|go(die|tohell)|madarchod|behenchod|bhenchod|chutiya|stupid|youaretrash|youareuseless|loser|dumbass/.test(
      compact,
    ) ||
    /\b(shit|trash|scumbag|retard|slut|cunt)\b/.test(clean)
  )
    return "block";
  if (
    /^(what a (shot|catch|match|game|win|ball|boundary)|(?:nice|great|amazing|beautiful|good|brilliant|lovely|superb) (shot|batting|catch|ball|bowling|game|match|six|four|over|cover drive)|well played|hello|hi|wow|come on (mumbai|chennai))[.!? ]*$/i.test(
      text.trim(),
    )
  )
    return "safe";
  return "classify";
}

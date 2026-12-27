import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import {
  AudioLines,
  ChevronRight,
  UserRound,
  Zap,
  Crown,
  Waves,
} from "lucide-react";
import { useEffect, useState } from "react";
import { overs, rate, teams } from "../server/engine";
import { api, type Ball, type Match } from "./live";

import "./style.css";
function Badge({ b }: { b: Ball }) {
  const code = b.wicket
    ? "W"
    : b.kind === "wide"
      ? "Wd"
      : b.kind === "noBall"
        ? "Nb"
        : b.bat;
  return (
    <span
      className={"badge b" + code}
      title={b.kind === "noBall" ? "No-ball + single" : b.kind}
    >
      {code}
    </span>
  );
}
export function Board({
  m,
  balls,
  status,
}: {
  m: Match;
  balls: Ball[];
  status: string;
}) {
  const s = m.score,
    t = teams[2 - m.innings];
  const recent = balls
    .filter(
      (b) =>
        b.innings === m.innings &&
        b.cycle === m.cycle &&
        b.over === balls[0].over,
    )
    .reverse();
  const overRuns = recent.reduce((sum, b) => sum + b.bat + b.extras, 0);
  return (
    <section className="board">
      <div className="hero">
        <div className="stadium" aria-hidden="true" />
        <div className="heroText">
          <div className="eyebrow">
            <b className={status === "Live" ? "live" : "stale"}>
              <i />
              {status}
            </b>
            T20 • MATCH {String(m.cycle).padStart(2, "0")}
            <span>/</span>
            {m.innings === 1 ? "1ST" : "2ND"} INNINGS
          </div>
          <h1>
            <span className={"crest team" + m.innings} aria-hidden="true">
              {m.innings === 1 ? <Waves /> : <Crown />}
            </span>
            {s.battingTeam} <small>vs {t.name}</small>
          </h1>
          <div
            className="score"
            aria-live={status === "Live" ? "polite" : "off"}
          >
            {s.runs}
            <em>/</em>
            {s.wickets}{" "}
            <span>
              {overs(s)} <small>/ 20 ov</small>
            </span>
          </div>
          <div className="stats">
            CRR <strong>{rate(s)}</strong>
            <i />
            Extras <strong>{s.extras}</strong>
            {s.target && (
              <>
                <i />
                Target <strong>{s.target}</strong>
              </>
            )}
            {s.freeHit && <b>FREE HIT</b>}
          </div>
          {s.target && (
            <strong className="chase">
              Need {s.target - s.runs} off {120 - s.legal}
            </strong>
          )}
        </div>
      </div>
      <div className="batters">
        <div>
          <Zap size={18} />
          <span>On strike</span>
          <b>{s.striker}</b>
        </div>
        <div>
          <UserRound size={18} />
          <span>Non-striker</span>
          <b>{s.partner}</b>
        </div>
        <div className="strip">
          <div className="overTitle">
            {m.overDone ? "Last" : "This"} over{" "}
            <b>
              {overRuns} {overRuns === 1 ? "run" : "runs"}
            </b>
          </div>
          <div className="tokens">
            {recent.map((b) => (
              <Badge b={b} key={b.seq} />
            ))}
            {Array.from(
              { length: 6 - recent.filter((b) => b.legal).length },
              (_, i) => (
                <span key={i} />
              ),
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
function Highlights({ seq }: { seq: number }) {
  const [summary, show] = useState<string[]>([]);
  useEffect(() => {
    let active = true,
      timer: number,
      tries = 0;
    async function load() {
      try {
        const { summary } = await api("/summaries/" + seq);
        if (!active) return;
        if (summary) return show(summary.highlights);
      } catch {}
      if (active && ++tries < 6) timer = window.setTimeout(load, 2000);
    }
    void load();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [seq]);
  return summary.length ? (
    <div className="highlights">
      <strong>Innings highlights</strong>
      <ul>
        {summary.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
    </div>
  ) : null;
}
export function sourceLabel(s?: string) {
  return s === "groq-cache"
    ? "Groq AI · cached phrasing"
    : s === "qwen"
      ? "Qwen AI"
      : s === "groq"
        ? "Groq AI"
        : s === "local"
          ? "Score facts"
          : s === "records"
            ? "Match records"
            : "Pending";
}
export function Feed({
  balls,
  lines,
}: {
  balls: Ball[];
  lines: Record<number, { text: string; source: string }>;
}) {
  const [old, show] = useState<Ball[]>([]),
    [past, save] = useState<Record<number, { text: string; source: string }>>(
      {},
    ),
    [err, fail] = useState("");
  const list = old.length ? old : balls;
  async function older() {
    const n = list.at(-1)!.seq - 1;
    try {
      const [a, c] = await Promise.all([
        api(
          "/balls?since=" + Math.max(0, n - 30) + "&limit=" + Math.min(n, 30),
        ),
        api("/commentary?from=" + Math.max(1, n - 29) + "&to=" + n),
      ]);
      show(a.balls.reverse());
      save(Object.fromEntries(c.lines.map((b: any) => [b.ballSeq, b])));
      fail("");
    } catch {
      fail("History unavailable. Try again.");
    }
  }
  return (
    <section className="card feed">
      <h2>
        <AudioLines />
        AI commentary{" "}
        {old.length ? (
          <button onClick={() => show([])} className="link">
            Back to live
          </button>
        ) : (
          <small>Ball by ball</small>
        )}
      </h2>
      <div className="scroll">
        {!list.length && <p>Waiting for the opening ball…</p>}
        {list.map((b) => (
          <div key={b.seq}>
            {b.snapshot.result && (
              <>
                <div className="result">{b.snapshot.result}</div>
                <Highlights seq={b.seq} />
              </>
            )}
            {b.snapshot.overDone && (
              <div className="over">
                End of over {b.over}{" "}
                <strong>
                  {teams[b.innings - 1].code} {b.after.runs}/{b.after.wickets}
                </strong>
              </div>
            )}
            <div className="row" data-seq={b.seq}>
              <time>{overs(b.after)}</time>
              <Badge b={b} />
              <div>
                <b>
                  {b.wicket
                    ? "Wicket"
                    : b.kind === "wide"
                      ? "Wide"
                      : b.kind === "noBall"
                        ? "No-ball + 1"
                        : b.bat === 4
                          ? "Four!"
                          : b.bat === 6
                            ? "Six!"
                            : !b.bat
                              ? "Dot ball"
                              : b.bat === 1
                                ? "1 run"
                                : b.bat + " runs"}
                </b>
                <span className="source">
                  #{b.seq} ·{" "}
                  {sourceLabel((lines[b.seq] || past[b.seq])?.source)}
                </span>
                <p>
                  {(lines[b.seq] || past[b.seq])?.text || "Writing commentary…"}
                </p>
              </div>
              <strong>
                {b.after.runs}/{b.after.wickets}
              </strong>
            </div>
          </div>
        ))}
        {list.at(-1)?.seq! > 1 && (
          <button
            className="link"
            onClick={async (e) => {
              const a = e.currentTarget.parentElement;
              await older();
              a!.scrollTop = 0;
            }}
          >
            Earlier deliveries <ChevronRight />
          </button>
        )}
        {err}
      </div>
    </section>
  );
}

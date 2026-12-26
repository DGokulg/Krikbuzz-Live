import { useEffect, useState } from "react";
import { Activity, ArrowLeft, ShieldCheck } from "lucide-react";
import { api, type Match } from "./live";
import type { Session } from "./Account";
import "./admin.css";

type Metrics = {
  sockets: number;
  redis: string;
  push: boolean;
  pushSent: number;
  pushFailed: number;
  moderationFailures: number;
  fallbacks: number;
  oldestDueMs: number;
  ai: {
    lastModerator: string;
    groq: number;
    qwen: number;
    cacheHits: number;
    errors: number;
    lastError: string;
    waiting: Record<string, number>;
  };
};
export function Admin({
  session,
  match,
  login,
}: {
  session?: Session;
  match?: Match;
  login: () => void;
}) {
  const [data, set] = useState<Metrics>(),
    [error, fail] = useState(""),
    [result, report] = useState(""),
    [busy, wait] = useState(false);
  const admin = session?.user.role === "admin";
  useEffect(() => {
    if (!admin) return;
    let active = true;
    const load = () =>
      api("metrics")
        .then((r) => {
          if (active) {
            set(r);
            fail("");
          }
        })
        .catch((e) => {
          if (active) fail(e.message);
        });
    void load();
    const timer = setInterval(load, 5000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [admin]);
  async function advance() {
    wait(true);
    report("");
    try {
      const r = await fetch("/api/matches/demo/simulate", {
        method: "POST",
        headers: { "Idempotency-Key": crypto.randomUUID() },
      });
      const body = await r.json();
      report(
        r.ok
          ? "Delivery #" + body.seq + " stored and queued for broadcast."
          : body.error.message,
      );
    } catch {
      report("Connection lost. Check the sequence before trying again.");
    } finally {
      wait(false);
    }
  }
  return (
    <section className="ops">
      <a href="/">
        <ArrowLeft /> Match centre
      </a>
      <h1>
        <ShieldCheck /> Admin portal
      </h1>
      {!admin ? (
        <div className="card">
          <h2>
            {session ? "Admin access required" : "Sign in as an administrator"}
          </h2>
          <p>Only provisioned accounts can control the demo.</p>
          {!session && (
            <button className="primary" onClick={login}>
              Admin sign in
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="opsGrid">
            <section className="card">
              <h2>Demo match</h2>
              <p>
                {match?.score.battingTeam} · Innings {match?.innings}
              </p>
              <strong>
                {match?.score.runs}/{match?.score.wickets}
              </strong>
              <p>Latest delivery #{match?.lastSeq}</p>
              <button
                className="primary"
                disabled={busy || !data || !!error}
                onClick={advance}
              >
                {busy ? "Simulating…" : "Simulate one ball"}
              </button>
              <p role="status">
                {result ||
                  "Adds one live delivery for all fans. Automatic play continues."}
              </p>
            </section>
            <section className="card">
              <h2>
                <Activity /> Service health
              </h2>
              {error ? (
                <p role="alert">{error}</p>
              ) : !data ? (
                <p>Checking services…</p>
              ) : (
                <>
                  <p>PostgreSQL connected · Redis {data.redis}</p>
                  <p>
                    {data.sockets} viewers · {data.oldestDueMs} ms queue delay
                  </p>
                  <p>
                    Push {data.push ? "configured" : "disabled"} ·{" "}
                    {data.pushSent} sent · {data.pushFailed} failed
                  </p>
                  <h3>AI activity</h3>
                  <p>
                    Groq {data.ai.groq} · Qwen {data.ai.qwen} · Reused{" "}
                    {data.ai.cacheHits}
                  </p>
                  <p>
                    Last moderator ·{" "}
                    {data.ai.lastModerator || "No model request yet"}
                  </p>
                  {Object.entries(data.ai.waiting).map(([model, s]) => (
                    <p key={model}>
                      {model} retries in {s}s
                    </p>
                  ))}
                  <p>
                    {data.moderationFailures} unavailable · {data.fallbacks}{" "}
                    factual lines
                  </p>
                  {data.ai.lastError && (
                    <p>Latest provider error · {data.ai.lastError}</p>
                  )}
                  <small>Per API instance · updates every 5 seconds</small>
                </>
              )}
            </section>
          </div>
        </>
      )}
    </section>
  );
}

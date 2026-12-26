import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import { ArrowRight, LockKeyhole, ShieldCheck, Target } from "lucide-react";
import { useEffect, useState } from "react";
import { api, type Match } from "./live";
import "./style.css";
export type Props = {
  m: Match;
  token?: string;
  login: () => void;
  revision: number;
  live: boolean;
  cheers: string[];
};
export function Predict({ m, token, login, revision, live }: Props) {
  const [pick, select] = useState(""),
    [history, set] = useState<any[]>([]),
    [msg, note] = useState(""),
    [busy, wait] = useState(false);
  const target = [m.cycle, m.innings, m.openOver].join("-");
  useEffect(() => {
    select("");
    note("");
  }, [target]);
  useEffect(() => {
    let active = true;
    if (token)
      api("/predictions", undefined, token)
        .then((a) => active && set(a.predictions))
        .catch(() => {});
    return () => {
      active = false;
    };
  }, [token, revision, target]);
  const sent = history.find(
    (p) => [p.cycle, p.innings, p.over].join("-") === target,
  );
  const result = history.find(
    (p) => p.status !== "pending" && p.cycle === m.cycle,
  );
  async function submit() {
    if (!token) return login();
    wait(true);
    try {
      const p = await api(
        "/predictions",
        { innings: m.innings, over: m.openOver, bucket: pick },
        token,
        m.cycle,
      );
      set((h) => [{ ...p, cycle: m.cycle, status: "pending" }, ...h]);
    } catch (e: any) {
      note(e.message);
      if (e.status === 409)
        set((await api("/predictions", undefined, token)).predictions);
    } finally {
      wait(false);
    }
  }
  return (
    <section className="card predict">
      <h2>
        <Target />
        Predict the over <small>+10 pts</small>
      </h2>
      {m.openOver ? (
        <>
          <p>
            How many runs in <b>over {m.openOver}</b>?{" "}
            <span>Innings {m.innings}</span>
          </p>
          <div className="choices">
            {["0-5", "6-10", "11+"].map((x) => (
              <button
                key={x}
                aria-pressed={(sent?.bucket || pick) === x}
                disabled={!!sent || !live || busy}
                onClick={() => select(x)}
              >
                {x.replace("-", "–")}
              </button>
            ))}
          </div>
          <button
            className="primary"
            disabled={!live || !!sent || busy || (!!token && !pick)}
            onClick={submit}
          >
            {sent ? (
              <>
                <ShieldCheck /> Prediction locked
              </>
            ) : token ? (
              <>
                Lock prediction <ArrowRight />
              </>
            ) : (
              <>
                <LockKeyhole />
                Sign in to predict
              </>
            )}
          </button>
        </>
      ) : (
        <p>Predictions reopen next innings.</p>
      )}
      {msg && <p role="alert">{msg}</p>}
      <small>
        {result
          ? "Over " +
            result.over +
            " · " +
            (result.status === "void"
              ? "Void"
              : "+" + result.points + " points")
          : "Exact range +10 pts · Adjacent range +3 pts"}
      </small>
    </section>
  );
}

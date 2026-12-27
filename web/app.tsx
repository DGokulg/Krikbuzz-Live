import { Admin } from "./Admin";
import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import {
  ChevronRight,
  UserRound,
  LogOut,
  Radio,
  Trophy,
  Sparkles,
} from "lucide-react";
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Account, type Session } from "./Account";
import { Alerts } from "./devices";
import { Fans } from "./Fans";
import { api, useLive } from "./live";
import { Predict } from "./Predict";
import { StreamTools } from "./Replay";
import { Board, Feed } from "./Scoreboard";
import "./style.css";
import "./match.css";
function App() {
  const live = useLive();
  const { state, status, warning, revision, lines, cheers, provider } = live;
  const [session, sign] = useState<Session>(),
    [modal, open] = useState(false),
    [list, browse] = useState(false),
    [panel, choose] = useState(0),
    [tab, change] = useState(0);
  useEffect(() => {
    let active = true;
    api("auth/session")
      .then((r) => {
        if (active) sign({ token: "cookie", user: r.user });
      })
      .catch(() => {});
    const t = setInterval(() => {
      api("auth/session").catch((e) => {
        if (active && e.status === 401) sign(undefined);
      });
    }, 60000);
    return () => {
      active = false;
      clearInterval(t);
    };
  }, []);
  function fanLink(index: number) {
    browse(false);
    choose(1);
    requestAnimationFrame(() => {
      const active =
        document.querySelectorAll<HTMLButtonElement>(".fans .tabs button")[
          index
        ];
      active?.click();
      active?.focus({ preventScroll: true });
      active?.scrollIntoView({ block: "center" });
    });
  }
  const login = () => open(true),
    m = state?.m,
    props = {
      m: m!,
      login,
      token: session?.token,
      revision,
      live: status === "Live",
      cheers,
    };
  return (
    <>
      <header>
        <nav>
          <button
            className="brand"
            onClick={() =>
              location.pathname === "/admin"
                ? location.assign("/")
                : browse(false)
            }
          >
            <i />
            Krikbuzz<span>Live</span>
          </button>
          {location.pathname !== "/admin" && (
            <>
              <button
                className="matches"
                aria-label="Matches"
                aria-expanded={list}
                onClick={() => browse(!list)}
              >
                <Radio /> Matches
              </button>
              {m && (
                <>
                  <button className="shortcut" onClick={() => fanLink(2)}>
                    <Trophy />
                    Leaderboard
                  </button>
                  <button className="shortcut" onClick={() => fanLink(1)}>
                    <Sparkles />
                    Ask AI
                  </button>
                </>
              )}
              <Alerts />
            </>
          )}
          {session ? (
            <button
              className="sign"
              onClick={() => {
                void api("auth/logout", {})
                  .then(() => sign(undefined))
                  .catch(() => {});
              }}
            >
              {session.user.name.slice(0, 14)} <LogOut />
            </button>
          ) : (
            <button className="sign" onClick={login}>
              <UserRound />
              Sign in
            </button>
          )}
        </nav>
      </header>
      <main>
        {warning && (
          <p>
            Browser storage unavailable. Enable site data to resume after
            refresh.
          </p>
        )}
        {location.pathname === "/admin" ? (
          <Admin session={session} login={login} match={m} />
        ) : !state || !m ? (
          <div className="loading">
            {status}… <button onClick={() => location.reload()}>Retry</button>
          </div>
        ) : list ? (
          <section className="card listing">
            <h2>Matches</h2>
            <button onClick={() => browse(false)}>
              Mumbai Waves vs Chennai Kings • {m.score.runs}/{m.score.wickets}{" "}
              <ChevronRight />
            </button>
          </section>
        ) : (
          <>
            {session?.user.role === "admin" && (
              <a className="opsLink" href="/admin">
                Admin portal →
              </a>
            )}
            <Board m={m} balls={state.balls} status={status} />
            <StreamTools live={live} />
            <div className="mobile tabs">
              {["Ball by ball", "Fan zone"].map((x, i) => (
                <button
                  key={x}
                  onClick={() => choose(i)}
                  aria-pressed={panel === i}
                >
                  {x}
                </button>
              ))}
            </div>
            <div className={"grid panel" + panel}>
              <Feed balls={state.balls} lines={lines} />
              <aside key={session?.token || "guest"}>
                <Predict {...props} />
                <Fans
                  {...props}
                  provider={provider}
                  tab={tab}
                  change={change}
                />
              </aside>
            </div>
          </>
        )}
      </main>
      {modal && (
        <Account
          close={() => open(false)}
          done={(s) => {
            sign(s);
            open(false);
          }}
        />
      )}
    </>
  );
}
if (
  "serviceWorker" in navigator &&
  document.querySelector('script[src^="/assets/"]')
)
  void navigator.serviceWorker.register("/sw.js").catch(() => {});
createRoot(document.getElementById("root")!).render(<App />);

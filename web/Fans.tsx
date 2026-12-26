import "@fontsource-variable/inter";
import "@fontsource/barlow-condensed/700.css";
import {
  ArrowRight,
  MessageCircle,
  Mic,
  Send,
  ShieldCheck,
  Sparkles,
  Trophy,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { VoiceInput } from "./devices";
import { api } from "./live";
import type { Props } from "./Predict";
import { sourceLabel } from "./Scoreboard";
import "./style.css";
function BrowserVoice({
  fill,
  fail,
}: {
  fill: (x: string) => void;
  fail: (x: string) => void;
}) {
  const Recognition =
    (window as any).SpeechRecognition ||
    (window as any).webkitSpeechRecognition;
  const [on, set] = useState(false);
  const current = useRef<any>(null);
  useEffect(
    () => () => {
      current.current?.abort();
    },
    [],
  );
  if (!Recognition) return null;
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={on ? "Stop listening" : "Dictate a question"}
      title="Dictate a question"
      onClick={() => {
        if (on) return current.current?.stop();
        const r = (current.current = new Recognition());
        r.lang = "en-IN";
        r.onresult = (e: any) => fill(e.results[0][0].transcript.slice(0, 300));
        r.onerror = () =>
          fail(
            "Voice unavailable. Check microphone access or type your question.",
          );
        r.onend = () => set(false);
        fail("");
        r.start();
        set(true);
      }}
    >
      <Mic />
      {on ? "Listening" : ""}
    </button>
  );
}
export function Fans({
  token,
  login,
  revision,
  cheers,
  m,
  provider,
  tab,
  change,
}: Props & { provider: string; tab: number; change: (i: number) => void }) {
  const [chat, set] = useState<any[]>([]),
    [ranks, rank] = useState<any[]>([]),
    [qa, add] = useState<
      { q: string; answer: string; seq: number; source: string }[]
    >([]),
    [value, type] = useState(""),
    [err, fail] = useState(""),
    [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    api("/chat")
      .then((a) => active && set(a.messages))
      .catch(() => {});
    api("/leaderboard")
      .then((a) => active && a.cycle === m.cycle && rank(a.leaders))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [revision, m.cycle]);
  useEffect(() => rank([]), [m.cycle]);
  async function send(v: string) {
    if (!token) return login();
    wait(true);
    fail("");
    try {
      if (tab === 1) {
        const a = await api("/ask", { question: v }, token);
        add((q) => [{ q: v, ...a }, ...q].slice(0, 20));
      } else {
        const a = await api("/chat", { text: v }, token);
        set((c) => [...c.filter((x) => x.id !== a.id), a].slice(-50));
      }
      type("");
    } catch (e: any) {
      fail(e.message);
    } finally {
      wait(false);
    }
  }
  const preset = tab === 0 && cheers.length > 0;
  return (
    <section className="card fans">
      <div className="tabs">
        {["Public chat", "Ask the match", "Ranks"].map((x, i) => {
          const Icon = [MessageCircle, Sparkles, Trophy][i];
          return (
            <button
              key={x}
              disabled={busy}
              aria-pressed={tab === i}
              onClick={() => {
                type("");
                fail("");
                change(i);
              }}
            >
              <Icon />
              {x}
            </button>
          );
        })}
      </div>
      {tab !== 2 && (
        <div className="aiStatus">
          <ShieldCheck />
          {tab === 1
            ? "Private · " + sourceLabel(provider)
            : provider === "local"
              ? "Preset cheers only · AI offline"
              : "Moderated by " + sourceLabel(provider)}
        </div>
      )}
      <div className="messages" aria-live="polite">
        {tab === 2 ? (
          ranks.length ? (
            ranks.map((a, i) => (
              <p className="rank" key={i}>
                #{a.rank} <b>{a.name}</b>
                <strong>{a.points} pts</strong>
              </p>
            ))
          ) : (
            <p className="empty">No scored overs yet</p>
          )
        ) : tab === 1 ? (
          qa.length ? (
            qa.map((a, i) => (
              <div key={i} className="exchange">
                <b>{a.q}</b>
                <p>{a.answer}</p>
                <small>
                  {sourceLabel(a.source)} · Through #{a.seq}
                </small>
              </div>
            ))
          ) : (
            <p className="empty">
              Ask about this match. Only you can see the answer.
            </p>
          )
        ) : chat.length ? (
          [...chat].reverse().map((a) => (
            <p key={a.id}>
              <b>{a.name}</b> {a.text}
            </p>
          ))
        ) : (
          <div className="empty">
            <MessageCircle />
            <b>Start the conversation</b>Be the first to cheer for your team.
          </div>
        )}
      </div>
      {tab === 1 && token && (
        <div className="prompts">
          {["Who is the top scorer?", "How many sixes?", "Last over?"].map(
            (q) => (
              <button
                key={q}
                type="button"
                disabled={busy}
                onClick={() => send(q)}
              >
                {q}
              </button>
            ),
          )}
        </div>
      )}
      {busy && (
        <p role="status">
          {tab ? "Checking the scorecard…" : "Checking message…"}
        </p>
      )}
      {tab !== 2 &&
        (!token ? (
          <button className="secondary" onClick={login}>
            Sign in to {tab ? "ask" : "chat"} <ArrowRight />
          </button>
        ) : preset ? (
          <div className="presets">
            {cheers.map((x) => (
              <button disabled={busy} key={x} onClick={() => send(x)}>
                {x}
              </button>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send(value);
            }}
          >
            <input
              value={value}
              onChange={(e) => type(e.target.value)}
              required
              maxLength={300}
              placeholder={tab ? "Who is on strike?" : "Write a message…"}
            />
            {tab === 1 && (
              <VoiceInput
                fill={type}
                fail={fail}
                token={token}
                fallback={<BrowserVoice fill={type} fail={fail} />}
              />
            )}
            <button
              className="primary"
              aria-label="Send"
              disabled={busy || !value.trim()}
            >
              <Send />
            </button>
          </form>
        ))}
      {err && <p role="alert">{err}</p>}
    </section>
  );
}

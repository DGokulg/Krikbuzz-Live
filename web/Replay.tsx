import { useRef, useState, useEffect } from "react";
import { Radio, Unplug, Users, X } from "lucide-react";
import { api, type useLive } from "./live";

export function StreamTools({ live }: { live: ReturnType<typeof useLive> }) {
  const { state, replay: r, status } = live;
  const [probe, message] = useState(""),
    [running, setRunning] = useState(false);
  const cancel = useRef(() => {});
  useEffect(() => () => cancel.current(), []);
  async function broadcast() {
    if (running || !state) return;
    setRunning(true);
    message("Connecting 50 viewers…");
    const clients: WebSocket[] = [],
      arrivals: number[] = [];
    let done = false,
      open = 0,
      goal = Infinity,
      highest = state.m.lastSeq;
    let timeout = window.setTimeout(
      () =>
        finish(
          "Setup timed out. Connected " +
            open +
            " of 50 viewers. Retry on a stable network.",
        ),
      90000,
    );
    function finish(msg: string) {
      if (done) return;
      done = true;
      window.clearTimeout(timeout);
      clients.forEach((c) => c.close());
      setRunning(false);
      message(msg);
    }
    cancel.current = () => finish("");
    for (let i = 0; i < 50; i++) {
      let cursor = state.m.lastSeq;
      const ws = new WebSocket(
        location.origin.replace(/^http/, "ws") +
          "/ws?matchId=demo&since=" +
          cursor,
      );
      clients.push(ws);
      ws.onopen = async () => {
        if (done) return;
        open++;
        message("Connecting viewers · " + open + "/50");
        if (open !== 50) return;
        window.clearTimeout(timeout);
        timeout = window.setTimeout(
          () =>
            finish(
              "Received " + arrivals.length + " of 50 copies. Test timed out.",
            ),
          15000,
        );
        try {
          const head = (await api("matches")).matches[0].lastSeq;
          if (done) return;
          goal = Math.max(highest, head) + 1;
          message("50 viewers connected. Waiting for #" + goal + "…");
        } catch {
          finish("Could not verify the current sequence. Try again.");
        }
      };
      ws.onmessage = (e) => {
        const now = performance.now(),
          b = JSON.parse(e.data);
        if (done || b.type !== "ball") return;
        if (b.seq !== cursor + 1)
          return finish("Sequence gap on viewer " + (i + 1) + ".");
        cursor = b.seq;
        highest = Math.max(cursor, highest);
        if (cursor !== goal) return;
        arrivals.push(now);
        if (arrivals.length === 50)
          finish(
            "50/50 viewers received #" +
              goal +
              " · " +
              Math.round(now - arrivals[0]) +
              " ms between first and last receipt.",
          );
      };
      ws.onerror = ws.onclose = () =>
        finish("A viewer disconnected. Retry on a stable connection.");
    }
  }
  if (!state) return null;
  return (
    <section className="streamTools" aria-label="Live delivery tests">
      <div className="streamBar">
        <strong>
          <Radio />
          Delivery #{state.m.lastSeq}
        </strong>
        {r?.phase === "paused" ? (
          <button onClick={live.resume}>Reconnect now ({r.left}s)</button>
        ) : (
          <button
            disabled={status !== "Live" || running}
            onClick={live.pause}
            title="Disconnect this tab for 10 seconds, then fetch every missed ball"
          >
            <Unplug />
            Test replay · 10s
          </button>
        )}
        <button disabled={running || status !== "Live"} onClick={broadcast}>
          <Users />
          {running ? "Testing…" : "Test 50 viewers"}
        </button>
      </div>
      {r && (
        <div className="trace" role="status">
          {r.phase === "paused" ? (
            <>
              Your feed is paused at <b>#{r.from}</b>. Server at{" "}
              <b>#{r.head}</b>. Reconnecting in {r.left}s.
            </>
          ) : (
            <>
              <b>{r.phase === "done" ? "Replay complete" : "Catching up"}</b> ·
              Saved #{r.from} · Server #{r.head}
              <div className="sequence">
                {r.received.length === 0
                  ? "No missed deliveries yet"
                  : r.received.map((n) => <span key={n}>#{n}</span>)}
                {r.next && <strong>Live #{r.next}</strong>}
              </div>
              {r.phase === "done" && (
                <button
                  aria-label="Dismiss replay result"
                  onClick={live.clearReplay}
                >
                  <X />
                </button>
              )}
            </>
          )}
        </div>
      )}
      {probe && (
        <div className="trace" role="status">
          {probe}
          <button
            aria-label="Close viewer test"
            onClick={() => {
              cancel.current();
              message("");
            }}
          >
            <X />
          </button>
        </div>
      )}
    </section>
  );
}

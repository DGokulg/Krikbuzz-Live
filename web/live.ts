import { useEffect, useState, useRef } from "react";
import type { play } from "../server/engine";
export type Match = ReturnType<typeof play>["snapshot"];
export type Ball = Omit<ReturnType<typeof play>, "inningsNo"> & {
  innings: number;
  generatedAtMs: number;
};
export type Saved = { m: Match; balls: Ball[]; version: number };
export async function api(
  path: string,
  body?: unknown,
  token?: string,
  cycle?: number,
) {
  const r = await fetch(
    "/api/" + (path.startsWith("/") ? "matches/demo" : "") + path,
    {
      method: body ? "POST" : "GET",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token && token !== "cookie"
          ? { Authorization: "Bearer " + token }
          : {}),
        ...(cycle ? { "If-Match": String(cycle) } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
    },
  );
  const data = await r.json();
  if (!r.ok)
    throw Object.assign(Error(data.error.message), { status: r.status });
  return data;
}
const checkpoint = async (data?: Saved) =>
  new Promise<Saved | undefined>((resolve, reject) => {
    const open = indexedDB.open("krikbuzz", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("games");
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result,
        tx = db.transaction("games", "readwrite"),
        store = tx.objectStore("games"),
        read = store.get("demo");
      read.onsuccess = () => {
        if (
          data &&
          (!read.result ||
            read.result.version !== data.version ||
            read.result.m.lastSeq <= data.m.lastSeq)
        )
          store.put(data, "demo");
      };
      tx.oncomplete = () => {
        db.close();
        resolve(read.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
export type Line = { text: string; source: string };
export type Replay = {
  phase: "paused" | "replaying" | "done";
  from: number;
  head: number;
  left: number;
  received: number[];
  next?: number;
};
export function useLive() {
  const control = useRef({ pause: () => {}, resume: () => {} });
  const [replay, trace] = useState<Replay>(),
    [provider, model] = useState("");
  const [state, set] = useState<Saved>(),
    [status, statusSet] = useState("Connecting"),
    [warning, warn] = useState(false),
    [lines, update] = useState<Record<number, Line>>({}),
    [cheers, setCheers] = useState<string[]>([]),
    [revision, refresh] = useState(0);
  useEffect(() => {
    let paused = false,
      simTimer = 0,
      deadline = 0,
      from = -1,
      recovering = false;
    control.current = {
      pause() {
        if (paused || !s || ws?.readyState !== 1) return;
        paused = true;
        recovering = false;
        window.clearTimeout(timer);
        ws.close(1000, "Replay demo");
        statusSet("Paused");
        deadline = Date.now() + 10000;
        from = s.m.lastSeq;
        trace({ phase: "paused", from, head: from, received: [], left: 10 });
        simTimer = window.setInterval(() => {
          if (!paused) return;
          const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
          if (!left) {
            control.current.resume();
            return;
          }
          trace((r) => r && { ...r, left });
          if (left % 2 === 0)
            void api("matches")
              .then((a) => {
                if (paused)
                  trace(
                    (r) =>
                      r && {
                        ...r,
                        head: Math.max(r.head, a.matches[0].lastSeq),
                      },
                  );
              })
              .catch(() => {});
        }, 1000);
      },
      resume() {
        if (!paused) return;
        window.clearInterval(simTimer);
        paused = false;
        recovering = true;
        statusSet("Catching up");
        trace((r) => r && { ...r, phase: "replaying", left: 0 });
        void connect();
      },
    };
    let live = true,
      ws: WebSocket | undefined,
      s: Saved | undefined,
      storage = true,
      retry = 500,
      timer: number,
      last = 0,
      target = 0;
    function merge(pairs: any[]) {
      update((old) =>
        Object.fromEntries(
          [
            ...Object.entries(old),
            ...pairs.map((b) => [
              b.ballSeq,
              { text: b.text, source: b.source },
            ]),
          ].filter(([k]) => +k >= (s?.m.lastSeq || 0) - 110),
        ),
      );
    }
    async function save(next: Saved) {
      if (storage)
        try {
          await checkpoint(next);
        } catch {
          storage = false;
          warn(true);
        }
      if (live) {
        s = next;
        set(next);
      }
    }
    function reconnect() {
      if (!live || paused) return;
      statusSet(navigator.onLine ? "Reconnecting" : "Offline");
      timer = window.setTimeout(connect, retry * (1 + Math.random() * 0.2));
      retry = Math.min(25000, retry * 2);
    }
    async function sync() {
      if (!live || !s || paused) return;
      const n = s.m.lastSeq;
      refresh((x) => x + 1);
      try {
        const a = await api(
          "/commentary?from=" + Math.max(1, n - 99) + "&to=" + n,
        );
        if (live) merge(a.lines);
      } catch {}
    }
    async function connect() {
      try {
        const data = await api("matches"),
          m = data.matches[0];
        if (!live) return;
        setCheers(data.cheers);
        model(data.ai || "local");
        target = m.lastSeq;
        if (recovering) trace((r) => r && { ...r, head: target, from });
        if (!s)
          try {
            const old = await checkpoint();
            if (!live) return;
            if (
              old?.version === 1 &&
              old.m.id === "demo" &&
              old.m.lastSeq <= target &&
              old.balls[0]?.seq === old.m.lastSeq
            ) {
              s = old;
              set(old);
            }
          } catch {
            storage = false;
            warn(true);
          }
        if (!s || s.m.lastSeq > target) {
          const balls = (
            await api(
              "/balls?since=" + Math.max(0, target - 100) + "&limit=100",
            )
          ).balls
            .filter((b: Ball) => b.seq <= target)
            .reverse();
          await save({ m, balls, version: 1 });
        }
        if (!live || !s) return;
        statusSet(s.m.lastSeq < target ? "Catching up" : "Connecting");
        const socket = (ws = new WebSocket(
          location.origin.replace(/^http/, "ws") +
            "/ws?matchId=demo&since=" +
            s.m.lastSeq,
        ));
        let queue = Promise.resolve(),
          failed = false;
        socket.onopen = () => {
          last = Date.now();
          if (s!.m.lastSeq === target) statusSet("Live");
          void sync();
        };
        socket.onmessage = (e) => {
          queue = queue
            .then(async () => {
              if (!live || failed || socket !== ws || !s || paused) return;
              const b = JSON.parse(e.data);
              if (b.type === "commentary") return merge([b]);
              if (b.type !== "ball") {
                refresh((x) => x + 1);
                return;
              }
              if (
                b.matchId !== "demo" ||
                !Number.isSafeInteger(b.seq) ||
                b.snapshot.lastSeq !== b.seq
              )
                throw Error();
              if (b.seq <= s.m.lastSeq) return;
              if (b.seq !== s.m.lastSeq + 1) throw Error();
              last = Date.now();
              await save({
                m: b.snapshot,
                balls: [b, ...s.balls].slice(0, 100),
                version: 1,
              });
              if (
                b.wicket &&
                b.seq > target &&
                Math.abs(Date.now() - b.generatedAtMs) < 12000
              )
                window.dispatchEvent(
                  new CustomEvent("live-wicket", { detail: b }),
                );
              if (paused) return;
              if (recovering) {
                if (b.seq <= target) {
                  trace(
                    (r) =>
                      r && {
                        ...r,
                        received: [...r.received, b.seq].slice(-100),
                        phase: b.seq === target ? "done" : "replaying",
                      },
                  );
                } else {
                  trace((r) => r && { ...r, phase: "done", next: b.seq });
                  recovering = false;
                }
              }
              if (b.seq >= target) {
                statusSet("Live");
                retry = 500;
                if (
                  b.seq === target ||
                  b.snapshot.score.closed ||
                  b.after.closed
                )
                  void sync();
              }
            })
            .catch(() => {
              failed = true;
              socket.close();
            });
        };
        socket.onclose = () =>
          void queue.then(() => {
            if (socket === ws && !paused) reconnect();
          });
      } catch {
        reconnect();
      }
    }
    function check() {
      if (ws?.readyState === 1 && Date.now() - last > 6500) {
        statusSet(navigator.onLine ? "Reconnecting" : "Offline");
        ws.close();
      }
    }
    function visible() {
      if (!document.hidden && !paused) {
        check();
        void sync();
        void api("matches")
          .then((a) => {
            if (live && s && a.matches[0].lastSeq > s.m.lastSeq) {
              target = a.matches[0].lastSeq;
              statusSet("Catching up");
            }
          })
          .catch(check);
      }
    }
    window.addEventListener("offline", offline);
    function offline() {
      statusSet(navigator.onLine ? "Reconnecting" : "Offline");
      ws?.close();
    }
    const watch = setInterval(check, 1000),
      aux = setInterval(sync, 15000);
    document.addEventListener("visibilitychange", visible);
    async function bootstrap() {
      try {
        const old = await checkpoint();
        if (
          live &&
          old?.version === 1 &&
          old.m.id === "demo" &&
          old.balls[0]?.seq === old.m.lastSeq
        ) {
          s = old;
          set(old);
        }
      } catch {
        warn(true);
      }
      if (live) void connect();
    }
    void bootstrap();
    return () => {
      live = false;
      window.clearInterval(simTimer);
      window.removeEventListener("offline", offline);
      ws?.close();
      clearTimeout(timer);
      clearInterval(watch);
      clearInterval(aux);
      document.removeEventListener("visibilitychange", visible);
    };
  }, []);
  return {
    state,
    status,
    warning,
    lines,
    cheers,
    revision,
    provider,
    replay,
    pause: () => control.current.pause(),
    resume: () => control.current.resume(),
    clearReplay: () => trace(undefined),
  };
}

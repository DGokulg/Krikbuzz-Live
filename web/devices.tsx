import { useState, useEffect, useRef, type ReactNode } from "react";
import { Bell, BellRing, Mic, Square } from "lucide-react";
import { api } from "./live";

export function Alerts() {
  const [enabled, setEnabled] = useState(false),
    [busy, setBusy] = useState(false),
    [notice, notify] = useState(""),
    [key, setKey] = useState("");
  const [foreground, localOnly] = useState(false);
  useEffect(() => {
    if (!foreground) return;
    const show = (event: Event) => {
      const b = (event as CustomEvent).detail;
      void navigator.serviceWorker.ready
        .then((r) =>
          r.showNotification("Wicket! " + b.striker + " is out", {
            body:
              b.after.battingTeam +
              " • " +
              b.after.runs +
              "/" +
              b.after.wickets,
            tag: "krikbuzz-demo-" + b.seq,
            data: { seq: b.seq },
          }),
        )
        .catch(() => notify("Check site notification permissions."));
    };
    window.addEventListener("live-wicket", show);
    return () => window.removeEventListener("live-wicket", show);
  }, [foreground]);
  const supported =
    window.isSecureContext &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window;
  useEffect(() => {
    if (!supported) return;
    let active = true;
    async function load() {
      const cfg = await api("/push");
      if (!cfg.publicKey) return;
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription().catch(() => null);
      if (active) {
        setKey(cfg.publicKey);
        setEnabled(!!sub);
      }
    }
    load().catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  async function toggle() {
    if (foreground) {
      localOnly(false);
      notify("Wicket alerts are off.");
      return;
    }
    if (!supported)
      return notify(
        "Use a browser that supports Web Push. On iPhone, add the app to your Home Screen first.",
      );
    if (!key)
      return notify(
        "Alerts are unavailable. Reload after connecting to the server.",
      );
    setBusy(true);
    notify("");
    try {
      if (!enabled && (await Notification.requestPermission()) !== "granted")
        return notify(
          "Allow notifications for this site in browser settings to receive wickets.",
        );
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager
        .getSubscription()
        .catch(() => null);
      if (enabled) {
        if (existing) {
          await api("/push/remove", { endpoint: existing.endpoint });
          await existing.unsubscribe();
          await caches.delete("wicket-delivery").catch(() => {});
        }
        setEnabled(false);
        notify("Wicket alerts are off.");
      } else {
        const bytes = Uint8Array.from(
          atob(key.replace(/-/g, "+").replace(/_/g, "/")),
          (c) => c.charCodeAt(0),
        );
        const sub =
          existing ||
          (await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: bytes,
          }));
        try {
          await api("/push", {
            endpoint: sub.endpoint,
            keys: sub.toJSON().keys,
          });
        } catch (e) {
          if (!existing) await sub.unsubscribe();
          throw e;
        }
        setEnabled(true);
        notify("Wicket alerts are on for this browser.");
      }
    } catch (e: any) {
      if (!enabled && Notification.permission === "granted") {
        localOnly(true);
        notify(
          "Background push unavailable. Alerts will work only while this page stays open.",
        );
      } else
        notify(
          e.status
            ? e.message
            : "Could not reach your browser’s push service. Check permissions and try again.",
        );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="alertControl">
      <button
        disabled={busy}
        onClick={toggle}
        aria-pressed={enabled || foreground}
        aria-label="Wicket alerts"
      >
        {enabled ? <BellRing /> : <Bell />}
        {busy
          ? "Connecting…"
          : foreground
            ? "Tab alerts"
            : enabled
              ? "Alerts on"
              : "Wicket alerts"}
      </button>
      {notice && (
        <div role="status">
          {notice}{" "}
          <button onClick={() => notify("")} aria-label="Dismiss alert message">
            ×
          </button>
        </div>
      )}
    </div>
  );
}

export function VoiceInput({
  token,
  fill,
  fail,
  fallback,
}: {
  token: string;
  fill: (s: string) => void;
  fail: (s: string) => void;
  fallback: ReactNode;
}) {
  const [mode, change] = useState<"loading" | "server" | "native">("loading");
  const [state, set] = useState("idle");
  const capture = useRef<{ stop: () => void; dispose: () => void } | null>(
    null,
  );
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    api("/voice")
      .then((x) => change(x.enabled ? "server" : "native"))
      .catch(() => change("native"));
    return () => {
      live.current = false;
      capture.current?.dispose();
    };
  }, []);
  if (
    mode === "native" ||
    !navigator.mediaDevices?.getUserMedia ||
    !window.AudioWorkletNode
  )
    return fallback;
  async function start() {
    if (capture.current) return capture.current.stop();
    fail("");
    set("starting");
    let ctx: AudioContext | undefined,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const dispose = () => {
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close().catch(() => {});
      capture.current = null;
    };
    try {
      ctx = new AudioContext({ sampleRate: 16000 });
      await ctx.resume();
      await ctx.audioWorklet.addModule("/pcm.js");
      if (!live.current) return dispose();
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true },
      });
      if (!live.current) return dispose();

      const node = new AudioWorkletNode(ctx, "mono-pcm");
      const audio = new Int16Array(16000 * 12);
      let length = 0;
      node.port.onmessage = ({ data }) => {
        const a = data.subarray(0, audio.length - length);
        audio.set(a, length);
        length += a.length;
      };
      ctx.createMediaStreamSource(stream).connect(node);
      node.connect(ctx.destination);
      const stop = async () => {
        if (!capture.current) return;
        dispose();
        if (!live.current) return;
        set("processing");
        try {
          const r = await fetch("/api/matches/demo/voice", {
            method: "POST",
            headers: {
              "Content-Type": "application/octet-stream",
              ...(token === "cookie"
                ? {}
                : { Authorization: "Bearer " + token }),
            },
            body: audio.slice(0, length),
            signal: AbortSignal.timeout(11000),
          });
          const data = await r.json();
          if (!r.ok) throw Error(data.error.message);
          if (live.current) fill(data.text);
        } catch (e: any) {
          if (live.current) fail(e.message || "Unable to transcribe speech.");
        } finally {
          if (live.current) set("idle");
        }
      };
      capture.current = { stop, dispose };
      timer = window.setTimeout(stop, 12000);
      set("listening");
    } catch {
      dispose();
      if (live.current) {
        set("idle");
        fail("Check microphone permission or type your question.");
      }
    }
  }
  const recording = state === "listening";
  return (
    <button
      type="button"
      title="Dictate for up to 12 seconds. Tap again to stop and review."
      aria-pressed={recording}
      disabled={
        mode === "loading" || state === "processing" || state === "starting"
      }
      aria-label={recording ? "Stop listening" : "Dictate a question"}
      onClick={start}
    >
      {recording ? <Square /> : <Mic />}
      <span role="status">
        {recording ? "Stop" : state === "processing" ? "…" : ""}
      </span>
    </button>
  );
}

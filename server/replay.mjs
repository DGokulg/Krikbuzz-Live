export function join(ws, room, db, since) {
  if (!Number.isSafeInteger(since) || since < 0) throw Error("bad cursor");
  let sent = since,
    target = since,
    mode = "REPLAY",
    stopped = false;
  const pending = new Map();
  function stop() {
    stopped = true;
    room.delete(peer);
    pending.clear();
  }
  function fail(code = 1013) {
    stop();
    ws.close(code, "Resume from applied cursor");
    setTimeout(() => ws.terminate(), 3000).unref();
  }
  function send(b) {
    if (stopped) return false;
    if (
      ws.readyState !== 1 ||
      ws.bufferedAmount > 256 * 1024 ||
      b.seq !== sent + 1
    ) {
      fail();
      return false;
    }
    ws.send(JSON.stringify(b), (err) => {
      if (err && !stopped) fail();
    });
    sent = b.seq;
    pending.delete(sent);
    return true;
  }
  function peer(b) {
    if (stopped || b.seq <= sent) return;
    target = Math.max(target, b.seq);
    if (mode === "LIVE" && b.seq === sent + 1) {
      try {
        send(b);
      } catch {
        fail();
      }
      return;
    }
    if (pending.size < 512) pending.set(b.seq, b);
    // A head-only notification can call peer.head instead.
    if (mode === "LIVE") launch();
  }
  peer.head = (n) => {
    target = Math.max(target, n);
    if (mode === "LIVE" && sent < target) launch();
  };
  async function pump() {
    const high = await db.head();
    if (stopped) return;
    if (sent > high) return fail(1008);
    target = Math.max(high, target);
    async function batch(end) {
      const rows = await db.page(sent, end, 100);
      if (!rows.length) throw Error("missing committed row");
      for (const b of rows) if (!send(b)) return;
      await new Promise((resolve) => setImmediate(resolve));
    }
    while (!stopped && sent < high) await batch(high);
    mode = "DRAIN";
    while (!stopped) {
      let count = 0;
      while (pending.has(sent + 1) && count++ < 100)
        if (!send(pending.get(sent + 1))) return;
      if (pending.has(sent + 1)) {
        await new Promise((resolve) => setImmediate(resolve));
        continue;
      }
      if (sent < target) {
        await batch(target);
        continue;
      }
      target = Math.max(target, await db.head());
      if (stopped) return;
      // No await, timer or callback between this check and the flip.
      if (sent === target && pending.size === 0) {
        mode = "LIVE";
        return;
      }
    }
  }
  function launch() {
    mode = "REPLAY";
    pump().catch(() => {
      if (!stopped) fail(1011);
    });
  }
  ws.once("close", stop);
  ws.on("error", stop);
  room.add(peer);
  launch();
  return peer;
}

import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 320, height: 740 } });
  const sockets = [];
  p.on("websocket", (ws) => sockets.push(ws.url()));
  await p.goto(process.env.BASE || "http://127.0.0.1:3000");
  await p.locator(".live").waitFor();
  const read = () =>
    p.evaluate(
      () =>
        new Promise((resolve) => {
          const request = indexedDB.open("krikbuzz");
          request.onsuccess = () => {
            const s = request.result
              .transaction("games")
              .objectStore("games")
              .get("demo");
            s.onsuccess = () => resolve(s.result.balls.map((b) => b.seq));
          };
        }),
    );
  await p.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await p.waitForFunction(() => !!navigator.serviceWorker.controller);
  const first = await read();
  assert(first.length);
  await p.context().setOffline(true);
  await p.locator(".stale").waitFor();
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator(".stale").waitFor();
  assert.equal((await read())[0], first[0]);
  await p.waitForTimeout(5600);
  await p.context().setOffline(false);
  await p.locator(".live").waitFor();
  const next = await read();
  assert(next[0] >= first[0] + 2);
  assert(next.every((n, i) => n === next[0] - i));
  assert.equal(
    Number(new URL(sockets.at(-1)).searchParams.get("since")),
    first[0],
  );
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  console.log("Mobile reconnect passed", first[0], next[0]);
} finally {
  await browser.close();
}

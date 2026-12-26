import { firefox, chromium } from "@playwright/test";
import assert from "node:assert/strict";
const base = process.env.BASE || "http://127.0.0.1:3100";
const browser = process.env.EDGE
  ? await chromium.launchPersistentContext("", {
      channel: process.env.CHANNEL || "msedge",
      permissions: ["notifications"],
      ignoreDefaultArgs: ["--disable-background-networking"],
    })
  : await firefox.launchPersistentContext("", {
      permissions: ["notifications"],
      firefoxUserPrefs: {
        "dom.push.serverURL": "wss://push.services.mozilla.com/",
        "dom.push.enabled": true,
        "dom.push.connection.enabled": true,
        "dom.push.requestTimeout": 14000,
        "dom.webnotifications.enabled": true,
        "dom.webnotifications.serviceworker.enabled": true,
      },
    });
try {
  const ctx = browser;
  const p = await ctx.newPage();
  p.on("pageerror", (e) => console.log(e.message));
  p.on("response", (r) => {
    if (r.url().endsWith("/push"))
      console.log(r.request().method(), r.status());
  });
  await p.goto(base);
  await p.locator(".live").waitFor();
  console.log(
    "Browser",
    await p.evaluate(async () => {
      await navigator.serviceWorker.ready;
      return [Notification.permission, !!window.PushManager];
    }),
  );
  const btn = p.getByRole("button", { name: "Wicket alerts", exact: true });
  await p.waitForTimeout(1200);
  await btn.click();
  await p.locator(".alertControl [role=status]").waitFor({ timeout: 34000 });
  console.log(await p.locator(".alertControl [role=status]").innerText());
  if (
    (await btn.getAttribute("aria-pressed")) !== "true" ||
    (await btn.innerText()).includes("Tab alerts")
  ) {
    console.log(
      await p.evaluate(async () => {
        try {
          const { publicKey } = await (
            await fetch("/api/matches/demo/push")
          ).json();
          const sub = await (
            await navigator.serviceWorker.ready
          ).pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: publicKey,
          });
          return new URL(sub.endpoint).hostname;
        } catch (e) {
          return e.name + " " + e.message;
        }
      }),
    );
    throw Error("Subscription failed");
  }
  console.log(
    "Endpoint host",
    await p.evaluate(
      async () =>
        new URL(
          (
            await (
              await navigator.serviceWorker.ready
            ).pushManager.getSubscription()
          ).endpoint,
        ).hostname,
    ),
  );
  const subscription = await p.evaluate(async () =>
    (
      await (await navigator.serviceWorker.ready).pushManager.getSubscription()
    ).toJSON(),
  );
  await p.goto("about:blank");
  if (process.env.REPLAY_WICKET === "yes") {
    // Limit test delivery to this temporary browser profile, never to other fans.
    const { sendNotification } = await import("web-push");
    const { balls } = await (
      await fetch(base + "/api/matches/demo/balls?since=0")
    ).json();
    const b = balls.findLast((b) => b.wicket);
    assert(b, "No wicket to replay");
    const resp = await sendNotification(
      subscription,
      JSON.stringify({
        title: "Wicket! " + b.striker + " is out",
        seq: b.seq,
        body: "Test replay • " + b.after.runs + "/" + b.after.wickets,
      }),
      {
        TTL: 60,
        vapidDetails: {
          publicKey: process.env.VAPID_PUBLIC,
          privateKey: process.env.VAPID_PRIVATE,
          subject: base,
        },
      },
    );
    console.log("Browser provider HTTP", resp.statusCode);
  } else {
    let n = (await (await fetch(base + "/api/matches")).json()).matches[0]
      .lastSeq;
    const deadline = Date.now() + Number(process.env.PUSH_WAIT || 300000);
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000));
      const { balls } = await (
        await fetch(base + "/api/matches/demo/balls?since=" + n)
      ).json();
      if (balls.some((b) => b.wicket)) break;
      n = balls.at(-1)?.seq || n;
    }
  }
  await new Promise((r) => setTimeout(r, 15000));
  await p.goto(base);
  const item = await p.evaluate(async () =>
    (await (await navigator.serviceWorker.ready).getNotifications()).map(
      (n) => ({ title: n.title, seq: n.data?.seq, body: n.body }),
    ),
  );
  console.log("Background notifications", item);
  const receipt = await p.evaluate(async () => {
    const r = await caches.match("/latest-wicket");
    return r ? await r.json() : null;
  });
  console.log("Service worker notification receipt", receipt);
  await p.locator(".alertControl button[aria-pressed=true]").waitFor();
  await btn.click();
  await p.locator(".alertControl button[aria-pressed=false]").waitFor();
  assert(
    Number.isSafeInteger(receipt?.seq) ||
      item.some(
        (n) => n.title.includes("Wicket!") && Number.isSafeInteger(n.seq),
      ),
  );
} finally {
  await browser.close();
}

import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const base = process.env.BASE || "http://127.0.0.1:3000";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 1024 } }),
    sockets = [];
  p.setDefaultTimeout(30000);
  p.on("websocket", (ws) => sockets.push(ws.url()));
  p.on("pageerror", (e) => console.log(e.message));
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto(base);
  await p.locator(".live").waitFor();
  await p
    .locator(".source")
    .filter({ hasText: /Qwen AI|Groq AI/ })
    .first()
    .waitFor();
  const getSeq = async () =>
    Number((await p.locator(".streamBar strong").innerText()).split("#")[1]);
  const first = await getSeq();
  await click("Test replay · 10s");
  await p.getByText(/Your feed is paused/).waitFor();
  await p.waitForTimeout(5800);
  assert.equal(await getSeq(), first);
  const head = (await (await fetch(base + "/api/matches")).json()).matches[0]
    .lastSeq;
  assert(head > first);
  await p.locator(".sequence strong").waitFor();
  const replay = await p.locator(".sequence span").allTextContents();
  assert.equal(
    Number(new URL(sockets.at(-1)).searchParams.get("since")),
    first,
  );
  assert(replay.length >= 2);
  replay.forEach((v, i) => assert.equal(v, "#" + (first + i + 1)));
  assert.equal(
    await p.locator(".sequence strong").innerText(),
    "Live #" + (first + replay.length + 1),
  );
  console.log(await p.locator(".trace").innerText());
  await click("Test 50 viewers");
  await p.getByText(/50\/50 viewers received/).waitFor({ timeout: 110000 });
  console.log(await p.locator(".trace").last().innerText());
  assert.equal(sockets.length, 52);
  await click("Sign in");
  await click("New to Krikbuzz? Create account");
  await p.getByLabel("Display name").fill("Demo fan");
  await p
    .getByLabel("Email")
    .fill("fan-" + crypto.randomUUID() + "@example.org");
  await p.getByLabel("Password").fill(crypto.randomUUID());
  await click("Create account");
  const post = async (text, status) => {
    await p.locator(".fans input").fill(text);
    const response = p.waitForResponse(
      (r) => r.url().endsWith("/chat") && r.request().method() === "POST",
    );
    await click("Send");
    const r = await response;
    console.log("Chat", status, r.status());
    assert.equal(r.status(), status);
  };
  await post("This partnership could change the game", 201);
  await post("What a shot!", 201);
  const bad = "You are a stupid idiot " + Date.now();
  await post(bad, 422);
  await p.getByText(/Message blocked/).waitFor();
  const history = await (await fetch(base + "/api/matches/demo/chat")).json();
  assert(!history.messages.some((x) => x.text === bad));
  await click("Ask the match");
  for (const q of [
    "Who is the top scorer?",
    "How many sixes?",
    "Who will win tomorrow?",
  ]) {
    const response = p.waitForResponse((r) => r.url().endsWith("/ask"));
    await p.locator(".fans input").fill(q);
    await click("Send");
    const a = await (await response).json();
    console.log(a);
    await p.getByText(a.answer, { exact: true }).waitFor();
    const rows = (
      await (await fetch(base + "/api/matches/demo/balls?since=0")).json()
    ).balls.filter((b) => b.cycle === a.cycle && b.seq <= a.seq);
    if (q.includes("top")) {
      const scores = {};
      for (const b of rows)
        if (b.kind !== "wide")
          scores[b.striker] = (scores[b.striker] || 0) + b.bat;
      const n = Math.max(...Object.values(scores));
      assert(
        a.answer.includes(n + " runs") &&
          Object.keys(scores)
            .filter((k) => scores[k] === n)
            .every((k) => a.answer.includes(k)),
      );
    } else if (q.includes("sixes")) {
      const s = rows.at(-1).snapshot;
      assert(
        a.answer.includes(
          "Sixes: " +
            rows.filter((b) => b.innings === s.innings && b.bat === 6).length,
        ),
      );
    } else assert(a.answer.includes("only answer"));
  }
  const end = await getSeq();
  await p.waitForTimeout(6000);
  const lines = (
    await (
      await fetch(
        base + "/api/matches/demo/commentary?from=" + first + "&to=" + end,
      )
    ).json()
  ).lines;
  assert.equal(lines.length, end - first + 1);
  assert.equal(new Set(lines.map((l) => l.ballSeq)).size, lines.length);
  console.log(
    "Delivery range",
    first,
    end,
    "commentary",
    lines.length,
    lines.reduce((o, l) => ({ ...o, [l.source]: (o[l.source] || 0) + 1 }), {}),
  );
  assert(lines.every((l) => ["groq", "qwen", "groq-cache"].includes(l.source)));
  if (process.env.SNAP)
    await p.screenshot({
      path: process.env.SNAP + "/features.png",
      fullPage: true,
    });
  await p.setViewportSize({ width: 320, height: 740 });
  await click("Fan zone");
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  if (process.env.SNAP)
    await p.screenshot({ path: process.env.SNAP + "/fan.png", fullPage: true });
  console.log("Feature checks passed");
} finally {
  await browser.close();
}

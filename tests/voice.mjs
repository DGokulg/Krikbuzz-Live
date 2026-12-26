import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const base = process.env.BASE || "http://127.0.0.1:3100";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    "--use-file-for-fake-audio-capture=" +
      resolve("tests/voice.wav") +
      "%noloop",
  ],
});
try {
  const p = await browser.newPage({
    permissions: ["microphone"],
    viewport: { width: 375, height: 812 },
  });
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => console.warn(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 140));
  });
  await p.goto(base);
  await p.locator(".live").waitFor();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Fan zone");
  await click("Sign in");
  await click("New to Krikbuzz? Create account");
  await p.getByLabel("Display name").fill("Voice test");
  await p
    .getByLabel("Email")
    .fill("voice-" + crypto.randomUUID() + "@example.org");
  await p.getByLabel("Password").fill(crypto.randomUUID());
  await click("Create account");
  await click("Ask the match");
  await click("Dictate a question");
  await p.getByRole("button", { name: "Stop listening" }).waitFor();
  await p.waitForTimeout(3200);
  const response = p.waitForResponse(
    (r) => r.url().endsWith("/demo/voice") && r.request().method() === "POST",
  );
  await click("Stop listening");
  const r = await response,
    body = await r.json();
  console.log("Speech service", r.status(), body);
  assert.equal(r.status(), 200);
  await p.waitForFunction(() => document.querySelector(".fans input")?.value);
  const value = await p.locator(".fans input").inputValue();
  assert.match(value, /who is the top scorer/i);
  const answer = p.waitForResponse((r) => r.url().endsWith("/demo/ask"));
  await click("Send");
  const a = await (await answer).json();
  console.log("Private answer", a.answer);
  assert.match(a.answer, /runs in this match/);
  await p.getByText(a.answer, { exact: true }).waitFor();
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
} finally {
  await browser.close();
}

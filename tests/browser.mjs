import { chromium } from "@playwright/test";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 960 } });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") console.log(m.text().slice(0, 130));
  });
  await p.goto(process.env.BASE || "http://127.0.0.1:3000");
  await p.locator(".live").waitFor();
  await p.evaluate(() => document.fonts.ready);
  if (process.env.SNAP)
    await p.screenshot({ path: process.env.SNAP + "/desktop.png" });
  for (const [shortcut, panel] of [
    ["Leaderboard", "Ranks"],
    ["Ask AI", "Ask the match"],
  ]) {
    await p.getByRole("button", { name: shortcut, exact: true }).click();
    await p.getByRole("button", { name: panel, pressed: true }).waitFor();
  }
  await p.getByRole("button", { name: "Public chat" }).click();
  await p.evaluate(() => window.scrollTo(0, 0));
  await p.setViewportSize({ width: 320, height: 740 });
  if (process.env.SNAP)
    await p.screenshot({ path: process.env.SNAP + "/mobile.png" });
  const fits = async () =>
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
  await fits();
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Fan zone");
  await fits();
  await click("Sign in");
  await click("New to Krikbuzz? Create account");
  await p.getByLabel("Display name").fill("Test fan");
  await p.getByLabel("Email").fill("test" + Date.now() + "@example.org");
  await p.getByLabel("Password").fill("long-test-passphrase");
  await click("Create account");
  await click("Ask the match");
  await p.getByPlaceholder("Who is on strike?").fill("Who is on strike?");
  await click("Send");
  await p.getByText(/is on strike after ball/).waitFor();
  await click("Public chat");
  if (await p.getByPlaceholder("Write a message…").count()) {
    await p.getByPlaceholder("Write a message…").fill("Great shot!");
    await click("Send");
    await p.getByPlaceholder("Write a message…").waitFor();
  } else await click("Great shot!");
  await p
    .locator(".messages")
    .getByText(/Great shot!/)
    .first()
    .waitFor();
  await fits();
  await p.reload();
  await p.locator(".live").waitFor();
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await browser.close();
}

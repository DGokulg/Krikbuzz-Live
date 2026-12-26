import { chromium } from "@playwright/test";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const [email, password] = readFileSync(".local/admin-login.txt", "utf8")
  .trim()
  .split(/\r?\n/);
const browser = await chromium.launch({
  channel: process.env.CHANNEL || "msedge",
});
try {
  const p = await browser.newPage({ viewport: { width: 360, height: 800 } });
  await p.goto("http://127.0.0.1:3000/admin");
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Admin sign in");
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password").fill(password);
  await p
    .locator("dialog")
    .getByRole("button", { name: "Sign in", exact: true })
    .click();
  await p.getByText(/PostgreSQL connected/).waitFor();
  await p.reload();
  const response = p.waitForResponse((r) => r.url().endsWith("/simulate"));
  await click("Simulate one ball");
  const r = await response;
  assert.equal(r.status(), 200);
  const { seq } = await r.json();
  await p
    .getByText("Delivery #" + seq + " stored and queued for broadcast.")
    .waitFor();
  assert(
    await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  );
  console.log("Mobile admin, refresh and simulation verified", seq);
  await click("Match admin");
  await p.getByRole("button", { name: "Admin sign in" }).waitFor();
} finally {
  await browser.close();
}

import { sendNotification } from "web-push";
import { createHash, createECDH } from "node:crypto";
import { z } from "zod";
import { db, env, error, metrics } from "./db.ts";
import type { Router } from "express";

// Render generates a dedicated stable random secret per service.
if (env.VAPID_SEED && !env.VAPID_PRIVATE && !env.VAPID_PUBLIC) {
  const pair = createECDH("prime256v1");
  pair.setPrivateKey(createHash("sha256").update(env.VAPID_SEED).digest());
  env.VAPID_PRIVATE = pair.getPrivateKey().toString("base64url");
  env.VAPID_PUBLIC = pair.getPublicKey().toString("base64url");
}
const publicKey = env.VAPID_PUBLIC,
  privateKey = env.VAPID_PRIVATE;
const subject =
  env.VAPID_SUBJECT || env.RENDER_EXTERNAL_URL || "https://localhost:3100";
type Subscription = {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
};
const endpoint = z
  .string()
  .max(2048)
  .url()
  .refine((value) => {
    let u: URL;
    try {
      u = new URL(value);
    } catch {
      return false;
    }
    if (
      u.protocol !== "https:" ||
      u.username ||
      u.password ||
      u.port ||
      u.hash ||
      (u.pathname + u.search).length < 8
    )
      return false;
    return /^(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      u.hostname,
    );
  });
const schema = z.strictObject({
  endpoint,
  keys: z.strictObject({
    p256dh: z
      .string()
      .regex(/^[A-Za-z0-9_-]{87}=?$/)
      .transform((s) => s.replace(/=+$/, "")),
    auth: z
      .string()
      .regex(/^[A-Za-z0-9_-]{22}(?:==)?$/)
      .transform((s) => s.replace(/=+$/, "")),
  }),
});
const digest = (url: string) => createHash("sha256").update(url).digest("hex");
export function alertRoutes(
  api: Router,
  limit: (key: string, n: number, ms: number) => Promise<void>,
) {
  api.get("/push", (_, r) =>
    r.json({ publicKey: (privateKey && publicKey) || null }),
  );
  api.post("/push", async (q, r) => {
    if (!publicKey || !privateKey)
      throw error(503, "Wicket alerts unavailable.");
    await limit("alerts:" + q.ip, 20, 60000);
    const { endpoint: url, keys } = schema.parse(q.body);
    await db.$executeRaw`INSERT INTO "WicketSubscription" (id,endpoint,p256dh,auth)
 VALUES (${digest(url)},${url},${keys.p256dh},${keys.auth})
 ON CONFLICT (id) DO UPDATE SET p256dh=EXCLUDED.p256dh,auth=EXCLUDED.auth`;
    r.status(201).json({ subscribed: true });
  });
  api.post("/push/remove", async (q, r) => {
    const { endpoint: url } = z.strictObject({ endpoint }).parse(q.body);
    await db.$executeRaw`DELETE FROM "WicketSubscription" WHERE id=${digest(url)}`;
    r.json({ subscribed: false });
  });
}
export async function sendWicket(payload: {
  seq: number;
  title: string;
  body: string;
  at: number;
}) {
  if (!publicKey || !privateKey || Date.now() - payload.at > 90000) return;
  let cursor = "",
    retry = false;
  for (;;) {
    const rows = await db.$queryRaw<
      Subscription[]
    >`SELECT id,endpoint,p256dh,auth FROM "WicketSubscription"
 WHERE id>${cursor} AND "createdAt"<=${new Date(payload.at)} ORDER BY id LIMIT 16`;
    if (!rows.length) break;
    await Promise.all(
      rows.map(async (s) => {
        try {
          await sendNotification(
            { endpoint: s.endpoint, keys: { auth: s.auth, p256dh: s.p256dh } },
            JSON.stringify(payload),
            {
              TTL: 90,
              urgency: "high",
              topic: "wicket-" + payload.seq,
              timeout: 3500,
              vapidDetails: { subject, publicKey, privateKey },
            },
          );
          metrics.pushSent++;
        } catch (e: any) {
          metrics.pushFailed++;
          if ([404, 410].includes(e.statusCode))
            await db.$executeRaw`DELETE FROM "WicketSubscription" WHERE id=${s.id}`;
          else if (!e.statusCode || e.statusCode >= 500 || e.statusCode === 429)
            retry = true;
        }
      }),
    );
    cursor = rows.at(-1)!.id;
  }
  if (retry) throw Error("Temporary push provider failure");
}

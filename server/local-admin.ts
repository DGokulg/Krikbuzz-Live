import { randomBytes } from "node:crypto";
import { writeFileSync, existsSync } from "node:fs";
import argon from "argon2";
if (process.env.DATABASE_URL || process.env.NODE_ENV === "production")
  throw Error("Use the authorized seed command for hosted deployments.");
const file = ".local/admin-login.txt";
if (existsSync(file))
  throw Error("Local credentials already exist. Open .local/admin-login.txt");
const { db, end } = await import("./db.ts");
try {
  const email = "admin-" + randomBytes(6).toString("hex") + "@example.invalid";
  const password = randomBytes(21).toString("base64url");
  await db.user.create({
    data: {
      email,
      passwordHash: await argon.hash(password),
      name: "Match admin",
      role: "admin",
    },
  });
  writeFileSync(file, email + "\n" + password + "\n", {
    flag: "wx",
    mode: 0o600,
  });
  console.log(
    "Open .local/admin-login.txt for the email and password. Keep this file private.",
  );
} finally {
  await end();
}

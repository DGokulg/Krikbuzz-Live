import { generateKeyPairSync, randomBytes } from "node:crypto";
import { existsSync, appendFileSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
const file = process.argv.includes("--evaluation") ? ".local/eval.env" : ".env";
const config = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
if (!config.VAPID_PRIVATE && !config.VAPID_PUBLIC) {
  const { privateKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const { x, y, d } = privateKey.export({ format: "jwk" });
  const pub = Buffer.concat([
    Buffer.from([4]),
    Buffer.from(x, "base64url"),
    Buffer.from(y, "base64url"),
  ]).toString("base64url");
  appendFileSync(
    file,
    "\nVAPID_PRIVATE=" + d + "\nVAPID_PUBLIC=" + pub + "\n",
    { mode: 0o600 },
  );
}
if (file !== ".env" && !config.APP_PORT)
  appendFileSync(file, "APP_PORT=3200\n");
for (const name of ["POSTGRES_PASSWORD", "JWT_SECRET"]) {
  if (config[name]) continue;
  appendFileSync(
    file,
    "\n" + name + "=" + randomBytes(32).toString("hex") + "\n",
    { mode: 0o600 },
  );
}
console.log(
  "Compose secrets ready. Groq key " +
    (config.AI_API_KEY ? "present" : "missing") +
    ".",
);

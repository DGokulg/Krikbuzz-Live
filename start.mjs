// Single-process development entry point. The Docker image uses server/main.ts directly.
import {
  existsSync,
  mkdirSync,
  renameSync,
  createReadStream,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { spawn, execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
const env = process.env;
const dir = resolve(".local/ai");
async function fetchAsset(file, url, hash) {
  const path = resolve(dir, file);
  if (!existsSync(path)) {
    console.log(
      "Downloading " +
        file +
        " for local AI. The model is 1.1 GB and is cached for later runs.",
    );
    execFileSync(
      "curl.exe",
      [
        "--fail",
        "--location",
        "--retry",
        "3",
        "--progress-bar",
        url,
        "-o",
        path + ".part",
      ],
      { stdio: "inherit" },
    );
  }
  const source = existsSync(path) ? path : path + ".part";
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(source)) digest.update(chunk);
  if (digest.digest("hex") !== hash)
    throw Error("Checksum mismatch for " + file);
  if (source !== path) renameSync(source, path);
  return path;
}
async function launchModel() {
  mkdirSync(dir, { recursive: true });
  const zip = await fetchAsset(
    "engine.zip",
    "https://github.com/ggml-org/llama.cpp/releases/download/b13721/llama-b13721-bin-win-cpu-x64.zip",
    "70a96c31253011ed1950834ecb530e59a69054539a57d09ac87f83ca1ceea9a4",
  );
  const model = await fetchAsset(
    "qwen.gguf",
    "https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/qwen2.5-1.5b-instruct-q4_k_m.gguf",
    "6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e",
  );
  const exe = resolve(dir, "llama-server.exe");
  if (!existsSync(exe)) execFileSync("tar.exe", ["-xf", zip, "-C", dir]);
  const probe = createServer();
  await new Promise((ok, no) =>
    probe.on("error", no).listen(0, "127.0.0.1", ok),
  );
  const port = probe.address().port;
  await new Promise((ok) => probe.close(ok));
  const url = "http://127.0.0.1:" + port;
  const child = spawn(
    exe,
    [
      "--model",
      model,
      "--alias",
      "qwen",
      "--host",
      "127.0.0.1",
      "--port",
      String(port),
      "--threads",
      "5",
      "--ctx-size",
      "4096",
      "--parallel",
      "2",
      "--no-webui",
    ],
    { windowsHide: true, stdio: "ignore" },
  );
  process.on("exit", () => child.kill());
  for (let i = 0; i < 120; i++) {
    if (child.exitCode !== null)
      throw Error(
        "Local AI failed to start. Check the Visual C++ x64 runtime or set AI_API_KEY.",
      );
    if (
      await fetch(url + "/health", { signal: AbortSignal.timeout(1500) })
        .then((r) => r.ok)
        .catch(() => false)
    ) {
      env.LOCAL_AI_URL = url;
      console.log("Qwen ready on loopback");
      return child;
    }
    await sleep(500);
  }
  child.kill();
  throw Error("Local model timed out.");
}
// Persist development push keys across restarts.
if (!env.VAPID_PUBLIC && !env.VAPID_PRIVATE && env.NODE_ENV !== "test") {
  const keyFile = resolve(".local", "vapid.json");
  mkdirSync(resolve(".local"), { recursive: true });
  if (!existsSync(keyFile)) {
    const { generateVAPIDKeys } = await import("web-push");
    writeFileSync(keyFile, JSON.stringify(generateVAPIDKeys()), {
      mode: 0o600,
      flag: "wx",
    });
  }
  const keys = JSON.parse(readFileSync(keyFile, "utf8"));
  env.VAPID_PUBLIC = keys.publicKey;
  env.VAPID_PRIVATE = keys.privateKey;
  env.VAPID_SUBJECT ||= "mailto:admin@localhost";
}
if (env.AI_MODE === "qwen") {
  delete env.AI_API_KEY;
  delete env.GROQ_API_KEY;
}
let child;
if (
  ((!env.AI_API_KEY && !env.GROQ_API_KEY) || env.AI_LOCAL_BACKUP === "true") &&
  !env.LOCAL_AI_URL &&
  env.NODE_ENV !== "test" &&
  env.AI_MODE !== "offline"
) {
  if (process.platform !== "win32" || process.arch !== "x64")
    throw Error(
      "Use the Docker launcher, set AI_API_KEY, or set LOCAL_AI_URL. AI_MODE=offline explicitly starts a score-only demo.",
    );
  child = await launchModel();
}
const { listening } = await import("./server/main.ts");
listening.once("close", () => child?.kill());

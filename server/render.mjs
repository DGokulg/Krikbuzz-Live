import { execFileSync } from "node:child_process";

// Free web services have no separate pre-deploy step.
execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
  stdio: "inherit",
});

await import("./main.ts");

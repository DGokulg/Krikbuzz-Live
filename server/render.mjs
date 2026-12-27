import { execFileSync } from "node:child_process";

// Free web services have no separate pre-deploy step.
execFileSync(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  {
    stdio: "inherit",
  },
);

// Free instances have no interactive shell. Only a dashboard operator can
// supply the immutable ID of a verified, existing account. Never match email.
if (process.env.INITIAL_ADMIN_ID) {
  const { db } = await import("./db.ts");
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(68193)`;
    if (await tx.user.count({ where: { role: "admin" } })) return;
    const result = await tx.user.updateMany({
      where: { id: process.env.INITIAL_ADMIN_ID, role: "fan" },
      data: { role: "admin", version: { increment: 1 } },
    });
    if (result.count !== 1)
      console.warn("Initial administrator ID did not match an account");
  });
}
await import("./main.ts");

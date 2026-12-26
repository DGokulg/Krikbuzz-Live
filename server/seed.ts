import { seed, end, db } from "./db.ts";
try {
  await seed();
  if (process.argv[2])
    await db.user.update({
      where: { email: process.argv[2].trim().toLowerCase() },
      data: { role: "admin", version: { increment: 1 } },
    });
} finally {
  await end();
}

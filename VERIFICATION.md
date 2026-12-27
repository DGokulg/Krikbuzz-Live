# Release verification

## Public deployment — 27 December 2026

- The [live app](https://krikbuzz-live-2f52.onrender.com/) and /admin returned HTTP 200. /api/health returned ok and /api/ready reported Redis ready and AI Groq. The readiness check also queries PostgreSQL.
- tests/submission-smoke.mjs passed signup, login, fan rejection from admin simulation, prediction, chat, abuse rejection, Ask, balls and leaderboard. It created a disposable account and a visible cheer.
- tests/public-realtime.mjs connected 50 viewers for three deliveries. All received ordered sequences. Maximum observed arrival spread was 24 ms. Reconnection replayed five consecutive deliveries. This measures spread across clients, and does not establish absolute server-to-client latency.
- Six sampled commentary lines reported groq-cache as their source. The live voice endpoint reported enabled: false, so browser dictation depends on browser support. Background push delivery was not verified on this deployment.
- Free Render PostgreSQL expires 30 days after creation. The free web service can sleep. Continuous availability through 31 January requires a hosting plan or database arrangement that covers that date.

## Local checks

- npm test passed five unit tests. npm run build passed TypeScript and Vite compilation.
- npm run integration passed against isolated PostgreSQL, including provider failure, auth, moderation, scoring and replay. Windows needs permission for the embedded PostgreSQL child process to stop.
- Run tests/fifty.mjs on the simulator host for generation-to-receipt measurements using a shared clock. Remote clock skew can invalidate this test.
- Earlier local Firefox testing received a wicket push notification. Browser notification permissions and microphone support affect the push and voice tests. See README for the separate test commands.

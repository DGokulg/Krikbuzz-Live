# Krikbuzz Live

Live evaluation: [Krikbuzz Live on Render](https://krikbuzz-live-2f52.onrender.com/). The free web service may take time to wake. See [ARCHITECTURE.md](ARCHITECTURE.md) for the system diagram and data model.

For the evaluation walkthrough and interview topics see [DEMO.md](DEMO.md). Test results and deployment limitations are recorded in [VERIFICATION.md](VERIFICATION.md).

## Submission guide

The public demo supports signup, login, live scores, ordered replay, predictions, chat, Ask the match and the admin portal. Wicket alerts require browser permission. Voice availability depends on browser support. Check `/api/ready` for database and Redis readiness and the configured AI provider.

### Test logins

Create a fan account using **Sign up** on the site. For a local admin, run `npm.cmd run admin:local` before starting the local app and read the generated credentials from the ignored `.local/admin-login.txt`. Open `/admin` and sign in. For hosted admin provisioning, follow [RENDER.md](RENDER.md). Admin credentials and API keys are never included in this repository.

### Environment and feature status

Copy `.env.example` to `.env` for local overrides. Hosted settings are supplied through Render environment variables. PostgreSQL stores match history and accounts, Redis distributes updates and shared rate limits, and Groq supplies AI inference. The simulator, replay, predictions, chat, grounded questions, commentary and admin tools are implemented. Push requires VAPID configuration and permission. Browser voice support varies. Free hosting has sleep and database expiry limits described in [RENDER.md](RENDER.md).

### AI usage log

| Use | Purpose and review |
| --- | --- |
| Groq | Runtime commentary phrasing, moderation, question classification and innings summaries. Stored match facts supply scores and names. Provider failures are handled with labelled commentary fallback or rejected unclassified chat. |
| Coding assistance | AI assistance was used during implementation, debugging, testing and deployment documentation. Review the source and tests to understand the implementation before the interview. |

### API contract

The required routes retain their names. Use `Authorization: Bearer <token>` for protected endpoints.

| Method and path | Input |
| --- | --- |
| GET `/api/health` | None |
| POST `/api/auth/signup` | `email`, `password`, `name` |
| POST `/api/auth/login` | `email`, `password` |
| GET `/api/matches` | None |
| GET `/api/matches/:id/balls` | `since` query cursor |
| WebSocket `/ws` | `matchId` and `since` query parameters |
| POST `/api/matches/:id/predictions` | `innings`, `over`, `bucket` |
| GET `/api/matches/:id/leaderboard` | None |
| POST `/api/matches/:id/chat` | `text` |
| POST `/api/matches/:id/ask` | `question` |
| POST `/api/matches/:id/simulate` | Admin token |

### Public verification

Set `BASE` to the deployment origin and run `node tests/submission-smoke.mjs` to check the API with a disposable fan. This creates an account, a prediction and a visible cheer. Run `node tests/public-realtime.mjs` to check ordered replay and delivery to 50 viewers. Its timing measures arrival spread across viewers on one client clock. Use `tests/fifty.mjs` on the server host for generation-to-receipt latency.

A simulated T20 match between Mumbai Waves and Chennai Kings. The server plays one ball about every 2.5 seconds, even without viewers. Every match has two innings of up to 120 legal balls. The next match starts automatically. Sequence numbers persist across innings, games and restarts.

## Quick start

For hosting see [RENDER.md](RENDER.md). For Windows x64, install Node 24, extract the complete ZIP, open PowerShell in that folder and run the commands below. Skip admin creation if you have already provisioned one.

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd run admin:local
npm.cmd start
```

The first local start downloads Qwen if no Groq key is set. For Groq with automatic Qwen fallback, put AI_API_KEY and AI_LOCAL_BACKUP=true in the ignored .env file before starting. An existing local installation can use Start_Krikbuzz.cmd. Only start one copy per database and port.

Open http://127.0.0.1:3000 for the match and http://127.0.0.1:3000/admin for the operator portal. The private file .local/admin-login.txt holds the generated local email and password on separate lines. Run admin:local only with the embedded server stopped. The admin button adds one delivery, records an audit event and lets the simulator continue. Metrics include provider cooldowns, the last moderator, push counts and socket load. Fans cannot simulate or read metrics. To test with the generated operator run node tests/admin.mjs while the local server is running. This adds one real delivery to the demo.

## Public evaluation

The public evaluation deployment is independent of the local match. It has a separate database, Redis, JWT signing key, push key pair and Qwen service. Its Nginx gateway is accessible through a Cloudflare Quick Tunnel. The local Docker stack remains on port 3100. Never share .env, .local, push endpoints or the contents of either database.

On the configured Windows PC run **Start_Evaluation.cmd** from this project to start or recover the public demo. Keep the computer awake and online and keep the launcher open. It prints the working HTTPS URL. The address is temporary and can change when the connector restarts. Use **Stop_Evaluation.cmd** to disable public access and stop the evaluation stack without deleting the data. For continuous availability use a dedicated always-on Docker host and a stable HTTPS domain.

This launcher assumes the named Krikbuzz WSL distribution, Docker Engine, Compose, Node 24 and curl. On a clean Linux host with these tools use `mkdir -p .local`, `node configure.mjs --evaluation` and `bash evaluation.sh` from the project root. Do not publish a tunnel to workstations containing unrelated services. This setup uses an isolated Docker network for the gateway. Keep the forwarded client-IP header restricted to the trusted reverse proxy.

### Wicket notifications and voice

- Click **Wicket alerts** and allow browser notifications. Click **Alerts on** to unsubscribe. Wickets enqueue background Web Push jobs with a 90-second lifetime. The service worker presents the batter and saved score. Clicking a notification focuses or opens the match. A browser may need to remain running for delivery. **Tab alerts** indicates the limited fallback when a browser permits notifications but fails to register push.
- Sign in, choose Fan zone on mobile, then Ask the match. Tap the microphone, ask “Who is the top scorer?”, tap Stop, review the transcript and send it. Only the private panel receives the answer. Voice clips stop after 12 seconds. The Docker speech service processes short mono PCM clips in memory with Vosk. It does not persist audio. The lightweight build can use browser-native dictation instead.
- The push endpoints are GET and POST /api/matches/demo/push plus POST /api/matches/demo/push/remove. GET /api/matches/demo/voice reports speech availability. POST to that route accepts authenticated 16 kHz signed 16-bit little-endian mono PCM with content type application/octet-stream.
- Run `node tests/voice.mjs` with BASE set to the evaluation origin for the synthetic microphone test. The recording in tests/voice.wav was generated by tests/voice-fixture.ps1. To test background push, run `npx playwright install firefox` then `node tests/push.mjs`. This subscribes an isolated test browser and waits for a natural wicket for up to five minutes. Use a disposable test account and avoid personal details in public chat.

## Full Docker demo on this PC

Open [the Docker match](http://127.0.0.1:3100) or double-click **Start_Docker.cmd** to start or update it. This uses the dedicated Krikbuzz Ubuntu 24.04 WSL distribution, Docker Engine and Compose. Keep the terminal open to keep WSL active. Server containers restart when the distribution restarts. The separate lightweight Windows build on port 3000 has its own database. Do not move or delete the original .local/linux directory while the WSL distribution is registered.

The proxy balances HTTP requests and WebSockets across app and replica. PostgreSQL holds the match log. Redis provides Pub/Sub, shared rate limits and cached ranks. Only the proxy port is published on loopback. The Docker volumes preserve the database across restarts. The one-shot migration container should exit with code 0.

The launcher uses a local Qwen2.5 1.5B Instruct model through llama.cpp when no Groq key is configured. The first local run downloads approximately 1.1 GB of model weights into /opt/krikbuzz and verifies the SHA-256 checksum. Groq takes priority when configured. Use only synthetic test content when running the test scripts. Model moderation can miss abuse or reject harmless messages.

### Enable Groq

1. Create a key from [Groq Console](https://console.groq.com/keys). Place it in the project's ignored .env file as AI_API_KEY without quotes. Retain POSTGRES_PASSWORD and JWT_SECRET. The default model is openai/gpt-oss-20b. AI_MODEL overrides it.
2. Run Start_Docker.cmd. A small authenticated Groq completion must pass before the launcher changes providers. If the launch fails, check model access, account quota and the key. Do not commit or share .env. An always-on 2.5-second simulator can issue around 34,560 commentary requests per day before retries. Check your account limits and costs before enabling it.
3. Visit /api/ready. Check that ai is groq and redis is ready. In the project directory run the cluster test below to exercise the actual provider. Commentary history includes source for each line. During an outage, a fact-based template is labelled local. Chat fails closed on unavailable classification.

### Operate the cluster from PowerShell

Run from the project folder. On another Linux host install Docker Engine with Compose and Node 24, run node configure.mjs and then bash docker-start.sh with access to /opt/krikbuzz. The Windows launcher assumes the named WSL distribution exists. It is local infrastructure and is excluded from the source archive.

```powershell
wsl.exe -d Krikbuzz -u root -- docker compose -f compose.yaml -f compose.ai.yaml ps
wsl.exe -d Krikbuzz -u root -- docker compose exec -T redis redis-cli pubsub numsub krikbuzz:demo
wsl.exe -d Krikbuzz -u root -- docker compose exec -T app node tests/cluster.mjs
wsl.exe -d Krikbuzz -u root -- docker compose exec -T -e BASE=http://proxy -e ORIGIN=http://127.0.0.1:3100 app node tests/fifty.mjs
$env:BASE='http://127.0.0.1:3100'
node tests/browser.mjs
node tests/recovery.mjs
```

The cluster test registers a synthetic fan, posts chat and submits a prediction. Run latency tests inside Docker to keep generation and receipt on one clock. The Windows and Linux clocks can differ. The viewer test traverses Nginx and both replicas. For a clean stop use `wsl.exe -d Krikbuzz -u root -- docker compose -f compose.yaml -f compose.ai.yaml stop`. For Docker admin provisioning run `wsl.exe -d Krikbuzz -u root -- docker compose exec -T app node --import tsx server/seed.ts fan@example.org` with a registered account.

### Walkthrough

- Recovery starts with the last atomic IndexedDB checkpoint. The server registers the viewer before querying the log, buffers new arrivals during replay, drains in sequence, then switches to live sending. A periodic database head check catches a dropped final notification. The service worker caches only the public shell. A reload offline displays the last saved score and marks it offline.
- Ask computes the top scorer across the current match by summing batting runs per striker without extras. Ties are retained. The model selects a supported intent or template and the server supplies recorded values. Invalid selections cannot inject statistics. An innings-end job selects three verified highlights. The Docker build uses a private speech service. Browser-native dictation may use the browser vendor's recognition service in the lightweight build.
- At 100,000 viewers a 1 KB ball requires about 100 MB of outbound payload in a sub-second burst. Measure fan-out bandwidth, encoding, event-loop delay and slow sockets per replica. Pre-encode shared frames, cache recent replay pages and provision spare replicas before scaling up. Redis notifications alone cannot restore lost events.

## Lightweight Windows demo

Use Node.js 24 x64. Extract the entire ZIP into a writable directory. Double-click **Start_Krikbuzz.cmd**, wait for the address in the terminal, then open [Krikbuzz Live](http://127.0.0.1:3000). Keep the terminal open. Press Ctrl+C to stop. The first setup downloads npm dependencies, generates Prisma and builds the UI. A copy with dependencies already installed starts directly.

For a manual installation, run these commands from the project directory. Stop any running copy before regenerating the Prisma client on Windows.

```powershell
npm.cmd ci
npm.cmd run setup
npm.cmd start
```

The default single-process setup starts a private PostgreSQL cluster on loopback port 15432. Its files and generated local password live under .local/data. Preserve that directory between runs. If the port is occupied, copy .env.example to .env and set PGPORT to an unused port. For hot reload start npm run dev in another terminal and visit localhost on port 5173. The Vite proxy forwards API and socket requests.

## Try the match

- Watch without signing in. The latest 100 deliveries are kept in the browser. Earlier deliveries load in pages. Turn off the network for a few seconds and reconnect to watch the saved sequence catch up.
- Use Sign in → Create account with a display name, email and 12–128 character password. The HTTP-only session lasts 15 minutes and survives refresh. On phones choose Fan zone.
- Choose a range and lock a prediction before the first delivery of the displayed over. Even a wide closes that window. The exact range earns 10 points, an adjacent range earns 3, otherwise 0. An unfinished over is void. Ranks reset every game.
- Ask the match supports questions like “Who is on strike?”, “What is the target?” and “How many runs in the previous over?”. The server calculates facts using a consistent database snapshot. Questions stay out of the public stream.
- The Windows x64 launcher automatically downloads and verifies llama.cpp and Qwen weights (about 1.1 GB) on first use without a provider key. Allow time for the first start. Qwen runs on loopback. Set AI_MODE=offline only for a limited demo with preset cheers. Keep API keys on the server.
- Sign in to use Public chat and Ask the match. Moderation combines a model decision and abuse checks before storage. Try “What a shot!” and “You are an idiot”. A blocked message returns HTTP 422. If the model is unavailable, free-text chat fails closed. Ask “Who is the top scorer?” or “How many sixes?” and check the sequence shown under the answer. Statistics come from recorded balls. Unsupported questions get a refusal.
- The simulator never waits for commentary. Qwen selects the action phrasing and the consequence using a two-letter constrained response. The worker renders the chosen pair using only that delivery and its saved score. A failed local generation is retried twice before a factual fallback. The feed shows the source.
- Below the scoreboard, **Test replay · 10s** closes only this tab’s match socket, tracks the server sequence and reconnects with the saved cursor. Check the recovered numbers and the first live ball. **Test 50 viewers** opens 50 sockets and shows first-to-last receipt spread. Use tests/fifty.mjs on the simulator host for generation-to-arrival timing.
- With the server running, run `node tests/features.mjs` in PowerShell for an Edge test of replay, fan-out, moderation, answers against stored balls, commentary coverage and 320 px layout. This creates a disposable fan and publishes a cheer. Use a test environment.
- To provision an admin, create a regular account, stop the local server, run `npm run seed -- fan@example.org` with its actual email and restart. This increments token version. Admin POST /api/matches/demo/simulate accepts {} and an optional Idempotency-Key header. Reuse a key for a retry. GET /api/metrics requires admin authorization.

## Storage and recovery

Express and ws share one port. Prisma stores the current innings, immutable ball snapshots, prediction receipts, points, chat and durable jobs. The scheduler and prediction handler lock the same match row. A transaction commits the snapshot, next deadline and work items together. A separate worker scores completed overs using unique score rows. Commentary can lag without delaying a delivery.

Each socket registers before replay. The ordered sender in server/replay.mjs tracks a bounded pending set and reads missing ranges from PostgreSQL. Room reconciliation repairs a lost final notice. The React client stores the score, feed and cursor together in IndexedDB. Non-ball events never move the cursor. The schema, replay algorithm and fifty-client harness adapt the supplied Krikbuzz-Live.md guide.

Without REDIS_URL, notifications and rate counters stay in one process. Set REDIS_URL for shared Pub/Sub, ranking caches and atomic sliding limits. When configured Redis is down, the database tail still supplies balls and rate-limited writes fail closed.

## API

GET /api/health returns the process status. GET /api/ready checks the database. POST /api/auth/signup accepts name, email and password. POST /api/auth/login accepts email and password. Send the returned access token as a Bearer token for protected calls.

GET /api/matches returns the demo snapshot. Connect to /ws?matchId=demo&since=5 with an allowed Origin for all deliveries after 5. Use these paths under /api/matches/demo.

| Request | Input |
| --- | --- |
| GET /balls | since and optional limit up to 500 |
| GET /commentary | inclusive from and to, at most 500 sequences |
| GET /summaries/:seq | three highlights for an innings-ending ball after processing |
| GET /leaderboard | current cycle, top 50 |
| GET /chat | optional beforeId and limit up to 50 |
| POST /chat | signed in, text up to 300 characters |
| POST /ask | signed in, question up to 300 characters |
| GET /predictions | signed in, latest 20 receipts |
| POST /predictions | signed in, innings, over, bucket of 0-5, 6-10 or 11+, optional If-Match cycle |
| POST /simulate | Admin only, empty body, optional Idempotency-Key. Returns matchId and seq. |

## Verification

Run npm test for scoring and ordered replay. Run npm run integration as a non-root user with free ports 3412 and 15436. It starts an isolated PostgreSQL cluster under the OS temp directory, mocks the external model and checks auth, moderation, rate limits, scoring, repeated requests and replay. The temporary cluster is separate from your demo.

With a local server running, use npm run browser for Edge signup and mobile interaction checks. This creates a test account and posts a cheer, so use a disposable demo without an AI key. Run node tests/recovery.mjs for a read-only mobile disconnect drill. Set CHANNEL=chromium for Playwright Chromium. Run npm run load on the server host to measure 50 viewers across 20 deliveries. Set BASE to the backend URL and ORIGIN to the allowed site origin if needed. It fails on a sequence gap, early close, missing sample or any latency at least 1,000 ms.

## Deploy

The Compose setup uses PostgreSQL 17, Redis 7, two Node 24 containers and Nginx. Set POSTGRES_PASSWORD and JWT_SECRET in .env to independent random hex strings, each at least 32 bytes before encoding. Set AI_API_KEY for public free-text chat. Run `docker compose -f compose.yaml -f compose.cloud.yaml up -d --build` for the Groq-only configuration. The proxy binds to loopback port 3100 on the host. Database and Redis ports stay private. The included GitHub workflow runs builds, migrations and tests on push and pull request.

For a hosted deployment set NODE_ENV=production, DATABASE_URL, REDIS_URL, JWT_SECRET and ALLOWED_ORIGINS. Use a comma-separated list of exact HTTPS origins without trailing slashes. Use a dedicated Redis instance per environment. Put the app behind a TLS proxy forwarding WebSocket upgrades and use an idle timeout above 50 seconds. Set TRUST_PROXY_HOPS only for a known fixed proxy chain. Run npx prisma migrate deploy once before deploying replicas and keep at least one replica running. All writers check the database clock under a row lock. Use separate restricted database credentials for runtime where possible.

Back up PostgreSQL with pg_dump -Fc or managed point-in-time recovery. Restore into a fresh database with pg_restore, check the highest Ball.seq against Match.lastSeq, verify the saved score and run a replay test before switching traffic. Preserve the old database until validation passes. For an app rollback use the previous image only with a compatible schema. Keep demo history and completed jobs under disk monitoring. Monitor missed deadlines, event loop lag, overdue jobs, socket buffers and provider failures through the admin metrics endpoint. Re-run the load test on the target host before publishing performance claims.


## Cloud AI deployment

The cloud configuration uses Groq, the API provider identified by gsk keys. xAI Grok is a separate provider. The backend reads AI_API_KEY from the server environment. Set AI_MODEL to a model available to your Groq account. The cloud configuration defaults to openai/gpt-oss-20b.

On a Docker host, configure secrets with node configure.mjs, then set AI_API_KEY and VAPID_SUBJECT in the private .env file. Set ALLOWED_ORIGINS to the exact HTTPS origin and place a TLS reverse proxy in front of the loopback gateway. Start with docker compose -f compose.yaml -f compose.cloud.yaml up -d --build. This starts PostgreSQL, Redis, two API replicas, the gateway and speech service without the local LLM. Configure database backups and test restoration, monitor provider quotas and push failures, and keep the host patched. The simulator can request one cloud commentary completion every 2.5 seconds, up to 34,560 per day before other requests. Check costs and rate limits.

Browser sessions use an HTTP-only SameSite cookie and expire after 15 minutes. HTTPS deployments set the Secure flag. Bearer authentication remains available for API clients. Push subscriptions require browser permission and HTTPS or localhost. The public evaluation tunnel depends on the host remaining online.

Cloud commentary reuses a Groq-selected phrasing pattern for deliveries with the same outcome and match situation. Names and numbers are filled from the stored delivery each time. Each API replica caches successful selections in memory. Provider errors use a factual fallback labelled local. Cloud moderation and Ask requests still need provider capacity. Set quota alerts and monitor fallback rates.

The evaluation URL in VERIFICATION.md runs on the Windows host through a temporary HTTPS tunnel. A permanent deployment needs an independently managed host and TLS domain.

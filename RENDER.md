# Deploy Krikbuzz Live on Render

The live deployment uses **render.yaml** with an externally managed PostgreSQL connection. Set DATABASE_URL privately in Render using the Supabase session pooler on port 5432 with TLS. The original Render database is retained as a snapshot through delivery 3480. Switching back requires copying subsequent writes first. For a new standalone demo with Render Postgres use **render-free.yaml**. Set AI_API_KEY privately on the web service and redeploy.

The optional render-paid.yaml provisions a paid, always-on Docker web service, PostgreSQL 17 and a private Key Value service in Singapore. Review the displayed prices before creating resources. A free web service can sleep and interrupt the simulator. No local laptop, WSL installation or Cloudflare tunnel is needed after deployment.

## Availability through 31 January

Render Free PostgreSQL expires 30 days after creation. Check the database expiry date in the Render dashboard. To retain data beyond expiry, upgrade the database or migrate to another managed PostgreSQL service before that date. [Neon](https://neon.com/docs/introduction/plans) offers a free plan with usage limits and provides a [Render migration guide](https://neon.com/docs/import/migrate-from-render). Review its current limits and costs before choosing it.

For an existing deployment, take a database backup first. Pause writes during the final migration, restore into the destination, verify the match head and account records, then set DATABASE_URL privately on the web service and redeploy. Check /api/ready and replay before removing the old database. Preserve JWT_SECRET and push keys. Free web compute can still sleep, and any free service can hit usage limits. An always-on plan is needed for a stronger availability commitment.

## Prepare the repository

1. Extract the ZIP. Put the files in the root of a GitHub repository, with render.yaml, Dockerfile and package.json side by side. Include the hidden .dockerignore, .gitignore, .gitattributes and .github files. Git ignores dist and rebuilds it in Docker. Never upload .env, .local, credentials or a database.
2. In a fresh extracted folder with Node 24 run `node configure.mjs`. This creates a private .env with the matching VAPID_PUBLIC and VAPID_PRIVATE values. Keep both stable across deploys. If moving an existing service, reuse its keys.
3. Obtain a fresh Groq key from https://console.groq.com/keys and verify model access for openai/gpt-oss-20b and openai/gpt-oss-120b. Set usage alerts. Rotate any key previously pasted into chat.

## Deploy

1. In Render Dashboard choose New → Blueprint. Connect the repository and branch and use render.yaml for evaluation or render-paid.yaml for paid deployment.
2. Supply AI_API_KEY and a VAPID_SUBJECT contact URI. The default Blueprint generates a stable VAPID_SEED. Preserve existing signing keys and push credentials during migrations. Render connects REDIS_URL through the private network. The default Blueprint leaves DATABASE_URL under dashboard control. Review plans before deploying.
3. Docker builds the UI and backend. The pre-deploy command runs Prisma migrations. The app uses Render's PORT and RENDER_EXTERNAL_URL. If using a custom domain set ALLOWED_ORIGINS to a comma-separated list of all exact HTTPS origins including the Render address, without trailing slashes. Redeploy after changes.
4. Open /api/health and /api/ready on the assigned HTTPS URL. Expect status ok and then status ready with Redis ready and AI groq. These probes do not spend LLM quota. Verify free-text chat separately. The score should advance every 2.5 seconds. WebSockets share the same host and port at /ws over WSS.
5. On the free tier, sign up through POST /api/auth/signup and keep the returned user.id for your own account. In the web service Environment, set INITIAL_ADMIN_ID to that exact UUID and redeploy. This only provisions the first admin and revokes prior tokens. Sign in again at /admin. Remove the variable after provisioning. On a paid instance, sign up through your own browser. In the Render web service Shell run `npm run seed -- your-own-email@example.com` with your exact verified account email. This promotes the account and revokes its earlier sessions. Sign in again at /admin. Never promote an address you did not personally register. There is no default admin password.
6. In a test environment, run the checks below in PowerShell from the extracted project folder after npm.cmd ci. They create a synthetic account and a public cheer. Replace the URL with your service origin.

```powershell
$env:BASE="https://your-service.onrender.com"
node tests/features.mjs
node tests/recovery.mjs
```

Run `BASE="$RENDER_EXTERNAL_URL" node tests/fifty.mjs` in the Render Shell for the 50-client clock-aligned test. Recheck after changing regions or scaling. Monitor database storage and backups, test restore, and review AI usage and admin counters regularly.

## AI and voice

The Blueprint uses Groq only. The primary model handles commentary, moderation, summaries and question classification. A secondary Groq model also handles these tasks if the primary is unavailable on a cloud-only deployment. Set AI_MODEL and AI_BACKUP_MODEL if the account uses different compatible models. Both must support strict JSON Schema. A 429 pauses calls to that model for the retry interval, capped at one hour. Each API process reports its own counters. When all providers fail, messages needing classification return 503 without publication. Recognized cheers and explicit abuse still follow the safety rules. Score facts and supported questions remain available. Cloud commentary reuses model-selected phrasing for equivalent outcomes and fills names and scores from each stored delivery. The source badge identifies reused or fallback lines.

The Windows option AI_LOCAL_BACKUP=true starts Qwen on this PC. Do not set it on Render. For additional failover, LOCAL_AI_URL can point to a private llama.cpp service serving Qwen as qwen with grammar support. Never expose the inference port publicly.

Voice uses browser dictation where supported. For server transcription, optionally create a paid private Docker service from the same repository and region with root directory speech and its Dockerfile. Set SPEECH_URL on the web service to http:// followed by the actual internal hostname and :8080. Redeploy and verify /api/matches/demo/voice reports enabled. Web Push requires notification permission on the deployed origin.

## Platform references

- [Blueprint settings](https://render.com/docs/blueprint-spec)
- [WebSockets](https://render.com/docs/websocket)
- [Service environment variables](https://render.com/docs/environment-variables)
- [Free service limitations](https://render.com/docs/free)



# Public evaluation verification

[Open the evaluation match](https://cartridge-why-eyes-existing.trycloudflare.com)

This is a temporary HTTPS tunnel to the isolated krikeval Docker project. It requires the Windows computer, WSL, Docker services and tunnel connector to remain online. Restarting the connector can change the address. The public database and signing keys are independent of the local project. The evaluation environment uses Qwen and Vosk on the host. A separate authenticated Groq completion check passed with openai/gpt-oss-20b. The evaluation stack has no Groq key.

## Current replay, chat and AI checks

- The public browser saved #1967, received #1968–1972 in order after reconnecting, then received #1973 live. The Windows browser recovered #535–538 and resumed with #539.
- All 50 WebSockets received each of #1976–1995 through the public URL. For 1,000 generation-to-receipt measurements on the simulator host clock, the median was 142 ms, p95 was 204 ms, p99 was 293 ms and the maximum was 475 ms. This is one measured route and time window.
- Both browsers accepted a cheer (201), blocked an insult (422) and checked the rejected message was absent from history. Top scorer and sixes matched independent counts from the ball log. Future results were refused.
- Qwen selected both clauses for every tested line, 13 of 13 public and 10 of 10 Windows. The app supplies exact numbers from the ball record. The narrow layout passed at 320 px.
- Repeat with node tests/features.mjs, node tests/fifty.mjs, npm.cmd test and npm.cmd run integration. Set BASE to the desired origin for the first two commands. The integration suite uses an isolated database and a mock provider.

## Earlier evaluation checks

| Path tested | Observed result |
|---|---|
| HTTPS and WebSocket fan-out | 50 clients traversed the public URL. Sequences 48–67 produced 1,000 ordered arrivals. Median 159 ms, p95 231 ms, p99 253 ms and maximum 505 ms. Clients ran on the simulator host clock and connected through Cloudflare. This measures the tested route only. |
| Wicket push | A temporary Firefox profile subscribed through the HTTPS UI. With the match page closed, the browser received real wickets at sequences 63 and 67. The test read the saved notifications and unsubscribed. |
| Browser compatibility | A replay of wicket 174 went only to each isolated test profile. Mozilla and Google push services responded 201. Both service workers recorded successful completion of showNotification. Headless Chrome returned no remaining notifications in getNotifications. Physical OS banners were not inspected. |
| Voice Ask | A Windows synthesized question played into an isolated Edge browser as microphone input. The public Docker speech service transcribed “who is the top scorer”. The test sent the transcript and verified the private response naming Aarav Shah with 49 runs. No personal microphone was used. |
| Mobile and offline | Public signup, Ask, chat and refresh passed. An offline reload at 148 recovered to 152 with each intervening sequence. |
| Two replicas | Account creation and sign-in crossed replicas. Approved chat was broadcast, abusive text was rejected with 422, and the sixth rapid message received 429. A prediction earned 3 points. Eleven completed commentary lines came from the model. |

Use non-sensitive test data. The public evaluation instance is a demo, and the host must remain awake. Push delivery depends on user permission, browser support and the platform push provider. A permanent hosting account and domain are outside this deployment.

## Earlier local verification report

Test target was http://127.0.0.1:3100 on Windows, using the Krikbuzz WSL distribution, Docker Engine 29.1.3, Compose 2.40.3, PostgreSQL 17, Redis 7, two Node 24 services, Nginx and local Qwen2.5 1.5B Instruct. These are local results. No public hosting or Internet-scale load test was performed.

| Check | Observation |
|---|---|
| Container startup | Prisma migration exited successfully. Both replicas passed health checks. Redis reported two subscribers to krikbuzz:demo. |
| Contract | Isolated integration passed signup, login, role restrictions, expired tokens, replay, prediction uniqueness, scoring retries and moderation failure handling using a simulated provider. |
| AI and two replicas | Signed up on one instance, authenticated on the other and received chat across the room. A clean message passed and an abusive message returned 422 without storage. The concurrent burst produced five 201 responses and one 429. |
| Predictions | A duplicate was rejected with 409. The accepted prediction scored 3 points and triggered a rank update. |
| Commentary | All 10 completed lines in the cross-node test came from Qwen. One earlier ball used the local factual fallback during startup. |
| Innings summary | First innings ended at sequence 124. The stored Qwen summary reported 188/5, 15 fours and 5 sixes, and Kabir Rao on 60. |
| Browser | Edge signup, private Ask, chat, refresh and 320 px width passed. A full offline reload restored sequence 99. Reconnection applied every delivery through 102. |
| Latency | In the final same-clock test 50 sockets received each of sequences 103 through 122. There were 1,000 receipts. Median 30 ms, p95 50 ms, p99 and maximum 56 ms. The preceding run peaked at 78 ms. |
| Cadence | A separate Windows observer received sequences 128 through 145 consecutively. The longest measured interval was 2,821 ms. |
| Persistence | Match history and the sequence continued across application container replacements. App restarts and a WSL shutdown caused temporary gaps in generation. |

The Windows host and Linux guest clocks disagreed by seconds during testing. The first cross-clock latency run correctly failed on negative timestamps. The recorded latency results use the unmodified fifty-client harness running inside Docker through the proxy with the same clock as the simulator. Linux wall-clock adjustments can also produce timestamp gaps above three seconds. Use a monotonic client clock to measure receipt intervals. No clock settings were changed.

The initial local run preceded the voice and push upgrade. See the public verification table above for the later checks.


## Cloud evaluation checks

The current evaluation uses Groq with openai/gpt-oss-20b, PostgreSQL and Redis. The public URL remains a temporary tunnel on the Windows host. A Firefox test subscribed through the public UI, received a background wicket notification for sequence 2431, and recorded the service worker receipt. A separate Edge test verified that the HTTPS session cookie was Secure and HttpOnly, survived refresh and was removed on logout. Groq rate limits affected some commentary during startup. The cloud implementation now caches model-selected phrasing by delivery category.

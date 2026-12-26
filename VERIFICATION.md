# Release verification

- Build and five unit tests passed. The isolated PostgreSQL integration suite exercises the requested HTTP routes and WebSocket replay, duplicate protection, chat limits, refusal, admin and fan roles. It uses a mock for provider errors, including HTTP 429, backup acceptance and rejection, cooldown and complete outage.
- Edge passed on the Desktop app and the public evaluation route. Ordinary free text and cheering returned 201, abuse returned 422 and did not appear in history. Top scorer and sixes were compared with the ball log. A future prediction was refused.
- The running Desktop app recorded HTTP 429 from openai/gpt-oss-20b and a successful moderation decision from openai/gpt-oss-120b. Qwen supplied all 10 Desktop and 14 public commentary lines in the sampled windows.
- The mobile admin test logged in, reloaded, added delivery #1466 and signed out. The public replay recovered #2862 through #2865 and resumed live at #2866.
- Through the evaluation tunnel, 50 sockets received #2865 through #2884 in order. All 1,000 samples arrived within one second. Median 118 ms, p95 285 ms, p99 319 ms, maximum 494 ms. Clients ran on the simulator host clock. This measures the tested route only.
- The Render Blueprint passed schema validation. No Render deployment was performed. Prior Web Push testing on this host received a real wicket at #2431 in Firefox. Browser and OS permissions affect notification delivery.

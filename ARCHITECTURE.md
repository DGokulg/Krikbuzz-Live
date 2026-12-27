# Architecture

```mermaid
flowchart TD
  Browser[React client / service worker] -->|HTTPS and WebSocket| API[Express API and WebSocket hub]
  API -->|transactions and replay| DB[(PostgreSQL)]
  API <-->|Pub/Sub and shared rate limits| Redis[(Redis / Key Value)]
  API --> Simulator[Simulator and background jobs]
  Simulator -->|locked match updates and outbox| DB
  Simulator -->|notifications| Redis
  Simulator -->|commentary, moderation and summaries| Groq[Groq API]
  Simulator -->|Web Push| Push[Browser push service]
  API -->|grounded question classification| Groq
```

## Data model

The Prisma schema in `prisma/schema.prisma` defines the following records.

| Records | Purpose |
| --- | --- |
| User | Unique email, password hash, role and session version |
| Match, Innings | Current cycle, score, legal deliveries and next simulation deadline |
| Ball | Immutable delivery, score snapshot and per-match sequence |
| Prediction, PredictionScore, Standing | One prediction per user and over, scored points and leaderboard |
| ChatMessage | Moderated match messages |
| Commentary, MatchEvent | Commentary and durable background work |
| WicketSubscription | Browser push subscription |

## Delivery and recovery

The simulator serializes updates using a PostgreSQL row lock. A transaction saves the delivery, score and pending work. Redis distributes notifications between API instances. On connection, the hub registers the viewer, reads the database head, sends missing sequences in order and drains buffered arrivals before switching to live mode. A periodic head check recovers missed notifications. A slow client can reconnect with its last applied sequence. The browser stores its checkpoint locally for recovery.

## AI and trade-offs

Question handling uses stored match facts and supports a bounded set of queries. Commentary uses stored ball data and model-selected phrasing. Background jobs keep inference off the delivery path. Provider failures can produce a labelled factual commentary fallback. Unclassified chat is rejected when moderation is unavailable.

PostgreSQL is the source of truth and Redis is a delivery accelerator. Retaining every ball makes replay reliable and increases storage over time. Free Render instances may sleep and free databases expire after 30 days. At large scale, connection capacity, database writes, replay traffic and model quotas require capacity planning, partitioning and load testing.

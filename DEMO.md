# Evaluation walkthrough

Open [Krikbuzz Live](https://krikbuzz-live-2f52.onrender.com/) before the walkthrough so the free service has time to wake.

## 90-second demo

1. Show the live scoreboard and delivery feed. Point out the sequence number, legal-ball overs and run rate.
2. Open a second tab. Use the replay test in the interface to pause the feed and show missed deliveries returning in order.
3. Sign up as a fan. Predict the next open over and show the receipt and leaderboard. A started over is locked by the server.
4. Send a cheer in fan chat. Explain that moderation runs before a message is stored and broadcast.
5. Ask “Who is the top scorer?” and show the answer from the saved delivery log. Ask a future prediction to show the data boundary.
6. Open `/admin` with your privately provisioned admin account to show operational metrics. Keep credentials out of the recording.

## Interview topics

### How does reconnect work?

The client sends its last applied sequence. The hub subscribes before reading the database head, replays committed rows in order and drains arrivals buffered during replay. A head check detects missed notifications. The client resumes from its saved checkpoint after a disconnect.

### How are AI facts grounded?

The server derives answers from stored deliveries and supports a bounded set of question types. Groq can classify requests and choose commentary phrasing. Numbers and names come from stored facts. Unsupported questions receive a refusal. Commentary runs in background jobs, and chat is rejected when required moderation is unavailable.

### What breaks first at 100,000 fans?

Connection memory, outbound bandwidth, replay bursts and provider quotas become constraints. Partition match rooms across gateways, enforce bounded buffers, add read capacity and cache snapshots. Load-test the actual network path and monitor delivery lag. The free deployment has not been tested at that scale.

## Evidence

See [VERIFICATION.md](VERIFICATION.md) for measured results and limitations and [ARCHITECTURE.md](ARCHITECTURE.md) for the data model. The simulator generates fictional matches. Review the code and rehearse the walkthrough in your own words before the interview.

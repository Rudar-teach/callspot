# CallSpot

CallSpot helps you choose the room with the most stable Wi-Fi connection for a video call. It runs a 30-second test from a phone in each room, shows live results on the laptop, and recommends the most stable room rather than merely the fastest average.

## Run locally

Requirements: Node.js 20 or newer.

```powershell
npm install
npm start
```

Then open:

- Laptop dashboard: <http://localhost:3000/>
- Phone test page: the LAN address printed by the server, for example `http://192.168.1.20:3000/phone.html`

The phone and laptop must be on the same trusted Wi-Fi network. On the phone, choose the room you are standing in. Start the test from either the phone or the laptop, keep the phone page open for 30 seconds, then repeat in the other rooms.

## What is measured

The server pings the phone every 200 ms and measures the replies itself:

- usual response time;
- slowest response;
- jitter between consecutive replies;
- requests that timed out;
- stability score, tier, confidence, and plain-language call-quality prediction.

Timeouts are penalised most, then worst-case latency, then average latency. If a test is stopped or the phone disconnects too early, CallSpot reports **Test incomplete** instead of inventing a score.

CallSpot measures reliability between the phone and this laptop. It cannot guarantee that a real meeting or interview call will never freeze.

## Features included

- cinematic cosmic 3D dashboard and phone interface: animated stars/particles, glassmorphism, magnetic 3D buttons, card tilt, skeleton loading, dark/light mode, low-power and reduced-motion fallbacks;
- live response-time chart;
- jitter and confidence reporting;
- phone or laptop test start, abort, wake lock, and vibration on completion where supported;
- saved browser history, CSV export, copy-phone-link, and print/PDF view;
- keyboard shortcuts `1`, `2`, and `3` for the three rooms;
- `/health`, `/api/results`, and `/api/recommendation` endpoints;
- room/role validation, basic rate limiting, security headers, and a restrictive content security policy;
- privacy and terms pages for the local version.

## Verify

```powershell
npm run check
npm test
npm run test:integration
```

The integration test starts a temporary server on port 3107 with a shortened test duration. The real application still defaults to 30 seconds.

## Configuration

Optional environment variables:

| Variable | Default | Purpose |
|---|---:|---|
| `PORT` | `3000` | HTTP and Socket.io port |
| `CALLSPOT_TEST_DURATION_MS` | `30000` | Test duration |
| `CALLSPOT_PING_INTERVAL_MS` | `200` | Time between server pings |
| `CALLSPOT_PONG_TIMEOUT_MS` | `3000` | Time before a missing reply counts as timed out |

## Privacy and deployment warning

Recent server results are memory-only and capped at 100 entries. Dashboard history is stored in the laptop browser's local storage and can be removed with **Clear results**. This version has no accounts or authentication and is intended for a trusted local network. Do not expose it directly to the public internet without HTTPS, authentication, and a deployment-specific security and privacy review.

See [STATUS.md](STATUS.md) for verified state and remaining work, and [IDEAS.md](IDEAS.md) for the 100-idea backlog and implementation status.

# CallSpot — Project Status

_Last updated: 2026-12-18_

## What we are trying to make

**CallSpot** answers one simple question before a video call:

> "Take your video call in the living room. It had the most stable connection in your tests."

1. The laptop runs the CallSpot server and shows a dashboard.
2. You take your phone into a room (Bedroom, Living room, Kitchen) and open the phone test page.
3. A 30-second test runs: the server pings the phone every 200 ms and the phone replies immediately.
4. The server measures usual response time, slowest response, jitter, and requests that timed out.
5. Results appear live on the laptop dashboard as each room is tested.
6. CallSpot recommends the **most stable** room, not merely the fastest one.
7. If a test stops halfway, that room shows **"Test incomplete"** instead of a misleading score.

CallSpot measures reliability between the phone and the laptop server. It does not guarantee that an actual meeting or interview call will never freeze.

## What has been made and verified

| Area | State |
|---|---|
| Server | Express + Socket.io, server-authoritative measurement, phone/dashboard roles, room validation, incomplete/abort handling, health/results/recommendation APIs, pagination, rate limiting, same-origin socket policy, and security headers |
| Scoring | Timeouts penalised most, then worst-case latency, then average; jitter, tiers, confidence, and call-quality prediction included |
| Cosmic frontend | Animated starfield/particles/meteors, glassmorphism, magnetic 3D buttons, card tilt, parallax, staggered reveals, skeleton loading, cosmic loader, dark/light mode, low-power fallback, and reduced-motion support |
| Laptop dashboard | Live chart, best-room recommendation, history, CSV export, copy phone link, print/PDF, keyboard shortcuts, and full history deletion |
| Phone page | Room picker, phone-side start, abort, progress, wake lock and vibration where supported, browser connection/battery info displayed locally |
| Legal/local pages | Privacy and terms pages for the trusted-local-network version |
| Documentation | `README.md`, `IDEAS.md`, `HARDENING_REPORT.md`, and this status file |

### Verification completed on 2026-12-18

- `npm run check` passed.
- `npm test` passed **11/11**. Spec example: Bedroom 66, Living room 95, Kitchen 83.
- `npm run test:integration` passed dashboard start, phone pongs, recommendation, and abort/incomplete flow.
- `npm audit --omit=dev` found **0 production vulnerabilities**.
- Latest build was HTTP-verified on port 3002 for health, dashboard, phone page, cosmic script, and paginated `/api/results`.

## How to open it now

- Laptop dashboard: <http://localhost:3002/>
- Phone page: `http://<your-local-ip>:3002/phone.html`

The phone and laptop must be on the same trusted Wi-Fi network. Choose the room on the phone, then start the 30-second test from the phone or laptop.

Earlier CallSpot processes still hold ports 3000 and 3001, so the latest verified build is intentionally running on port 3002.

## Performance, legal and security checklist

Applicable items were implemented and documented in [HARDENING_REPORT.md](HARDENING_REPORT.md). Items requiring accounts, cookies, payments, marketing email, a database, uploads, or public hosting were not faked; they are listed as public-deployment requirements.

## 100 ideas status

The full list is tracked in [IDEAS.md](IDEAS.md). Implemented items include jitter, call-quality prediction, live chart, confidence, CSV export, print/PDF, history, dark/light mode, keyboard shortcuts, phone-side start, vibration, wake lock, abort, results API, health endpoint, rate limiting, reduced motion, larger touch targets, scoring tests, and Socket.io integration tests.

Remaining items are marked Partial, Later, or Native/deployment. GPS and device-model collection were deliberately not added.

## Still left

1. Perform one real phone-on-Wi-Fi test in each room and tune scoring against real measurements.
2. Decide whether CallSpot stays a trusted-local-network tool or becomes a public product.
3. If public: add authentication, HTTPS, database/retention design, operator legal details, monitoring, backups, and formal accessibility/security audits.
4. Implement later backlog batches from `IDEAS.md`, such as heatmaps, scheduled tests, Playwright tests, CI, linting, and coverage.

## Summary

CallSpot is built, tested, hardened for local use, redesigned as a cosmic 3D experience, and running locally. Remaining work is real-device tuning, later backlog items, and public-deployment work if you choose to publish it.

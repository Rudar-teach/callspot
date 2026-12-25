# CallSpot — Performance, Legal, Security and Cosmic UI Report

_Last updated: 2026-12-18_

## Scope

CallSpot is currently a trusted-local-network diagnostic tool. It has no user accounts, passwords, payments, subscriptions, marketing email, database, file uploads, admin area, advertising, analytics, or third-party trackers. Fixes that genuinely apply to that architecture were implemented. Controls for a future public or commercial product are listed separately instead of being faked.

## Cosmic 3D frontend

Implemented in the existing vanilla HTML/CSS/JS stack:

- animated canvas starfield with twinkling stars, depth-based pointer parallax, glowing particles, and occasional meteors on capable devices;
- dark futuristic glassmorphism, gradient nebula lighting, floating orbs, realistic layered shadows, and a glowing score orb;
- magnetic 3D buttons with hover lift, glow, and physical press movement;
- pointer-reactive 3D tilt for room, hero, panel, and phone cards;
- staggered reveal animations, parallax background movement, skeleton loading cards, and a cosmic loading screen;
- responsive desktop, tablet, and mobile layouts;
- automatic density reduction on slow frames, fewer effects on small or low-power devices, and full `prefers-reduced-motion` support;
- existing Socket.io measurement, recommendation, history, export, abort, and phone-start behaviour preserved.

React, React Three Fiber, Drei, Framer Motion, GSAP, and Tailwind were not added. Migrating a working lightweight local tool to that stack would increase download and runtime cost on the phone being measured and create regression risk without improving measurement accuracy. The visual result is delivered locally with canvas, CSS 3D transforms, and JavaScript. A framework migration remains a future product decision, not a requirement for this local version.

## Performance

Implemented or already present:

- skeleton loading cards for the room dashboard;
- duplicate recommendation requests are coalesced/debounced;
- chart redraws are throttled through `requestAnimationFrame`;
- `/api/results` supports `limit` and `offset` pagination, capped at 100;
- JavaScript is split by page: `laptop.js`, `phone.js`, and shared `cosmos.js`;
- scripts use `defer`;
- no third-party scripts, fonts, analytics, or render-blocking external assets;
- system font stack avoids web-font downloads;
- HTML is revalidated while CSS/JS receive short browser caching with stale-while-revalidate;
- API responses use `Cache-Control: no-store`;
- no images are required, so WebP/AVIF and image lazy-loading do not currently apply;
- no search/autocomplete, database, N+1 queries, Redis, CDN, job queue, load balancer, or external API calls exist in this local version.

Future public-deployment work: compression, CDN delivery, database indexes/pooling, background jobs, OpenTelemetry, real-user performance monitoring, and slow-device lab testing should be assessed against the chosen hosting architecture.

## Legal, privacy and accessibility

Implemented or already present:

- privacy and terms pages for the local version;
- no cookies, trackers, marketing email, fake reviews, fake countdowns, customer logos, hidden fees, subscriptions, or unsupported uptime/SOC 2 claims;
- no unnecessary personal data collection: no name, email, precise location, contacts, camera, microphone, GPS, or device model;
- server history is memory-only and capped at 100 completed entries;
- dashboard history can be deleted with Clear results, which now also clears server-side latest results and history;
- CSV export gives the user access to saved dashboard history;
- skip links, semantic landmarks, labels, live regions, visible focus states, keyboard shortcuts, larger touch targets, chart labelling, and an accessible progress bar;
- reduced-motion support and responsive text/layout;
- clear disclaimer that CallSpot cannot guarantee a real call will not freeze.

Not applicable to the current local version: cookie banner, marketing unsubscribe, refund/cancellation policy, parental consent flow, terms-acceptance checkbox, DMCA agent, data-processing agreements, and sub-processor list. Adding those now would imply accounts, tracking, payments, or a public operator that do not exist.

Required before public/commercial deployment: operator identity and business contact details, jurisdiction-specific privacy rights, retention schedule, cookie consent if cookies/trackers are added, marketing consent and unsubscribe if email is added, refund/cancellation terms if payments are added, licence review for every asset and dependency, and a formal WCAG audit.

## Security review

Implemented or already present:

- server-authoritative measurement; the phone cannot invent its own latency or timeouts;
- strict room and role validation;
- phone may start a test only for the room it joined;
- ping IDs and recommendation room parameters are validated;
- duplicate or unknown pongs are ignored;
- Socket.io CORS is disabled because dashboard and phone are same-origin;
- Socket.io payload size is limited;
- basic HTTP rate limiting and test-start spam limiting;
- Content Security Policy, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options`, Cross-Origin-Opener-Policy, and Cross-Origin-Resource-Policy headers;
- `x-powered-by` is disabled;
- saved history values are HTML-escaped before rendering;
- only files under `public/` are served statically;
- no API keys, passwords, session cookies, database credentials, uploads, payments, admin routes, or production debug endpoints exist in the app;
- graceful shutdown handling is present;
- production dependency audit returned 0 vulnerabilities on 2026-12-18.

Not applicable until the architecture changes: password hashing/reset, session-cookie flags, CSRF tokens for cookie-authenticated forms, parameterized SQL, upload restrictions, payment-price verification, and admin-route authorization. There are currently no passwords, cookies, forms that mutate server state over HTTP, SQL database, uploads, payments, or admin routes.

Required before exposing CallSpot beyond a trusted local network: HTTPS, real authentication and authorization, deployment-specific secret management, persistent-data security, security logging/monitoring, backup and recovery design, dependency update process, exposed-file review in the deployment environment, Git-history secret scanning if the project is placed in Git, and an independent security review of the deployed system.

## Verification

Verified on 2026-12-18:

- `npm run check` passed for server, shared scoring, cosmic background, laptop, and phone JavaScript;
- `npm test` passed 11/11 unit tests;
- `npm run test:integration` passed dashboard start, phone pongs, recommendation, and abort/incomplete flow;
- `npm audit --omit=dev` found 0 production vulnerabilities;
- latest server build responded successfully on port 3002 for health, dashboard, phone page, cosmic script, and paginated results API.

## Remaining honest gaps

1. A real phone-on-Wi-Fi test in each room still needs to be performed and used to tune scoring.
2. Formal accessibility, browser/device, load, and slow-network testing have not been completed.
3. Public deployment remains a separate project requiring authentication, HTTPS, legal operator details, and production operations.
4. The remaining 100-idea backlog is tracked in `IDEAS.md`.

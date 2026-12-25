import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import { calculateRoomScore, calculateJitter, predictCallQuality, scoreToTier, recommendRoom } from './shared.js';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  // The dashboard and phone are served by this same origin. Disabling CORS
  // prevents unrelated websites from opening CallSpot sockets in a browser.
  cors: { origin: false },
  pingTimeout: 5000,
  pingInterval: 2000,
  maxHttpBufferSize: 10_000,
});

const ROOMS = new Set(['Bedroom', 'Living room', 'Kitchen']);
const SESSION_ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
const positiveInt = (value, fallback) => {
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};
const normalizeSessionId = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return SESSION_ID_RE.test(trimmed) ? trimmed.toLowerCase() : null;
};

const SESSION_TTL_MS = positiveInt(process.env.CALLSPOT_SESSION_TTL_MS, 2 * 60 * 60 * 1000);
const MAX_SESSIONS = positiveInt(process.env.CALLSPOT_MAX_SESSIONS, 5000);
const MAX_RATE_LIMIT_IPS = positiveInt(process.env.CALLSPOT_MAX_RATE_LIMIT_IPS, 10000);
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = positiveInt(process.env.CALLSPOT_RATE_LIMIT_MAX, 300);

const publicDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
app.disable('x-powered-by');
app.set(
  'trust proxy',
  process.env.CALLSPOT_TRUST_PROXY !== undefined
    ? (Number.isNaN(Number(process.env.CALLSPOT_TRUST_PROXY))
        ? process.env.CALLSPOT_TRUST_PROXY
        : Number(process.env.CALLSPOT_TRUST_PROXY))
    : 1,
);

const requestCounts = new Map();
function pruneRequestCounts(now = Date.now()) {
  for (const [key, timestamps] of requestCounts.entries()) {
    const recent = timestamps.filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
    if (recent.length) {
      requestCounts.set(key, recent);
    } else {
      requestCounts.delete(key);
    }
  }
}

app.use((req, res, next) => {
  const now = Date.now();
  if (requestCounts.size > MAX_RATE_LIMIT_IPS) {
    pruneRequestCounts(now);
  }
  const key = req.ip || req.socket.remoteAddress || 'unknown';
  const recent = (requestCounts.get(key) || []).filter((time) => now - time < RATE_LIMIT_WINDOW_MS);
  recent.push(now);
  requestCounts.set(key, recent);
  if (recent.length > RATE_LIMIT_MAX) {
    res.status(429).json({ error: 'Too many requests. Wait a minute and try again.' });
    return;
  }
  next();
});
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self' ws: wss:; img-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
});
app.get('/health', (_req, res) => res.json({ ok: true, service: 'CallSpot' }));
app.get('/favicon.ico', (_req, res) => res.redirect(301, '/favicon.svg'));
app.use(express.static(publicDir, {
  etag: true,
  maxAge: 0,
  setHeaders(res, filePath) {
    if (filePath.endsWith('.html')) {
      // HTML stays revalidated so a new frontend is never hidden by cache.
      res.setHeader('Cache-Control', 'no-cache');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=60');
    }
  },
}));
app.get('/', (_req, res) => res.sendFile(path.join(publicDir, 'laptop.html')));
app.get('/phone', (_req, res) => res.sendFile(path.join(publicDir, 'phone.html')));

// A test is a single 30-second measurement session in one room.
// Server-authoritative: the server sends pings and measures pongs itself,
// so the client (phone) cannot fake its own latency or timeouts.
class RoomTest {
  constructor(sessionId, roomName, phoneSocket, onComplete = () => {}) {
    this.sessionId = sessionId;
    this.roomName = roomName;
    this.socketRoom = `${sessionId}:${roomName}`;
    this.phoneSocket = phoneSocket;
    this.onComplete = onComplete;
    this.startTime = Date.now();
    this.durationMs = positiveInt(process.env.CALLSPOT_TEST_DURATION_MS, 30 * 1000);
    this.pingIntervalMs = positiveInt(process.env.CALLSPOT_PING_INTERVAL_MS, 200);
    this.pongTimeoutMs = positiveInt(process.env.CALLSPOT_PONG_TIMEOUT_MS, 3000);

    this.pingsSent = 0;
    this.pongsReceived = 0;
    this.timeouts = 0;
    this.latencies = []; // round-trip times in ms
    this.pingTimer = null;
    this.timeoutTimer = null;
    this.pongTimers = new Set();
    this.answeredPingIds = new Set();
    this.pingSentAt = new Map(); // pingId -> server timestamp when sent
    this.completed = false;
    this.aborted = false;
    this.result = null;
  }

  start() {
    this.phoneSocket.emit('test:start', { room: this.roomName, durationMs: this.durationMs });

    this.pingTimer = setInterval(() => this.sendPing(), this.pingIntervalMs);
    this.timeoutTimer = setTimeout(() => this.complete(), this.durationMs);

    // Send the first ping immediately rather than waiting a full interval.
    this.sendPing();
  }

  sendPing() {
    if (this.completed) return;

    const pingId = ++this.pingsSent;
    const sentAt = Date.now();
    this.pingSentAt.set(pingId, sentAt);

    this.phoneSocket.emit('test:ping', { pingId, sentAt });

    // If we don't hear back within the pong timeout, count it as a timeout.
    const timer = setTimeout(() => {
      this.pongTimers.delete(timer);
      if (this.completed) return;
      // Only count it if no matching pong has arrived since.
      // We track this by checking whether this pingId was answered.
      if (!this.answeredPingIds.has(pingId)) {
        this.timeouts += 1;
        this.broadcastUpdate();
      }
    }, this.pongTimeoutMs);
    this.pongTimers.add(timer);
  }

  handlePong({ pingId }) {
    if (this.completed || this.answeredPingIds.has(pingId)) return;

    const sentAt = this.pingSentAt.get(pingId);
    if (sentAt === undefined) return;

    this.answeredPingIds.add(pingId);
    this.pongsReceived += 1;
    this.latencies.push(Math.max(0, Date.now() - sentAt));
    this.broadcastUpdate();
  }

  broadcastUpdate() {
    const update = {
      room: this.roomName,
      pingsSent: this.pingsSent,
      pongsReceived: this.pongsReceived,
      timeouts: this.timeouts,
      usualResponseTimeMs: this.average(this.latencies),
      slowestResponseMs: this.max(this.latencies),
      jitterMs: calculateJitter(this.latencies),
      complete: this.completed,
      result: this.result,
    };
    io.to(this.socketRoom).emit('test:update', update);
  }

  complete() {
    if (this.completed) return;
    this.completed = true;

    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.timeoutTimer) clearTimeout(this.timeoutTimer);
    for (const timer of this.pongTimers) {
      clearTimeout(timer);
    }
    this.pongTimers.clear();
    this.pingSentAt.clear();

    const elapsedMs = Date.now() - this.startTime;
    const incomplete = this.aborted || elapsedMs < this.durationMs * 0.8;

    if (incomplete) {
      // Test stopped halfway through — show "Test incomplete" instead of a
      // misleading score based on a small sample.
      this.result = { incomplete: true };
    } else {
      this.result = {
        incomplete: false,
        usualResponseTimeMs: this.average(this.latencies),
        slowestResponseMs: this.max(this.latencies),
        timedOut: `${this.timeouts} out of ${this.pingsSent}`,
        timeouts: this.timeouts,
        pingsSent: this.pingsSent,
        pongsReceived: this.pongsReceived,
        jitterMs: calculateJitter(this.latencies),
        confidence: this.pingsSent >= 100 ? 'High' : this.pingsSent >= 30 ? 'Medium' : 'Low',
        score: calculateRoomScore(this.latencies, this.timeouts, this.pingsSent),
        tier: '', // filled in by the dashboard
      };
      this.result.tier = scoreToTier(this.result.score);
      this.result.callQuality = predictCallQuality(this.result);
    }

    this.onComplete();

    // Tell the phone the test is over.
    this.phoneSocket.emit('test:complete', this.result);

    // Publish final result to everyone in this session's room (laptop dashboard & phone).
    io.to(this.socketRoom).emit('test:update', {
      room: this.roomName,
      complete: true,
      result: this.result,
    });
  }

  average(values) {
    if (!values.length) return 0;
    return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  }

  max(values) {
    if (!values.length) return 0;
    return Math.max(...values);
  }
}

// Per-phone-socket state so we can clean up on disconnect.
// Keyed by the phone's socket id -> RoomTest running on that phone.
const activeTests = new Map();

// Track which socket ids are phones vs laptop dashboards, and which session/room
// each socket belongs to so sessions are strictly isolated across visitors.
const roles = new Map(); // socketId -> { role: 'phone' | 'dashboard', room: string, sessionId: string }
const sessions = new Map(); // sessionId -> { id, roomTests: Map, completedResults: [], lastActivityAt }
const lastStartAt = new Map(); // socketId -> timestamp, prevents start-button spam

function pruneExpiredSessions(now = Date.now()) {
  for (const [id, session] of sessions.entries()) {
    if (now - session.lastActivityAt > SESSION_TTL_MS) {
      sessions.delete(id);
    }
  }
}

function getOrCreateSession(sessionId) {
  const now = Date.now();
  let session = sessions.get(sessionId);
  if (!session) {
    if (sessions.size >= MAX_SESSIONS) {
      pruneExpiredSessions(now);
    }
    if (sessions.size >= MAX_SESSIONS) {
      let oldestId = null;
      let oldestTime = Infinity;
      for (const [id, entry] of sessions.entries()) {
        if (entry.lastActivityAt < oldestTime) {
          oldestTime = entry.lastActivityAt;
          oldestId = id;
        }
      }
      if (oldestId) sessions.delete(oldestId);
    }
    session = {
      id: sessionId,
      roomTests: new Map(),
      completedResults: [],
      lastActivityAt: now,
    };
    sessions.set(sessionId, session);
  } else {
    session.lastActivityAt = now;
  }
  return session;
}

const cleanupTimer = setInterval(() => {
  const now = Date.now();
  pruneRequestCounts(now);
  pruneExpiredSessions(now);
}, 60_000);
cleanupTimer.unref();

app.get('/api/results', (req, res) => {
  const sessionId = normalizeSessionId(req.query.session);
  if (!sessionId) {
    res.status(400).json({ error: 'Valid session parameter is required.' });
    return;
  }
  const session = sessions.get(sessionId);
  const limit = Math.min(100, positiveInt(req.query.limit, 25));
  const offset = Math.max(0, Number.parseInt(req.query.offset, 10) || 0);
  const latest = session
    ? [...session.roomTests.entries()].map(([room, test]) => ({
        room,
        complete: test.completed,
        result: test.result,
      }))
    : [];
  const history = session ? session.completedResults : [];
  res.setHeader('Cache-Control', 'no-store');
  res.json({
    latest,
    history: history.slice(offset, offset + limit),
    pagination: { limit, offset, total: history.length },
    recommendation: recommendRoom(latest.filter((entry) => entry.result)),
  });
});

app.get('/api/recommendation', (req, res) => {
  const sessionId = normalizeSessionId(req.query.session);
  if (!sessionId) {
    res.status(400).json({ error: 'Valid session parameter is required.' });
    return;
  }
  const session = sessions.get(sessionId);
  const latest = session
    ? [...session.roomTests.entries()].map(([room, test]) => ({ room, result: test.result }))
    : [];
  res.setHeader('Cache-Control', 'no-store');
  res.json(recommendRoom(latest.filter((entry) => entry.result)) || { room: null, result: null });
});

io.on('connection', (socket) => {
  console.log('Client connected:', socket.id);

  socket.on('join:room', ({ sessionId: rawSessionId, room, role } = {}) => {
    const sessionId = normalizeSessionId(rawSessionId);
    if (!sessionId || !ROOMS.has(room) || !['phone', 'dashboard'].includes(role)) {
      socket.emit('test:error', { message: 'Enter a valid session code, room, and device role.' });
      return;
    }
    if (activeTests.has(socket.id)) {
      socket.emit('test:error', { message: 'Stop the running test before switching rooms or sessions.' });
      return;
    }

    const prev = roles.get(socket.id);
    if (prev) {
      if (prev.role === 'phone' || role === 'phone') {
        const prevRoom = `${prev.sessionId}:${prev.room}`;
        if (prevRoom !== `${sessionId}:${room}`) {
          socket.leave(prevRoom);
        }
      } else if (prev.sessionId !== sessionId) {
        for (const r of ROOMS) {
          socket.leave(`${prev.sessionId}:${r}`);
        }
      }
    }

    const session = getOrCreateSession(sessionId);
    const socketRoom = `${sessionId}:${room}`;
    socket.join(socketRoom);
    roles.set(socket.id, { role, room, sessionId });

    if (role === 'dashboard') {
      // If a test already ran in this session's room, send the dashboard its latest result.
      const existing = session.roomTests.get(room);
      if (existing && existing.result) {
        socket.emit('test:update', {
          room: existing.roomName,
          complete: existing.completed,
          result: existing.result,
        });
      }
    }
    console.log(`${role} ${socket.id} joined ${socketRoom}`);
  });

  socket.on('start:test', async ({ room } = {}) => {
    if (!ROOMS.has(room)) {
      socket.emit('test:error', { message: 'Choose a valid room.' });
      return;
    }
    const requester = roles.get(socket.id);
    if (!requester || (requester.role !== 'dashboard' && requester.role !== 'phone')) {
      socket.emit('test:error', { message: 'Join a session as the laptop or phone before starting a test.' });
      return;
    }
    const { role: requesterRole, sessionId } = requester;
    const session = getOrCreateSession(sessionId);

    const now = Date.now();
    if (now - (lastStartAt.get(socket.id) || 0) < 1000) {
      socket.emit('test:error', { message: 'Wait a moment before starting another test.' });
      return;
    }
    lastStartAt.set(socket.id, now);

    // A phone starts a test on itself; the laptop starts one on the phone
    // that joined the selected room in this same session.
    let phone = requesterRole === 'phone' ? socket : null;
    if (!phone) {
      const sockets = await io.in(`${sessionId}:${room}`).fetchSockets();
      phone = sockets.find((s) => roles.get(s.id)?.role === 'phone');
    }
    if (!phone) {
      socket.emit('test:error', { message: `No phone joined ${room} in this session.` });
      return;
    }

    if (requesterRole === 'phone' && requester.room !== room) {
      socket.emit('test:error', { message: 'The phone joined a different room. Rejoin the selected room and try again.' });
      return;
    }

    // Only one active test per phone socket at a time.
    if (activeTests.has(phone.id)) {
      socket.emit('test:error', { message: 'A test is already running on that device.' });
      return;
    }

    const test = new RoomTest(sessionId, room, phone, () => {
      activeTests.delete(phone.id);
      session.lastActivityAt = Date.now();
      session.completedResults.unshift({ room, at: new Date().toISOString(), result: test.result });
      session.completedResults.length = Math.min(session.completedResults.length, 100);
    });
    activeTests.set(phone.id, test);
    session.roomTests.set(room, test);
    test.start();

    // Let the dashboard know the test began.
    io.to(`${sessionId}:${room}`).emit('test:update', {
      room: test.roomName,
      pingsSent: 0,
      pongsReceived: 0,
      timeouts: 0,
      complete: false,
    });
  });

  socket.on('test:pong', ({ pingId } = {}) => {
    if (!Number.isInteger(pingId) || pingId < 1) return;
    const test = activeTests.get(socket.id);
    if (test) {
      // RTT = serverReceiptAt - sentAt; the server measured both ends, so the
      // phone cannot fake its latency.
      test.handlePong({ pingId });
    }
  });

  socket.on('get:recommendation', ({ room } = {}) => {
    if (room !== undefined && !ROOMS.has(room)) return;
    const requester = roles.get(socket.id);
    if (!requester) return;
    const session = sessions.get(requester.sessionId);
    if (!session) {
      socket.emit('recommendation', { room: null, result: null });
      return;
    }
    session.lastActivityAt = Date.now();
    // Server-authoritative recommendation: pick the most stable completed room in this session.
    const candidates = [];
    for (const [r, test] of session.roomTests.entries()) {
      if (!room || r === room) {
        if (test.result && !test.result.incomplete) {
          candidates.push({ room: r, result: test.result });
        }
      }
    }
    const pick = recommendRoom(candidates);
    socket.emit('recommendation', pick
      ? { room: pick.room, result: pick.result }
      : { room: null, result: null });
  });

  socket.on('test:abort', () => {
    const test = activeTests.get(socket.id);
    if (test && !test.completed) {
      test.aborted = true;
      test.complete();
    }
  });

  socket.on('clear:result', ({ room } = {}) => {
    const requester = roles.get(socket.id);
    if (!requester || requester.role !== 'dashboard' || !ROOMS.has(room)) return;
    const session = sessions.get(requester.sessionId);
    if (session) {
      session.roomTests.delete(room);
      session.lastActivityAt = Date.now();
    }
    socket.emit('result:cleared', { room });
  });

  socket.on('clear:history', () => {
    const requester = roles.get(socket.id);
    if (!requester || requester.role !== 'dashboard') return;
    const session = sessions.get(requester.sessionId);
    if (session) {
      session.roomTests.clear();
      session.completedResults.length = 0;
      session.lastActivityAt = Date.now();
    }
    socket.emit('history:cleared');
  });

  socket.on('disconnect', () => {
    const test = activeTests.get(socket.id);
    if (test && !test.completed) {
      // Phone disconnected mid-test -> mark incomplete.
      test.complete();
    }
    activeTests.delete(socket.id);
    roles.delete(socket.id);
    lastStartAt.delete(socket.id);
  });
});

const PORT = process.env.PORT || 3000;
httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`CallSpot dashboard: http://localhost:${PORT}/`);
  for (const addresses of Object.values(os.networkInterfaces())) {
    for (const address of addresses ?? []) {
      if (address.family === 'IPv4' && !address.internal) {
        console.log(`Phone test page: http://${address.address}:${PORT}/phone.html`);
      }
    }
  }
});

const shutdown = () => {
  clearInterval(cleanupTimer);
  io.close(() => httpServer.close(() => process.exit(0)));
  setTimeout(() => process.exit(0), 3000).unref();
};
process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);

export { app, io, httpServer };

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { io } from 'socket.io-client';

const port = 3107;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, ['server.js'], {
  cwd: new URL('..', import.meta.url),
  env: {
    ...process.env,
    PORT: String(port),
    CALLSPOT_TEST_DURATION_MS: '1500',
    CALLSPOT_PING_INTERVAL_MS: '100',
    CALLSPOT_PONG_TIMEOUT_MS: '700',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const once = (socket, event, predicate = () => true, timeoutMs = 8000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`Timed out waiting for ${event}`)), timeoutMs);
  const handler = (payload) => {
    if (!predicate(payload)) return;
    clearTimeout(timer);
    socket.off(event, handler);
    resolve(payload);
  };
  socket.on(event, handler);
});

let dashboard;
let phone;
let otherDashboard;
try {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server did not start')), 8000);
    server.stdout.on('data', (chunk) => {
      if (String(chunk).includes('CallSpot dashboard')) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.stderr.on('data', (chunk) => process.stderr.write(chunk));
    server.once('exit', (code) => reject(new Error(`Server exited early with code ${code}`)));
  });

  const health = await fetch(`${base}/health`).then((res) => res.json());
  assert.equal(health.ok, true);

  const faviconRes = await fetch(`${base}/favicon.svg`);
  assert.equal(faviconRes.status, 200);
  const faviconIcoRes = await fetch(`${base}/favicon.ico`, { redirect: 'manual' });
  assert.equal(faviconIcoRes.status, 301);

  const missingSessionApi = await fetch(`${base}/api/results`);
  assert.equal(missingSessionApi.status, 400);

  const sessionA = 'SESSALPHA1';
  const sessionB = 'SESSBETA02';

  dashboard = io(base, { transports: ['websocket'] });
  phone = io(base, { transports: ['websocket'] });
  otherDashboard = io(base, { transports: ['websocket'] });
  await Promise.all([once(dashboard, 'connect'), once(phone, 'connect'), once(otherDashboard, 'connect')]);

  for (const room of ['Bedroom', 'Living room', 'Kitchen']) {
    dashboard.emit('join:room', { sessionId: sessionA, room, role: 'dashboard' });
    otherDashboard.emit('join:room', { sessionId: sessionB, room, role: 'dashboard' });
  }
  phone.emit('join:room', { sessionId: sessionA, room: 'Bedroom', role: 'phone' });
  phone.on('test:ping', ({ pingId }) => phone.emit('test:pong', { pingId }));
  await wait(150);

  // Another session must NOT be able to start a test on sessionA's phone.
  const otherErrorPromise = once(otherDashboard, 'test:error');
  otherDashboard.emit('start:test', { room: 'Bedroom' });
  const otherError = await otherErrorPromise;
  assert.match(otherError.message, /No phone joined/);

  let leakedToOther = false;
  otherDashboard.on('test:update', () => {
    leakedToOther = true;
  });

  const completed = once(dashboard, 'test:update', (payload) => payload.room === 'Bedroom' && payload.complete);
  dashboard.emit('start:test', { room: 'Bedroom' });
  const update = await completed;
  assert.equal(update.result.incomplete, false);
  assert.ok(update.result.pingsSent >= 10);
  assert.ok(update.result.pongsReceived >= 10);
  assert.equal(typeof update.result.jitterMs, 'number');
  assert.ok(update.result.score >= 0 && update.result.score <= 100);
  assert.equal(leakedToOther, false);

  // Clearing history in sessionB must NOT affect sessionA.
  otherDashboard.emit('clear:history');
  await once(otherDashboard, 'history:cleared');

  const recommendationPromise = once(dashboard, 'recommendation');
  dashboard.emit('get:recommendation', {});
  const recommendation = await recommendationPromise;
  assert.equal(recommendation.room, 'Bedroom');

  const resultsA = await fetch(`${base}/api/results?session=${sessionA}`).then((res) => res.json());
  const resultsB = await fetch(`${base}/api/results?session=${sessionB}`).then((res) => res.json());
  assert.equal(resultsA.history.length, 1);
  assert.equal(resultsB.history.length, 0);

  // Phone can switch rooms cleanly without disconnecting.
  phone.emit('join:room', { sessionId: sessionA, room: 'Living room', role: 'phone' });
  await wait(100);
  const aborted = once(dashboard, 'test:update', (payload) => payload.room === 'Living room' && payload.complete && payload.result?.incomplete);
  phone.emit('start:test', { room: 'Living room' });
  await wait(250);
  phone.emit('test:abort');
  await aborted;

  console.log('Integration test passed: session isolation, room switching, dashboard start, phone pongs, recommendation, and abort/incomplete flow.');
} finally {
  dashboard?.close();
  phone?.close();
  otherDashboard?.close();
  server.kill();
}

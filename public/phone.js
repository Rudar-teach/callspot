const socket = io();
const $ = (id) => document.getElementById(id);
const SESSION_ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
const sessionInput = $('sessionInput');
const connectSessionBtn = $('connectSessionBtn');
const roomSelect = $('roomSelect');
const startBtn = $('startBtn');
const abortBtn = $('abortBtn');
let currentRoom = roomSelect.value;
let currentSessionId = '';
let running = false;
let testStartedAt = null;
let testDurationMs = 30000;
let wakeLock = null;

{
  const initialSession = new URLSearchParams(location.search).get('session')?.trim();
  if (initialSession && SESSION_ID_RE.test(initialSession)) {
    currentSessionId = initialSession.toUpperCase();
    sessionInput.value = currentSessionId;
  }
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3200);
}

function setStatus(text) { $('statusText').textContent = text; }
function setProgress(pct) {
  const value = Math.max(0, Math.min(100, Math.round(pct)));
  $('progressFill').style.width = `${value}%`;
  $('progressBar').setAttribute('aria-valuenow', String(value));
}

async function keepScreenAwake() {
  try {
    wakeLock = await navigator.wakeLock?.request('screen');
    $('wakeText').textContent = wakeLock ? 'Screen wake lock is on for this test.' : 'Keep this page open and the screen awake during the test.';
  } catch {
    $('wakeText').textContent = 'Keep this page open and the screen awake during the test.';
  }
}

async function releaseWakeLock() {
  try { await wakeLock?.release(); } catch {}
  wakeLock = null;
}

async function renderDeviceInfo() {
  const parts = [];
  const connection = navigator.connection;
  if (connection?.effectiveType) parts.push(`Browser connection type: ${connection.effectiveType}`);
  if (connection?.downlink) parts.push(`estimated downlink ${connection.downlink} Mbps`);
  try {
    const battery = await navigator.getBattery?.();
    if (battery) parts.push(`battery ${Math.round(battery.level * 100)}%${battery.charging ? ' (charging)' : ''}`);
  } catch {}
  parts.push(navigator.onLine ? 'browser reports online' : 'browser reports offline — check Wi-Fi before testing');
  $('deviceText').textContent = `${parts.join(' · ')}. This stays on this phone and is not sent to CallSpot.`;
}
renderDeviceInfo();
window.addEventListener('online', renderDeviceInfo);
window.addEventListener('offline', renderDeviceInfo);

function joinSelectedRoom() {
  const candidate = sessionInput.value.trim();
  if (!SESSION_ID_RE.test(candidate)) {
    currentSessionId = '';
    $('roomTag').textContent = 'Not paired';
    setStatus('Enter the session code from your laptop to connect.');
    startBtn.disabled = true;
    startBtn.textContent = 'Pair with laptop first';
    return;
  }
  currentSessionId = candidate.toUpperCase();
  sessionInput.value = currentSessionId;
  const params = new URLSearchParams(location.search);
  if (params.get('session') !== currentSessionId) {
    params.set('session', currentSessionId);
    try { history.replaceState(null, '', `${location.pathname}?${params.toString()}${location.hash}`); } catch {}
  }

  currentRoom = roomSelect.value;
  $('roomTag').textContent = `${currentRoom} · ${currentSessionId}`;
  if (!socket.connected) {
    setStatus('Connecting to server…');
    startBtn.disabled = true;
    return;
  }
  socket.emit('join:room', { sessionId: currentSessionId, room: currentRoom, role: 'phone' });
  if (!running) {
    setStatus(`Ready in ${currentRoom} — start here or from the laptop`);
    startBtn.disabled = false;
    startBtn.textContent = 'Start 30-second test';
  }
}

function finishUi() {
  running = false;
  sessionInput.disabled = false;
  connectSessionBtn.disabled = false;
  roomSelect.disabled = false;
  startBtn.disabled = false;
  startBtn.classList.remove('hidden');
  startBtn.textContent = 'Run another test';
  abortBtn.classList.add('hidden');
  releaseWakeLock();
  if (navigator.vibrate) navigator.vibrate(120);
}

startBtn.addEventListener('click', () => {
  if (!currentSessionId) {
    joinSelectedRoom();
    return;
  }
  startBtn.disabled = true;
  startBtn.textContent = 'Starting…';
  socket.emit('start:test', { room: currentRoom });
});

abortBtn.addEventListener('click', () => {
  abortBtn.disabled = true;
  setStatus('Stopping test…');
  socket.emit('test:abort');
});

connectSessionBtn.addEventListener('click', () => {
  if (running) return;
  joinSelectedRoom();
  if (currentSessionId && socket.connected) toast(`Paired to session ${currentSessionId}`);
});

sessionInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !running) {
    event.preventDefault();
    joinSelectedRoom();
  }
});

roomSelect.addEventListener('change', () => {
  if (running) return;
  joinSelectedRoom();
});

document.addEventListener('visibilitychange', () => {
  if (running && document.visibilityState === 'visible') keepScreenAwake();
});

socket.on('connect', joinSelectedRoom);
socket.on('disconnect', () => {
  setStatus('Disconnected from server.');
  if (!running) startBtn.disabled = true;
});

socket.on('test:start', ({ room, durationMs }) => {
  running = true;
  currentRoom = room;
  testStartedAt = Date.now();
  testDurationMs = durationMs || 30000;
  $('roomTag').textContent = currentSessionId ? `${room} · ${currentSessionId}` : room;
  sessionInput.disabled = true;
  connectSessionBtn.disabled = true;
  roomSelect.value = room;
  roomSelect.disabled = true;
  startBtn.classList.add('hidden');
  abortBtn.disabled = false;
  abortBtn.classList.remove('hidden');
  setProgress(0);
  $('bigNumber').textContent = '— ms';
  $('smallText').textContent = 'Usual response time';
  $('resSlowest').textContent = '— ms';
  $('resTimeouts').textContent = '—';
  $('resJitter').textContent = '— ms';
  $('resScore').textContent = '—';
  setStatus('Testing — keep this page open');
  keepScreenAwake();
});

socket.on('test:ping', ({ pingId }) => {
  socket.emit('test:pong', { pingId });
});

socket.on('test:update', (payload) => {
  if (payload.room && payload.room !== currentRoom) return;
  if (!payload.complete) {
    if (testStartedAt) {
      const pct = Math.min(100, ((Date.now() - testStartedAt) / testDurationMs) * 100);
      setProgress(pct);
    }
    if (payload.pongsReceived > 0) {
      $('bigNumber').textContent = `${payload.usualResponseTimeMs} ms`;
      $('resSlowest').textContent = `${payload.slowestResponseMs} ms`;
      $('resTimeouts').textContent = `${payload.timeouts} so far`;
      $('resJitter').textContent = `${payload.jitterMs ?? '—'} ms`;
    }
    return;
  }
  setProgress(100);
  const result = payload.result;
  if (!result || result.incomplete) {
    setStatus('Test incomplete — not enough data.');
    $('bigNumber').textContent = '—';
    $('smallText').textContent = 'The test stopped before a reliable score could be calculated.';
  } else {
    setStatus('Test complete.');
    $('bigNumber').textContent = `${result.usualResponseTimeMs} ms`;
    $('smallText').textContent = 'Usual response time';
    $('resSlowest').textContent = `${result.slowestResponseMs} ms`;
    $('resTimeouts').textContent = result.timedOut;
    $('resJitter').textContent = `${result.jitterMs} ms`;
    $('resScore').textContent = `${result.score}/100 · ${result.tier} · ${result.confidence} · ${result.callQuality || 'Unknown'}`;
  }
  finishUi();
});

socket.on('test:error', ({ message }) => {
  toast(message || 'Something went wrong.');
  setStatus(message || 'Something went wrong.');
  if (!running) {
    startBtn.disabled = false;
    startBtn.textContent = 'Start 30-second test';
  }
});

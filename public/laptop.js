const socket = io();
const rooms = ['Bedroom', 'Living room', 'Kitchen'];
const colors = { Bedroom: '#38bdf8', 'Living room': '#22c55e', Kitchen: '#f59e0b' };
const SESSION_ID_RE = /^[A-Za-z0-9_-]{6,32}$/;
function generateSessionId() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  if (window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}
function resolveSessionId() {
  const params = new URLSearchParams(location.search);
  const fromUrl = params.get('session')?.trim();
  const valid = fromUrl && SESSION_ID_RE.test(fromUrl) ? fromUrl.toUpperCase() : generateSessionId();
  if (fromUrl !== valid) {
    params.set('session', valid);
    const nextUrl = `${location.pathname}?${params.toString()}${location.hash}`;
    try { history.replaceState(null, '', nextUrl); } catch {}
  }
  return valid;
}
const sessionId = resolveSessionId();
const phonePairUrl = () => `${location.origin}/phone.html?session=${encodeURIComponent(sessionId)}`;
const state = new Map();
const series = new Map(rooms.map((room) => [room, []]));
const $ = (id) => document.getElementById(id);
const slug = (room) => room.toLowerCase().replace(/[^a-z]+/g, '-');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let recommendationTimer = 0;
let lastRecommendationAt = 0;
function requestRecommendation() {
  const wait = Math.max(0, 250 - (Date.now() - lastRecommendationAt));
  clearTimeout(recommendationTimer);
  recommendationTimer = setTimeout(() => {
    lastRecommendationAt = Date.now();
    socket.emit('get:recommendation', {});
  }, wait);
}
const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  setTimeout(() => el.classList.remove('show'), 3200);
}

function buildCards() {
  $('rooms').setAttribute('aria-busy', 'false');
  $('rooms').innerHTML = rooms.map((room) => {
    const id = slug(room);
    return `<article class="glass room-card" id="card-${id}">
      <div class="room-top"><h2>${room}</h2><span class="badge" id="tier-${id}">Not tested</span></div>
      <p class="status" id="status-${id}">Waiting to test. Open the phone page in this room.</p>
      <div class="metrics">
        <div class="metric"><span>Usual response</span><strong id="usual-${id}">— ms</strong></div>
        <div class="metric"><span>Slowest response</span><strong id="slowest-${id}">— ms</strong></div>
        <div class="metric"><span>Requests timed out</span><strong id="timeouts-${id}">—</strong></div>
        <div class="metric"><span>Jitter</span><strong id="jitter-${id}">— ms</strong></div>
        <div class="metric"><span>Stability score</span><strong id="score-${id}">—</strong></div>
        <div class="metric"><span>Confidence</span><strong id="confidence-${id}">—</strong></div>
      </div>
      <div class="card-actions">
        <button class="btn primary" type="button" data-start="${room}">Start test</button>
        <button class="btn" type="button" data-clear="${room}">Clear</button>
      </div>
    </article>`;
  }).join('');

  document.querySelectorAll('[data-start]').forEach((button) => {
    button.addEventListener('click', () => startTest(button.dataset.start));
  });
  document.querySelectorAll('[data-clear]').forEach((button) => {
    button.addEventListener('click', () => clearResult(button.dataset.clear));
  });
  if (!reducedMotion) {
    document.querySelectorAll('.room-card').forEach((card) => {
      card.addEventListener('pointermove', (event) => {
        const rect = card.getBoundingClientRect();
        const x = (event.clientX - rect.left) / rect.width - 0.5;
        const y = (event.clientY - rect.top) / rect.height - 0.5;
        card.style.setProperty('--ry', `${x * 9}deg`);
        card.style.setProperty('--rx', `${y * -9}deg`);
      });
      card.addEventListener('pointerleave', () => {
        card.style.setProperty('--rx', '0deg');
        card.style.setProperty('--ry', '0deg');
      });
    });
  }
}

function setStatus(room, text, kind = '') {
  const el = $(`status-${slug(room)}`);
  if (!el) return;
  el.textContent = text;
  el.className = `status ${kind}`;
}

function setMetric(room, name, value) {
  const el = $(`${name}-${slug(room)}`);
  if (el) el.textContent = value;
}

function resetCard(room) {
  setStatus(room, 'Waiting to test. Open the phone page in this room.');
  setMetric(room, 'usual', '— ms');
  setMetric(room, 'slowest', '— ms');
  setMetric(room, 'timeouts', '—');
  setMetric(room, 'jitter', '— ms');
  setMetric(room, 'score', '—');
  setMetric(room, 'confidence', '—');
  const tier = $(`tier-${slug(room)}`);
  tier.textContent = 'Not tested';
  tier.className = 'badge';
  $(`card-${slug(room)}`)?.classList.remove('best');
}

function loadHistory() {
  try { return JSON.parse(localStorage.getItem('callspot-history') || '[]'); }
  catch { return []; }
}

function renderHistory() {
  const history = loadHistory();
  $('history').innerHTML = history.length ? history.slice(0, 12).map((entry) => `
    <div class="history-item">
      <strong>${escapeHtml(entry.room)}</strong>
      <span>${escapeHtml(new Date(entry.at).toLocaleString())}</span>
      <span>${escapeHtml(entry.usualResponseTimeMs)} ms usual · ${escapeHtml(entry.slowestResponseMs)} ms slowest · ${escapeHtml(entry.jitterMs)} ms jitter</span>
      <span>${escapeHtml(entry.timedOut)} timed out · ${escapeHtml(entry.score)}/100 (${escapeHtml(entry.tier)})</span>
    </div>`).join('') : '<p class="muted">No completed tests saved yet.</p>';
}

function saveHistory(room, result) {
  const key = `${room}:${JSON.stringify(result)}`;
  if (state.get(room)?.savedKey === key) return;
  state.set(room, { ...state.get(room), savedKey: key });
  const history = loadHistory();
  history.unshift({ at: new Date().toISOString(), room, ...result });
  try { localStorage.setItem('callspot-history', JSON.stringify(history.slice(0, 100))); } catch {}
  renderHistory();
}

function updateRoom(room, payload) {
  if (!rooms.includes(room)) return;
  if (payload.complete && payload.result) {
    const result = payload.result;
    if (result.incomplete) {
      setStatus(room, 'Test incomplete — the test stopped before enough data was collected.', 'incomplete');
      const tier = $(`tier-${slug(room)}`);
      tier.textContent = 'Incomplete';
      tier.className = 'badge fair';
    } else {
      setStatus(room, 'Test complete.', 'done');
      setMetric(room, 'usual', `${result.usualResponseTimeMs} ms`);
      setMetric(room, 'slowest', `${result.slowestResponseMs} ms`);
      setMetric(room, 'timeouts', result.timedOut);
      setMetric(room, 'jitter', `${result.jitterMs ?? '—'} ms`);
      setMetric(room, 'score', `${result.score}/100`);
      setMetric(room, 'confidence', result.confidence || '—');
      const tier = $(`tier-${slug(room)}`);
      tier.textContent = result.tier || 'Complete';
      tier.className = `badge ${(result.tier || '').toLowerCase()}`;
      saveHistory(room, result);
    }
    requestRecommendation();
    return;
  }
  if (payload.pingsSent > 0) {
    setStatus(room, `Test running… ${payload.pongsReceived}/${payload.pingsSent} replies, ${payload.timeouts} timed out.`, 'running');
    setMetric(room, 'usual', `${payload.usualResponseTimeMs ?? '—'} ms`);
    setMetric(room, 'slowest', `${payload.slowestResponseMs ?? '—'} ms`);
    setMetric(room, 'timeouts', `${payload.timeouts} so far`);
    setMetric(room, 'jitter', `${payload.jitterMs ?? '—'} ms`);
    const points = series.get(room);
    points.push(payload.usualResponseTimeMs || 0);
    if (points.length > 180) points.shift();
    scheduleChart();
  }
}

function drawChart() {
  const canvas = $('chart');
  const ctx = canvas.getContext('2d');
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  const all = [...series.values()].flat();
  const max = Math.max(100, ...all);
  ctx.strokeStyle = 'rgba(148,163,184,.35)';
  ctx.fillStyle = getComputedStyle(document.body).getPropertyValue('--muted');
  ctx.font = '22px Fira Sans, sans-serif';
  for (let i = 0; i <= 4; i += 1) {
    const y = 24 + i * ((height - 58) / 4);
    ctx.beginPath(); ctx.moveTo(62, y); ctx.lineTo(width - 18, y); ctx.stroke();
    ctx.fillText(`${Math.round(max * (1 - i / 4))}`, 4, y + 7);
  }
  rooms.forEach((room, roomIndex) => {
    const points = series.get(room);
    ctx.fillStyle = colors[room];
    ctx.fillText(room, 72 + roomIndex * 210, height - 8);
    if (points.length < 2) return;
    ctx.strokeStyle = colors[room];
    ctx.lineWidth = 4;
    ctx.beginPath();
    points.forEach((value, index) => {
      const x = 62 + (index / Math.max(1, points.length - 1)) * (width - 84);
      const y = 24 + (1 - value / max) * (height - 58);
      if (index === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
}

let chartFrame = 0;
function scheduleChart() {
  if (chartFrame) return;
  chartFrame = requestAnimationFrame(() => {
    chartFrame = 0;
    drawChart();
  });
}

function startTest(room) {
  series.set(room, []);
  scheduleChart();
  socket.emit('join:room', { sessionId, room, role: 'dashboard' });
  socket.emit('start:test', { room });
  setStatus(room, 'Test starting… make sure the phone page is open in this room.', 'running');
}

function clearResult(room) {
  socket.emit('clear:result', { room });
  state.delete(room);
  series.set(room, []);
  resetCard(room);
  scheduleChart();
  requestRecommendation();
}

function exportCsv() {
  const history = loadHistory();
  if (!history.length) { toast('No completed tests to export yet.'); return; }
  const rows = [['time', 'room', 'usual_ms', 'slowest_ms', 'jitter_ms', 'timed_out', 'score', 'tier', 'confidence'],
    ...history.map((e) => [e.at, e.room, e.usualResponseTimeMs, e.slowestResponseMs, e.jitterMs, e.timedOut, e.score, e.tier, e.confidence])];
  const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  link.download = 'callspot-results.csv';
  link.click();
  URL.revokeObjectURL(link.href);
}

function applyTheme(light) {
  document.body.classList.toggle('light', light);
  $('themeBtn').textContent = light ? 'Dark mode' : 'Light mode';
  try { localStorage.setItem('callspot-theme', light ? 'light' : 'dark'); } catch {}
  scheduleChart();
}

buildCards();
renderHistory();
scheduleChart();
$('sessionCode').textContent = sessionId;
$('phoneUrl').textContent = phonePairUrl();
try { applyTheme(localStorage.getItem('callspot-theme') === 'light'); } catch {}
$('themeBtn').addEventListener('click', () => applyTheme(!document.body.classList.contains('light')));
$('exportBtn').addEventListener('click', exportCsv);
$('copyPhoneBtn').addEventListener('click', async () => {
  const url = phonePairUrl();
  try {
    await navigator.clipboard.writeText(url);
    toast('Phone link copied.');
  } catch {
    toast(`Open this on your phone: ${url}`);
  }
});
$('printBtn').addEventListener('click', () => window.print());
$('clearAllBtn').addEventListener('click', () => {
  socket.emit('clear:history');
  rooms.forEach((room) => {
    state.delete(room);
    series.set(room, []);
    resetCard(room);
  });
  scheduleChart();
  requestRecommendation();
  try { localStorage.removeItem('callspot-history'); } catch {}
  renderHistory();
  toast('Results and saved history cleared.');
});
document.addEventListener('keydown', (event) => {
  if (/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
  const index = ['1', '2', '3'].indexOf(event.key);
  if (index >= 0) startTest(rooms[index]);
});

socket.on('connect', () => {
  rooms.forEach((room) => socket.emit('join:room', { sessionId, room, role: 'dashboard' }));
  requestRecommendation();
});
socket.on('test:update', (payload) => updateRoom(payload.room, payload));
socket.on('recommendation', ({ room, result }) => {
  rooms.forEach((name) => $(`card-${slug(name)}`)?.classList.toggle('best', name === room));
  if (!room || !result) {
    $('recRoom').textContent = 'Run a room test';
    $('bestScore').textContent = '—';
    $('recWhy').textContent = 'Open the phone link (or enter the session code) on your phone on the Wi-Fi you want to test, choose the room you are standing in, then start its 30-second test here or on the phone.';
    return;
  }
  $('recRoom').textContent = room;
  $('bestScore').textContent = result.score;
  $('recWhy').textContent = `Take your video call in the ${room.toLowerCase()}. It had the most stable connection: ${result.usualResponseTimeMs} ms usual, ${result.slowestResponseMs} ms slowest, ${result.jitterMs} ms jitter, and ${result.timedOut} requests timed out (${result.tier}, ${result.confidence} confidence). Expected call quality: ${result.callQuality || 'Unknown'}.`;
});
socket.on('test:error', ({ message }) => toast(message || 'Something went wrong.'));

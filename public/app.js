const API = '';

let allSessions = [];
let currentSession = null;
let currentEvents = [];
let filteredEvents = [];
let activeSessionIdx = -1;
let playTimer = null;
let playMs = 0;
let totalMs = 0;
let speed = 1;

// ── Boot ─────────────────────────────────────────────────────────────
(async () => {
  await loadStats();
  await loadSessions();
})();

// ── Stats ─────────────────────────────────────────────────────────────
async function loadStats() {
  try {
    const s = await apiFetch('/api/stats');
    document.getElementById('s-total').textContent = s.total;
    document.getElementById('s-err').textContent = s.withErrors;
    document.getElementById('s-avg').textContent = s.avgDurationSec >= 60
      ? `${Math.floor(s.avgDurationSec / 60)}m ${s.avgDurationSec % 60}s`
      : `${s.avgDurationSec}s`;
  } catch {}
}

// ── Sessions list ─────────────────────────────────────────────────────
async function loadSessions() {
  const search = document.getElementById('search').value;
  const errorOnly = document.getElementById('error-only').checked;
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (errorOnly) params.set('errorOnly', 'true');
  try {
    allSessions = await apiFetch(`/api/sessions?${params}`);
    renderSessionList(allSessions);
  } catch (e) {
    document.getElementById('session-list').innerHTML =
      `<li class="empty-li">Error loading sessions: ${e.message}</li>`;
  }
}

function renderSessionList(sessions) {
  document.getElementById('session-count').textContent = sessions.length;
  const ul = document.getElementById('session-list');
  if (!sessions.length) {
    ul.innerHTML = '<li class="empty-li">No sessions found. Try syncing.</li>';
    return;
  }
  ul.innerHTML = sessions.map((s, i) => {
    const id = s.sessionId || s.id || '';
    const name = s.userEmail || s.userId || 'Anonymous User';
    const meta = [
      s.startTime ? new Date(s.startTime).toLocaleString() : '',
      formatDuration(s.duration),
      s.browser,
      s.os
    ].filter(Boolean).join(' · ');
    const errHtml = s.errorsCount > 0
      ? `<span class="error-pill">${s.errorsCount} error${s.errorsCount > 1 ? 's' : ''}</span>` : '';
    return `<li class="session-card${activeSessionIdx === i ? ' active' : ''}" onclick="openSession(${i})">
      <div class="sc-avatar">${avatarEmoji(name)}</div>
      <div class="sc-body">
        <div class="sc-name">${esc(name)}</div>
        <div class="sc-meta">${esc(meta)}</div>
        ${s.url ? `<div class="sc-url">${esc(s.url)}</div>` : ''}
      </div>
      <div class="sc-right">
        <span class="sc-time">${s.startTime ? relTime(s.startTime) : ''}</span>
        ${errHtml}
      </div>
    </li>`;
  }).join('');
}

function filterSessions() { loadSessions(); }

// ── Open a session ────────────────────────────────────────────────────
async function openSession(idx) {
  activeSessionIdx = idx;
  currentSession = allSessions[idx];
  renderSessionList(allSessions); // re-render to mark active

  const s = currentSession;
  const id = s.sessionId || s.id || '';
  const name = s.userEmail || s.userId || 'Anonymous User';

  // update URL bar
  document.getElementById('url-bar').textContent = s.url || 'Unknown URL';

  // update user card
  document.getElementById('detail-avatar').textContent = avatarEmoji(name);
  document.getElementById('detail-name').textContent = name;
  const metaParts = [
    s.startTime ? new Date(s.startTime).toLocaleString() : '',
    s.browser, s.os,
    s.location || s.country || '',
    s.ip || ''
  ].filter(Boolean);
  document.getElementById('detail-meta').textContent = metaParts.join(' · ');

  // update session info tab
  document.getElementById('inf-id').textContent = id;
  document.getElementById('inf-start').textContent = s.startTime ? new Date(s.startTime).toLocaleString() : '—';
  document.getElementById('inf-dur').textContent = formatDuration(s.duration);
  document.getElementById('inf-url').textContent = s.url || '—';
  document.getElementById('inf-browser').textContent = s.browser || '—';
  document.getElementById('inf-os').textContent = s.os || '—';
  document.getElementById('inf-errors').textContent = s.errorsCount ?? '0';

  // update user details tab
  document.getElementById('ud-id').textContent = s.userId || '—';
  document.getElementById('ud-email').textContent = s.userEmail || '—';
  document.getElementById('ud-name').textContent = s.userName || '—';
  document.getElementById('ud-ip').textContent = s.ip || '—';
  document.getElementById('ud-loc').textContent = [s.city, s.region, s.country].filter(Boolean).join(', ') || '—';

  // setup timeline
  totalMs = s.duration || 0;
  playMs = 0;
  updateTimeline();

  // load events
  document.getElementById('event-list').innerHTML = '<li class="event-empty">Loading events…</li>';
  if (id) {
    try {
      const res = await apiFetch(`/api/sessions/${id}/events`);
      currentEvents = Array.isArray(res) ? res : (res.events || []);
      renderEvents(currentEvents);
      placeEventMarkers(currentEvents, totalMs);
    } catch {
      document.getElementById('event-list').innerHTML = '<li class="event-empty">Could not load events — check your API token.</li>';
    }
  }
}

function nextSession() {
  if (activeSessionIdx < allSessions.length - 1) openSession(activeSessionIdx + 1);
}

// ── Events ────────────────────────────────────────────────────────────
function renderEvents(events) {
  const ul = document.getElementById('event-list');
  if (!events.length) {
    ul.innerHTML = '<li class="event-empty">No events for this session.</li>';
    return;
  }
  ul.innerHTML = events.map(ev => {
    const type = (ev.type || ev.eventType || 'event').toLowerCase();
    const isErr = type.includes('error') || type.includes('exception');
    const icon = eventIcon(type);
    const label = ev.message || ev.description || ev.url || type;
    const detail = ev.data ? JSON.stringify(ev.data).slice(0, 80) : '';
    const time = ev.timestamp ? msToTime(ev.timestamp - (currentSession?.startTime || ev.timestamp)) : '';
    return `<li class="event-item">
      <span class="event-icon">${icon}</span>
      <div class="event-body">
        <div class="event-label${isErr ? ' err' : ''}">${esc(label)}</div>
        ${detail ? `<div class="event-detail">${esc(detail)}</div>` : ''}
      </div>
      <span class="event-time">${time}</span>
    </li>`;
  }).join('');
}

function filterEvents() {
  const q = document.getElementById('event-filter').value.toLowerCase();
  const type = document.getElementById('event-type-select').value.toLowerCase();
  let evs = currentEvents;
  if (q) evs = evs.filter(e => {
    const label = (e.message || e.description || e.url || e.type || '').toLowerCase();
    return label.includes(q);
  });
  if (type) evs = evs.filter(e => (e.type || '').toLowerCase().includes(type));
  renderEvents(evs);
}

// ── Timeline ──────────────────────────────────────────────────────────
function updateTimeline() {
  const pct = totalMs > 0 ? Math.min((playMs / totalMs) * 100, 100) : 0;
  document.getElementById('timeline-fill').style.width = pct + '%';
  document.getElementById('timeline-thumb').style.left = pct + '%';
  document.getElementById('time-display').textContent = msToTime(playMs);
  document.getElementById('time-total').textContent = msToTime(totalMs);
}

function placeEventMarkers(events, total) {
  const track = document.getElementById('timeline-track');
  track.querySelectorAll('.event-marker').forEach(m => m.remove());
  if (!total) return;
  const startTs = currentSession?.startTime || 0;
  events.forEach(ev => {
    if (!ev.timestamp) return;
    const offset = ev.timestamp - startTs;
    const pct = Math.min((offset / total) * 100, 100);
    const m = document.createElement('div');
    const type = (ev.type || '').toLowerCase();
    m.className = 'event-marker' + (type.includes('error') ? ' err-marker' : '');
    m.style.left = pct + '%';
    track.appendChild(m);
  });
}

function rewind() {
  playMs = Math.max(0, playMs - 10000);
  updateTimeline();
}

function setSpeed(btn) {
  document.querySelectorAll('.sp-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  speed = parseFloat(btn.dataset.speed);
}

// ── Detail tabs ───────────────────────────────────────────────────────
function setDTab(btn, pane) {
  document.querySelectorAll('.dtab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  ['events', 'info', 'user', 'summary'].forEach(p => {
    const el = document.getElementById(`dpane-${p}`);
    if (el) el.classList.toggle('hidden', p !== pane);
  });
}

// ── Sync ──────────────────────────────────────────────────────────────
async function syncSessions() {
  const btn = document.querySelector('.btn-sync');
  const msg = document.getElementById('sync-msg');
  btn.disabled = true;
  btn.textContent = '⏳ Syncing…';
  msg.className = 'sync-msg';
  msg.textContent = '';
  try {
    const data = await apiFetch('/api/sync', { method: 'POST' });
    msg.className = 'sync-msg ok';
    msg.textContent = `✓ ${data.synced} new sessions`;
    await loadStats();
    await loadSessions();
  } catch (e) {
    msg.className = 'sync-msg err';
    msg.textContent = e.message || 'Sync failed';
  }
  btn.disabled = false;
  btn.textContent = '⟳ Sync';
}

// ── Helpers ───────────────────────────────────────────────────────────
async function apiFetch(url, opts = {}) {
  const res = await fetch(API + url, opts);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function formatDuration(ms) {
  if (!ms) return '—';
  const s = Math.floor(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function msToTime(ms) {
  if (!ms && ms !== 0) return '00:00.000';
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const f = ms % 1000;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(f).padStart(3, '0')}`;
}

function relTime(ts) {
  const diff = Date.now() - new Date(ts).getTime();
  const h = Math.floor(diff / 3600000);
  if (h < 1) return 'just now';
  if (h < 24) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function avatarEmoji(name) {
  const n = (name || '').toLowerCase();
  if (n === 'anonymous user' || !n) return '🐱';
  const code = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  const emojis = ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐸','🐵','🐔','🦆','🦉','🦋','🐢','🦖'];
  return emojis[code % emojis.length];
}

function eventIcon(type) {
  if (type.includes('navigate') || type.includes('page')) return '🔀';
  if (type.includes('click')) return '🖱️';
  if (type.includes('error') || type.includes('exception')) return '🔴';
  if (type.includes('console')) return '📋';
  if (type.includes('network') || type.includes('xhr') || type.includes('fetch')) return '🌐';
  if (type.includes('input')) return '⌨️';
  if (type.includes('custom')) return '⭐';
  return '📌';
}

function esc(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showList() { /* no-op in this layout */ }

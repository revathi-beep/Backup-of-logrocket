const API = '';

let allSessions = [];

async function loadStats() {
  try {
    const res = await fetch(`${API}/api/stats`);
    const s = await res.json();
    document.getElementById('stat-total').textContent = s.total;
    document.getElementById('stat-errors').textContent = s.withErrors;
    document.getElementById('stat-total-errors').textContent = s.totalErrors;
    document.getElementById('stat-avg-duration').textContent =
      s.avgDurationSec >= 60
        ? `${Math.floor(s.avgDurationSec / 60)}m ${s.avgDurationSec % 60}s`
        : `${s.avgDurationSec}s`;
  } catch {}
}

async function loadSessions() {
  const search = document.getElementById('search').value;
  const errorOnly = document.getElementById('error-only').checked;

  const params = new URLSearchParams();
  if (search) params.set('search', search);
  if (errorOnly) params.set('errorOnly', 'true');

  const res = await fetch(`${API}/api/sessions?${params}`);
  allSessions = await res.json();
  renderTable(allSessions);
}

function renderTable(sessions) {
  const tbody = document.getElementById('sessions-tbody');
  document.getElementById('session-count').textContent = sessions.length;

  if (!sessions.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-state">No sessions found. Try syncing or adjusting filters.</td></tr>';
    return;
  }

  tbody.innerHTML = sessions.map(s => {
    const id = s.sessionId || s.id || '';
    const user = s.userId || s.userEmail || 'Anonymous';
    const email = s.userEmail && s.userEmail !== user ? `<span class="user-email">${s.userEmail}</span>` : '';
    const started = s.startTime ? new Date(s.startTime).toLocaleString() : '—';
    const dur = s.duration ? formatDuration(s.duration) : '—';
    const url = s.url ? `<span class="url-cell" title="${s.url}">${s.url}</span>` : '—';
    const browser = [s.browser, s.os].filter(Boolean).join(' / ') || '—';
    const errors = s.errorsCount > 0
      ? `<span class="error-badge">${s.errorsCount} error${s.errorsCount > 1 ? 's' : ''}</span>`
      : `<span class="no-error">0</span>`;

    return `<tr>
      <td><div class="user-cell"><span>${escHtml(user)}</span>${email}</div></td>
      <td>${started}</td>
      <td>${dur}</td>
      <td>${url}</td>
      <td>${escHtml(browser)}</td>
      <td>${errors}</td>
      <td><button class="events-btn" onclick="openEvents('${escHtml(id)}', '${escHtml(user)}')">View Events</button></td>
    </tr>`;
  }).join('');
}

function filterSessions() {
  loadSessions();
}

async function syncSessions() {
  const btn = document.getElementById('sync-btn');
  const status = document.getElementById('sync-status');
  btn.disabled = true;
  btn.textContent = 'Syncing...';
  status.className = 'sync-status';
  status.textContent = '';

  try {
    const res = await fetch(`${API}/api/sync`, { method: 'POST' });
    const data = await res.json();

    if (!res.ok) {
      status.className = 'sync-status error';
      status.textContent = data.error || 'Sync failed';
    } else {
      status.className = 'sync-status success';
      status.textContent = `Synced ${data.synced} new sessions (${data.total} total)`;
      await loadStats();
      await loadSessions();
    }
  } catch (err) {
    status.className = 'sync-status error';
    status.textContent = 'Could not reach server';
  }

  btn.disabled = false;
  btn.textContent = 'Sync Sessions';
}

async function openEvents(sessionId, userName) {
  if (!sessionId) return;
  document.getElementById('events-overlay').classList.remove('hidden');
  document.getElementById('events-drawer').classList.remove('hidden');
  document.getElementById('drawer-title').textContent = `Events — ${userName}`;
  document.getElementById('drawer-content').innerHTML = '<p class="loading-text">Loading events...</p>';

  try {
    const res = await fetch(`${API}/api/sessions/${sessionId}/events`);
    const events = await res.json();

    if (!res.ok) {
      document.getElementById('drawer-content').innerHTML =
        `<p class="loading-text" style="color:var(--error)">${events.error || 'Failed to load events'}</p>`;
      return;
    }

    if (!events.length) {
      document.getElementById('drawer-content').innerHTML = '<p class="loading-text">No events found for this session.</p>';
      return;
    }

    document.getElementById('drawer-content').innerHTML = events.map(ev => {
      const type = ev.type || ev.eventType || 'event';
      const isError = type.toLowerCase().includes('error');
      const time = ev.timestamp ? new Date(ev.timestamp).toLocaleTimeString() : '';
      const detail = ev.message || ev.data || ev.description || JSON.stringify(ev, null, 2);
      return `<div class="event-item">
        <div class="event-type ${isError ? 'error' : ''}">${escHtml(type)}</div>
        ${time ? `<div class="event-time">${time}</div>` : ''}
        <div class="event-data">${escHtml(typeof detail === 'string' ? detail : JSON.stringify(detail))}</div>
      </div>`;
    }).join('');
  } catch {
    document.getElementById('drawer-content').innerHTML =
      '<p class="loading-text" style="color:var(--error)">Failed to fetch events.</p>';
  }
}

function closeDrawer() {
  document.getElementById('events-overlay').classList.add('hidden');
  document.getElementById('events-drawer').classList.add('hidden');
}

function formatDuration(ms) {
  const s = Math.floor(ms / 1000);
  return s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`;
}

function escHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Init
loadStats();
loadSessions();

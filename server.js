require('dotenv').config();
const express = require('express');
const axios = require('axios');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 4000;
const API_TOKEN = process.env.LOGROCKET_API_TOKEN;
const APP_ID = process.env.LOGROCKET_APP_ID || 'xnmdw1/a';
const DATA_DIR = path.join(__dirname, 'data');

app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Correct base URL per LogRocket docs: /v1/orgs/{org}/apps/{app}/
const [ORG_ID, APP_SLUG] = APP_ID.split('/');
const LOGROCKET_BASE = `https://api.logrocket.com/v1/orgs/${ORG_ID}/apps/${APP_SLUG}`;

function readJSON(file) {
  const fp = path.join(DATA_DIR, file);
  if (!fs.existsSync(fp)) return [];
  try { return JSON.parse(fs.readFileSync(fp, 'utf8')); } catch { return []; }
}

function writeJSON(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

function lrHeaders() {
  return { Authorization: `token ${API_TOKEN}`, 'Content-Type': 'application/json' };
}

function isTokenConfigured() {
  return API_TOKEN && API_TOKEN !== 'your_api_token_here';
}

// ── Demo data seed ────────────────────────────────────────────────────────────
function seedDemoData() {
  const fp = path.join(DATA_DIR, 'sessions.json');
  if (fs.existsSync(fp)) return;

  const now = Date.now();
  const demos = [
    { sessionId: 'demo-001', userId: 'user_42', userEmail: 'alice@patternlab.ai', startTime: new Date(now - 3600000).toISOString(), duration: 245000, url: 'https://patternlab.ai/', browser: 'Chrome 126', os: 'Mac OS', errorsCount: 0, ip: '103.21.45.12', country: 'India' },
    { sessionId: 'demo-002', userId: 'anon', userEmail: null, startTime: new Date(now - 7200000).toISOString(), duration: 78000, url: 'https://patternlab.ai/features', browser: 'Edge', os: 'Mac OS', errorsCount: 3, ip: '185.102.189.9', country: 'Poland', city: 'Warsaw' },
    { sessionId: 'demo-003', userId: 'user_91', userEmail: 'bob@acme.io', startTime: new Date(now - 10800000).toISOString(), duration: 512000, url: 'https://patternlab.ai/platform', browser: 'Firefox 127', os: 'Windows 11', errorsCount: 1, ip: '74.125.20.5', country: 'USA' },
    { sessionId: 'demo-004', userId: 'user_15', userEmail: 'carol@startup.com', startTime: new Date(now - 86400000).toISOString(), duration: 190000, url: 'https://patternlab.ai/', browser: 'Safari 17', os: 'Mac OS', errorsCount: 0, ip: '1.2.3.4', country: 'UK' },
    { sessionId: 'demo-005', userId: 'anon', userEmail: null, startTime: new Date(now - 172800000).toISOString(), duration: 33000, url: 'https://patternlab.ai/pricing', browser: 'Chrome 126', os: 'Android', errorsCount: 2, ip: '200.1.2.3', country: 'Brazil' },
  ];
  writeJSON('sessions.json', demos);

  // Demo events for first session
  const evFp = path.join(DATA_DIR, 'events.json');
  if (!fs.existsSync(evFp)) {
    const start = new Date(now - 3600000).getTime();
    writeJSON('events.json', [{
      sessionId: 'demo-001',
      events: [
        { type: 'navigate', message: 'Navigated to /', timestamp: start, url: '/' },
        { type: 'click', message: 'Click on "Get Started"', timestamp: start + 8000 },
        { type: 'navigate', message: 'Navigated to /platform', timestamp: start + 12000, url: '/platform' },
        { type: 'network', message: 'GET /api/data → 200', timestamp: start + 15000 },
        { type: 'click', message: 'Click on "Features"', timestamp: start + 30000 },
        { type: 'navigate', message: 'Navigated to /features', timestamp: start + 31000, url: '/features' },
        { type: 'console', message: 'console.log: Page loaded', timestamp: start + 32000 },
        { type: 'click', message: 'Click on nav menu', timestamp: start + 90000 },
        { type: 'navigate', message: 'Navigated to /', timestamp: start + 92000, url: '/' },
      ]
    }, {
      sessionId: 'demo-002',
      events: [
        { type: 'navigate', message: 'Navigated to /features', timestamp: new Date(now - 7200000).getTime(), url: '/features' },
        { type: 'error', message: 'Uncaught TypeError: Cannot read property "map" of undefined', timestamp: new Date(now - 7200000).getTime() + 5000 },
        { type: 'network', message: 'POST /api/contact → 500', timestamp: new Date(now - 7200000).getTime() + 15000 },
        { type: 'error', message: 'Network Error: fetch failed', timestamp: new Date(now - 7200000).getTime() + 15500 },
        { type: 'error', message: 'Error: Component failed to render', timestamp: new Date(now - 7200000).getTime() + 20000 },
      ]
    }]);
  }
}

seedDemoData();

// ── Sync sessions from LogRocket ──────────────────────────────────────────────
app.post('/api/sync', async (req, res) => {
  if (!isTokenConfigured()) {
    return res.status(400).json({
      error: 'API token not set. NOTE: The token you have (pat:...) is the JS SDK key. ' +
             'To sync real sessions, go to LogRocket → Settings → API Keys → Create new API key, ' +
             'then update LOGROCKET_API_TOKEN in your .env file.'
    });
  }

  const days = parseInt(process.env.SYNC_DAYS || '7');
  const startMs = Date.now() - days * 24 * 60 * 60 * 1000;

  try {
    // LogRocket Highlights API — get sessions via Galileo
    const response = await axios.post(
      `${LOGROCKET_BASE}/highlights/`,
      { timeRange: { startMs, endMs: Date.now() } },
      { headers: lrHeaders() }
    );

    const requestId = response.data.id;
    if (!requestId) return res.status(500).json({ error: 'No request ID returned' });

    // Poll for results (max 90s)
    let attempts = 0;
    let result = null;
    while (attempts < 18) {
      await new Promise(r => setTimeout(r, 5000));
      const poll = await axios.get(`${LOGROCKET_BASE}/highlights?id=${requestId}`, { headers: lrHeaders() });
      if (poll.data.status === 'READY') { result = poll.data.result; break; }
      if (poll.data.status === 'FAILED') break;
      attempts++;
    }

    if (!result) return res.status(500).json({ error: 'Highlight request timed out or failed' });

    const sessions = (result.sessions || []).map(s => ({
      sessionId: s.recordingId || s.id,
      userEmail: s.userEmail,
      userId: s.userId,
      startTime: s.startTime,
      duration: s.duration,
      url: s.url,
      errorsCount: s.errorsCount || 0,
    }));

    const existing = readJSON('sessions.json');
    const existingIds = new Set(existing.map(s => s.sessionId));
    const newSessions = sessions.filter(s => !existingIds.has(s.sessionId));
    const merged = [...newSessions, ...existing];
    writeJSON('sessions.json', merged);

    res.json({ synced: newSessions.length, total: merged.length });
  } catch (err) {
    const msg = err.response?.data?.message || err.response?.data || err.message;
    res.status(500).json({ error: String(msg) });
  }
});

// ── Sessions list ─────────────────────────────────────────────────────────────
app.get('/api/sessions', (req, res) => {
  let sessions = readJSON('sessions.json');
  const { search, errorOnly } = req.query;

  if (errorOnly === 'true') sessions = sessions.filter(s => s.errorsCount > 0);
  if (search) {
    const q = search.toLowerCase();
    sessions = sessions.filter(s =>
      (s.userEmail || '').toLowerCase().includes(q) ||
      (s.userId || '').toLowerCase().includes(q) ||
      (s.url || '').toLowerCase().includes(q)
    );
  }

  sessions.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
  res.json(sessions);
});

// ── Events for a session ──────────────────────────────────────────────────────
app.get('/api/sessions/:sessionId/events', async (req, res) => {
  const { sessionId } = req.params;
  const cache = readJSON('events.json');
  const hit = cache.find(e => e.sessionId === sessionId);
  if (hit) return res.json(hit.events);

  if (!isTokenConfigured()) {
    return res.json([]); // return empty for demo sessions without cached events
  }

  try {
    const response = await axios.get(
      `${LOGROCKET_BASE}/sessions/${sessionId}/events`,
      { headers: lrHeaders() }
    );
    const events = response.data.events || response.data || [];
    cache.push({ sessionId, events, fetchedAt: new Date().toISOString() });
    writeJSON('events.json', cache);
    res.json(events);
  } catch (err) {
    res.status(500).json({ error: err.response?.data || err.message });
  }
});

// ── Stats ─────────────────────────────────────────────────────────────────────
app.get('/api/stats', (req, res) => {
  const sessions = readJSON('sessions.json');
  const totalErrors = sessions.reduce((sum, s) => sum + (s.errorsCount || 0), 0);
  const avgDuration = sessions.length
    ? Math.round(sessions.reduce((sum, s) => sum + (s.duration || 0), 0) / sessions.length / 1000)
    : 0;
  res.json({
    total: sessions.length,
    withErrors: sessions.filter(s => s.errorsCount > 0).length,
    totalErrors,
    avgDurationSec: avgDuration,
  });
});

app.listen(PORT, () => {
  console.log(`LogRocket Dashboard → http://localhost:${PORT}`);
  if (!isTokenConfigured()) {
    console.log('  ⚠  Running in DEMO mode (no API token configured)');
  }
});

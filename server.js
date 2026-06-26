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

const LOGROCKET_API = 'https://api.logrocket.com/v1';

function readJSON(file) {
  const fp = path.join(DATA_DIR, file);
  if (!fs.existsSync(fp)) return [];
  return JSON.parse(fs.readFileSync(fp, 'utf8'));
}

function writeJSON(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

// ── Sync sessions from LogRocket ──────────────────────────────────────────────
app.post('/api/sync', async (req, res) => {
  if (!API_TOKEN || API_TOKEN === 'your_api_token_here') {
    return res.status(400).json({ error: 'API token not configured. Add it to your .env file.' });
  }

  const days = parseInt(process.env.SYNC_DAYS || '7');
  const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  try {
    const response = await axios.get(`${LOGROCKET_API}/sessions`, {
      headers: { Authorization: `Token ${API_TOKEN}` },
      params: { appId: APP_ID, start, limit: 200 }
    });

    const sessions = response.data.sessions || response.data || [];
    const existing = readJSON('sessions.json');
    const existingIds = new Set(existing.map(s => s.sessionId || s.id));
    const newSessions = sessions.filter(s => !existingIds.has(s.sessionId || s.id));
    const merged = [...existing, ...newSessions];
    writeJSON('sessions.json', merged);

    res.json({ synced: newSessions.length, total: merged.length });
  } catch (err) {
    const msg = err.response?.data || err.message;
    res.status(500).json({ error: msg });
  }
});

// ── Get stored sessions ───────────────────────────────────────────────────────
app.get('/api/sessions', (req, res) => {
  const sessions = readJSON('sessions.json');
  const { search, errorOnly } = req.query;
  let result = sessions;

  if (errorOnly === 'true') result = result.filter(s => s.errorsCount > 0);
  if (search) {
    const q = search.toLowerCase();
    result = result.filter(s =>
      (s.userEmail || '').toLowerCase().includes(q) ||
      (s.userId || '').toLowerCase().includes(q) ||
      (s.url || '').toLowerCase().includes(q)
    );
  }

  result.sort((a, b) => new Date(b.startTime) - new Date(a.startTime));
  res.json(result);
});

// ── Fetch events for a session ────────────────────────────────────────────────
app.get('/api/sessions/:sessionId/events', async (req, res) => {
  const { sessionId } = req.params;
  const cached = readJSON('events.json');
  const hit = cached.find(e => e.sessionId === sessionId);
  if (hit) return res.json(hit.events);

  if (!API_TOKEN || API_TOKEN === 'your_api_token_here') {
    return res.status(400).json({ error: 'API token not configured.' });
  }

  try {
    const response = await axios.get(`${LOGROCKET_API}/sessions/${sessionId}/events`, {
      headers: { Authorization: `Token ${API_TOKEN}` }
    });
    const events = response.data.events || response.data || [];
    cached.push({ sessionId, events, fetchedAt: new Date().toISOString() });
    writeJSON('events.json', cached);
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

  const byDay = {};
  sessions.forEach(s => {
    const day = new Date(s.startTime).toLocaleDateString('en-GB');
    byDay[day] = (byDay[day] || 0) + 1;
  });

  res.json({
    total: sessions.length,
    withErrors: sessions.filter(s => s.errorsCount > 0).length,
    totalErrors,
    avgDurationSec: avgDuration,
    byDay
  });
});

app.listen(PORT, () => {
  console.log(`LogRocket Dashboard running at http://localhost:${PORT}`);
});

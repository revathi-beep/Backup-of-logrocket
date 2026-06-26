require('dotenv').config();
const axios = require('axios');
const fs = require('fs');
const path = require('path');

const API_TOKEN = process.env.LOGROCKET_API_TOKEN;
const APP_ID = process.env.LOGROCKET_APP_ID || 'xnmdw1/a';
const DATA_DIR = path.join(__dirname, 'data');
const LOGROCKET_API = 'https://api.logrocket.com/v1';

if (!API_TOKEN || API_TOKEN === 'your_api_token_here') {
  console.error('ERROR: Set LOGROCKET_API_TOKEN in your .env file');
  process.exit(1);
}

function readJSON(file) {
  const fp = path.join(DATA_DIR, file);
  if (!fs.existsSync(fp)) return [];
  return JSON.parse(fs.readFileSync(fp, 'utf8'));
}

function writeJSON(file, data) {
  fs.writeFileSync(path.join(DATA_DIR, file), JSON.stringify(data, null, 2));
}

async function sync() {
  const days = parseInt(process.env.SYNC_DAYS || '7');
  const start = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

  console.log(`Syncing sessions from last ${days} days (since ${start})...`);

  const response = await axios.get(`${LOGROCKET_API}/sessions`, {
    headers: { Authorization: `Token ${API_TOKEN}` },
    params: { appId: APP_ID, start, limit: 200 }
  });

  const sessions = response.data.sessions || response.data || [];
  const existing = readJSON('sessions.json');
  const existingIds = new Set(existing.map(s => s.sessionId || s.id));
  const newSessions = sessions.filter(s => !existingIds.has(s.sessionId || s.id));
  writeJSON('sessions.json', [...existing, ...newSessions]);

  console.log(`Done. ${newSessions.length} new sessions added. Total: ${existing.length + newSessions.length}`);
}

sync().catch(err => {
  console.error('Sync failed:', err.response?.data || err.message);
  process.exit(1);
});

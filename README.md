# LogRocket Dashboard

A local dashboard to view and store your LogRocket session recordings and events.

## Setup

### 1. Get your LogRocket API token
1. Go to https://app.logrocket.com
2. Click your profile icon (top-right) → **Settings**
3. Go to **Organization → API Keys**
4. Click **Create new API key** and copy it

### 2. Configure
```bash
cp .env.example .env
```
Edit `.env` and paste your API token:
```
LOGROCKET_API_TOKEN=your_actual_token_here
```

### 3. Install & run
```bash
npm install
npm start
```
Open http://localhost:4000

## Usage

- Click **Sync Sessions** on the dashboard to pull sessions from LogRocket
- Use the search bar to filter by user, email, or URL
- Check **Errors only** to focus on sessions with errors
- Click **View Events** on any session to see the full event timeline

## Scripts

| Command | Description |
|---------|-------------|
| `npm start` | Start the dashboard server |
| `npm run sync` | Sync sessions from command line |

## Data Storage

Sessions and events are stored locally in the `data/` folder as JSON files (gitignored).

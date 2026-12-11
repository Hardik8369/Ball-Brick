# Ball & Brick

A browser based brick breaker game with a small Node.js backend for game sessions and a persistent local leaderboard.

## Run locally

Requires Node.js 18 or newer. The project has no npm dependencies.

```sh
node server.js
```

Open [http://localhost:3000](http://localhost:3000). The server serves the game from `Ball_Brick/` and stores the top scores in `data/scores.json` after the first finished session.

## Controls

- Move the paddle with your mouse, touch, or the left and right arrow keys (A / D also work).
- Press Escape or choose **Quit to menu** to end the current session and return to the main menu.
- Use **Exit game** on the main menu to leave. Browsers generally prevent pages from closing tabs they did not open, so you may need to close the tab yourself.

## Backend routes

- `GET /api/health` — server status.
- `GET /api/scores` — the ten highest scores.
- `POST /api/sessions` — start a game session.
- `PATCH /api/sessions/:id/score` — update the active session score.
- `POST /api/sessions/:id/finish` — finish a session and record its score.

Sessions live in memory while the server is running. The leaderboard is saved locally in `data/scores.json`.

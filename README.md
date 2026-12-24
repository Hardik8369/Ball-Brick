# Ball & Brick

Ball & Brick is a small arcade brick breaker built with React, TypeScript, and Three.js. A typed Node.js API creates game sessions and keeps the local high-score board.

## Requirements

- Node.js 20 or newer
- npm

## Development

Install dependencies once:

```sh
npm install
```

Run the Vite frontend and TypeScript API together:

```sh
npm run dev
```

Open the address Vite prints (usually `http://localhost:5173`). The frontend proxies `/api` calls to the API server on port 3000.

## Production build

```sh
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000). The API saves completed scores in `data/scores.json`.

## Tests

```sh
npm test
npm run typecheck
```

The tests cover the game physics, the screens and session flow, and the API. The API tests use a temporary folder, so they do not change `data/scores.json`.

## Controls

- Move the paddle with the mouse, touch, or left/right arrow keys (A / D also work).
- Press any key or tap to launch the ball at the start of a life.
- Press Escape to pause or resume. A 3-2-1 countdown runs before the ball moves again.
- The pause screen asks before **Restart** or **Quit to menu**, and saves the score. The home button beside the score pauses and asks too.
- The game pauses and goes quiet by itself when you switch to another tab or window.
- **Options** has the sound, screen shake and difficulty settings, from the menu or while paused. They are saved on this device. A new difficulty starts with the next game.
- Browsers generally prevent pages from closing tabs they did not open, so **Exit game** explains that you may need to close the tab yourself.

## API routes

- `GET /api/health` — server status.
- `GET /api/scores` — the current top score.
- `POST /api/sessions` — start a game session.
- `PATCH /api/sessions/:id/score` — update the active session score.
- `POST /api/sessions/:id/finish` — finish a session and record its score.

## Levels and power-ups

The campaign has five levels. Each cleared wall advances the level and increases the challenge. Bricks can drop gems that widen the paddle, add a life, or slow the ball for a short time.

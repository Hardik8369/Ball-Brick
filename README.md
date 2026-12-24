# Ball & Brick

A colourful 3D brick breaker for desktop web browsers. Clear five themed levels, catch power-ups and beat the Brick Boss. It is built with React, TypeScript and Three.js, and a small Node.js server saves the scores.

![Main menu with the Ball & Brick logo and a large Play button](docs/screenshots/menu.png)

| Gameplay | Pause | Boss level |
| --- | --- | --- |
| ![Level 3, Mint Meadow, with part of the wall cleared](docs/screenshots/gameplay.png) | ![Pause panel with Resume, Restart, Options and Quit](docs/screenshots/pause.png) | ![Level 5, with the Brick Boss above the bricks](docs/screenshots/boss.png) |

## Features

- **Five levels**, each with its own background and colours. The ball gets faster from level to level, and level 5 adds the Brick Boss.
- **Three difficulties:**

  | | Lives | Paddle | Ball | Boss health |
  | --- | --- | --- | --- | --- |
  | Casual | 4 | Wider | Slower | 6 hits |
  | Standard | 3 | Normal | Normal | 8 hits |
  | Expert | 2 | Narrower | Faster | 10 hits |

  Casual walls start smaller. Expert adds armoured bricks that take two hits.
- **Six power-ups** that sometimes fall from broken bricks, each with its own 3D symbol:
  - Heart: an extra life. With all five lives, it is worth 250 points instead.
  - Three balls: the ball splits into three. You lose a life only when the last ball is lost.
  - Flame: for 6 seconds, every ball burns straight through all bricks except the boss.
  - Bullet: for 8 seconds, two guns on the bat fire by themselves.
  - Bat with arrows: a wider paddle for 10 seconds.
  - Clock: a slower ball for 8 seconds.
- **Pausing that waits for you:** the game pauses when you switch tab or window, and a 3-2-1 countdown runs before play resumes.
- **Four achievements** and a top score.
- **Options** for sound, volume, screen shake, graphics and difficulty, remembered by your browser.
- **Realistic materials:** a polished metal ball, glass and stone bricks, and armoured bricks that crack. Each material has its own impact sound. A broken brick flashes, pops and shrinks away with a few sparkles.
- **Graphics:** choose Low, Medium or High in the options. Lower settings run faster on slower computers.
- **Reduced motion:** the game follows your system's reduced-motion setting, and leaves out the effect of breaking bricks, screen shake and slow motion.

## Controls

| Action | Input |
| --- | --- |
| Move the paddle | Mouse, left/right arrow keys, or A/D |
| Launch the ball | Click, or press almost any key |
| Pause or resume | Esc, or the pause button |
| Quit to the menu | Home button, which asks first and saves your score |

Hit the ball with the edge of the paddle to send it sideways.

## Run it

You need [Node.js](https://nodejs.org) 24, or 22.13 or newer in the 22 series, and a browser with WebGL.

```sh
git clone https://github.com/Hardik8369/Ball-Brick.git
cd Ball-Brick
npm ci
npm run build
npm start
```

Then open [http://localhost:3000](http://localhost:3000). Press Ctrl+C in the terminal to stop the server.

Scores are saved on your computer in `data/scores.json`, which Git ignores.

### Development

```sh
npm run dev
```

This starts the score server on port 3000 and Vite with live reload. Open the address Vite prints, usually [http://localhost:5173](http://localhost:5173). Stop `npm start` first, because both use port 3000.

## Run the tests

```sh
npm test
npm run typecheck
```

The tests cover the game physics, the scoring rules, the screens and the score server. They use a temporary folder, so your saved scores are safe.

## Built with

- [React](https://react.dev) for the menus and panels
- [Three.js](https://threejs.org) for the 3D game
- [TypeScript](https://www.typescriptlang.org) throughout
- [Vite](https://vite.dev) for development and builds
- [Node.js](https://nodejs.org) for the score server, with no server framework
- [Vitest](https://vitest.dev) and [Testing Library](https://testing-library.com) for the tests

The sound effects are generated in the browser, so there are no audio files.

## Font credits

Both fonts are included under the SIL Open Font License 1.1:

- **Lilita One**, copyright 2011 Juan Montoreano ([licence](src/assets/fonts/LilitaOne-LICENSE.txt))
- **Nunito**, copyright 2014 The Nunito Project Authors ([licence](src/assets/fonts/Nunito-LICENSE.txt))

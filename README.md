# Ball & Brick

A colourful 3D brick breaker for desktop web browsers. Clear five themed levels, catch power-ups and beat the Brick Boss. It is built with React, TypeScript and Three.js, and a small Node.js server saves the scores.

![Main menu with the Ball & Brick logo and a large Play button](docs/screenshots/menu.png)

| Gameplay | Pause | Boss level |
| --- | --- | --- |
| ![Level 3 with three fireballs in play and the laser bat firing](docs/screenshots/gameplay.png) | ![Pause panel with Resume, Restart, Options and Quit](docs/screenshots/pause.png) | ![Level 5, with the angry Brick Boss and a spiked mine falling](docs/screenshots/boss.png) |

## Features

- **Five levels**, each with its own background and colours. The ball gets faster from level to level, and level 5 adds the Brick Boss. Every level waits with the ball on your paddle until you launch it.
- **Three difficulties:**

  | | Lives | Paddle | Ball | Boss health |
  | --- | --- | --- | --- | --- |
  | Casual | 4 | Wider | Slower | 9 hits |
  | Standard | 3 | Normal | Normal | 12 hits |
  | Expert | 2 | Narrower | Faster | 15 hits |

  Casual walls start smaller. Expert adds armoured bricks that take two hits.
- **Six power-ups** that sometimes fall from broken bricks. Several can be active at once. See [Power-ups](#power-ups).
- **A boss that fights back.** See [The Brick Boss](#the-brick-boss).
- **Pausing that waits for you:** the game pauses when you switch tab or window, and a 3-2-1 countdown runs before play resumes.
- **Four achievements** and a top score.
- **Options** for sound, volume, screen shake, graphics and difficulty, remembered by your browser.
- **Realistic materials:** a polished metal ball, glass and stone bricks, and armoured bricks that crack. Each material has its own impact sound. A broken brick flashes, pops and shrinks away with a few sparkles.
- **Graphics:** choose Low, Medium or High in the options. Lower settings run faster on slower computers.
- **Reduced motion:** the game follows your system's reduced-motion setting, and leaves out the effect of breaking bricks, ball trails, turning symbols, screen shake and slow motion.

## Power-ups

![The six power-up symbols: a heart, three balls, a flame, a bullet, a bat with arrows and a clock](docs/screenshots/powers.png)

| Symbol | Power-up | What it does |
| --- | --- | --- |
| Heart | Extra life | Adds a life. With all five lives, it is worth 250 points instead. |
| Three balls | Multi-ball | Splits the ball into three. You lose a life only when the last ball is lost. |
| Flame | Fireball | For 6 seconds, every ball burns straight through all bricks. It still bounces off the boss. |
| Bullet | Laser bat | For 8 seconds, two guns on the paddle fire by themselves. Each bullet hits one brick. |
| Bat with arrows | Wide paddle | Makes the paddle wider for 10 seconds. |
| Clock | Slow ball | Slows every ball down for 8 seconds. |

Catching a timed power-up again restarts its time, and catching multi-ball again brings you back to three balls. Multi-ball, fireball and laser bat are rarer than the others, and rarest on Expert.

Timed power-ups carry over to the next level, and their time stands still until you launch. Extra balls, bullets and falling symbols do not carry over.

## The Brick Boss

The boss waits in level 5. It glides from side to side, and gets faster and angrier in three stages as it loses health.

- **Its attack** is a spiked mine. The mine grows under the boss as a warning, then falls slowly. If it hits your paddle, the paddle shrinks for 5 seconds. It never costs a life.
- **Its shield** protects it at the start of each stage, until the first mine falls.
- **On Expert**, two mines fall at once in the last stage.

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

The tests cover the game physics, the power-ups, the boss, the scoring rules, the screens and the score server. They use a temporary folder, so your saved scores are safe.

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

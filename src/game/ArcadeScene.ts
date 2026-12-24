import * as THREE from 'three';
import type { SessionResult } from '../types';
import type { SoundEffectName } from './SoundEffects';
import { COLUMNS, DIFFICULTY_SETTINGS, FINAL_LEVEL, isArmoredBrick, POINTS, rowsForLevel, type Difficulty } from './rules';
import { Effects } from './Effects';
import { MenuStage } from './MenuStage';
import { LAGOON, themeForLevel } from './theme';
import { addToyLights, createBall, createBoss, createPaddle, disposeTree, toyBox, toyMaterial } from './toys';

const WIDE_DURATION_MS = 10_000;
const SLOW_DURATION_MS = 8_000;
const BRICK_WIDTH = 0.72;
const BRICK_HEIGHT = 0.34;
const SHAKE_FRAMES = 14;
const STARTING_LIVES = 3;
const MAX_LIVES = 5;
const SLOW_FACTOR = 0.72;
const MAX_BALL_SPEED = 0.18;
const BOSS_HIT_COOLDOWN_MS = 250;
/** Wider screens get side walls, so the ball does not spend most of its time beside the bricks. */
const MAX_PLAY_WIDTH = 8;
const WALL_THICKNESS = 0.24;
/** The ball flies slightly in front of the scene's origin. Everything it touches is drawn at the same depth, so bounces line up on screen. */
const BALL_DEPTH = 0.5;
const BALL_RADIUS = 0.19;

export type { Difficulty };

type Brick = THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhongMaterial>;
type PowerUpKind = 'wide' | 'life' | 'slow';
type PowerUpMesh = THREE.Mesh<THREE.OctahedronGeometry, THREE.MeshPhongMaterial>;

interface FallingPowerUp {
  mesh: PowerUpMesh;
  kind: PowerUpKind;
}

export interface ArcadeCallbacks {
  onScoreChange: (score: number) => void;
  onLivesChange: (lives: number) => void;
  onLevelChange: (level: number) => void;
  onPowerUp: (message: string) => void;
  onPowerUpCollected: () => void;
  onBallReady: (ready: boolean) => void;
  onSound: (name: SoundEffectName) => void;
  onBossHealthChange: (current: number, maximum: number) => void;
  onGameOver: (result: SessionResult) => void;
  /** Reports a timed power-up starting, or ending with a duration of 0. */
  onTimedPowerUp?: (kind: TimedPowerUp, durationMs: number) => void;
  onBricksChange?: (remaining: number, total: number) => void;
}

export type TimedPowerUp = 'wide' | 'slow';

/** How the page wants the scene drawn. None of this affects the game itself. */
export interface ArcadeView {
  /** Pixels the page covers above and below the play field. */
  getInsets: () => { top: number; bottom: number };
  prefersReducedMotion: () => boolean;
  allowsShake: () => boolean;
}

const FULL_SCREEN_VIEW: ArcadeView = {
  getInsets: () => ({ top: 0, bottom: 0 }),
  prefersReducedMotion: () => false,
  allowsShake: () => true,
};

export class ArcadeScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly callbacks: ArcadeCallbacks;
  private readonly effects: Effects;
  private readonly menuStage: MenuStage;
  private ball: ReturnType<typeof createBall> | null = null;
  private paddle: ReturnType<typeof createPaddle> | null = null;
  /** Shown during games. The walls inside it are only visible when the screen is wide enough to need them. */
  private readonly sideWalls = new THREE.Group();
  private readonly wallGeometry = toyBox(WALL_THICKNESS, 1, 0.5, 0.1);
  private readonly wallMaterial = toyMaterial(LAGOON.wall, false);
  /** The back panel and the top rail. They complete the frame but nothing depends on them. */
  private readonly fieldFrame = new THREE.Group();
  private readonly panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: LAGOON.field, transparent: true, opacity: 0.86 }),
  );
  private readonly topRail = new THREE.Mesh(toyBox(1, WALL_THICKNESS, 0.5, 0.1), this.wallMaterial);
  private readonly brickGeometry = toyBox(BRICK_WIDTH, BRICK_HEIGHT, 0.34, 0.09).translate(0, 0, BALL_DEPTH);
  private readonly brickMaterials = new Map<number, THREE.MeshPhongMaterial>();
  private readonly powerUpGeometry = new THREE.OctahedronGeometry(0.25);
  private readonly stripeMaterial = new THREE.MeshBasicMaterial({ color: LAGOON.wallStripe });
  private levelBricks = 0;
  private shakeFrames = 0;
  /** The part of the screen height used by the play field, and where it starts. */
  private viewScale = 1;
  private viewTop = 0;
  private inGame = false;
  private bricks: Brick[] = [];
  private powerUps: FallingPowerUp[] = [];
  private running = true;
  private playing = false;
  private ballInFlight = false;
  private score = 0;
  private lives = STARTING_LIVES;
  private level = 1;
  private difficulty: Difficulty = 'standard';
  private wideUntil = 0;
  private slowUntil = 0;
  private pausedAt = 0;
  private velocityX = 0;
  private velocityY = 0;
  private paddleTargetX = 0;
  private leftPressed = false;
  private rightPressed = false;
  private viewWidth = 1;
  private playWidth = 1;
  private viewHeight = 1;
  private lastFrameTime = 0;
  private animationFrame = 0;

  constructor(private readonly host: HTMLElement, callbacks: ArcadeCallbacks, private readonly view: ArcadeView = FULL_SCREEN_VIEW) {
    this.callbacks = callbacks;
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.z = 14;
    this.renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.host.append(this.renderer.domElement);

    addToyLights(this.scene);
    this.effects = new Effects(this.scene, this.host, view.prefersReducedMotion);
    this.menuStage = new MenuStage(view.prefersReducedMotion);
    this.panel.position.z = -0.4;
    this.fieldFrame.add(this.panel, this.topRail);
    this.fieldFrame.visible = false;
    this.scene.add(this.fieldFrame);

    this.sideWalls.add(new THREE.Mesh(this.wallGeometry, this.wallMaterial), new THREE.Mesh(this.wallGeometry, this.wallMaterial));
    this.sideWalls.children.forEach(wall => {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1, 0.02), this.stripeMaterial);
      stripe.position.z = 0.26;
      wall.add(stripe);
    });
    this.sideWalls.visible = false;
    this.scene.add(this.sideWalls);

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  start(difficulty: Difficulty = 'standard'): void {
    this.inGame = true;
    this.ensurePaddleAndBall();
    this.removeBricks();
    this.removePowerUps();
    this.effects.clear();
    this.score = 0;
    this.difficulty = difficulty;
    const settings = DIFFICULTY_SETTINGS[difficulty];
    this.lives = settings.lives;
    this.level = 1;
    this.wideUntil = 0;
    this.slowUntil = 0;
    this.pausedAt = 0;
    this.paddle!.scale.x = settings.paddleScale;
    this.createBricks();
    this.playing = true;
    this.paddleTargetX = 0;
    this.paddle!.position.x = 0;
    this.callbacks.onScoreChange(this.score);
    this.callbacks.onLivesChange(this.lives);
    this.callbacks.onLevelChange(this.level);
    this.callbacks.onBossHealthChange(0, 0);
    this.callbacks.onTimedPowerUp?.('wide', 0);
    this.callbacks.onTimedPowerUp?.('slow', 0);
    this.prepareServe();
  }

  hide(): void {
    this.playing = false;
    this.inGame = false;
    this.effects.clear();
    this.pausedAt = 0;
    if (this.ball) this.ball.visible = false;
    if (this.paddle) this.paddle.visible = false;
    this.sideWalls.visible = false;
    this.fieldFrame.visible = false;
    this.bricks.forEach(brick => { brick.visible = false; });
    this.powerUps.forEach(powerUp => { powerUp.mesh.visible = false; });
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.leftPressed = false;
    this.rightPressed = false;
    this.pausedAt = performance.now();
  }

  resume(): void {
    if (!this.ball || !this.paddle) return;
    if (this.pausedAt) {
      const pausedDuration = performance.now() - this.pausedAt;
      if (this.wideUntil) this.wideUntil += pausedDuration;
      if (this.slowUntil) this.slowUntil += pausedDuration;
      this.pausedAt = 0;
    }
    this.playing = true;
  }

  dispose(): void {
    this.running = false;
    this.playing = false;
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.removeBricks();
    this.removePowerUps();
    this.effects.dispose();
    this.menuStage.dispose();
    disposeTree(this.scene);
    this.brickGeometry.dispose();
    this.brickMaterials.forEach(material => material.dispose());
    this.powerUpGeometry.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private ensurePaddleAndBall(): void {
    if (!this.ball) {
      this.ball = createBall();
      this.scene.add(this.ball);
    }
    if (!this.paddle) {
      this.paddle = createPaddle(BALL_DEPTH);
      this.scene.add(this.paddle);
    }
    this.ball.visible = true;
    this.paddle.visible = true;
    this.sideWalls.visible = true;
    this.fieldFrame.visible = true;
    this.resize();
  }

  private createBricks(): void {
    const width = BRICK_WIDTH;
    const height = BRICK_HEIGHT;
    const theme = themeForLevel(this.level);
    this.panel.material.color.set(theme.field);
    this.wallMaterial.color.set(theme.wall);
    this.wallMaterial.emissive.set(theme.wall).multiplyScalar(0.16);
    this.stripeMaterial.color.set(theme.wallStripe);
    const gapX = 0.11;
    const gapY = 0.17;
    const wallWidth = COLUMNS * width + (COLUMNS - 1) * gapX;
    const startX = -wallWidth / 2 + width / 2;
    const startY = Math.min(this.viewHeight / 2 - 1.3, 4.9);

    const rows = rowsForLevel(this.difficulty, this.level);
    for (let row = 0; row < rows; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        const isArmored = isArmoredBrick(this.difficulty, row * COLUMNS + column);
        // An armored brick changes colour when hit, so it needs a material of its own.
        const material = isArmored ? toyMaterial(theme.armored) : this.brickMaterial(theme.bricks[row % theme.bricks.length]);
        const brick = new THREE.Mesh(this.brickGeometry, material);
        brick.position.set(startX + column * (width + gapX), startY - row * (height + gapY), 0);
        brick.userData.width = width;
        brick.userData.height = height;
        brick.userData.health = isArmored ? 2 : 1;
        brick.userData.maxHealth = isArmored ? 2 : 1;
        if (isArmored) brick.userData.isArmored = true;
        this.scene.add(brick);
        this.bricks.push(brick);
      }
    }

    if (this.level === FINAL_LEVEL) {
      const bossHealth = DIFFICULTY_SETTINGS[this.difficulty].bossHealth;
      const bossBrick = createBoss(2.35, 0.58, BALL_DEPTH - 0.1);
      bossBrick.position.set(0, Math.min(startY + 0.82, this.viewHeight / 2 - 0.55), 0.1);
      bossBrick.userData.width = 2.35;
      bossBrick.userData.height = 0.58;
      bossBrick.userData.health = bossHealth;
      bossBrick.userData.maxHealth = bossHealth;
      bossBrick.userData.isBoss = true;
      this.scene.add(bossBrick);
      this.bricks.push(bossBrick);
      this.callbacks.onBossHealthChange(bossHealth, bossHealth);
    } else {
      this.callbacks.onBossHealthChange(0, 0);
    }
    this.levelBricks = this.bricks.length;
    this.callbacks.onBricksChange?.(this.levelBricks, this.levelBricks);
  }

  private brickMaterial(color: number): THREE.MeshPhongMaterial {
    let material = this.brickMaterials.get(color);
    if (!material) {
      material = toyMaterial(color);
      this.brickMaterials.set(color, material);
    }
    return material;
  }

  /** Removes a brick from view, freeing only what it does not share with other bricks. */
  private discardBrick(brick: Brick): void {
    this.scene.remove(brick);
    if (brick.userData.isBoss) disposeTree(brick);
    else if (brick.userData.isArmored) brick.material.dispose();
  }

  private removeBricks(): void {
    this.bricks.forEach(brick => this.discardBrick(brick));
    this.bricks = [];
  }

  private removePowerUps(): void {
    for (const powerUp of this.powerUps) {
      this.scene.remove(powerUp.mesh);
      powerUp.mesh.material.dispose();
    }
    this.powerUps = [];
  }

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.fitView(width, height);
    this.menuStage.resize(width / height);
    this.renderer.setSize(width, height);
    this.viewHeight = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.viewWidth = this.viewHeight * this.camera.aspect;
    this.playWidth = Math.min(this.viewWidth, MAX_PLAY_WIDTH);
    this.sideWalls.children.forEach((wall, index) => {
      wall.visible = this.hasSideWalls() || this.viewScale < 1;
      wall.position.set((index === 0 ? -1 : 1) * (this.playWidth + WALL_THICKNESS) / 2, 0, BALL_DEPTH);
      // Tall enough to run off the screen at both ends.
      wall.scale.y = this.viewHeight * 1.6;
    });
    this.panel.scale.set(this.playWidth * 1.03 + WALL_THICKNESS, this.viewHeight * 1.8, 1);
    this.topRail.scale.x = this.playWidth + 0.1;
    this.topRail.position.set(0, (this.viewHeight + WALL_THICKNESS) / 2, BALL_DEPTH);
    if (this.paddle) {
      this.paddle.position.y = -this.viewHeight / 2 + 1.05;
      this.keepPaddleInside();
    }
    if (this.ball && this.paddle) {
      const maxBallX = this.playWidth / 2 - BALL_RADIUS;
      this.ball.position.x = this.ballInFlight
        ? this.clamp(this.ball.position.x, -maxBallX, maxBallX)
        : this.paddle.position.x;
    }
  };

  /** Draws the whole play field between the page's top and bottom controls, without changing its size in the game. */
  private fitView(width: number, height: number): void {
    const { top, bottom } = this.view.getInsets();
    this.viewScale = Math.max(0.5, (height - top - bottom) / height);
    this.viewTop = top;
    if (this.viewScale < 1) {
      const fullWidth = width / this.viewScale;
      this.camera.setViewOffset(width, height, (width - fullWidth) / 2, -top / this.viewScale, fullWidth, height / this.viewScale);
    } else {
      this.camera.clearViewOffset();
    }
    this.camera.updateProjectionMatrix();
  }

  private showPoints(points: number, x: number, y: number): void {
    const unit = window.innerHeight * this.viewScale / this.viewHeight;
    const nearer = this.camera.position.z / (this.camera.position.z - BALL_DEPTH);
    this.effects.popup(`+${points}`, window.innerWidth / 2 + x * nearer * unit, this.viewTop + (this.viewHeight / 2 - y * nearer) * unit);
  }

  private hasSideWalls(): boolean {
    return this.playWidth < this.viewWidth;
  }

  private maxPaddleX(): number {
    return this.playWidth / 2 - 0.95 * this.paddle!.scale.x - 0.19;
  }

  private keepPaddleInside(): void {
    const maxPaddleX = this.maxPaddleX();
    this.paddle!.position.x = this.clamp(this.paddle!.position.x, -maxPaddleX, maxPaddleX);
  }

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.playing) return;
    if (event.target instanceof Element && event.target.closest('[data-game-control]')) return;
    const normalized = (event.clientX / window.innerWidth) * 2 - 1;
    this.paddleTargetX = normalized * (this.viewWidth / 2) / this.viewScale;
  };

  setTouchDirection(direction: -1 | 0 | 1): void {
    if (!this.playing) return;
    this.leftPressed = direction === -1;
    this.rightPressed = direction === 1;
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    // Leave keyboard navigation of the page's buttons alone.
    if (event.key === 'Tab') return;
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element && event.target.closest('button')) return;
    if (this.playing && !this.ballInFlight && event.key !== 'Escape' && event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt') {
      this.launchBall();
      event.preventDefault();
      return;
    }
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') {
      this.leftPressed = true;
      if (this.playing) event.preventDefault();
    }
    if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') {
      this.rightPressed = true;
      if (this.playing) event.preventDefault();
    }
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.playing || this.ballInFlight) return;
    if (event.target instanceof Element && event.target.closest('button')) return;
    this.launchBall();
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') this.leftPressed = false;
    if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') this.rightPressed = false;
  };

  private onBlur = (): void => {
    this.leftPressed = false;
    this.rightPressed = false;
  };

  private prepareServe(): void {
    if (!this.ball || !this.paddle) return;
    this.ball.position.set(this.paddle.position.x, this.paddle.position.y + 0.45, BALL_DEPTH);
    this.velocityX = 0;
    this.velocityY = 0;
    this.ballInFlight = false;
    this.callbacks.onBallReady(true);
  }

  private launchBall(): void {
    if (!this.ball || !this.paddle || !this.playing || this.ballInFlight) return;
    const settings = DIFFICULTY_SETTINGS[this.difficulty];
    const speed = Math.min(MAX_BALL_SPEED, settings.speed + (this.level - 1) * settings.speedPerLevel);
    const slowFactor = this.slowUntil ? SLOW_FACTOR : 1;
    this.velocityX = (Math.random() < 0.5 ? -1 : 1) * speed * 0.48 * slowFactor;
    this.velocityY = Math.sqrt(speed * speed - (speed * 0.48) ** 2) * slowFactor;
    this.ballInFlight = true;
    this.callbacks.onBallReady(false);
    this.callbacks.onSound('launch');
  }

  private step(delta: number, timestamp: number): void {
    if (!this.ball || !this.paddle || !this.playing) return;
    this.updatePowerUps(delta, timestamp);
    const halfPaddle = 0.95 * this.paddle.scale.x;
    const maxPaddleX = this.maxPaddleX();
    if (this.leftPressed) this.paddleTargetX -= 0.16 * delta;
    if (this.rightPressed) this.paddleTargetX += 0.16 * delta;
    this.paddleTargetX = this.clamp(this.paddleTargetX, -maxPaddleX, maxPaddleX);
    this.paddle.position.x += (this.paddleTargetX - this.paddle.position.x) * Math.min(1, 0.38 * delta);
    // A paddle that widens beside a wall would otherwise poke through it for a few frames.
    if (this.hasSideWalls()) this.keepPaddleInside();

    if (!this.ballInFlight) {
      this.ball.position.set(this.paddle.position.x, this.paddle.position.y + 0.45, BALL_DEPTH);
      return;
    }

    this.ball.position.x += this.velocityX * delta;
    this.ball.position.y += this.velocityY * delta;
    const radius = BALL_RADIUS;
    const leftEdge = -this.playWidth / 2 + radius;
    const rightEdge = this.playWidth / 2 - radius;
    const topEdge = this.viewHeight / 2 - radius;
    if (this.ball.position.x < leftEdge) { this.ball.position.x = leftEdge; this.velocityX = Math.abs(this.velocityX); }
    if (this.ball.position.x > rightEdge) { this.ball.position.x = rightEdge; this.velocityX = -Math.abs(this.velocityX); }
    if (this.ball.position.y > topEdge) { this.ball.position.y = topEdge; this.velocityY = -Math.abs(this.velocityY); }

    const paddleTop = this.paddle.position.y + 0.22;
    if (this.velocityY < 0 && this.ball.position.y - radius <= paddleTop &&
      this.ball.position.y > this.paddle.position.y - 0.2 &&
      Math.abs(this.ball.position.x - this.paddle.position.x) < halfPaddle + radius) {
      const hitOffset = this.clamp((this.ball.position.x - this.paddle.position.x) / halfPaddle, -1, 1);
      // Cap the un-slowed speed so the ball is not too fast once a slow power-up expires.
      const slowFactor = this.slowUntil ? SLOW_FACTOR : 1;
      const speed = Math.min(MAX_BALL_SPEED, Math.hypot(this.velocityX, this.velocityY) / slowFactor + 0.003) * slowFactor;
      const angle = hitOffset * 0.9;
      this.velocityX = Math.sin(angle) * speed;
      this.velocityY = Math.cos(angle) * speed;
      this.ball.position.y = paddleTop + radius;
      this.callbacks.onSound('paddle');
    }

    this.hitBrick(radius, timestamp);
    if (!this.playing) return;
    if (this.ball.position.y < -this.viewHeight / 2 - 0.25) {
      this.lives -= 1;
      this.callbacks.onLivesChange(this.lives);
      this.callbacks.onSound('lifeLost');
      if (this.lives <= 0) {
        this.finish('lost');
      } else {
        this.prepareServe();
      }
    }
  }

  private hitBrick(radius: number, timestamp: number): void {
    if (!this.ball) return;
    for (let index = this.bricks.length - 1; index >= 0; index -= 1) {
      const brick = this.bricks[index];
      const width = Number(brick.userData.width);
      const height = Number(brick.userData.height);
      const overlapsX = Math.abs(this.ball.position.x - brick.position.x) < width / 2 + radius;
      const overlapsY = Math.abs(this.ball.position.y - brick.position.y) < height / 2 + radius;
      if (!overlapsX || !overlapsY) continue;
      this.bounceOffBrick(brick, radius);
      if (brick.userData.isBoss) {
        // A ball rattling between the boss and the ceiling should not drain its health.
        if (timestamp < Number(brick.userData.nextHitAt ?? 0)) return;
        brick.userData.nextHitAt = timestamp + BOSS_HIT_COOLDOWN_MS;
        if (this.view.allowsShake() && !this.view.prefersReducedMotion()) this.shakeFrames = SHAKE_FRAMES;
      }
      const health = Number(brick.userData.health ?? 1);
      if (health > 1) {
        const nextHealth = health - 1;
        brick.userData.health = nextHealth;
        const maxHealth = Number(brick.userData.maxHealth ?? health);
        const damage = 1 - nextHealth / maxHealth;
        brick.material.color.setHSL(0.76 - damage * 0.08, 0.55, 0.66 - damage * 0.28);
        this.score += POINTS.damage;
        this.showPoints(POINTS.damage, this.ball.position.x, brick.position.y);
        this.callbacks.onScoreChange(this.score);
        if (brick.userData.isBoss) this.callbacks.onBossHealthChange(nextHealth, maxHealth);
        this.callbacks.onSound(brick.userData.isBoss ? 'boss' : 'brick');
        return;
      }
      this.effects.breakBrick(brick.position.x, brick.position.y, brick.material.color);
      this.showPoints(POINTS.brick, brick.position.x, brick.position.y);
      this.discardBrick(brick);
      this.bricks.splice(index, 1);
      this.callbacks.onBricksChange?.(this.bricks.length, this.levelBricks);
      this.score += POINTS.brick;
      this.callbacks.onScoreChange(this.score);
      this.callbacks.onSound('brick');
      if (brick.userData.isBoss) this.callbacks.onBossHealthChange(0, 0);
      if (Math.random() < 0.2) this.dropPowerUp(brick.position.x, brick.position.y);
      if (this.bricks.length === 0) this.nextLevel();
      return;
    }
  }

  /** Reflects the ball off the face it entered through and moves it clear of the brick. */
  private bounceOffBrick(brick: Brick, radius: number): void {
    if (!this.ball) return;
    const offsetX = this.ball.position.x - brick.position.x;
    const offsetY = this.ball.position.y - brick.position.y;
    const reachX = Number(brick.userData.width) / 2 + radius;
    const reachY = Number(brick.userData.height) / 2 + radius;
    // The axis that started overlapping most recently is the one that was hit.
    const enteredXAgo = offsetX * this.velocityX < 0 ? (reachX - Math.abs(offsetX)) / Math.abs(this.velocityX) : Infinity;
    const enteredYAgo = offsetY * this.velocityY < 0 ? (reachY - Math.abs(offsetY)) / Math.abs(this.velocityY) : Infinity;
    if (enteredXAgo < enteredYAgo) {
      const side = Math.sign(offsetX);
      this.velocityX = side * Math.abs(this.velocityX);
      this.ball.position.x = brick.position.x + side * reachX;
    } else {
      const side = offsetY < 0 ? -1 : 1;
      this.velocityY = side * Math.abs(this.velocityY);
      this.ball.position.y = brick.position.y + side * reachY;
    }
  }

  private dropPowerUp(x: number, y: number): void {
    const kinds: PowerUpKind[] = ['wide', 'life', 'slow'];
    const kind = kinds[Math.floor(Math.random() * kinds.length)];
    const color = kind === 'wide' ? 0x2fe0ac : kind === 'life' ? 0xff5f7e : 0x62b8ff;
    const material = toyMaterial(color, false);
    material.emissive.set(color).multiplyScalar(0.5);
    const mesh = new THREE.Mesh(this.powerUpGeometry, material);
    mesh.position.set(x, y, 0.45);
    this.scene.add(mesh);
    this.powerUps.push({ mesh, kind });
  }

  private updatePowerUps(delta: number, timestamp: number): void {
    if (!this.paddle) return;
    if (this.wideUntil && timestamp >= this.wideUntil) {
      this.paddle.scale.x = DIFFICULTY_SETTINGS[this.difficulty].paddleScale;
      this.wideUntil = 0;
      this.callbacks.onTimedPowerUp?.('wide', 0);
    }
    if (this.slowUntil && timestamp >= this.slowUntil) {
      this.velocityX /= SLOW_FACTOR;
      this.velocityY /= SLOW_FACTOR;
      this.slowUntil = 0;
      this.callbacks.onTimedPowerUp?.('slow', 0);
    }

    for (let index = this.powerUps.length - 1; index >= 0; index -= 1) {
      const powerUp = this.powerUps[index];
      powerUp.mesh.position.y -= 0.055 * delta;
      powerUp.mesh.rotation.x += 0.035 * delta;
      powerUp.mesh.rotation.y += 0.06 * delta;
      const caught = powerUp.mesh.position.y <= this.paddle.position.y + 0.32 &&
        Math.abs(powerUp.mesh.position.x - this.paddle.position.x) < 0.95 * this.paddle.scale.x + 0.27;
      if (caught) {
        this.activatePowerUp(powerUp.kind, timestamp);
        this.removePowerUp(index);
      } else if (powerUp.mesh.position.y < -this.viewHeight / 2 - 0.3) {
        this.removePowerUp(index);
      }
    }
  }

  private activatePowerUp(kind: PowerUpKind, timestamp: number): void {
    if (!this.paddle) return;
    this.callbacks.onPowerUpCollected();
    this.callbacks.onSound('powerup');
    if (kind === 'wide') {
      this.paddle.scale.x = 1.5;
      this.wideUntil = timestamp + WIDE_DURATION_MS;
      this.callbacks.onTimedPowerUp?.('wide', WIDE_DURATION_MS);
      this.callbacks.onPowerUp('Wide paddle! It lasts 10 seconds.');
      return;
    }
    if (kind === 'life') {
      if (this.lives < MAX_LIVES) {
        this.lives += 1;
        this.callbacks.onLivesChange(this.lives);
        this.callbacks.onPowerUp('Extra life collected!');
      } else {
        this.score += POINTS.lifeBonus;
        this.callbacks.onScoreChange(this.score);
        this.callbacks.onPowerUp('Life bonus: +250 points!');
      }
      return;
    }
    if (!this.slowUntil) {
      this.velocityX *= SLOW_FACTOR;
      this.velocityY *= SLOW_FACTOR;
    }
    this.slowUntil = timestamp + SLOW_DURATION_MS;
    this.callbacks.onTimedPowerUp?.('slow', SLOW_DURATION_MS);
    this.callbacks.onPowerUp('Slow ball! It lasts 8 seconds.');
  }

  private removePowerUp(index: number): void {
    const [powerUp] = this.powerUps.splice(index, 1);
    if (!powerUp) return;
    this.scene.remove(powerUp.mesh);
    powerUp.mesh.material.dispose();
  }

  private nextLevel(): void {
    this.score += POINTS.level;
    this.callbacks.onScoreChange(this.score);
    if (this.level >= FINAL_LEVEL) {
      this.callbacks.onBossHealthChange(0, 0);
      this.finish('won');
      return;
    }
    this.level += 1;
    this.callbacks.onLevelChange(this.level);
    this.callbacks.onSound('level');
    this.removeBricks();
    this.createBricks();
    const slowFactor = this.slowUntil ? SLOW_FACTOR : 1;
    const speed = Math.min(MAX_BALL_SPEED, Math.hypot(this.velocityX, this.velocityY) / slowFactor + 0.012);
    const direction = this.velocityX < 0 ? -1 : 1;
    this.velocityX = direction * speed * 0.48 * slowFactor;
    this.velocityY = Math.sqrt(speed * speed - (speed * 0.48) ** 2) * slowFactor;
  }

  private finish(result: SessionResult): void {
    if (!this.playing) return;
    this.playing = false;
    this.callbacks.onGameOver(result);
  }

  private animate = (timestamp: number): void => {
    if (!this.running) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    const delta = this.lastFrameTime ? Math.min(2, (timestamp - this.lastFrameTime) / 16.67) : 1;
    this.lastFrameTime = timestamp;
    if (!this.inGame) {
      this.menuStage.update(delta);
      this.renderer.render(this.menuStage.scene, this.menuStage.camera);
      return;
    }
    if (this.playing) {
      this.step(delta, timestamp);
      this.effects.followBall(this.ballInFlight && this.ball ? this.ball.position : null);
    }
    // Effects also finish while the game is paused, so nothing hangs in mid-air.
    this.effects.update(delta);
    this.updateShake(delta);
    this.renderer.render(this.scene, this.camera);
  };

  /** Nudges the camera after a boss hit. The game itself does not notice. */
  private updateShake(delta: number): void {
    this.shakeFrames = Math.max(0, this.shakeFrames - delta);
    const strength = 0.07 * this.shakeFrames / SHAKE_FRAMES;
    this.camera.position.x = Math.sin(this.shakeFrames * 2.1) * strength;
    this.camera.position.y = Math.cos(this.shakeFrames * 1.7) * strength;
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }
}

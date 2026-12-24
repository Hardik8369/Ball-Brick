import * as THREE from 'three';
import type { SessionResult } from '../types';
import type { SoundEffectName } from './SoundEffects';
import { BOSS_SETTINGS, COLUMNS, DIFFICULTY_SETTINGS, FINAL_LEVEL, isArmoredBrick, POINTS, rowsForLevel, type Difficulty } from './rules';
import { Bloom } from './Bloom';
import { BossFight, createBoss, createMine } from './Boss';
import type { BreakableSurface } from './BrickBreaks';
import { Cracks } from './Cracks';
import { Effects } from './Effects';
import { Glow } from './Glow';
import { DEFAULT_GRAPHICS, GRAPHICS_SETTINGS, type GraphicsQuality } from './graphics';
import { Laser, type BulletHit } from './Laser';
import { MenuStage } from './MenuStage';
import { MAX_TURN, POWER_UP_KINDS, pickPowerUp, POWER_UPS, PowerSymbols, type PowerUpKind } from './PowerSymbols';
import { SLOW_MOTION_MS, SlowMotion } from './SlowMotion';
import { createEnvironment, createPanelTexture, richColor, surfaceMaterial } from './surfaces';
import { LAGOON, rowSurface, themeForLevel, type LevelTheme } from './theme';
import { addToyLights, createBall, createPaddle, disposeTree, setBurning, toyBox } from './toys';

/** `small` is no gift: it is what an attack of the boss does to the bat. */
export type TimedPowerUp = 'wide' | 'slow' | 'fire' | 'laser' | 'small';
const POWER_UP_DURATION_MS: Record<TimedPowerUp, number> = { wide: 10_000, slow: 8_000, fire: 6_000, laser: 8_000, small: 5_000 };
const TIMED_POWER_UPS = Object.keys(POWER_UP_DURATION_MS) as TimedPowerUp[];
/** Chance that a broken brick drops a power-up. */
const DROP_CHANCE = 0.2;
const MAX_BALLS = 3;
/** How far a new ball turns away from the one it splits from, and the flattest path it may take. In radians. */
const SPLIT_ANGLE = 0.45;
const FLATTEST_ANGLE = 1;
/** In front of the bricks, so a falling symbol is never hidden. */
const SYMBOL_DEPTH = 0.8;
const BRICK_WIDTH = 0.72;
const BRICK_HEIGHT = 0.34;
const BRICK_THICKNESS = 0.34;
const BRICK_CORNER = 0.09;
const SHAKE_FRAMES = 14;
const STARTING_LIVES = 3;
const MAX_LIVES = 5;
const SLOW_FACTOR = 0.72;
const MAX_BALL_SPEED = 0.18;
const BOSS_HIT_COOLDOWN_MS = 250;
const BOSS_WIDTH = 2.35;
/** The boss leaves more room beside it than a ball needs. */
const BOSS_WALL_GAP = 0.6;
const WIDE_SCALE = 1.5;
/** What is left of the bat's width after an attack hits it. */
const SMALL_FACTOR = 0.65;
/** Wider screens get side walls, so the ball does not spend most of its time beside the bricks. */
const MAX_PLAY_WIDTH = 8;
const WALL_THICKNESS = 0.24;
/** The ball flies slightly in front of the scene's origin. Everything it touches is drawn at the same depth, so bounces line up on screen. */
const BALL_DEPTH = 0.5;
const BALL_RADIUS = 0.19;
/** The field colours are dark. The panel texture dims them further away from the light. */
const PANEL_BRIGHTNESS = 2.4;

export type { Difficulty };

type Brick = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

interface Ball {
  mesh: ReturnType<typeof createBall>;
  velocityX: number;
  velocityY: number;
}

interface FallingPowerUp {
  mesh: THREE.Group;
  kind: PowerUpKind;
  /** Frames since it dropped, for its gentle turning. */
  age: number;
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
  /** Reports that the picture slows down for this long, because the boss was defeated. */
  onSlowMotion?: (durationMs: number) => void;
}

/** How the page wants the scene drawn. None of this affects the game itself. */
export interface ArcadeView {
  /** Pixels the page covers above and below the play field. */
  getInsets: () => { top: number; bottom: number };
  prefersReducedMotion: () => boolean;
  allowsShake: () => boolean;
  getGraphics: () => GraphicsQuality;
}

const FULL_SCREEN_VIEW: ArcadeView = {
  getInsets: () => ({ top: 0, bottom: 0 }),
  prefersReducedMotion: () => false,
  allowsShake: () => true,
  getGraphics: () => DEFAULT_GRAPHICS,
};

/** For this long after a new level appears, a click or key press still belongs to the last one. */
const LEFTOVER_PRESS_MS = 500;

export class ArcadeScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly callbacks: ArcadeCallbacks;
  private readonly effects: Effects;
  private readonly menuStage: MenuStage;
  /** The balls in play. There is always at least one once a game has started. */
  private balls: Ball[] = [];
  private paddle: ReturnType<typeof createPaddle> | null = null;
  /** Shown during games. The walls inside it are only visible when the screen is wide enough to need them. */
  private readonly sideWalls = new THREE.Group();
  private readonly wallGeometry = toyBox(WALL_THICKNESS, 1, 0.5, 0.1);
  private readonly wallMaterial = surfaceMaterial('paint', LAGOON.wall, false);
  /** The back panel and the top rail. They complete the frame but nothing depends on them. */
  private readonly fieldFrame = new THREE.Group();
  private readonly panelTexture = createPanelTexture();
  private readonly panel = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: LAGOON.field, map: this.panelTexture, transparent: true, opacity: 0.86, depthWrite: false }),
  );
  /** Only shows the shadows that fall on the back panel. */
  private readonly shadowCatcher = new THREE.Mesh(this.panel.geometry, new THREE.ShadowMaterial({ color: 0x000206, opacity: 0.5, depthWrite: false }));
  private readonly sun: THREE.DirectionalLight;
  private readonly glow = new Glow(-0.38, 0.34);
  private readonly ballGlow = new Glow(BALL_DEPTH, 0.38);
  private readonly ballGlowColor = new THREE.Color(0xfff1cf);
  private readonly fireGlowColor = new THREE.Color(0xff6a14);
  private readonly symbolColors = Object.fromEntries(POWER_UP_KINDS.map(kind => [kind, new THREE.Color(POWER_UPS[kind].color)])) as Record<PowerUpKind, THREE.Color>;
  private readonly environments = new Map<LevelTheme, THREE.Texture>();
  private readonly cracks = new Cracks(BRICK_WIDTH, BRICK_HEIGHT, BRICK_CORNER, BALL_DEPTH + BRICK_THICKNESS / 2);
  private readonly slowMotion = new SlowMotion();
  /** Real time that slow motion has added to this game. The game's own clock leaves it out. */
  private stretchedMs = 0;
  private graphics: GraphicsQuality | null = null;
  private bloom: Bloom | null = null;
  private readonly topRail = new THREE.Mesh(toyBox(1, WALL_THICKNESS, 0.5, 0.1), this.wallMaterial);
  private readonly brickGeometry = toyBox(BRICK_WIDTH, BRICK_HEIGHT, BRICK_THICKNESS, BRICK_CORNER).translate(0, 0, BALL_DEPTH);
  private readonly brickMaterials = new Map<string, THREE.MeshStandardMaterial>();
  private readonly symbols = new PowerSymbols();
  private readonly laser = new Laser(this.scene, BALL_DEPTH, () => this.callbacks.onSound('laser'));
  /** One of everything that only appears later, drawn once too small to see, so its first appearance does not hold up the game. */
  private readonly warmUpProps = this.createWarmUpProps();
  private readonly stripeMaterial = new THREE.MeshBasicMaterial({ color: LAGOON.wallStripe });
  private levelBricks = 0;
  private shakeFrames = 0;
  /** The part of the screen height used by the play field, and where it starts. */
  private viewScale = 1;
  private viewTop = 0;
  private inGame = false;
  private bricks: Brick[] = [];
  private bossFight: BossFight | null = null;
  private powerUps: FallingPowerUp[] = [];
  private running = true;
  private playing = false;
  private ballInFlight = false;
  private score = 0;
  private lives = STARTING_LIVES;
  private level = 1;
  private difficulty: Difficulty = 'standard';
  /** When each timed power-up ends, or 0 while it is not active. */
  private readonly endsAt: Record<TimedPowerUp, number> = { wide: 0, slow: 0, fire: 0, laser: 0, small: 0 };
  /** Multi-ball was caught while the ball waited on the bat, so it splits when it is launched. */
  private splitOnLaunch = false;
  /** A new level stands still until its first launch. Holds how long each power-up has left. */
  private heldTimers: Record<TimedPowerUp, number> | null = null;
  /** When presses start to count in a new level, or Infinity while the page still celebrates the last one. */
  private pressesCountFrom = 0;
  private pausedAt = 0;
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
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.domElement.className = 'game-canvas';
    this.renderer.domElement.setAttribute('aria-hidden', 'true');
    this.host.append(this.renderer.domElement);

    this.sun = addToyLights(this.scene);
    this.sun.shadow.camera.near = 1;
    this.sun.shadow.camera.far = 30;
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.normalBias = 0.02;
    this.renderer.shadowMap.enabled = true;
    this.effects = new Effects(this.scene, this.host, view.prefersReducedMotion);
    this.menuStage = new MenuStage(view.prefersReducedMotion);
    this.panel.position.z = -0.4;
    this.shadowCatcher.position.z = -0.36;
    this.shadowCatcher.receiveShadow = true;
    // From back to front: the panel, the light on it, then the shadows.
    [this.panel, this.glow.mesh, this.shadowCatcher].forEach((layer, index) => { layer.renderOrder = index - 3; });
    this.fieldFrame.add(this.panel, this.glow.mesh, this.shadowCatcher, this.topRail);
    this.ballGlow.mesh.renderOrder = 10;
    this.ballGlow.mesh.material.depthTest = false;
    this.scene.add(this.ballGlow.mesh, this.warmUpProps);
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
    this.updateGraphics();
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
    this.keepOneBall();
    this.removeBricks();
    this.removePowerUps();
    this.laser.switchOff();
    this.laser.clearBullets();
    this.effects.clear();
    this.slowMotion.stop();
    this.stretchedMs = 0;
    this.score = 0;
    this.difficulty = difficulty;
    const settings = DIFFICULTY_SETTINGS[difficulty];
    this.lives = settings.lives;
    this.level = 1;
    TIMED_POWER_UPS.forEach(kind => { this.endsAt[kind] = 0; });
    this.heldTimers = null;
    this.pressesCountFrom = 0;
    this.pausedAt = 0;
    this.paddle!.scale.x = settings.paddleScale;
    this.createBricks();
    this.warmUp();
    this.playing = true;
    this.paddleTargetX = 0;
    this.paddle!.position.x = 0;
    this.callbacks.onScoreChange(this.score);
    this.callbacks.onLivesChange(this.lives);
    this.callbacks.onLevelChange(this.level);
    this.callbacks.onBossHealthChange(0, 0);
    TIMED_POWER_UPS.forEach(kind => this.callbacks.onTimedPowerUp?.(kind, 0));
    this.prepareServe();
  }

  hide(): void {
    this.playing = false;
    this.inGame = false;
    this.effects.clear();
    this.slowMotion.stop();
    this.pausedAt = 0;
    this.balls.forEach(({ mesh }) => { mesh.visible = false; });
    if (this.paddle) this.paddle.visible = false;
    this.laser.switchOff();
    this.laser.clearBullets();
    this.sideWalls.visible = false;
    this.fieldFrame.visible = false;
    this.bricks.forEach(brick => { brick.visible = false; });
    this.powerUps.forEach(powerUp => { powerUp.mesh.visible = false; });
    this.endBossFight();
  }

  pause(): void {
    if (!this.playing) return;
    this.playing = false;
    this.leftPressed = false;
    this.rightPressed = false;
    this.pausedAt = performance.now();
  }

  resume(): void {
    if (!this.paddle) return;
    if (this.pausedAt) {
      const pausedDuration = performance.now() - this.pausedAt;
      TIMED_POWER_UPS.forEach(kind => { if (this.endsAt[kind]) this.endsAt[kind] += pausedDuration; });
      this.pausedAt = 0;
    }
    if (this.pressesCountFrom === Infinity) this.pressesCountFrom = performance.now() + LEFTOVER_PRESS_MS;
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
    this.laser.dispose();
    this.symbols.dispose();
    this.effects.dispose();
    this.menuStage.dispose();
    this.glow.dispose();
    this.ballGlow.dispose();
    this.cracks.dispose();
    this.bloom?.dispose();
    this.panelTexture.dispose();
    this.environments.forEach(environment => environment.dispose());
    disposeTree(this.scene);
    this.brickGeometry.dispose();
    this.brickMaterials.forEach(material => material.dispose());
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private ensurePaddleAndBall(): void {
    if (this.balls.length === 0) this.addBall(0, 0);
    if (!this.paddle) {
      this.paddle = createPaddle(BALL_DEPTH);
      this.paddle.traverse(part => { part.castShadow = true; });
      this.scene.add(this.paddle);
    }
    this.balls.forEach(({ mesh }) => { mesh.visible = true; });
    this.paddle.visible = true;
    this.sideWalls.visible = true;
    this.fieldFrame.visible = true;
    this.resize();
  }

  private createBricks(): void {
    const width = BRICK_WIDTH;
    const height = BRICK_HEIGHT;
    const theme = themeForLevel(this.level);
    this.scene.environment = this.environmentFor(theme);
    this.panel.material.color.set(theme.field).multiplyScalar(PANEL_BRIGHTNESS);
    this.wallMaterial.color.copy(richColor('paint', theme.wall));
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
        const surface = isArmored ? 'metal' : rowSurface(row);
        // An armored brick changes colour when hit, so it needs a material of its own.
        const material = isArmored ? surfaceMaterial(surface, theme.armored) : this.brickMaterial(surface, theme.bricks[row % theme.bricks.length]);
        const brick: Brick = new THREE.Mesh(this.brickGeometry, material);
        brick.castShadow = true;
        brick.receiveShadow = true;
        brick.userData.surface = surface;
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
      const bossBrick = createBoss(BOSS_WIDTH, 0.58, BALL_DEPTH - 0.1);
      bossBrick.position.set(0, Math.min(startY + 0.82, this.viewHeight / 2 - 0.55), 0.1);
      bossBrick.userData.width = BOSS_WIDTH;
      bossBrick.userData.height = 0.58;
      bossBrick.userData.health = bossHealth;
      bossBrick.userData.maxHealth = bossHealth;
      bossBrick.userData.isBoss = true;
      bossBrick.userData.surface = 'metal';
      bossBrick.castShadow = true;
      this.scene.add(bossBrick);
      this.bricks.push(bossBrick);
      this.bossFight = new BossFight(this.scene, bossBrick, BOSS_SETTINGS[this.difficulty], SYMBOL_DEPTH, {
        onWarning: () => this.callbacks.onSound('bossWarning'),
        onDrop: () => this.callbacks.onSound('bossAttack'),
      });
      this.callbacks.onBossHealthChange(bossHealth, bossHealth);
    } else {
      this.callbacks.onBossHealthChange(0, 0);
    }
    this.levelBricks = this.bricks.length;
    this.callbacks.onBricksChange?.(this.levelBricks, this.levelBricks);
  }

  private brickMaterial(surface: BreakableSurface, color: number): THREE.MeshStandardMaterial {
    const key = `${surface}-${color}`;
    let material = this.brickMaterials.get(key);
    if (!material) {
      material = surfaceMaterial(surface, color);
      this.brickMaterials.set(key, material);
    }
    return material;
  }

  private environmentFor(theme: LevelTheme): THREE.Texture {
    let environment = this.environments.get(theme);
    if (!environment) {
      environment = createEnvironment(theme);
      this.environments.set(theme, environment);
    }
    return environment;
  }

  /** Follows the Graphics option, which can change at any time. */
  private updateGraphics(): void {
    const quality = this.view.getGraphics();
    if (quality === this.graphics) return;
    this.graphics = quality;
    const { maxPixelRatio, shadowSize, glow, bloom } = GRAPHICS_SETTINGS[quality];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPixelRatio));
    const { shadow } = this.sun;
    this.sun.castShadow = shadowSize > 0;
    this.shadowCatcher.visible = shadowSize > 0;
    if (shadowSize > 0) shadow.mapSize.set(shadowSize, shadowSize);
    // Measured in shadow pixels, so a sharper image needs more of them for the same soft edge.
    shadow.radius = shadowSize / 230;
    // The next frame creates a new one in the right size.
    shadow.map?.dispose();
    shadow.map = null;
    this.glow.mesh.visible = glow;
    if (bloom) this.bloom ??= new Bloom();
    else {
      this.bloom?.dispose();
      this.bloom = null;
    }
    if (this.inGame) this.warmUp();
  }

  private warmUp(): void {
    this.effects.warmUp();
    this.warmUpProps.visible = true;
  }

  private createWarmUpProps(): THREE.Group {
    const props = new THREE.Group();
    const metal = new THREE.Mesh(this.brickGeometry, surfaceMaterial('metal', 0xffffff));
    metal.receiveShadow = true;
    props.add(metal, this.cracks.create(), this.laser.guns.clone(), this.laser.createSample(), createMine(), ...POWER_UP_KINDS.map(kind => this.symbols.create(kind)));
    props.traverse(prop => { prop.visible = true; prop.frustumCulled = false; });
    props.scale.setScalar(1e-5);
    props.visible = false;
    return props;
  }

  /** Removes a brick from view, freeing only what it does not share with other bricks. */
  private discardBrick(brick: Brick): void {
    this.scene.remove(brick);
    if (brick.userData.isBoss) disposeTree(brick);
    else if (brick.userData.isArmored) brick.material.dispose();
  }

  private removeBricks(): void {
    this.endBossFight();
    this.bricks.forEach(brick => this.discardBrick(brick));
    this.bricks = [];
  }

  private endBossFight(): void {
    this.bossFight?.clearAttacks();
    this.bossFight = null;
  }

  private removePowerUps(): void {
    this.powerUps.forEach(powerUp => this.scene.remove(powerUp.mesh));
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
    this.shadowCatcher.scale.copy(this.panel.scale);
    const lit = this.sun.shadow.camera;
    [lit.left, lit.right] = [-this.playWidth / 2 - 1, this.playWidth / 2 + 1];
    [lit.bottom, lit.top] = [-this.viewHeight / 2 - 1, this.viewHeight / 2 + 1];
    lit.updateProjectionMatrix();
    this.topRail.scale.x = this.playWidth + 0.1;
    this.topRail.position.set(0, (this.viewHeight + WALL_THICKNESS) / 2, BALL_DEPTH);
    if (this.paddle) {
      this.paddle.position.y = -this.viewHeight / 2 + 1.05;
      this.keepPaddleInside();
    }
    const maxBallX = this.playWidth / 2 - BALL_RADIUS;
    for (const { mesh } of this.balls) {
      mesh.position.x = this.ballInFlight || !this.paddle ? this.clamp(mesh.position.x, -maxBallX, maxBallX) : this.paddle.position.x;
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

  /** A press from the last level must not launch the ball of the next. That includes a key that is still held down. */
  private isLeftover(event: KeyboardEvent | PointerEvent): boolean {
    return this.heldTimers !== null && (('repeat' in event && event.repeat) || performance.now() < this.pressesCountFrom);
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    // Leave keyboard navigation of the page's buttons alone.
    if (event.key === 'Tab') return;
    if ((event.key === 'Enter' || event.key === ' ') && event.target instanceof Element && event.target.closest('button')) return;
    if (this.playing && !this.ballInFlight && event.key !== 'Escape' && event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt' && !this.isLeftover(event)) {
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
    if (!this.playing || this.ballInFlight || this.isLeftover(event)) return;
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

  private addBall(velocityX: number, velocityY: number, position?: THREE.Vector3): void {
    const mesh = createBall();
    mesh.castShadow = true;
    if (position) mesh.position.copy(position);
    this.scene.add(mesh);
    this.balls.push({ mesh, velocityX, velocityY });
  }

  private removeBall(ball: Ball): void {
    this.balls.splice(this.balls.indexOf(ball), 1);
    this.scene.remove(ball.mesh);
    disposeTree(ball.mesh);
  }

  private keepOneBall(): void {
    this.balls.slice(1).forEach(ball => this.removeBall(ball));
    this.splitOnLaunch = false;
  }

  /** Splits a ball until three are in play. The new ones keep its speed and fan out to both sides. */
  private splitBall(): void {
    const { mesh, velocityX, velocityY } = this.balls[0];
    const speed = Math.hypot(velocityX, velocityY);
    const angle = Math.atan2(velocityX, Math.abs(velocityY));
    for (const turn of [SPLIT_ANGLE, -SPLIT_ANGLE]) {
      if (this.balls.length >= MAX_BALLS) return;
      // A path that would be too flat goes to the other side of the ball instead.
      const newAngle = Math.abs(angle + turn) > FLATTEST_ANGLE ? angle - 2 * turn : angle + turn;
      this.addBall(Math.sin(newAngle) * speed, Math.cos(newAngle) * speed * (velocityY < 0 ? -1 : 1), mesh.position);
    }
  }

  private placeOnBat(ball: Ball): void {
    ball.mesh.position.set(this.paddle!.position.x, this.paddle!.position.y + 0.45, BALL_DEPTH);
  }

  private prepareServe(): void {
    if (!this.paddle) return;
    const [ball] = this.balls;
    this.placeOnBat(ball);
    ball.velocityX = 0;
    ball.velocityY = 0;
    this.ballInFlight = false;
    this.callbacks.onBallReady(true);
  }

  private launchBall(): void {
    if (!this.paddle || !this.playing || this.ballInFlight) return;
    const [ball] = this.balls;
    const settings = DIFFICULTY_SETTINGS[this.difficulty];
    const speed = Math.min(MAX_BALL_SPEED, settings.speed + (this.level - 1) * settings.speedPerLevel);
    const slowFactor = this.endsAt.slow ? SLOW_FACTOR : 1;
    ball.velocityX = (Math.random() < 0.5 ? -1 : 1) * speed * 0.48 * slowFactor;
    ball.velocityY = Math.sqrt(speed * speed - (speed * 0.48) ** 2) * slowFactor;
    this.ballInFlight = true;
    if (this.splitOnLaunch) this.splitBall();
    this.splitOnLaunch = false;
    this.callbacks.onBallReady(false);
    this.callbacks.onSound('launch');
  }

  private step(delta: number, timestamp: number): void {
    if (!this.paddle || !this.playing) return;
    if (this.heldTimers) {
      if (!this.ballInFlight) {
        this.movePaddle(this.paddle, delta);
        this.placeOnBat(this.balls[0]);
        // The boss shows itself, but no time passes for it.
        this.updateBoss(0, timestamp);
        return;
      }
      for (const kind of TIMED_POWER_UPS) this.endsAt[kind] = this.endsAt[kind] && timestamp + this.heldTimers[kind];
      this.heldTimers = null;
    }
    this.updatePowerUps(delta, timestamp);
    this.movePaddle(this.paddle, delta);

    this.updateBoss(delta, timestamp);
    this.laser.update(delta, this.paddle, this.viewHeight / 2, bullet => this.hitWithBullet(bullet, timestamp));
    if (this.heldTimers) this.laser.clearBullets();
    if (!this.playing) return;

    if (!this.ballInFlight) {
      this.placeOnBat(this.balls[0]);
      return;
    }
    for (const ball of [...this.balls]) {
      this.moveBall(ball, delta, timestamp);
      // The ball may have ended the game, or the level along with all other balls.
      if (!this.playing || !this.ballInFlight) return;
    }
  }

  private movePaddle(paddle: THREE.Object3D, delta: number): void {
    const maxPaddleX = this.maxPaddleX();
    if (this.leftPressed) this.paddleTargetX -= 0.16 * delta;
    if (this.rightPressed) this.paddleTargetX += 0.16 * delta;
    this.paddleTargetX = this.clamp(this.paddleTargetX, -maxPaddleX, maxPaddleX);
    paddle.position.x += (this.paddleTargetX - paddle.position.x) * Math.min(1, 0.38 * delta);
    // A paddle that widens beside a wall would otherwise poke through it for a few frames.
    if (this.hasSideWalls()) this.keepPaddleInside();
  }

  private updateBoss(delta: number, timestamp: number): void {
    if (!this.bossFight || !this.paddle) return;
    const range = (this.playWidth - BOSS_WIDTH) / 2 - BOSS_WALL_GAP;
    this.bossFight.update(delta, range, this.ballInFlight, !this.view.prefersReducedMotion());
    const { position, scale } = this.paddle;
    for (const attack of [...this.bossFight.attacks]) {
      if (!attack.falling) continue;
      const { x, y } = attack.mesh.position;
      if (y <= position.y + 0.4 && y > position.y - 0.3 && Math.abs(x - position.x) < 0.95 * scale.x + 0.2) {
        this.bossFight.remove(attack);
        this.shrinkBat(timestamp);
      } else if (y < -this.viewHeight / 2 - 0.5) {
        this.bossFight.remove(attack);
      }
    }
  }

  private shrinkBat(timestamp: number): void {
    this.endsAt.small = timestamp + POWER_UP_DURATION_MS.small;
    this.sizeBat();
    this.callbacks.onTimedPowerUp?.('small', POWER_UP_DURATION_MS.small);
    this.callbacks.onSound('batHit');
    this.callbacks.onPowerUp('SMALL BAT!');
    if (this.view.allowsShake() && !this.view.prefersReducedMotion()) this.shakeFrames = SHAKE_FRAMES;
  }

  /** A wide bat that gets hit is smaller than a wide one, and wider than a normal one that gets hit. */
  private sizeBat(): void {
    const size = this.endsAt.wide ? WIDE_SCALE : DIFFICULTY_SETTINGS[this.difficulty].paddleScale;
    this.paddle!.scale.x = this.endsAt.small ? size * SMALL_FACTOR : size;
  }

  private moveBall(ball: Ball, delta: number, timestamp: number): void {
    if (!this.paddle) return;
    const { position } = ball.mesh;
    position.x += ball.velocityX * delta;
    position.y += ball.velocityY * delta;
    const radius = BALL_RADIUS;
    const leftEdge = -this.playWidth / 2 + radius;
    const rightEdge = this.playWidth / 2 - radius;
    const topEdge = this.viewHeight / 2 - radius;
    if (position.x < leftEdge) { position.x = leftEdge; ball.velocityX = Math.abs(ball.velocityX); this.callbacks.onSound('wall'); }
    if (position.x > rightEdge) { position.x = rightEdge; ball.velocityX = -Math.abs(ball.velocityX); this.callbacks.onSound('wall'); }
    if (position.y > topEdge) { position.y = topEdge; ball.velocityY = -Math.abs(ball.velocityY); this.callbacks.onSound('wall'); }

    const halfPaddle = 0.95 * this.paddle.scale.x;
    const paddleTop = this.paddle.position.y + 0.22;
    if (ball.velocityY < 0 && position.y - radius <= paddleTop &&
      position.y > this.paddle.position.y - 0.2 &&
      Math.abs(position.x - this.paddle.position.x) < halfPaddle + radius) {
      const hitOffset = this.clamp((position.x - this.paddle.position.x) / halfPaddle, -1, 1);
      // Cap the un-slowed speed so the ball is not too fast once a slow power-up expires.
      const slowFactor = this.endsAt.slow ? SLOW_FACTOR : 1;
      const speed = Math.min(MAX_BALL_SPEED, Math.hypot(ball.velocityX, ball.velocityY) / slowFactor + 0.003) * slowFactor;
      const angle = hitOffset * 0.9;
      ball.velocityX = Math.sin(angle) * speed;
      ball.velocityY = Math.cos(angle) * speed;
      position.y = paddleTop + radius;
      this.callbacks.onSound('paddle');
    }

    this.hitWithBall(ball, radius, timestamp);
    if (!this.playing) return;
    if (position.y < -this.viewHeight / 2 - 0.25) this.loseBall(ball);
  }

  private loseBall(ball: Ball): void {
    if (this.balls.length > 1) {
      this.removeBall(ball);
      return;
    }
    this.lives -= 1;
    this.callbacks.onLivesChange(this.lives);
    this.callbacks.onSound('lifeLost');
    this.bossFight?.clearAttacks();
    if (this.lives <= 0) {
      this.finish('lost');
    } else {
      this.prepareServe();
    }
  }

  private touches(brick: Brick, { x, y, halfWidth, halfHeight }: BulletHit): boolean {
    return Math.abs(x - brick.position.x) < Number(brick.userData.width) / 2 + halfWidth &&
      Math.abs(y - brick.position.y) < Number(brick.userData.height) / 2 + halfHeight;
  }

  private hitWithBall(ball: Ball, radius: number, timestamp: number): void {
    const { position } = ball.mesh;
    const { bricks } = this;
    for (let index = bricks.length - 1; index >= 0; index -= 1) {
      const brick = bricks[index];
      if (!this.touches(brick, { x: position.x, y: position.y, halfWidth: radius, halfHeight: radius })) continue;
      if (!this.endsAt.fire || brick.userData.isBoss) {
        this.bounceOffBrick(ball, brick, radius);
        this.damageBrick(brick, position.x, timestamp);
        return;
      }
      // A fireball burns through everything in its way, and earns all the points a brick is worth.
      while (bricks.includes(brick)) this.damageBrick(brick, position.x, timestamp);
      // That was the last brick, so the next level has begun.
      if (this.bricks !== bricks) return;
    }
  }

  /** Hits the lowest brick that a bullet touches. */
  private hitWithBullet(bullet: BulletHit, timestamp: number): boolean {
    const touched = this.bricks.filter(brick => this.touches(brick, bullet));
    if (touched.length === 0) return false;
    this.damageBrick(touched.reduce((lowest, brick) => (brick.position.y < lowest.position.y ? brick : lowest)), bullet.x, timestamp);
    return true;
  }

  /** Takes 1 health from a brick, and breaks it when that was the last. */
  private damageBrick(brick: Brick, x: number, timestamp: number): void {
    if (brick.userData.isBoss) {
      // A ball rattling between the boss and the ceiling should not drain its health. Nor should several balls or bullets at once.
      if (timestamp < Number(brick.userData.nextHitAt ?? 0)) return;
      if (this.bossFight?.shielded) {
        brick.userData.nextHitAt = timestamp + BOSS_HIT_COOLDOWN_MS;
        this.callbacks.onSound('shield');
        return;
      }
      brick.userData.nextHitAt = timestamp + BOSS_HIT_COOLDOWN_MS;
      if (this.view.allowsShake() && !this.view.prefersReducedMotion()) this.shakeFrames = SHAKE_FRAMES;
    }
    const health = Number(brick.userData.health ?? 1);
    if (health > 1) {
      const nextHealth = health - 1;
      brick.userData.health = nextHealth;
      const maxHealth = Number(brick.userData.maxHealth ?? health);
      if (!brick.userData.isBoss) this.cracks.addTo(brick);
      this.score += POINTS.damage;
      this.showPoints(POINTS.damage, x, brick.position.y);
      this.callbacks.onScoreChange(this.score);
      if (brick.userData.isBoss) this.callbacks.onBossHealthChange(nextHealth, maxHealth);
      this.callbacks.onSound(brick.userData.isBoss ? 'boss' : 'metal');
      if (brick.userData.isBoss && this.bossFight?.onHurt(nextHealth, maxHealth)) {
        this.callbacks.onSound('bossRage');
        this.callbacks.onPowerUp(nextHealth > maxHealth / 3 ? 'THE BOSS IS ANGRY!' : 'THE BOSS IS FURIOUS!');
      }
      return;
    }
    this.showBreak(brick);
    this.showPoints(POINTS.brick, brick.position.x, brick.position.y);
    this.discardBrick(brick);
    this.bricks.splice(this.bricks.indexOf(brick), 1);
    this.callbacks.onBricksChange?.(this.bricks.length, this.levelBricks);
    this.score += POINTS.brick;
    this.callbacks.onScoreChange(this.score);
    this.callbacks.onSound(brick.userData.isBoss ? 'bossBreak' : brick.userData.surface as BreakableSurface);
    if (brick.userData.isBoss) {
      this.callbacks.onBossHealthChange(0, 0);
      this.endBossFight();
      if (!this.view.prefersReducedMotion()) {
        this.slowMotion.start();
        this.callbacks.onSlowMotion?.(SLOW_MOTION_MS);
      }
    }
    if (Math.random() < DROP_CHANCE) this.dropPowerUp(brick.position.x, brick.position.y, this.choosePowerUp());
    if (this.bricks.length === 0) this.nextLevel(timestamp);
  }

  private showBreak({ position, material, userData }: Brick): void {
    const { width, height, surface } = userData as { width: number; height: number; surface: BreakableSurface };
    this.effects.breakBrick({ x: position.x, y: position.y, width, height, surface, color: material.color });
  }

  /** Reflects the ball off the face it entered through and moves it clear of the brick. */
  private bounceOffBrick(ball: Ball, brick: Brick, radius: number): void {
    const { position } = ball.mesh;
    const offsetX = position.x - brick.position.x;
    const offsetY = position.y - brick.position.y;
    const reachX = Number(brick.userData.width) / 2 + radius;
    const reachY = Number(brick.userData.height) / 2 + radius;
    // The axis that started overlapping most recently is the one that was hit. The boss moves too, so what counts is how fast they close in.
    const closing = brick.userData.isBoss ? ball.velocityX - (this.bossFight?.velocityX ?? 0) : ball.velocityX;
    const enteredXAgo = offsetX * closing < 0 ? (reachX - Math.abs(offsetX)) / Math.abs(closing) : Infinity;
    const enteredYAgo = offsetY * ball.velocityY < 0 ? (reachY - Math.abs(offsetY)) / Math.abs(ball.velocityY) : Infinity;
    if (enteredXAgo < enteredYAgo) {
      const side = Math.sign(offsetX);
      ball.velocityX = side * Math.abs(ball.velocityX);
      // Beside the bricks, a phone screen has less room than the ball needs.
      const maxBallX = this.playWidth / 2 - radius;
      position.x = this.clamp(brick.position.x + side * reachX, -maxBallX, maxBallX);
    } else {
      const side = offsetY < 0 ? -1 : 1;
      ball.velocityY = side * Math.abs(ball.velocityY);
      position.y = brick.position.y + side * reachY;
    }
  }

  private choosePowerUp(): PowerUpKind {
    return pickPowerUp(this.difficulty, Math.random());
  }

  private dropPowerUp(x: number, y: number, kind: PowerUpKind): void {
    const mesh = this.symbols.create(kind);
    mesh.position.set(x, y, SYMBOL_DEPTH);
    this.scene.add(mesh);
    this.powerUps.push({ mesh, kind, age: 0 });
  }

  private endPowerUp(kind: TimedPowerUp): void {
    this.endsAt[kind] = 0;
    if (kind === 'wide' || kind === 'small') this.sizeBat();
    if (kind === 'slow') {
      for (const ball of this.balls) {
        ball.velocityX /= SLOW_FACTOR;
        ball.velocityY /= SLOW_FACTOR;
      }
    }
    if (kind === 'laser') this.laser.switchOff();
    this.callbacks.onTimedPowerUp?.(kind, 0);
  }

  private updatePowerUps(delta: number, timestamp: number): void {
    if (!this.paddle) return;
    for (const kind of TIMED_POWER_UPS) {
      if (this.endsAt[kind] && timestamp >= this.endsAt[kind]) this.endPowerUp(kind);
    }

    const turns = !this.view.prefersReducedMotion();
    for (let index = this.powerUps.length - 1; index >= 0; index -= 1) {
      const powerUp = this.powerUps[index];
      const { position, rotation } = powerUp.mesh;
      powerUp.age += delta;
      position.y -= 0.055 * delta;
      rotation.y = turns ? Math.sin(powerUp.age * 0.055) * MAX_TURN : 0;
      const caught = position.y <= this.paddle.position.y + 0.32 &&
        Math.abs(position.x - this.paddle.position.x) < 0.95 * this.paddle.scale.x + 0.27;
      if (caught) {
        this.activatePowerUp(powerUp.kind, timestamp);
        this.removePowerUp(index);
      } else if (position.y < -this.viewHeight / 2 - 0.3) {
        this.removePowerUp(index);
      }
    }
  }

  private activatePowerUp(kind: PowerUpKind, timestamp: number): void {
    if (!this.paddle) return;
    this.callbacks.onPowerUpCollected();
    this.callbacks.onSound('powerup');
    if (kind === 'life') {
      this.addLife();
      return;
    }
    this.callbacks.onPowerUp(POWER_UPS[kind].name);
    if (kind === 'multi') {
      if (this.ballInFlight) this.splitBall();
      else this.splitOnLaunch = true;
      return;
    }
    if (kind === 'slow' && !this.endsAt.slow) {
      for (const ball of this.balls) {
        ball.velocityX *= SLOW_FACTOR;
        ball.velocityY *= SLOW_FACTOR;
      }
    }
    if (kind === 'laser') this.laser.switchOn();
    // Catching one that is already active starts its time again.
    this.endsAt[kind] = timestamp + POWER_UP_DURATION_MS[kind];
    if (kind === 'wide') this.sizeBat();
    this.callbacks.onTimedPowerUp?.(kind, POWER_UP_DURATION_MS[kind]);
  }

  private addLife(): void {
    if (this.lives < MAX_LIVES) {
      this.lives += 1;
      this.callbacks.onLivesChange(this.lives);
      this.callbacks.onPowerUp(POWER_UPS.life.name);
      return;
    }
    this.score += POINTS.lifeBonus;
    this.callbacks.onScoreChange(this.score);
    this.callbacks.onPowerUp(`+${POINTS.lifeBonus} POINTS!`);
  }

  private removePowerUp(index: number): void {
    const [powerUp] = this.powerUps.splice(index, 1);
    if (powerUp) this.scene.remove(powerUp.mesh);
  }

  private nextLevel(timestamp: number): void {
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
    this.laser.clearBullets();
    this.removePowerUps();
    this.keepOneBall();
    this.effects.followBalls([], false);
    this.heldTimers = { ...this.endsAt };
    for (const kind of TIMED_POWER_UPS) this.heldTimers[kind] -= timestamp;
    // The page usually pauses the game here, to celebrate.
    this.pressesCountFrom = this.playing ? performance.now() + LEFTOVER_PRESS_MS : Infinity;
    this.prepareServe();
  }

  private finish(result: SessionResult): void {
    if (!this.playing) return;
    this.playing = false;
    this.callbacks.onGameOver(result);
  }

  private animate = (timestamp: number): void => {
    if (!this.running) return;
    this.animationFrame = requestAnimationFrame(this.animate);
    const elapsedMs = this.lastFrameTime ? timestamp - this.lastFrameTime : 0;
    const delta = this.lastFrameTime ? Math.min(2, elapsedMs / 16.67) : 1;
    this.lastFrameTime = timestamp;
    this.updateGraphics();
    if (!this.inGame) {
      this.menuStage.update(delta);
      this.renderer.render(this.menuStage.scene, this.menuStage.camera);
      this.bloom?.apply(this.renderer);
      return;
    }
    const paused = this.pausedAt > 0;
    const effectsDelta = paused ? delta : delta * this.slowMotion.rate;
    const takesStep = !paused && this.slowMotion.advance(delta);
    if (this.playing) {
      if (takesStep) this.stepAndRemember(delta, timestamp - this.stretchedMs);
      else this.stretchedMs += elapsedMs;
    }
    this.updateShake(delta);
    this.drawGame(effectsDelta);
    this.warmUpProps.visible = false;
  };

  /** During slow motion, keeps where everything was before the step, so the frames in between can be drawn. */
  private stepAndRemember(delta: number, timestamp: number): void {
    const wasSlow = this.slowMotion.active;
    if (wasSlow) this.rememberPlaces();
    this.step(delta, timestamp);
    if (!wasSlow && this.slowMotion.active) this.rememberPlaces();
  }

  private movingThings(): THREE.Object3D[] {
    return [...this.balls.map(({ mesh }) => mesh), ...(this.paddle ? [this.paddle] : []), ...this.powerUps.map(({ mesh }) => mesh), ...this.laser.bullets];
  }

  private rememberPlaces(): void {
    for (const thing of this.movingThings()) thing.userData.previous = thing.position.clone();
  }

  private drawGame(delta: number): void {
    // Slow motion only changes where things are drawn. The game keeps its own positions.
    const shifted = this.slowMotion.active ? this.movingThings().filter(thing => thing.userData.previous) : [];
    const places = shifted.map(thing => thing.position.clone());
    shifted.forEach((thing, index) => {
      thing.position.lerpVectors(thing.userData.previous as THREE.Vector3, places[index], this.slowMotion.between);
    });

    const burning = this.endsAt.fire > 0;
    this.balls.forEach(({ mesh }) => setBurning(mesh, burning));
    if (this.playing) this.effects.followBalls(this.ballInFlight ? this.balls.map(({ mesh }) => mesh) : [], burning);
    if (this.paddle) this.laser.follow(this.paddle);
    // Effects also finish while the game is paused, so nothing hangs in mid-air.
    this.effects.update(delta);
    this.updateGlow();
    this.renderer.render(this.scene, this.camera);
    this.bloom?.apply(this.renderer);

    shifted.forEach((thing, index) => { thing.position.copy(places[index]); });
  }

  private updateGlow(): void {
    this.ballGlow.begin();
    const burning = this.endsAt.fire > 0;
    const size = burning ? 1.5 : 1.15;
    for (const { mesh } of this.balls) {
      if (mesh.visible) this.ballGlow.add({ x: mesh.position.x, y: mesh.position.y, width: size, height: size, color: burning ? this.fireGlowColor : this.ballGlowColor });
    }
    this.ballGlow.end();
    if (!this.glow.mesh.visible) return;
    this.glow.begin();
    for (const { position, material, userData } of this.bricks) {
      this.glow.add({ x: position.x, y: position.y, width: Number(userData.width) + 1.5, height: Number(userData.height) + 1.3, color: material.color });
    }
    for (const { mesh, kind } of this.powerUps) {
      this.glow.add({ x: mesh.position.x, y: mesh.position.y, width: 2.2, height: 2.2, color: this.symbolColors[kind] });
    }
    this.glow.end();
  }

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

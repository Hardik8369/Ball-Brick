import * as THREE from 'three';
import type { SessionResult } from '../types';

const COLUMNS = 7;
const ROWS = 5;
const BRICK_COLORS = [0xff7c59, 0xffa350, 0xffd36d, 0x80d6c2, 0x83a9ff];
const STARTING_LIVES = 3;

type Brick = THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;

export interface ArcadeCallbacks {
  onScoreChange: (score: number) => void;
  onLivesChange: (lives: number) => void;
  onGameOver: (result: SessionResult) => void;
}

export class ArcadeScene {
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly callbacks: ArcadeCallbacks;
  private ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial> | null = null;
  private paddle: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial> | null = null;
  private bricks: Brick[] = [];
  private running = true;
  private playing = false;
  private score = 0;
  private lives = STARTING_LIVES;
  private velocityX = 0;
  private velocityY = 0;
  private paddleTargetX = 0;
  private leftPressed = false;
  private rightPressed = false;
  private viewWidth = 1;
  private viewHeight = 1;
  private lastFrameTime = 0;
  private animationFrame = 0;

  constructor(private readonly host: HTMLElement, callbacks: ArcadeCallbacks) {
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

    this.scene.add(new THREE.AmbientLight(0xffffff, 1.5));
    const keyLight = new THREE.PointLight(0xffa36d, 110, 40);
    keyLight.position.set(-3, 6, 8);
    this.scene.add(keyLight);
    const fillLight = new THREE.PointLight(0x7795ff, 65, 35);
    fillLight.position.set(5, -3, 7);
    this.scene.add(fillLight);

    this.resize();
    window.addEventListener('resize', this.resize);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.animationFrame = requestAnimationFrame(this.animate);
  }

  start(): void {
    this.ensurePaddleAndBall();
    this.removeBricks();
    this.createBricks();
    this.playing = true;
    this.score = 0;
    this.lives = STARTING_LIVES;
    this.paddleTargetX = 0;
    this.paddle!.position.x = 0;
    this.callbacks.onScoreChange(this.score);
    this.callbacks.onLivesChange(this.lives);
    this.serveBall();
  }

  hide(): void {
    this.playing = false;
    if (this.ball) this.ball.visible = false;
    if (this.paddle) this.paddle.visible = false;
    this.bricks.forEach(brick => { brick.visible = false; });
  }

  dispose(): void {
    this.running = false;
    this.playing = false;
    cancelAnimationFrame(this.animationFrame);
    window.removeEventListener('resize', this.resize);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.removeBricks();
    this.ball?.geometry.dispose();
    this.ball?.material.dispose();
    this.paddle?.geometry.dispose();
    this.paddle?.material.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private ensurePaddleAndBall(): void {
    if (!this.ball) {
      const geometry = new THREE.SphereGeometry(0.19, 24, 24);
      const material = new THREE.MeshStandardMaterial({
        color: 0xfff0d8,
        emissive: 0xff7138,
        emissiveIntensity: 1.4,
        roughness: 0.28,
      });
      this.ball = new THREE.Mesh(geometry, material);
      this.scene.add(this.ball);
    }
    if (!this.paddle) {
      const geometry = new THREE.BoxGeometry(1.9, 0.22, 0.36);
      const material = new THREE.MeshStandardMaterial({
        color: 0xff9b5b,
        emissive: 0x7a2e14,
        emissiveIntensity: 0.45,
        roughness: 0.35,
      });
      this.paddle = new THREE.Mesh(geometry, material);
      this.scene.add(this.paddle);
    }
    this.ball.visible = true;
    this.paddle.visible = true;
    this.resize();
  }

  private createBricks(): void {
    const width = 0.72;
    const height = 0.34;
    const gapX = 0.11;
    const gapY = 0.17;
    const wallWidth = COLUMNS * width + (COLUMNS - 1) * gapX;
    const startX = -wallWidth / 2 + width / 2;
    const startY = Math.min(this.viewHeight / 2 - 1.3, 4.9);

    for (let row = 0; row < ROWS; row += 1) {
      for (let column = 0; column < COLUMNS; column += 1) {
        const color = BRICK_COLORS[row % BRICK_COLORS.length];
        const material = new THREE.MeshStandardMaterial({
          color,
          emissive: color,
          emissiveIntensity: 0.14,
          roughness: 0.42,
        });
        const brick = new THREE.Mesh(new THREE.BoxGeometry(width, height, 0.3), material);
        brick.position.set(startX + column * (width + gapX), startY - row * (height + gapY), 0);
        brick.userData.width = width;
        brick.userData.height = height;
        this.scene.add(brick);
        this.bricks.push(brick);
      }
    }
  }

  private removeBricks(): void {
    for (const brick of this.bricks) {
      this.scene.remove(brick);
      brick.geometry.dispose();
      brick.material.dispose();
    }
    this.bricks = [];
  }

  private resize = (): void => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.viewHeight = 2 * this.camera.position.z * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.viewWidth = this.viewHeight * this.camera.aspect;
    if (this.paddle) {
      this.paddle.position.y = -this.viewHeight / 2 + 1.05;
      this.paddle.position.x = this.clamp(this.paddle.position.x, -this.viewWidth / 2 + 1.1, this.viewWidth / 2 - 1.1);
    }
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.playing) return;
    const normalized = (event.clientX / window.innerWidth) * 2 - 1;
    this.paddleTargetX = normalized * (this.viewWidth / 2);
  };

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') {
      this.leftPressed = true;
      if (this.playing) event.preventDefault();
    }
    if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') {
      this.rightPressed = true;
      if (this.playing) event.preventDefault();
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    if (event.key === 'ArrowLeft' || event.key.toLowerCase() === 'a') this.leftPressed = false;
    if (event.key === 'ArrowRight' || event.key.toLowerCase() === 'd') this.rightPressed = false;
  };

  private onBlur = (): void => {
    this.leftPressed = false;
    this.rightPressed = false;
  };

  private serveBall(): void {
    if (!this.ball || !this.paddle) return;
    this.ball.position.set(this.paddle.position.x, this.paddle.position.y + 0.45, 0.5);
    this.velocityX = (Math.random() < 0.5 ? -1 : 1) * 0.065;
    this.velocityY = 0.115;
  }

  private step(delta: number): void {
    if (!this.ball || !this.paddle || !this.playing) return;
    const maxPaddleX = this.viewWidth / 2 - 1.05;
    if (this.leftPressed) this.paddleTargetX -= 0.16 * delta;
    if (this.rightPressed) this.paddleTargetX += 0.16 * delta;
    this.paddleTargetX = this.clamp(this.paddleTargetX, -maxPaddleX, maxPaddleX);
    this.paddle.position.x += (this.paddleTargetX - this.paddle.position.x) * Math.min(1, 0.38 * delta);

    this.ball.position.x += this.velocityX * delta;
    this.ball.position.y += this.velocityY * delta;
    const radius = 0.19;
    const leftEdge = -this.viewWidth / 2 + radius;
    const rightEdge = this.viewWidth / 2 - radius;
    const topEdge = this.viewHeight / 2 - radius;
    if (this.ball.position.x < leftEdge) { this.ball.position.x = leftEdge; this.velocityX = Math.abs(this.velocityX); }
    if (this.ball.position.x > rightEdge) { this.ball.position.x = rightEdge; this.velocityX = -Math.abs(this.velocityX); }
    if (this.ball.position.y > topEdge) { this.ball.position.y = topEdge; this.velocityY = -Math.abs(this.velocityY); }

    const paddleTop = this.paddle.position.y + 0.22;
    if (this.velocityY < 0 && this.ball.position.y - radius <= paddleTop &&
      this.ball.position.y > this.paddle.position.y - 0.2 &&
      Math.abs(this.ball.position.x - this.paddle.position.x) < 1.08) {
      const hitOffset = this.clamp((this.ball.position.x - this.paddle.position.x) / 0.95, -1, 1);
      const speed = Math.min(0.18, Math.hypot(this.velocityX, this.velocityY) + 0.003);
      const angle = hitOffset * 0.9;
      this.velocityX = Math.sin(angle) * speed;
      this.velocityY = Math.cos(angle) * speed;
      this.ball.position.y = paddleTop + radius;
    }

    this.hitBrick(radius);
    if (this.ball.position.y < -this.viewHeight / 2 - 0.25) {
      this.lives -= 1;
      this.callbacks.onLivesChange(this.lives);
      if (this.lives <= 0) {
        this.finish('lost');
      } else {
        this.serveBall();
      }
    }
  }

  private hitBrick(radius: number): void {
    if (!this.ball) return;
    for (let index = this.bricks.length - 1; index >= 0; index -= 1) {
      const brick = this.bricks[index];
      const width = Number(brick.userData.width);
      const height = Number(brick.userData.height);
      const overlapsX = Math.abs(this.ball.position.x - brick.position.x) < width / 2 + radius;
      const overlapsY = Math.abs(this.ball.position.y - brick.position.y) < height / 2 + radius;
      if (!overlapsX || !overlapsY) continue;
      this.scene.remove(brick);
      brick.geometry.dispose();
      brick.material.dispose();
      this.bricks.splice(index, 1);
      this.velocityY = -this.velocityY;
      this.score += 100;
      this.callbacks.onScoreChange(this.score);
      if (this.bricks.length === 0) this.finish('won');
      return;
    }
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
    if (this.playing) this.step(delta);
    this.renderer.render(this.scene, this.camera);
  };

  private clamp(value: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, value));
  }
}

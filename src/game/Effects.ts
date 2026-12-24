import * as THREE from 'three';
import { BrickBreaks, type BrokenThing } from './BrickBreaks';
import { Glow } from './Glow';

const TRAIL_LENGTH = 12;
const MAX_TRAILS = 3;
/** From the ball to the tip of the flame. */
const FLAME_COLORS = [0xff9a2a, 0xff7a18, 0xff5a10, 0xf23c0c].map(color => new THREE.Color(color));
const MAX_POPUPS = 8;
const POPUP_LIFE = 48;

interface Popup {
  element: HTMLElement;
  x: number;
  y: number;
  age: number;
}

/** Broken bricks, the ball trail and score pop-ups. Everything is created once and reused. */
export class Effects {
  private readonly breaks: BrickBreaks;
  private readonly trailMesh: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  /** Where each ball has been lately, newest first. */
  private readonly trails = new Map<THREE.Object3D, { x: number; y: number }[]>();
  private readonly flames = new Glow(0.72, 0.5);
  private flicker = 0;
  private readonly popups: Popup[] = [];
  private readonly popupLayer = document.createElement('div');
  private readonly placement = new THREE.Object3D();
  private nextPopup = 0;

  constructor(private readonly scene: THREE.Scene, host: HTMLElement, private readonly reducedMotion: () => boolean) {
    this.breaks = new BrickBreaks(scene);
    this.trailMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.17, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd75a, transparent: true, opacity: 0.2, depthWrite: false }),
      TRAIL_LENGTH * MAX_TRAILS,
    );
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    this.flames.mesh.renderOrder = 9;
    this.flames.mesh.visible = false;
    scene.add(this.trailMesh, this.flames.mesh);
    this.popupLayer.className = 'score-popups';
    for (let index = 0; index < MAX_POPUPS; index += 1) {
      const element = document.createElement('span');
      element.hidden = true;
      this.popupLayer.append(element);
      this.popups.push({ element, x: 0, y: 0, age: POPUP_LIFE });
    }
    host.append(this.popupLayer);
  }

  breakBrick(brick: BrokenThing): void {
    if (!this.reducedMotion()) this.breaks.start(brick);
  }

  /** Prepares the graphics card, so the first broken brick does not hold up the game. */
  warmUp(): void {
    this.breaks.warmUp();
    this.flames.mesh.visible = true;
  }

  /** Shows a short text at a position in page pixels. */
  popup(text: string, x: number, y: number): void {
    const popup = this.popups[this.nextPopup];
    this.nextPopup = (this.nextPopup + 1) % MAX_POPUPS;
    Object.assign(popup, { x, y, age: 0 });
    popup.element.textContent = text;
    popup.element.hidden = false;
    this.placePopup(popup);
  }

  /** Leaves a fading trail behind every flying ball, or a flame while they burn. */
  followBalls(balls: readonly THREE.Object3D[], burning: boolean): void {
    const shown = this.reducedMotion() ? [] : balls;
    for (const ball of this.trails.keys()) if (!shown.includes(ball)) this.trails.delete(ball);
    for (const ball of shown) {
      const trail = this.trails.get(ball) ?? [];
      const point = trail.length < TRAIL_LENGTH ? { x: 0, y: 0 } : trail.pop()!;
      point.x = ball.position.x;
      point.y = ball.position.y;
      trail.unshift(point);
      this.trails.set(ball, trail);
    }
    this.trailMesh.visible = shown.length > 0 && !burning;
    this.flames.mesh.visible = shown.length > 0 && burning;
    if (this.trailMesh.visible) this.drawTrails();
    if (this.flames.mesh.visible) this.drawFlames();
  }

  private drawTrails(): void {
    let count = 0;
    this.placement.rotation.set(0, 0, 0);
    for (const trail of this.trails.values()) {
      trail.forEach((position, index) => {
        this.placement.position.set(position.x, position.y, 0.3 - index * 0.002);
        this.placement.scale.setScalar(1 - index / TRAIL_LENGTH);
        this.placement.updateMatrix();
        this.trailMesh.setMatrixAt(count, this.placement.matrix);
        count += 1;
      });
    }
    this.trailMesh.count = count;
    this.trailMesh.instanceMatrix.needsUpdate = true;
  }

  private drawFlames(): void {
    this.flicker += 1;
    this.flames.begin();
    for (const trail of this.trails.values()) {
      trail.forEach(({ x, y }, index) => {
        const progress = index / TRAIL_LENGTH;
        const size = (0.95 - 0.7 * progress) * (1 + 0.16 * Math.sin(this.flicker * 0.9 + index * 2.3));
        this.flames.add({
          x: x + 0.07 * progress * Math.sin(this.flicker * 0.7 + index * 1.7), y, width: size, height: size,
          color: FLAME_COLORS[Math.floor(progress * FLAME_COLORS.length)],
        });
      });
    }
    this.flames.end();
  }

  update(delta: number): void {
    for (const popup of this.popups) {
      if (popup.age >= POPUP_LIFE) continue;
      popup.age += delta;
      if (popup.age >= POPUP_LIFE) popup.element.hidden = true;
      else this.placePopup(popup);
    }
    this.breaks.update(delta);
  }

  clear(): void {
    this.breaks.clear();
    this.followBalls([], false);
    this.popups.forEach(popup => {
      popup.age = POPUP_LIFE;
      popup.element.hidden = true;
    });
  }

  dispose(): void {
    this.breaks.dispose();
    this.scene.remove(this.trailMesh, this.flames.mesh);
    this.flames.dispose();
    this.trailMesh.geometry.dispose();
    this.trailMesh.material.dispose();
    this.trailMesh.dispose();
    this.popupLayer.remove();
  }

  private placePopup(popup: Popup): void {
    const progress = popup.age / POPUP_LIFE;
    const rise = this.reducedMotion() ? 0 : 34 * progress;
    popup.element.style.transform = `translate(${popup.x}px, ${popup.y - rise}px) translate(-50%, -50%)`;
    popup.element.style.opacity = String(Math.min(1, (1 - progress) * 2.5));
  }
}

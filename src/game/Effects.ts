import * as THREE from 'three';
import { BrickBreaks, type BrokenThing } from './BrickBreaks';

const TRAIL_LENGTH = 12;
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
  private readonly trail: { x: number; y: number }[] = [];
  private readonly popups: Popup[] = [];
  private readonly popupLayer = document.createElement('div');
  private readonly placement = new THREE.Object3D();
  private nextPopup = 0;

  constructor(private readonly scene: THREE.Scene, host: HTMLElement, private readonly reducedMotion: () => boolean) {
    this.breaks = new BrickBreaks(scene);
    this.trailMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.17, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd75a, transparent: true, opacity: 0.2, depthWrite: false }),
      TRAIL_LENGTH,
    );
    this.trailMesh.frustumCulled = false;
    this.trailMesh.visible = false;
    scene.add(this.trailMesh);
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

  /** Leaves a fading trail behind a flying ball. Pass null when the ball is not in flight. */
  followBall(ball: { x: number; y: number } | null): void {
    if (!ball || this.reducedMotion()) {
      this.trail.length = 0;
      this.trailMesh.visible = false;
      return;
    }
    const point = this.trail.length < TRAIL_LENGTH ? { x: 0, y: 0 } : this.trail.pop()!;
    point.x = ball.x;
    point.y = ball.y;
    this.trail.unshift(point);
    this.trailMesh.visible = true;
    this.trailMesh.count = this.trail.length;
    this.placement.rotation.set(0, 0, 0);
    this.trail.forEach((position, index) => {
      this.placement.position.set(position.x, position.y, 0.3 - index * 0.002);
      this.placement.scale.setScalar(1 - index / TRAIL_LENGTH);
      this.placement.updateMatrix();
      this.trailMesh.setMatrixAt(index, this.placement.matrix);
    });
    this.trailMesh.instanceMatrix.needsUpdate = true;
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
    this.followBall(null);
    this.popups.forEach(popup => {
      popup.age = POPUP_LIFE;
      popup.element.hidden = true;
    });
  }

  dispose(): void {
    this.breaks.dispose();
    this.scene.remove(this.trailMesh);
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

import * as THREE from 'three';
import { bulletGeometry } from './PowerSymbols';
import { surfaceMaterial } from './surfaces';
import { disposeTree } from './toys';

/** Frames of a 60 Hz screen between two shots. Both guns fire together. */
const SHOT_INTERVAL = 54;
const BULLET_SPEED = 0.2;
const BULLET_LENGTH = 0.26;
const BULLET_RADIUS = 0.05;
/** Where the guns stand on the bat, as a share of its half width. */
const GUN_PLACE = 0.79;

interface Bat {
  position: { x: number; y: number };
  scale: { x: number };
}

export interface BulletHit {
  x: number;
  y: number;
  halfWidth: number;
  halfHeight: number;
}

/** The two guns of the laser bat and the bullets they fire. */
export class Laser {
  readonly bullets: THREE.Mesh[] = [];
  readonly guns = new THREE.Group();
  private readonly bulletShape = bulletGeometry(BULLET_RADIUS, BULLET_LENGTH);
  private readonly bulletMaterial = new THREE.MeshBasicMaterial({ color: 0xffe45c });
  private untilShot = 0;

  constructor(private readonly scene: THREE.Scene, private readonly depth: number, private readonly onShot: () => void) {
    const barrel = new THREE.CylinderGeometry(0.06, 0.085, 0.24, 16);
    const muzzle = new THREE.CylinderGeometry(0.07, 0.07, 0.05, 16);
    const steel = surfaceMaterial('metal', 0x8fa6c4, false);
    const tip = new THREE.MeshBasicMaterial({ color: 0xffd21f });
    for (let side = 0; side < 2; side += 1) {
      const gun = new THREE.Group();
      const end = new THREE.Mesh(muzzle, tip);
      end.position.y = 0.12;
      gun.add(new THREE.Mesh(barrel, steel), end);
      gun.children.forEach(child => { child.castShadow = true; });
      this.guns.add(gun);
    }
    this.guns.visible = false;
    scene.add(this.guns);
  }

  /** One bullet to prepare the graphics card with. */
  createSample(): THREE.Object3D {
    return new THREE.Mesh(this.bulletShape, this.bulletMaterial);
  }

  switchOn(): void {
    if (this.guns.visible) return;
    this.guns.visible = true;
    this.untilShot = SHOT_INTERVAL / 3;
  }

  switchOff(): void {
    this.guns.visible = false;
  }

  /** Moves the bullets and fires new ones. `hit` tells whether a bullet struck something and is used up. */
  update(delta: number, bat: Bat, ceiling: number, hit: (bullet: BulletHit) => boolean): void {
    for (const bullet of [...this.bullets]) {
      // An earlier bullet may have ended the level, which removes them all.
      if (!this.bullets.includes(bullet)) continue;
      bullet.position.y += BULLET_SPEED * delta;
      const { x, y } = bullet.position;
      if (hit({ x, y, halfWidth: BULLET_RADIUS, halfHeight: BULLET_LENGTH / 2 }) || y > ceiling) this.remove(bullet);
    }
    if (!this.guns.visible) return;
    this.follow(bat);
    this.untilShot -= delta;
    if (this.untilShot > 0) return;
    this.untilShot += SHOT_INTERVAL;
    for (const gun of this.guns.children) {
      const bullet = new THREE.Mesh(this.bulletShape, this.bulletMaterial);
      bullet.position.set(gun.position.x, gun.position.y + 0.2, this.depth);
      this.scene.add(bullet);
      this.bullets.push(bullet);
    }
    this.onShot();
  }

  /** Keeps the guns on the ends of the bat, also while it is wide. */
  follow({ position, scale }: Bat): void {
    this.guns.children.forEach((gun, index) => {
      gun.position.set(position.x + (index === 0 ? -1 : 1) * 0.95 * scale.x * GUN_PLACE, position.y + 0.27, this.depth);
    });
  }

  clearBullets(): void {
    this.bullets.forEach(bullet => this.scene.remove(bullet));
    this.bullets.length = 0;
  }

  dispose(): void {
    this.clearBullets();
    this.scene.remove(this.guns);
    disposeTree(this.guns);
    this.bulletShape.dispose();
    this.bulletMaterial.dispose();
  }

  private remove(bullet: THREE.Mesh): void {
    const index = this.bullets.indexOf(bullet);
    if (index < 0) return;
    this.bullets.splice(index, 1);
    this.scene.remove(bullet);
  }
}

import * as THREE from 'three';
import type { Difficulty } from './rules';
import { surfaceMaterial, type Surface } from './surfaces';
import { disposeTree, toyBox } from './toys';

export type PowerUpKind = 'life' | 'multi' | 'fire' | 'laser' | 'wide' | 'slow';

export const POWER_UPS: Record<PowerUpKind, { color: number; name: string }> = {
  life: { color: 0xff3355, name: 'EXTRA LIFE!' },
  multi: { color: 0xc06bff, name: 'MULTI-BALL!' },
  fire: { color: 0xff7a1a, name: 'FIREBALL!' },
  laser: { color: 0xffd21f, name: 'LASER BAT!' },
  wide: { color: 0x2fe0ac, name: 'WIDE PADDLE!' },
  slow: { color: 0x4aa8ff, name: 'SLOW BALL!' },
};
export const POWER_UP_KINDS = Object.keys(POWER_UPS) as PowerUpKind[];

/** One in six drops is an extra life. The strong powers share only a small part of the rest, because they shorten a game a lot. */
function dropShares(strong: number): Record<PowerUpKind, number> {
  const life = 1 / 6;
  const each = (1 - life) * strong / 3;
  const mild = (1 - life) * (1 - strong) / 2;
  return { life, multi: each, fire: each, laser: each, wide: mild, slow: mild };
}
export const DROP_SHARES: Record<Difficulty, Record<PowerUpKind, number>> = { casual: dropShares(0.25), standard: dropShares(0.2), expert: dropShares(0.1) };

/** Turns a random number from 0 to 1 into a power-up. */
export function pickPowerUp(difficulty: Difficulty, roll: number): PowerUpKind {
  let left = roll;
  for (const kind of POWER_UP_KINDS) {
    left -= DROP_SHARES[difficulty][kind];
    if (left < 0) return kind;
  }
  return 'slow';
}

/** Symbols turn this far to each side, so their front always shows. */
export const MAX_TURN = 0.55;

/** Lights up by itself, so a symbol keeps its colour in the dark field. */
function bright(color: number, surface: Surface = 'paint'): THREE.MeshStandardMaterial {
  const material = surfaceMaterial(surface, color, false);
  material.emissive.set(color).multiplyScalar(0.42);
  return material;
}

function cutOut(shape: THREE.Shape, depth: number, bevel = 0.035): THREE.ExtrudeGeometry {
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 16 }).translate(0, 0, -depth / 2);
}

function part(geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  return mesh;
}

function heart(color: number): THREE.Mesh[] {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.25);
  shape.bezierCurveTo(-0.13, -0.15, -0.27, -0.04, -0.27, 0.09);
  shape.bezierCurveTo(-0.27, 0.25, -0.07, 0.29, 0, 0.13);
  shape.bezierCurveTo(0.07, 0.29, 0.27, 0.25, 0.27, 0.09);
  shape.bezierCurveTo(0.27, -0.04, 0.13, -0.15, 0, -0.25);
  return [part(cutOut(shape, 0.1, 0.05), bright(color))];
}

function threeBalls(color: number): THREE.Mesh[] {
  const geometry = new THREE.SphereGeometry(0.145, 24, 18);
  const material = bright(color);
  return [part(geometry, material, -0.155, -0.11), part(geometry, material, 0.155, -0.11), part(geometry, material, 0, 0.155)];
}

function flameShape(size: number): THREE.Shape {
  const shape = new THREE.Shape();
  const curve = (...numbers: [number, number, number, number, number, number]) => { shape.bezierCurveTo(...numbers.map(value => value * size) as typeof numbers); };
  shape.moveTo(0, -0.3 * size);
  curve(-0.18, -0.3, -0.27, -0.17, -0.25, -0.02);
  curve(-0.24, 0.07, -0.18, 0.12, -0.17, 0.2);
  curve(-0.1, 0.17, -0.08, 0.12, -0.07, 0.07);
  curve(-0.02, 0.15, -0.02, 0.27, 0.04, 0.38);
  curve(0.08, 0.24, 0.25, 0.14, 0.25, -0.05);
  curve(0.25, -0.2, 0.16, -0.3, 0, -0.3);
  return shape;
}

function flame(color: number): THREE.Mesh[] {
  return [
    part(cutOut(flameShape(1), 0.08), bright(color)),
    part(cutOut(flameShape(0.52), 0.05, 0.02), bright(0xffe14d), 0, -0.1, 0.09),
  ];
}

/** Also the shape of the bullets that the laser bat fires. */
export function bulletGeometry(radius: number, length: number): THREE.LatheGeometry {
  const profile = [[0, -0.5], [0.9, -0.5], [1, -0.46], [1, 0.08], [0.92, 0.24], [0.7, 0.37], [0.36, 0.47], [0, 0.5]];
  return new THREE.LatheGeometry(profile.map(([x, y]) => new THREE.Vector2(x * radius, y * length)), 20);
}

function bullet(color: number): THREE.Mesh[] {
  const parts = [
    part(bulletGeometry(0.13, 0.62), bright(color, 'metal')),
    // The rim at its foot and the band where the tip begins.
    part(new THREE.CylinderGeometry(0.155, 0.155, 0.06, 20), bright(color, 'metal'), 0, -0.29),
    part(new THREE.CylinderGeometry(0.138, 0.138, 0.05, 20), bright(0xff8a2a), 0, 0.04),
  ];
  return parts;
}

function wideBat(color: number): THREE.Mesh[] {
  const arrow = new THREE.Shape([new THREE.Vector2(0, 0.15), new THREE.Vector2(0.15, 0), new THREE.Vector2(0, -0.15)]);
  const geometry = cutOut(arrow, 0.06, 0.025);
  const material = bright(color);
  const left = part(geometry, material, -0.27);
  left.rotation.z = Math.PI;
  return [part(toyBox(0.38, 0.15, 0.17, 0.07, 4), surfaceMaterial('paint', 0xff5d5d)), part(geometry, material, 0.27), left];
}

/** The face is dark, because a pale disc would look like a ball. */
function clock(color: number): THREE.Mesh[] {
  const rim = bright(color);
  const hands = new THREE.MeshBasicMaterial({ color: 0xeaf6ff });
  const face = part(new THREE.CylinderGeometry(0.22, 0.22, 0.1, 32), new THREE.MeshBasicMaterial({ color: 0x0a2447 }));
  face.rotation.x = Math.PI / 2;
  const short = part(new THREE.BoxGeometry(0.13, 0.04, 0.02), hands, 0.05, -0.015, 0.065);
  short.rotation.z = -0.3;
  return [
    face,
    part(new THREE.TorusGeometry(0.225, 0.052, 14, 36), rim),
    part(new THREE.BoxGeometry(0.04, 0.17, 0.02), hands, 0, 0.065, 0.065),
    short,
    part(new THREE.CylinderGeometry(0.035, 0.035, 0.08, 12), rim, 0, 0.3),
    part(toyBox(0.16, 0.06, 0.08, 0.025), rim, 0, 0.35),
  ];
}

const BUILDERS: Record<PowerUpKind, (color: number) => THREE.Mesh[]> = { life: heart, multi: threeBalls, fire: flame, laser: bullet, wide: wideBat, slow: clock };
/** A bullet that stands straight could be mistaken for a post. */
const LEAN: Partial<Record<PowerUpKind, number>> = { laser: -0.45 };

/** The 3D symbols that fall from bricks. Each is built once, and its copies share everything. */
export class PowerSymbols {
  private readonly originals = Object.fromEntries(POWER_UP_KINDS.map(kind => {
    const symbol = new THREE.Group();
    const shape = new THREE.Group();
    shape.add(...BUILDERS[kind](POWER_UPS[kind].color));
    shape.children.forEach(child => { child.castShadow = true; });
    shape.rotation.z = LEAN[kind] ?? 0;
    symbol.add(shape);
    symbol.name = `power-${kind}`;
    return [kind, symbol];
  })) as Record<PowerUpKind, THREE.Group>;

  create(kind: PowerUpKind): THREE.Group {
    return this.originals[kind].clone();
  }

  dispose(): void {
    Object.values(this.originals).forEach(symbol => disposeTree(symbol));
  }
}

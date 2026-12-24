import * as THREE from 'three';
import { createRandom } from './random';
import type { LevelTheme } from './theme';

/** What something is made of. It decides how it looks, breaks and sounds. */
export type Surface = 'glass' | 'stone' | 'metal' | 'paint';

const TEXTURE_SIZE = 128;
const ENVIRONMENT_WIDTH = 128;
const ENVIRONMENT_HEIGHT = 64;

const smoothstep = (from: number, to: number, value: number) => {
  const ratio = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return ratio * ratio * (3 - 2 * ratio);
};

function greyTexture(size: number, shade: (x: number, y: number) => number): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = Math.round(255 * Math.max(0, Math.min(1, shade(x / size, y / size))));
      data.set([value, value, value, 255], (y * size + x) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/** Brighter along the edges, with two slanted gleams, like a cast glass block. */
function paintGlass(): THREE.DataTexture {
  return greyTexture(TEXTURE_SIZE, (x, y) => {
    const edge = Math.max(smoothstep(0.38, 0.47, Math.abs(x - 0.5)), smoothstep(0.3, 0.42, Math.abs(y - 0.5)));
    const slant = x + y * 0.35;
    const gleam = smoothstep(0.05, 0, Math.abs(slant - 0.42)) + 0.6 * smoothstep(0.02, 0, Math.abs(slant - 0.54));
    return 0.5 + 0.5 * edge + 0.5 * gleam;
  });
}

/** Coarse blotches with fine grain and a few dark pits. */
function paintStone(): THREE.DataTexture {
  const random = createRandom(11);
  const grids = [6, 14, 34].map(cells => ({ cells, values: Array.from({ length: cells * cells }, random) }));
  const pits = Array.from({ length: 12 }, () => ({ x: random(), y: random(), size: 0.012 + random() * 0.018 }));
  const smoothNoise = ({ cells, values }: (typeof grids)[number], x: number, y: number) => {
    const [column, row] = [Math.floor(x * cells), Math.floor(y * cells)];
    const [mixX, mixY] = [smoothstep(0, 1, x * cells - column), smoothstep(0, 1, y * cells - row)];
    const at = (dx: number, dy: number) => values[((row + dy) % cells) * cells + (column + dx) % cells];
    return (at(0, 0) * (1 - mixX) + at(1, 0) * mixX) * (1 - mixY) + (at(0, 1) * (1 - mixX) + at(1, 1) * mixX) * mixY;
  };
  return greyTexture(TEXTURE_SIZE, (x, y) => {
    const noise = grids.reduce((sum, grid, index) => sum + smoothNoise(grid, x, y * 0.5) * [0.4, 0.35, 0.25][index], 0);
    // Bricks are twice as wide as high, so the pits are squeezed to come out round.
    const pit = Math.max(...pits.map(({ x: pitX, y: pitY, size }) => smoothstep(size, size * 0.4, Math.hypot(x - pitX, (y - pitY) * 0.5))));
    return 0.3 + 0.95 * noise + (random() - 0.5) * 0.16 - 0.3 * pit;
  });
}

/** Fine horizontal brush strokes. */
function paintMetal(): THREE.DataTexture {
  const random = createRandom(23);
  const strokes = Array.from({ length: TEXTURE_SIZE }, random);
  return greyTexture(TEXTURE_SIZE, (_x, y) => 0.74 + 0.26 * strokes[Math.floor(y * TEXTURE_SIZE)]);
}

/** Painted once and shared by every scene. */
const textures: Partial<Record<Surface, THREE.DataTexture>> = {};
const surfaceTexture = {
  glass: () => (textures.glass ??= paintGlass()),
  stone: () => (textures.stone ??= paintStone()),
  metal: () => (textures.metal ??= paintMetal()),
};

/** A brighter pool of light at the top of the back panel, with grain so the dark gradient shows no bands. */
export function createPanelTexture(): THREE.DataTexture {
  const random = createRandom(5);
  return greyTexture(256, (x, y) => 0.4 + 0.5 * smoothstep(0.75, 0, Math.hypot((x - 0.45) * 0.9, y - 0.66)) + (random() - 0.5) * 0.06);
}

/** A soft round spot of light. */
export function createGlowTexture(): THREE.DataTexture {
  return greyTexture(64, (x, y) => smoothstep(0.5, 0, Math.hypot(x - 0.5, y - 0.5)) ** 1.5);
}

/** How much a surface lights up by itself. Keeps the colours lively in the dark field. */
export const SELF_LIGHT: Record<Surface, number> = { glass: 0.3, stone: 0.12, metal: 0.14, paint: 0.14 };

/** Reflections wash colours out, so shiny surfaces start from a deeper version of theirs. */
const DEPTH: Record<Surface, number> = { glass: 1.45, stone: 1.15, metal: 1.1, paint: 1.35 };

export function richColor(surface: Surface, color: number): THREE.Color {
  const { r, g, b } = new THREE.Color(color);
  const depth = DEPTH[surface];
  return new THREE.Color(r ** depth, g ** depth, b ** depth);
}

export function surfaceMaterial(surface: Surface, color: number, shaded = true): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({ color: richColor(surface, color), vertexColors: shaded });
  material.emissive.copy(material.color).multiplyScalar(SELF_LIGHT[surface]);
  if (surface === 'glass') {
    Object.assign(material, { roughness: 0.06, metalness: 0, transparent: true, opacity: 0.92, envMapIntensity: 1.5, map: surfaceTexture.glass() });
  } else if (surface === 'stone') {
    const map = surfaceTexture.stone();
    Object.assign(material, { roughness: 0.9, metalness: 0, envMapIntensity: 0.75, map, bumpMap: map, bumpScale: 0.9 });
  } else if (surface === 'metal') {
    Object.assign(material, { roughness: 0.3, metalness: 0.75, envMapIntensity: 1.35, map: surfaceTexture.metal() });
  } else {
    Object.assign(material, { roughness: 0.24, metalness: 0.1, envMapIntensity: 1 });
  }
  return material;
}

/**
 * The room that shiny things reflect: a studio with soft lamps, and the level's brick colours along the back.
 * Three.js blurs it for rough surfaces when it is first used.
 */
export function createEnvironment(theme: LevelTheme): THREE.DataTexture {
  const bands = theme.bricks.map(color => new THREE.Color(color));
  const keyLamp = new THREE.Vector3(-0.45, 0.68, 0.58).normalize();
  const sideLamp = new THREE.Vector3(0.9, 0.12, 0.42).normalize();
  const direction = new THREE.Vector3();
  const light = new THREE.Color();
  const data = new Uint16Array(ENVIRONMENT_WIDTH * ENVIRONMENT_HEIGHT * 4);
  for (let row = 0; row < ENVIRONMENT_HEIGHT; row += 1) {
    const latitude = ((row + 0.5) / ENVIRONMENT_HEIGHT - 0.5) * Math.PI;
    for (let column = 0; column < ENVIRONMENT_WIDTH; column += 1) {
      const longitude = ((column + 0.5) / ENVIRONMENT_WIDTH - 0.5) * 2 * Math.PI;
      direction.set(Math.cos(latitude) * Math.cos(longitude), Math.sin(latitude), Math.cos(latitude) * Math.sin(longitude));
      const base = 0.12 + 0.55 * smoothstep(-0.7, 0.9, direction.y) + 0.35 * Math.max(0, direction.z);
      light.setRGB(base * 0.97, base, base * 1.05);
      const height = (direction.y - 0.12) / 0.5;
      if (height >= 0 && height < 1 && direction.z < 0.45) {
        light.lerp(bands[bands.length - 1 - Math.floor(height * bands.length)], 0.55);
      }
      const lamps = 9 * smoothstep(0.9, 0.95, direction.dot(keyLamp)) + 3.5 * smoothstep(0.93, 0.97, direction.dot(sideLamp));
      data.set([light.r + lamps, light.g + lamps * 0.97, light.b + lamps * 0.9, 1].map(value => THREE.DataUtils.toHalfFloat(value)),
        (row * ENVIRONMENT_WIDTH + column) * 4);
    }
  }
  const texture = new THREE.DataTexture(data, ENVIRONMENT_WIDTH, ENVIRONMENT_HEIGHT, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

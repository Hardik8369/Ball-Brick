import * as THREE from 'three';
import { createRandom } from './random';
import { createGlowTexture, SELF_LIGHT, surfaceMaterial, type Surface } from './surfaces';
import { toyBox } from './toys';

export type BreakableSurface = Exclude<Surface, 'paint'>;

const SURFACES: readonly BreakableSurface[] = ['glass', 'stone', 'metal'];
/** When bricks break faster than this, the oldest effect ends early. */
export const MAX_BREAKS = 6;
const MAX_PARTICLES = MAX_BREAKS * 12;
/** Behind the ball, the paddle, the power-ups and the other bricks. */
const SPARKLE_DEPTH = 0.05;
/** The brick itself flashes a little further forward, but still behind the front of a power-up. */
const FLASH_DEPTH = 0.3;
/** Where bricks are drawn, and how far away the camera is. */
const BRICK_DEPTH = 0.5;
const CAMERA_DISTANCE = 14;
/** Things further back look closer to the middle of the screen. This puts them back over the brick. */
const alignAt = (depth: number) => (CAMERA_DISTANCE - depth) / (CAMERA_DISTANCE - BRICK_DEPTH);

/** Lifetimes are in frames of a 60 Hz screen, like every speed in the game. */
const POP_FRAMES = 14;
const SPARKLE_FRAMES = 20;

export interface BrokenThing {
  x: number;
  y: number;
  width: number;
  height: number;
  surface: BreakableSurface;
  color: THREE.Color;
}

interface Particle {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  size: THREE.Vector3;
  color: THREE.Color;
  flash: number;
  age: number;
  life: number;
}

/** How a kind of particle changes over its life. Progress runs from 0 to 1. */
interface Course {
  scale: (progress: number) => number;
  opacity: (progress: number) => number;
  flash?: (progress: number) => number;
}

/** Pops slightly bigger, then shrinks to nothing. */
const POP: Course = {
  scale: progress => progress < 0.3 ? 1 + 0.12 * Math.sin(progress / 0.3 * Math.PI / 2) : 1.12 * (1 - ((progress - 0.3) / 0.7) ** 2),
  opacity: progress => Math.min(1, (1 - progress) * 2.5),
  flash: progress => Math.max(0, 1 - progress / 0.55),
};
const TWINKLE: Course = { scale: progress => Math.sin(Math.PI * Math.min(1, progress + 0.15)), opacity: progress => 1 - progress ** 2 };

/** What makes the materials differ. */
const LOOKS: Record<BreakableSurface, { flash: number; sparkles: number; sparkleSize: number; whiteness: number; spark: THREE.Color }> = {
  // Bright, with many fine sparkles.
  glass: { flash: 0.26, sparkles: 6, sparkleSize: 0.13, whiteness: 0.55, spark: new THREE.Color(0xffffff) },
  // Dull, with few sparkles.
  stone: { flash: 0.13, sparkles: 3, sparkleSize: 0.1, whiteness: 0.1, spark: new THREE.Color(0xffe2b0) },
  // Hot, golden sparks.
  metal: { flash: 0.18, sparkles: 5, sparkleSize: 0.11, whiteness: 0.8, spark: new THREE.Color(0xffc561) },
};

/** Lets every particle fade and flash by itself, and gives it the self-light of the brick it came from. */
function fadeSeparately<T extends THREE.Material>(material: T, key: string, selfLight = 0): T {
  material.transparent = true;
  material.depthWrite = false;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 fade;\nvarying vec2 vFade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFade = fade;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFade;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vFade.x;')
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += diffuseColor.rgb * ${selfLight.toFixed(2)} + vec3(vFade.y);`);
  };
  material.customProgramCacheKey = () => `break-${key}`;
  return material;
}

function bodyMaterial(surface: BreakableSurface): THREE.MeshStandardMaterial {
  const material = surfaceMaterial(surface, 0xffffff);
  material.emissive.set(0x000000);
  return fadeSeparately(material, surface, SELF_LIGHT[surface]);
}

/** Particles that share a shape and material. Created once and reused. */
class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private readonly particles: Particle[] = [];
  private readonly fade = new THREE.InstancedBufferAttribute(new Float32Array(MAX_PARTICLES * 2), 2);
  private readonly placement = new THREE.Object3D();
  private next = 0;

  constructor(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, private readonly course: Course) {
    geometry.setAttribute('fade', this.fade.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(geometry, material, MAX_PARTICLES);
    this.mesh.name = name;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    const white = new THREE.Color(0xffffff);
    for (let index = 0; index < MAX_PARTICLES; index += 1) {
      this.mesh.setColorAt(index, white);
      this.particles.push({
        position: new THREE.Vector3(), velocity: new THREE.Vector3(),
        size: new THREE.Vector3(), color: new THREE.Color(), flash: 0, age: 1, life: 1,
      });
    }
    this.draw();
  }

  /** Starts a particle that stays where it is until it gets a velocity. */
  add(life: number): Particle {
    const particle = this.particles[this.next];
    this.next = (this.next + 1) % MAX_PARTICLES;
    particle.velocity.setScalar(0);
    return Object.assign(particle, { life, age: 0, flash: 0 });
  }

  update(delta: number): void {
    if (this.mesh.count === 0) return;
    for (const particle of this.particles) {
      if (particle.age >= particle.life) continue;
      const { position, velocity } = particle;
      particle.age += delta;
      position.addScaledVector(velocity, delta);
    }
    this.draw();
  }

  /** Writes the particles that are still around. With none, nothing is drawn. */
  draw(): void {
    let count = 0;
    for (const particle of this.particles) {
      if (particle.age >= particle.life) continue;
      const progress = particle.age / particle.life;
      this.placement.position.copy(particle.position);
      this.placement.scale.copy(particle.size).multiplyScalar(Math.max(0, this.course.scale(progress)));
      this.placement.updateMatrix();
      this.mesh.setMatrixAt(count, this.placement.matrix);
      this.mesh.setColorAt(count, particle.color);
      this.fade.setXY(count, this.course.opacity(progress), particle.flash * (this.course.flash?.(progress) ?? 0));
      count += 1;
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fade.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  clear(): void {
    this.particles.forEach(particle => { particle.age = particle.life; });
    this.draw();
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** What a brick leaves behind for a moment when it breaks. */
export class BrickBreaks {
  private readonly texture = createGlowTexture();
  private readonly bodies = this.perSurface(surface => new ParticlePool(`break-body-${surface}`, toyBox(1, 0.47, 0.47, 0.125), bodyMaterial(surface), POP));
  private readonly sparkles = new ParticlePool('break-sparkle', new THREE.PlaneGeometry(1, 1), fadeSeparately(new THREE.MeshBasicMaterial({
    // Adds light only, like the glow behind the bricks.
    map: this.texture, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  }), 'sparkle'), TWINKLE);
  private readonly pools = [...Object.values(this.bodies), this.sparkles];
  /** The particles of the latest breaks, oldest first. */
  private breaks: Particle[][] = [];
  private readonly random = createRandom(1);

  constructor(private readonly scene: THREE.Scene) {
    this.pools.forEach(pool => scene.add(pool.mesh));
  }

  start(brick: BrokenThing): void {
    while (this.breaks.length >= MAX_BREAKS) this.breaks.shift()!.forEach(particle => { particle.age = particle.life; });
    this.breaks.push(this.popAway(brick));
    this.pools.forEach(pool => pool.draw());
  }

  update(delta: number): void {
    this.pools.forEach(pool => pool.update(delta));
    this.breaks = this.breaks.filter(particles => particles.some(particle => particle.age < particle.life));
  }

  /** Draws one invisible particle of each kind, so the graphics card is ready before the first brick breaks. */
  warmUp(): void {
    for (const pool of this.pools) {
      pool.add(2).size.setScalar(0);
      pool.draw();
    }
  }

  clear(): void {
    this.breaks = [];
    this.pools.forEach(pool => pool.clear());
  }

  dispose(): void {
    for (const pool of this.pools) {
      this.scene.remove(pool.mesh);
      pool.dispose();
    }
    this.texture.dispose();
  }

  /** The brick flashes, pops slightly bigger and shrinks away, with a few tiny sparkles. */
  private popAway({ x, y, width, height, surface, color }: BrokenThing): Particle[] {
    const { flash, sparkles, sparkleSize, whiteness, spark } = LOOKS[surface];
    const body = this.bodies[surface].add(POP_FRAMES);
    body.position.set(x * alignAt(FLASH_DEPTH), y * alignAt(FLASH_DEPTH), FLASH_DEPTH);
    body.size.set(width, height / 0.47, 0.7);
    body.color.copy(color);
    body.flash = flash;
    const lights = Array.from({ length: sparkles }, (_, index) => {
      const sparkle = this.sparkles.add(SPARKLE_FRAMES * (0.7 + 0.3 * this.random()));
      const angle = (index + this.random() * 0.7) / sparkles * Math.PI * 2;
      const align = alignAt(SPARKLE_DEPTH);
      sparkle.position.set(x * align + Math.cos(angle) * width * 0.42, y * align + Math.sin(angle) * height * 0.5, SPARKLE_DEPTH);
      sparkle.velocity.set(Math.cos(angle) * 0.014, Math.sin(angle) * 0.014, 0);
      sparkle.size.setScalar(sparkleSize * (0.8 + 0.4 * this.random()));
      sparkle.color.copy(color).lerp(spark, whiteness);
      return sparkle;
    });
    return [body, ...lights];
  }

  private perSurface(create: (surface: BreakableSurface) => ParticlePool): Record<BreakableSurface, ParticlePool> {
    return Object.fromEntries(SURFACES.map(surface => [surface, create(surface)])) as Record<BreakableSurface, ParticlePool>;
  }
}

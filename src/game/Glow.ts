import * as THREE from 'three';
import { createGlowTexture } from './surfaces';

const MAX_SPOTS = 80;

export interface GlowSpot {
  x: number;
  y: number;
  width: number;
  height: number;
  color: THREE.Color;
}

/** Soft coloured light that glowing things cast on the back panel. */
export class Glow {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly texture = createGlowTexture();
  private readonly placement = new THREE.Object3D();
  private count = 0;

  constructor(depth: number, strength: number) {
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
      map: this.texture, transparent: true, opacity: strength, depthWrite: false,
      // Adds light only. Raising the canvas's opacity as well would darken the page behind it.
      blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }), MAX_SPOTS);
    this.mesh.frustumCulled = false;
    this.placement.position.z = depth;
  }

  begin(): void {
    this.count = 0;
  }

  add({ x, y, width, height, color }: GlowSpot): void {
    if (this.count === MAX_SPOTS) return;
    this.placement.position.x = x;
    this.placement.position.y = y;
    this.placement.scale.set(width, height, 1);
    this.placement.updateMatrix();
    this.mesh.setMatrixAt(this.count, this.placement.matrix);
    this.mesh.setColorAt(this.count, color);
    this.count += 1;
  }

  end(): void {
    this.mesh.count = this.count;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.texture.dispose();
  }
}

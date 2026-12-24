import * as THREE from 'three';
import { createRandom } from './random';

const VARIANTS = 3;

/** Jagged lines that lie on the front of an armoured brick after its first hit. */
export class Cracks {
  private readonly geometries: THREE.BufferGeometry[] = [];
  private readonly material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  private next = 0;

  /** Takes the size of the brick, its corner radius, and the depth of its front. */
  constructor(private readonly width: number, private readonly height: number, private readonly radius: number, private readonly front: number) {
    for (let variant = 0; variant < VARIANTS; variant += 1) this.geometries.push(this.draw(createRandom(101 + variant * 977)));
  }

  addTo(brick: THREE.Object3D): void {
    brick.add(this.create());
  }

  create(): THREE.Mesh {
    const cracks = new THREE.Mesh(this.geometries[this.next], this.material);
    this.next = (this.next + 1) % VARIANTS;
    cracks.name = 'cracks';
    return cracks;
  }

  dispose(): void {
    this.geometries.forEach(geometry => geometry.dispose());
    this.material.dispose();
  }

  private draw(random: () => number): THREE.BufferGeometry {
    const positions: number[] = [];
    const colors: number[] = [];
    const reachX = this.width / 2 - 0.02;
    const reachY = this.height / 2 - 0.02;
    const surface = (x: number, y: number) => {
      const overX = Math.max(0, Math.abs(x) - (this.width / 2 - this.radius));
      const overY = Math.max(0, Math.abs(y) - (this.height / 2 - this.radius));
      return this.front - this.radius + Math.sqrt(Math.max(0, this.radius ** 2 - overX ** 2 - overY ** 2)) + 0.004;
    };
    const line = (from: [number, number], to: [number, number], startWidth: number, endWidth: number, shade: number, lift: number) => {
      const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
      const side = [-(to[1] - from[1]) / length / 2, (to[0] - from[0]) / length / 2];
      const corner = ([x, y]: [number, number], width: number) => {
        const [cornerX, cornerY] = [x + side[0] * width, y + side[1] * width];
        return [cornerX, cornerY, surface(cornerX, cornerY) + lift];
      };
      const [a, b, c, d] = [corner(from, startWidth), corner(from, -startWidth), corner(to, endWidth), corner(to, -endWidth)];
      positions.push(...a, ...b, ...c, ...c, ...b, ...d);
      for (let index = 0; index < 6; index += 1) colors.push(shade, shade, shade * 1.1);
    };
    const centre: [number, number] = [(random() - 0.5) * 0.2, (random() - 0.5) * 0.06];
    const arms = 6;
    for (let arm = 0; arm < arms; arm += 1) {
      const angle = (arm + random() * 0.6) / arms * Math.PI * 2;
      // The brick is wider than high, so the cracks run further sideways.
      const end = [Math.cos(angle) * reachX * 1.15, Math.sin(angle) * reachY * 1.5];
      let previous = centre;
      const joints = 4;
      for (let joint = 1; joint <= joints; joint += 1) {
        const ratio = joint / joints;
        const point: [number, number] = [
          Math.max(-reachX, Math.min(reachX, centre[0] + end[0] * ratio + (random() - 0.5) * 0.08)),
          Math.max(-reachY, Math.min(reachY, centre[1] + end[1] * ratio + (random() - 0.5) * 0.07)),
        ];
        const startWidth = 0.034 * (1.15 - (joint - 1) / joints);
        const endWidth = 0.034 * (1.15 - ratio);
        // A light lower edge makes the dark line look cut into the surface.
        const shifted = ([x, y]: [number, number]): [number, number] => [x + 0.01, y - 0.013];
        line(shifted(previous), shifted(point), startWidth, endWidth, 0.75, 0);
        line(previous, point, startWidth, endWidth, 0.012, 0.002);
        previous = point;
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  }
}

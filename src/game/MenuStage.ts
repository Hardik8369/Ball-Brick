import * as THREE from 'three';
import { LAGOON } from './theme';
import { createEnvironment, surfaceMaterial } from './surfaces';
import { addToyLights, createBall, createPaddle, disposeTree, toyBox } from './toys';

const CAMERA_DISTANCE = 14;
/** Where bricks float, as a share of the half width and half height of the view. */
const FLOATING = [
  [-0.84, 0.86], [0.88, 0.78], [-0.98, 0.42], [0.97, 0.3], [-0.9, -0.12], [0.96, -0.36],
  [-0.62, 0.62], [0.64, 0.55], [-0.6, -0.5], [0.62, -0.58], [-0.86, -0.82], [0.9, -0.86],
] as const;
const PADDLE_Y = -1.15;
const BRICK_Y = 1.75;

/** The live toy scene behind the main menu. */
export class MenuStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.1, 100);
  private readonly environment = createEnvironment(LAGOON);
  private readonly floating: THREE.Mesh[] = [];
  private readonly row: THREE.Mesh[] = [];
  private readonly ball = createBall();
  private readonly paddle = createPaddle();
  private time = 0;

  constructor(private readonly reducedMotion: () => boolean) {
    this.camera.position.z = CAMERA_DISTANCE;
    addToyLights(this.scene);
    this.scene.environment = this.environment;
    const geometry = toyBox(1.15, 0.56, 0.5, 0.13);
    const materials = LAGOON.bricks.map((color, index) => surfaceMaterial(index % 2 === 0 ? 'glass' : 'stone', color));
    FLOATING.forEach((_place, index) => {
      const brick = new THREE.Mesh(geometry, materials[index % materials.length]);
      brick.position.z = -1.5 - (index % 3) * 1.4;
      this.floating.push(brick);
      this.scene.add(brick);
    });
    for (let index = 0; index < 3; index += 1) {
      const brick = new THREE.Mesh(geometry, materials[index * 2]);
      brick.position.set((index - 1) * 1.3, BRICK_Y, 0);
      this.row.push(brick);
      this.scene.add(brick);
    }
    this.ball.scale.setScalar(1.7);
    this.paddle.scale.setScalar(1.15);
    this.scene.add(this.ball, this.paddle);
    this.update(0);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const halfHeight = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    this.floating.forEach((brick, index) => {
      const reach = halfHeight * (CAMERA_DISTANCE - brick.position.z);
      brick.position.x = FLOATING[index][0] * Math.min(reach * aspect, reach * 1.55);
      brick.userData.restY = FLOATING[index][1] * reach;
      brick.position.y = Number(brick.userData.restY);
    });
  }

  update(delta: number): void {
    // With reduced motion the scene stays a still picture.
    if (!this.reducedMotion()) this.time += delta / 60;
    this.floating.forEach((brick, index) => {
      const phase = this.time * 0.6 + index * 1.7;
      brick.position.y = Number(brick.userData.restY ?? 0) + Math.sin(phase) * 0.22;
      brick.rotation.set(Math.sin(phase * 0.7) * 0.5, Math.cos(phase * 0.5) * 0.7, Math.sin(phase * 0.4 + index) * 0.45);
    });
    // The ball travels between the bat and the bricks, one brick at a time.
    const bounce = this.time / 1.5 + 0.3;
    const rising = 1 - Math.abs((bounce % 1) * 2 - 1);
    const bottom = PADDLE_Y + 0.58;
    const top = BRICK_Y - 0.6;
    this.ball.position.set(Math.sin(bounce * Math.PI * 0.5) * 1.15, bottom + (top - bottom) * Math.sin(rising * Math.PI / 2), 0.2);
    this.paddle.position.set(this.ball.position.x * 0.9, PADDLE_Y, 0);
    this.row.forEach((brick, index) => {
      const closeness = Math.max(0, 1 - Math.abs(brick.position.x - this.ball.position.x) / 0.8);
      const hit = Math.max(0, rising - 0.86) / 0.14 * closeness;
      brick.position.y = BRICK_Y + hit * 0.2;
      brick.rotation.x = -hit * 0.35 + Math.sin(this.time + index) * 0.06;
    });
  }

  dispose(): void {
    disposeTree(this.scene);
    this.environment.dispose();
  }
}

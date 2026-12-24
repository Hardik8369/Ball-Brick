import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { surfaceMaterial } from './surfaces';

/** A bevelled box that is lighter at the top and darker at the bottom, like moulded plastic. */
export function toyBox(width: number, height: number, depth: number, radius: number, segments = 3): RoundedBoxGeometry {
  const geometry = new RoundedBoxGeometry(width, height, depth, segments, radius);
  const positions = geometry.getAttribute('position');
  const shades = new Float32Array(positions.count * 3);
  for (let index = 0; index < positions.count; index += 1) {
    const heightRatio = positions.getY(index) / height + 0.5;
    shades.fill(0.66 + 0.34 * Math.min(1, heightRatio * 1.35), index * 3, index * 3 + 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(shades, 3));
  return geometry;
}

/** Adds the lamps and returns the main one, which can cast shadows. Most of the soft light comes from the scene's environment. */
export function addToyLights(scene: THREE.Scene): THREE.DirectionalLight {
  scene.add(new THREE.HemisphereLight(0xffffff, 0x5f8fa8, 0.4));
  const sun = new THREE.DirectionalLight(0xfff4dc, 1.75);
  sun.position.set(-3.5, 7, 12);
  scene.add(sun);
  return sun;
}

/**
 * A polished metal ball. It is pale with a dark rim, and is drawn last and on top of everything,
 * so it stays readable over any brick colour and any flying pieces.
 */
export function createBall(): THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial> {
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, emissive: 0x55524a, metalness: 1, roughness: 0.13, envMapIntensity: 1.15, transparent: true, depthTest: false,
  });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.18, 32, 24), material);
  ball.renderOrder = 12;
  const rim = new THREE.Mesh(
    new THREE.SphereGeometry(0.218, 24, 20),
    new THREE.MeshBasicMaterial({ color: 0x03141d, side: THREE.BackSide, transparent: true, depthTest: false }),
  );
  rim.renderOrder = 11;
  ball.add(rim);
  return ball;
}

/** A fireball glows orange, but stays bright and keeps its dark rim, so it is as easy to see as any ball. */
export function setBurning({ material }: ReturnType<typeof createBall>, burning: boolean): void {
  material.color.set(burning ? 0xffc36b : 0xffffff);
  material.emissive.set(burning ? 0xd85a10 : 0x55524a);
}

/** The final boss: a grumpy brick. Like the paddle, it is drawn at the given depth. */
export function createBoss(width: number, height: number, depth: number): THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial> {
  const boss = new THREE.Mesh(toyBox(width, height, 0.44, 0.16, 4).translate(0, 0, depth), surfaceMaterial('metal', 0xb45cf0));
  const front = depth + 0.22;
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), new THREE.MeshBasicMaterial({ color: 0xffd75a }));
    eye.position.set(side * 0.34, -0.02, front + 0.01);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshBasicMaterial({ color: 0x1c0b33 }));
    pupil.position.set(side * 0.31, -0.05, front + 0.02);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.075, 0.03), new THREE.MeshBasicMaterial({ color: 0x3c1466 }));
    brow.position.set(side * 0.34, 0.12, front + 0.03);
    brow.rotation.z = side * 0.38;
    boss.add(eye, pupil, brow);
  }
  return boss;
}

/** The depth moves only the drawing towards the camera, not the mesh itself. */
export function createPaddle(depth = 0): THREE.Mesh<RoundedBoxGeometry, THREE.MeshStandardMaterial> {
  // The bat is drawn up to the height where the ball bounces.
  const geometry = toyBox(1.9, 0.38, 0.5, 0.18, 5);
  geometry.translate(0, 0.02, depth);
  const paddle = new THREE.Mesh(geometry, surfaceMaterial('paint', 0xff5d5d));
  const capGeometry = toyBox(0.4, 0.42, 0.54, 0.19, 5);
  for (const side of [-1, 1]) {
    const cap = new THREE.Mesh(capGeometry, surfaceMaterial('metal', 0xffc928));
    cap.position.set(side * 0.75, 0.02, depth);
    paddle.add(cap);
  }
  return paddle;
}

/** Frees everything a mesh and its children hold. */
export function disposeTree(root: THREE.Object3D): void {
  root.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    (object.geometry as THREE.BufferGeometry).dispose();
    for (const material of [object.material].flat() as THREE.Material[]) material.dispose();
  });
}

import * as THREE from 'three';
import { surfaceMaterial } from './surfaces';
import { disposeTree, toyBox } from './toys';
import type { BossSettings } from './rules';

export const BOSS_STAGES = 3;
/** How long an attack grows under the boss before it falls. In frames of a 60 Hz screen. */
export const WARNING_FRAMES = 60;
/** The wait before the first warning of a stage, and after a lost life. */
export const FIRST_WAIT_FRAMES = 75;
/** How much faster the boss moves and attacks in each stage. */
const PACE = [1, 1.35, 1.75];

const LOOKS = [
  { body: 0xb45cf0, eyes: 0xffd75a, brows: 0.38 },
  { body: 0xb01c7c, eyes: 0xff9a2a, brows: 0.55 },
  { body: 0xd8203a, eyes: 0xffee58, brows: 0.75 },
];

/** Stage 1 to 3, by how much health is left. */
export function bossStage(health: number, maxHealth: number): number {
  return Math.min(BOSS_STAGES, BOSS_STAGES + 1 - Math.ceil(health / maxHealth * BOSS_STAGES));
}

type BossMesh = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

/** The final boss: a grumpy brick. Like the paddle, it is drawn at the given depth. */
export function createBoss(width: number, height: number, depth: number): BossMesh {
  const boss: BossMesh = new THREE.Mesh(toyBox(width, height, 0.44, 0.16, 4).translate(0, 0, depth), surfaceMaterial('metal', LOOKS[0].body));
  const front = depth + 0.22;
  const eyes = new THREE.MeshBasicMaterial({ color: LOOKS[0].eyes });
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.12, 20), eyes);
    eye.name = 'eye';
    eye.position.set(side * 0.34, -0.02, front + 0.01);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.055, 16), new THREE.MeshBasicMaterial({ color: 0x1c0b33 }));
    pupil.position.set(side * 0.31, -0.05, front + 0.02);
    const brow = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.075, 0.03), new THREE.MeshBasicMaterial({ color: 0x3c1466 }));
    brow.name = 'brow';
    brow.position.set(side * 0.34, 0.12, front + 0.03);
    boss.add(eye, pupil, brow);
  }
  const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.13), new THREE.MeshBasicMaterial({ color: 0x1c0b33 }));
  mouth.name = 'mouth';
  mouth.position.set(0, -0.19, front + 0.01);
  const fang = new THREE.Shape([new THREE.Vector2(-0.035, 0), new THREE.Vector2(0.035, 0), new THREE.Vector2(0, -0.075)]);
  for (const side of [-1, 1]) {
    const tooth = new THREE.Mesh(new THREE.ShapeGeometry(fang), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    tooth.position.set(side * 0.12, 0.065, 0.01);
    mouth.add(tooth);
  }
  boss.add(mouth);
  const shield = new THREE.Mesh(toyBox(width + 0.26, height + 0.26, 0.6, 0.24, 4).translate(0, 0, depth), new THREE.MeshBasicMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.32, depthWrite: false }));
  shield.name = 'shield';
  shield.visible = false;
  boss.add(shield);
  return boss;
}

/** A dark mine with spikes and glowing eyes. The power symbols are bright, smooth and turn gently. This is none of that. */
export function createMine(): THREE.Group {
  const mine = new THREE.Group();
  mine.name = 'boss-attack';
  const spikes = new THREE.Group();
  spikes.name = 'spikes';
  const iron = new THREE.MeshStandardMaterial({ color: 0x17141d, emissive: 0x120a14, metalness: 0.6, roughness: 0.45 });
  const tips = new THREE.MeshBasicMaterial({ color: 0xe9e4ef });
  const spike = new THREE.ConeGeometry(0.085, 0.24, 8);
  const tip = new THREE.ConeGeometry(0.036, 0.1, 8);
  for (let index = 0; index < 8; index += 1) {
    const holder = new THREE.Group();
    holder.rotation.z = index / 8 * Math.PI * 2;
    const base = new THREE.Mesh(spike, iron);
    base.position.y = 0.29;
    const end = new THREE.Mesh(tip, tips);
    end.position.y = 0.365;
    holder.add(base, end);
    spikes.add(holder);
  }
  // A thin red edge sets the dark body off from the dark field.
  const edge = new THREE.Mesh(new THREE.TorusGeometry(0.235, 0.022, 8, 32), new THREE.MeshBasicMaterial({ color: 0xff1f2f }));
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.23, 24, 18), iron);
  mine.add(spikes, edge, body);
  const eye = new THREE.CircleGeometry(0.07, 3);
  const red = new THREE.MeshBasicMaterial({ color: 0xff2a2a });
  for (const side of [-1, 1]) {
    const glare = new THREE.Mesh(eye, red);
    glare.position.set(side * 0.085, 0.025, 0.24);
    glare.rotation.z = side * 0.35 - Math.PI / 6;
    mine.add(glare);
  }
  mine.traverse(part => { if (part instanceof THREE.Mesh) part.castShadow = true; });
  return mine;
}

interface Attack {
  mesh: THREE.Group;
  /** Where it hangs under the boss while it grows. */
  offset: number;
  falling: boolean;
}

export interface BossEvents {
  onWarning: () => void;
  onDrop: () => void;
}

/** The mind of the boss: where it goes, how angry it is and when it attacks. It never uses chance, so every fight can be learned. */
export class BossFight {
  readonly attacks: Attack[] = [];
  velocityX = 0;
  private stage = 1;
  /** Each stage begins behind a shield that lasts until its first attack falls, so no power can rush past a stage. */
  private shieldUp = true;
  private angle = 0;
  private untilWarning = FIRST_WAIT_FRAMES;
  private warningLeft = 0;

  constructor(private readonly scene: THREE.Scene, readonly mesh: BossMesh, private readonly settings: BossSettings, private readonly depth: number, private readonly events: BossEvents) {
    this.showMood();
  }

  get shielded(): boolean {
    return this.shieldUp;
  }

  /** Reacts to lost health. Returns whether a new stage has begun. */
  onHurt(health: number, maxHealth: number): boolean {
    const stage = bossStage(health, maxHealth);
    if (stage === this.stage) return false;
    this.stage = stage;
    this.shieldUp = true;
    // An attack that is still growing makes way for one of the new stage. Those that already fall go on.
    this.attacks.filter(attack => !attack.falling).forEach(attack => this.remove(attack));
    this.waitForFirst();
    this.showMood();
    return true;
  }

  /** `range` is how far it may go to each side. It holds its attacks while `attacking` is false. */
  update(delta: number, range: number, attacking: boolean, turns: boolean): void {
    this.move(delta, range);
    if (attacking) this.prepareAttack(delta);
    for (const { mesh, falling, offset } of this.attacks) {
      if (falling) mesh.position.y -= this.settings.attackSpeed * delta;
      else this.hang(mesh, offset);
      if (turns) mesh.getObjectByName('spikes')!.rotation.z += 0.05 * delta;
    }
    this.mesh.getObjectByName('shield')!.visible = this.shielded;
    this.mesh.getObjectByName('mouth')!.scale.y = this.warningLeft > 0 ? 1.7 : 1;
  }

  remove(attack: Attack): void {
    this.attacks.splice(this.attacks.indexOf(attack), 1);
    this.scene.remove(attack.mesh);
    disposeTree(attack.mesh);
  }

  /** Takes back everything that is on its way, and starts waiting again. */
  clearAttacks(): void {
    [...this.attacks].forEach(attack => this.remove(attack));
    this.waitForFirst();
  }

  private waitForFirst(): void {
    this.warningLeft = 0;
    this.untilWarning = FIRST_WAIT_FRAMES;
  }

  private pace(): number {
    return PACE[this.stage - 1];
  }

  /** Swings like a pendulum, so it slows down before it turns. */
  private move(delta: number, range: number): void {
    if (delta <= 0) return;
    const reach = Math.max(0.2, range);
    this.angle += this.settings.speed * this.pace() * delta / reach;
    const x = Math.sin(this.angle) * reach;
    this.velocityX = (x - this.mesh.position.x) / delta;
    this.mesh.position.x = x;
  }

  private prepareAttack(delta: number): void {
    if (this.warningLeft > 0) {
      this.warningLeft -= delta;
      if (this.warningLeft > 0) return;
      this.attacks.forEach(attack => {
        attack.falling = true;
        attack.mesh.scale.setScalar(1);
      });
      this.shieldUp = false;
      this.untilWarning = this.settings.attackEvery / this.pace();
      this.events.onDrop();
      return;
    }
    this.untilWarning -= delta;
    if (this.untilWarning > 0) return;
    this.warningLeft = WARNING_FRAMES;
    const offsets = this.stage === BOSS_STAGES && this.settings.lastStageAttacks === 2 ? [-0.85, 0.85] : [0];
    for (const offset of offsets) {
      const mesh = createMine();
      this.scene.add(mesh);
      this.attacks.push({ mesh, offset, falling: false });
      this.hang(mesh, offset);
    }
    this.events.onWarning();
  }

  /** Grows in little jumps, which catches the eye more than growing smoothly. */
  private hang(mesh: THREE.Group, offset: number): void {
    const grown = 1 - Math.max(0, this.warningLeft) / WARNING_FRAMES;
    mesh.scale.setScalar(0.3 + 0.7 * grown + 0.12 * Math.sin(grown * Math.PI * 6));
    mesh.position.set(this.mesh.position.x + offset, this.mesh.position.y - 0.45, this.depth);
  }

  private showMood(): void {
    const { body, eyes, brows } = LOOKS[this.stage - 1];
    const { material } = this.mesh;
    material.color.set(body);
    material.emissive.set(body).multiplyScalar(0.1 + 0.08 * this.stage);
    let side = -1;
    for (const part of this.mesh.children) {
      if (!(part instanceof THREE.Mesh)) continue;
      if (part.name === 'eye') (part.material as THREE.MeshBasicMaterial).color.set(eyes);
      if (part.name === 'brow') {
        part.rotation.z = side * brows;
        side = 1;
      }
    }
  }
}

import * as THREE from 'three';

const MAX_PIECES = 90;
const PIECES_PER_BRICK = 9;
const PIECE_LIFE = 34;
const TRAIL_LENGTH = 12;
const MAX_POPUPS = 8;
const POPUP_LIFE = 48;

interface Piece {
  x: number;
  y: number;
  velocityX: number;
  velocityY: number;
  spin: number;
  size: number;
  age: number;
}

interface Popup {
  element: HTMLElement;
  x: number;
  y: number;
  age: number;
}

/** Brick pieces, the ball trail and score pop-ups. Everything is created once and reused. */
export class Effects {
  private readonly pieces: Piece[] = [];
  private readonly pieceMesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshBasicMaterial>;
  private readonly trailMesh: THREE.InstancedMesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly trail: { x: number; y: number }[] = [];
  private readonly popups: Popup[] = [];
  private readonly popupLayer = document.createElement('div');
  private readonly placement = new THREE.Object3D();
  private readonly color = new THREE.Color();
  private nextPiece = 0;
  private nextPopup = 0;
  private activePieces = 0;
  private randomState = 1;

  constructor(private readonly scene: THREE.Scene, host: HTMLElement, private readonly reducedMotion: () => boolean) {
    this.pieceMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), MAX_PIECES);
    this.trailMesh = new THREE.InstancedMesh(
      new THREE.CircleGeometry(0.17, 16),
      new THREE.MeshBasicMaterial({ color: 0xffd75a, transparent: true, opacity: 0.2, depthWrite: false }),
      TRAIL_LENGTH,
    );
    for (const mesh of [this.pieceMesh, this.trailMesh]) {
      mesh.frustumCulled = false;
      mesh.visible = false;
      scene.add(mesh);
    }
    for (let index = 0; index < MAX_PIECES; index += 1) {
      this.pieces.push({ x: 0, y: 0, velocityX: 0, velocityY: 0, spin: 0, size: 0, age: PIECE_LIFE });
      this.pieceMesh.setColorAt(index, this.color.set(0xffffff));
    }
    this.popupLayer.className = 'score-popups';
    for (let index = 0; index < MAX_POPUPS; index += 1) {
      const element = document.createElement('span');
      element.hidden = true;
      this.popupLayer.append(element);
      this.popups.push({ element, x: 0, y: 0, age: POPUP_LIFE });
    }
    host.append(this.popupLayer);
  }

  breakBrick(x: number, y: number, color: THREE.Color): void {
    if (this.reducedMotion()) return;
    for (let count = 0; count < PIECES_PER_BRICK; count += 1) {
      const piece = this.pieces[this.nextPiece];
      if (piece.age >= PIECE_LIFE) this.activePieces += 1;
      piece.x = x + (this.random() - 0.5) * 0.6;
      piece.y = y + (this.random() - 0.5) * 0.25;
      piece.velocityX = (this.random() - 0.5) * 0.13;
      piece.velocityY = this.random() * 0.1 - 0.01;
      piece.spin = (this.random() - 0.5) * 0.4;
      piece.size = 0.07 + this.random() * 0.08;
      piece.age = 0;
      this.pieceMesh.setColorAt(this.nextPiece, color);
      this.nextPiece = (this.nextPiece + 1) % MAX_PIECES;
    }
    if (this.pieceMesh.instanceColor) this.pieceMesh.instanceColor.needsUpdate = true;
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
    this.pieceMesh.visible = this.activePieces > 0;
    if (this.activePieces === 0) return;
    this.activePieces = 0;
    this.pieces.forEach((piece, index) => {
      if (piece.age < PIECE_LIFE) {
        piece.age += delta;
        piece.velocityY -= 0.006 * delta;
        piece.x += piece.velocityX * delta;
        piece.y += piece.velocityY * delta;
        if (piece.age < PIECE_LIFE) this.activePieces += 1;
      }
      const remaining = Math.max(0, 1 - piece.age / PIECE_LIFE);
      // Pieces stay behind the ball.
      this.placement.position.set(piece.x, piece.y, 0.3);
      this.placement.rotation.set(piece.spin * piece.age, piece.spin * piece.age, 0);
      this.placement.scale.setScalar(piece.size * Math.sqrt(remaining));
      this.placement.updateMatrix();
      this.pieceMesh.setMatrixAt(index, this.placement.matrix);
    });
    this.pieceMesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.pieces.forEach(piece => { piece.age = PIECE_LIFE; });
    this.activePieces = 0;
    this.pieceMesh.visible = false;
    this.followBall(null);
    this.popups.forEach(popup => {
      popup.age = POPUP_LIFE;
      popup.element.hidden = true;
    });
  }

  dispose(): void {
    for (const mesh of [this.pieceMesh, this.trailMesh]) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
      mesh.dispose();
    }
    this.popupLayer.remove();
  }

  private placePopup(popup: Popup): void {
    const progress = popup.age / POPUP_LIFE;
    const rise = this.reducedMotion() ? 0 : 34 * progress;
    popup.element.style.transform = `translate(${popup.x}px, ${popup.y - rise}px) translate(-50%, -50%)`;
    popup.element.style.opacity = String(Math.min(1, (1 - progress) * 2.5));
  }

  /** Separate from Math.random, so effects never influence the game itself. */
  private random(): number {
    this.randomState = (this.randomState * 48_271) % 2_147_483_647;
    return this.randomState / 2_147_483_647;
  }
}

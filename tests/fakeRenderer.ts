import type { Object3D, Scene } from 'three';

/** Stands in for the graphics card. It draws nothing, but lets a test look at each picture as it is drawn. */
export class FakeRenderer {
  static onRender: ((scene: Scene) => void) | null = null;
  static pixelRatio = 0;
  domElement = document.createElement('canvas');
  shadowMap = { enabled: false };
  autoClear = true;
  setPixelRatio(ratio: number) { FakeRenderer.pixelRatio = ratio; }
  setSize() {}
  setClearColor() {}
  setRenderTarget() {}
  copyFramebufferToTexture() {}
  getDrawingBufferSize(target: { set(x: number, y: number): unknown }) { return target.set(1920, 1080); }
  render(scene: Object3D) { if ('isScene' in scene) FakeRenderer.onRender?.(scene as Scene); }
  dispose() {}
}

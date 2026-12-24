import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/** The glow is blurred on a much smaller image, which is faster and softer. */
const SHRINK = 4;

const vertexShader = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Keeps only what is nearly white or very bright. */
const brightShader = /* glsl */`
uniform sampler2D image;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 color = vec3(0.0);
  for (int x = 0; x < 2; x++) for (int y = 0; y < 2; y++) {
    vec3 taken = texture2D(image, vUv + (vec2(x, y) * 2.0 - 1.0) * texel).rgb;
    color += taken * smoothstep(0.7, 1.0, max(taken.r, max(taken.g, taken.b)));
  }
  gl_FragColor = vec4(color / 4.0, 1.0);
}`;

const blurShader = /* glsl */`
uniform sampler2D image;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 color = texture2D(image, vUv).rgb * 0.227;
  color += (texture2D(image, vUv + texel * 1.385).rgb + texture2D(image, vUv - texel * 1.385).rgb) * 0.316;
  color += (texture2D(image, vUv + texel * 3.231).rgb + texture2D(image, vUv - texel * 3.231).rgb) * 0.0703;
  gl_FragColor = vec4(color, 1.0);
}`;

const addShader = /* glsl */`
uniform sampler2D image;
uniform float strength;
varying vec2 vUv;
void main() { gl_FragColor = vec4(texture2D(image, vUv).rgb * strength, 0.0); }`;

const createShader = (fragmentShader: string, options: THREE.ShaderMaterialParameters = {}) => new THREE.ShaderMaterial({
  vertexShader, fragmentShader, depthTest: false, depthWrite: false,
  uniforms: { image: { value: null }, texel: { value: new THREE.Vector2() }, strength: { value: 0.3 } },
  ...options,
});

/** Adds a soft glow around the brightest parts of the finished picture. The canvas stays see-through. */
export class Bloom {
  private picture = new THREE.FramebufferTexture(1, 1);
  private readonly targets = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false }));
  private readonly bright = createShader(brightShader);
  private readonly blur = createShader(blurShader);
  private readonly add = createShader(addShader, {
    transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
    blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  private readonly quad = new FullScreenQuad(this.bright);
  private readonly size = new THREE.Vector2();

  apply(renderer: THREE.WebGLRenderer): void {
    this.resize(renderer);
    const { width, height } = this.targets[0];
    renderer.copyFramebufferToTexture(this.picture);
    this.draw(renderer, this.bright, this.picture, this.targets[0], 1 / this.size.x, 1 / this.size.y);
    for (const reach of [1, 2]) {
      this.draw(renderer, this.blur, this.targets[0].texture, this.targets[1], reach / width, 0);
      this.draw(renderer, this.blur, this.targets[1].texture, this.targets[0], 0, reach / height);
    }
    const { autoClear } = renderer;
    renderer.autoClear = false;
    this.draw(renderer, this.add, this.targets[0].texture, null, 0, 0);
    renderer.autoClear = autoClear;
  }

  dispose(): void {
    this.picture.dispose();
    this.targets.forEach(target => target.dispose());
    [this.bright, this.blur, this.add].forEach(material => material.dispose());
    this.quad.dispose();
  }

  private resize(renderer: THREE.WebGLRenderer): void {
    const { x, y } = this.size;
    renderer.getDrawingBufferSize(this.size);
    if (this.size.x === x && this.size.y === y) return;
    this.picture.dispose();
    this.picture = new THREE.FramebufferTexture(this.size.x, this.size.y);
    this.picture.minFilter = THREE.LinearFilter;
    this.picture.magFilter = THREE.LinearFilter;
    this.targets.forEach(target => target.setSize(Math.ceil(this.size.x / SHRINK), Math.ceil(this.size.y / SHRINK)));
  }

  private draw(renderer: THREE.WebGLRenderer, material: THREE.ShaderMaterial, image: THREE.Texture, target: THREE.WebGLRenderTarget | null, x: number, y: number): void {
    material.uniforms.image.value = image;
    (material.uniforms.texel.value as THREE.Vector2).set(x, y);
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }
}

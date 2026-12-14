import * as THREE from 'three';

// -----------------------------------------------------------------------------
// Shared Procedural Soft Textures (zero opaque discs / zero hard geometric edges)
// -----------------------------------------------------------------------------

export function createSoftGlowTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const c = size * 0.5;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.18, 'rgba(255, 255, 255, 0.85)');
  grad.addColorStop(0.42, 'rgba(255, 255, 255, 0.36)');
  grad.addColorStop(0.72, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function createSpectralFeatherTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.clearRect(0, 0, w, h);

  // Soft ethereal plume silhouette with translucent edges
  const cx = w * 0.5;
  const grad = ctx.createRadialGradient(cx, h * 0.48, 2, cx, h * 0.5, w * 0.52);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.96)');
  grad.addColorStop(0.45, 'rgba(226, 212, 255, 0.72)');
  grad.addColorStop(0.82, 'rgba(192, 132, 252, 0.28)');
  grad.addColorStop(1.0, 'rgba(168, 85, 247, 0.0)');

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.04);
  ctx.quadraticCurveTo(w * 0.90, h * 0.32, w * 0.74, h * 0.78);
  ctx.quadraticCurveTo(w * 0.56, h * 0.94, cx, h * 0.97);
  ctx.quadraticCurveTo(w * 0.44, h * 0.94, w * 0.26, h * 0.78);
  ctx.quadraticCurveTo(w * 0.10, h * 0.32, cx, h * 0.04);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  // Delicate luminous rachis spine
  const spineGrad = ctx.createLinearGradient(cx, h * 0.08, cx, h * 0.96);
  spineGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  spineGrad.addColorStop(0.25, 'rgba(248, 250, 252, 0.90)');
  spineGrad.addColorStop(0.75, 'rgba(224, 231, 255, 0.70)');
  spineGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
  ctx.strokeStyle = spineGrad;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(cx, h * 0.08);
  ctx.lineTo(cx, h * 0.95);
  ctx.stroke();

  // Subtle barb wisps
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.32)';
  ctx.lineWidth = 1.0;
  for (let i = 0; i < 8; i++) {
    const y = h * (0.20 + i * 0.085);
    const span = (1 - Math.abs(i - 3.5) / 4.8) * (w * 0.30);
    ctx.beginPath();
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx + span * 0.55, y - 4, cx + span, y - 9);
    ctx.moveTo(cx, y);
    ctx.quadraticCurveTo(cx - span * 0.55, y - 4, cx - span, y - 9);
    ctx.stroke();
  }
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// -----------------------------------------------------------------------------
// Soft Radial Wave Shader (thin translucent pulse, terrain always visible)
// -----------------------------------------------------------------------------

export interface SoftWaveShaderUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uProgress: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uWidth: THREE.IUniform<number>;
  uSeed: THREE.IUniform<number>;
}

const SOFT_WAVE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SOFT_WAVE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uCoreColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uWidth;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    if (r > 1.0) discard;

    float ang = atan(p.y, p.x);
    float wisp = 0.025 * sin(ang * 5.0 + uSeed) + 0.015 * cos(ang * 7.0 - uSeed * 1.3 + uProgress * 4.0);
    float targetR = mix(0.16, 0.88, uProgress) + wisp;
    float dist = abs(r - targetR);
    float band = exp(-pow(dist / max(0.015, uWidth), 2.0));
    float innerTail = smoothstep(targetR - uWidth * 2.4, targetR, r) * (1.0 - smoothstep(targetR, targetR + uWidth * 1.4, r));
    float angFade = 0.72 + 0.28 * sin(ang * 3.0 + uSeed * 2.1 + uProgress * 3.0);

    float intensity = (band * 0.85 + innerTail * 0.28) * angFade * (1.0 - smoothstep(0.84, 1.0, r));
    float alpha = clamp(intensity * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = mix(uColor, uCoreColor, smoothstep(0.45, 0.95, band));
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createSoftWaveRingMaterial(
  colorHex: number,
  coreColorHex: number,
  opacity = 0.75,
  width = 0.065,
  seed = 0
): { material: THREE.ShaderMaterial; uniforms: SoftWaveShaderUniforms } {
  const uniforms: SoftWaveShaderUniforms = {
    uColor: { value: new THREE.Color(colorHex) },
    uCoreColor: { value: new THREE.Color(coreColorHex) },
    uProgress: { value: 0 },
    uOpacity: { value: opacity },
    uWidth: { value: width },
    uSeed: { value: seed }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: SOFT_WAVE_VERT,
    fragmentShader: SOFT_WAVE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return { material, uniforms };
}

// -----------------------------------------------------------------------------
// Traveling Energy Line Shader & Sinuous Ribbon Geometry
// -----------------------------------------------------------------------------

export interface TravelingLineUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uHeadColor: THREE.IUniform<THREE.Color>;
  uProgress: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uTailLen: THREE.IUniform<number>;
}

const ENERGY_LINE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENERGY_LINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uHeadColor;
  uniform float uProgress;
  uniform float uOpacity;
  uniform float uTailLen;
  varying vec2 vUv;

  void main() {
    float head = mix(-0.10, 1.22, uProgress);
    float d = head - vUv.x;
    if (d < -0.04 || d > uTailLen) discard;

    float alongMask = d < 0.0
      ? smoothstep(-0.04, 0.0, d)
      : pow(max(0.0, 1.0 - d / max(0.05, uTailLen)), 1.65);

    // Taper smoothly at path ends
    float endTaper = smoothstep(0.0, 0.12, vUv.x) * (1.0 - smoothstep(0.84, 1.0, vUv.x));
    // Soft luminous cross-section across ribbon width
    float cross = pow(sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), 1.6);

    float hotHead = exp(-pow(max(0.0, d) / (uTailLen * 0.24), 2.0));
    float alpha = clamp(alongMask * endTaper * cross * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = mix(uColor, uHeadColor, hotHead * 0.85);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createTravelingEnergyLineMaterial(
  colorHex: number,
  headColorHex: number,
  opacity = 0.9,
  tailLen = 0.56
): { material: THREE.ShaderMaterial; uniforms: TravelingLineUniforms } {
  const uniforms: TravelingLineUniforms = {
    uColor: { value: new THREE.Color(colorHex) },
    uHeadColor: { value: new THREE.Color(headColorHex) },
    uProgress: { value: 0 },
    uOpacity: { value: opacity },
    uTailLen: { value: tailLen }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ENERGY_LINE_VERT,
    fragmentShader: ENERGY_LINE_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return { material, uniforms };
}

/**
 * Builds a slender 3D ribbon following an organic curved path through `points`,
 * oriented upward/tilted so it reads crisply from top-down isometric view without flat blotches.
 */
export function buildSinuousEnergyLineGeo(
  points: THREE.Vector3[],
  baseHalfWidth: number,
  segments = 22
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    curve.getPoint(t, pt);
    curve.getTangent(t, tan);

    side.crossVectors(tan, up);
    if (side.lengthSq() < 1e-5) {
      side.set(1, 0, 0);
    } else {
      side.normalize();
    }

    // Taper width organically toward both tips
    const wEnv = Math.sin(t * Math.PI);
    const hw = baseHalfWidth * (0.28 + 0.72 * Math.pow(wEnv, 0.65));

    positions.push(pt.x - side.x * hw, pt.y + hw * 0.18, pt.z - side.z * hw);
    uvs.push(t, 0);
    positions.push(pt.x + side.x * hw, pt.y + hw * 0.18, pt.z + side.z * hw);
    uvs.push(t, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// -----------------------------------------------------------------------------
// Flowing Orbital Curse Filaments (thin translucent 3D wisps — no ground disc!)
// -----------------------------------------------------------------------------

export interface CurseWispOrbitUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uColor: THREE.IUniform<THREE.Color>;
  uAccentColor: THREE.IUniform<THREE.Color>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uPulse: THREE.IUniform<number>;
}

const CURSE_WISP_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uAccentColor;
  uniform float uTime;
  uniform float uOpacity;
  uniform float uPulse;
  varying vec2 vUv;

  void main() {
    float waveA = 0.5 + 0.5 * sin(vUv.x * 12.56637 - uTime * 4.2);
    float waveB = 0.5 + 0.5 * sin(vUv.x * 18.84955 + uTime * 2.8);
    float ribbonFade = pow(sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), 1.45);
    float wispBreak = smoothstep(0.18, 0.92, waveA * 0.65 + waveB * 0.35 + uPulse * 0.45);
    float alpha = clamp(ribbonFade * wispBreak * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = mix(uColor, uAccentColor, pow(waveA, 2.0) * 0.72 + uPulse * 0.35);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createCurseWispOrbitMaterial(
  colorHex = 0xa855f7,
  accentColorHex = 0xe2e8f0
): { material: THREE.ShaderMaterial; uniforms: CurseWispOrbitUniforms } {
  const uniforms: CurseWispOrbitUniforms = {
    uColor: { value: new THREE.Color(colorHex) },
    uAccentColor: { value: new THREE.Color(accentColorHex) },
    uTime: { value: 0 },
    uOpacity: { value: 0.65 },
    uPulse: { value: 0 }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ENERGY_LINE_VERT,
    fragmentShader: CURSE_WISP_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return { material, uniforms };
}

export function buildCurseOrbitalFilamentGeo(
  radius = 1.0,
  bandHeight = 0.14,
  waveAmp = 0.12,
  waveFreq = 3,
  segments = 44
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = u * Math.PI * 2;
    const r = radius * (1 + Math.sin(ang * 2) * 0.06);
    const yWave = Math.sin(ang * waveFreq) * waveAmp;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;

    positions.push(x * 0.96, yWave - bandHeight * 0.5, z * 0.96);
    uvs.push(u, 0);
    positions.push(x * 1.04, yWave + bandHeight * 0.5, z * 1.04);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// -----------------------------------------------------------------------------
// Dynamic Fiery Sword Trail (samples real live swordBase -> swordTip motion)
// -----------------------------------------------------------------------------

export interface SwordTrailSample {
  base: THREE.Vector3;
  tip: THREE.Vector3;
  age: number;
}

export interface SwordTrailUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uEdgeColor: THREE.IUniform<THREE.Color>;
}

const SWORD_TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SWORD_TRAIL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uEdgeColor;
  varying vec2 vUv;

  void main() {
    // vUv.x: 0 = live blade leading edge, 1 = fading tail
    // vUv.y: 0 = sword base/hilt, 1 = blade tip
    float trailFade = pow(max(0.0, 1.0 - vUv.x), 1.55);
    float bladeWeight = smoothstep(0.0, 0.22, vUv.y) * (1.0 - smoothstep(0.90, 1.0, vUv.y));
    float tipBias = pow(clamp(vUv.y, 0.0, 1.0), 0.72);

    // Living flame licks & ember breakup along the cooling tail
    float lickA = sin(vUv.y * 15.0 - vUv.x * 11.0 + uTime * 22.0);
    float lickB = cos(vUv.y * 9.0 + vUv.x * 16.0 - uTime * 17.0);
    float flameTurbulence = 0.76 + 0.24 * (lickA * 0.6 + lickB * 0.4);
    float tailBreakup = smoothstep(vUv.x * 0.85, vUv.x * 0.85 + 0.35, 0.55 + 0.45 * lickA);

    float alpha = trailFade * bladeWeight * (0.35 + 0.65 * tipBias) * flameTurbulence * mix(1.0, tailBreakup, vUv.x);
    alpha = clamp(alpha * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    float heat = clamp((1.0 - vUv.x * 1.15) * (0.45 + 0.55 * vUv.y), 0.0, 1.0);
    vec3 col = mix(uEdgeColor, uMidColor, smoothstep(0.08, 0.52, heat));
    col = mix(col, uCoreColor, smoothstep(0.55, 0.96, heat));
    gl_FragColor = vec4(col, alpha);
  }
`;

export const MAX_FIRE_SWORD_TRAIL_SAMPLES = 16;

export class DynamicSwordTrail {
  public readonly mesh: THREE.Mesh;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;
  public readonly uniforms: SwordTrailUniforms;
  public readonly samples: SwordTrailSample[] = [];
  private readonly maxSamples: number;
  private readonly positions: Float32Array;
  private readonly uvs: Float32Array;
  private readonly maxAgeSec = 0.19;
  private sampleAccum = 0;

  constructor(maxSamples = MAX_FIRE_SWORD_TRAIL_SAMPLES) {
    this.maxSamples = maxSamples;
    this.positions = new Float32Array(maxSamples * 2 * 3);
    this.uvs = new Float32Array(maxSamples * 2 * 2);

    const indices: number[] = [];
    for (let i = 0; i < maxSamples - 1; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    const uvAttr = new THREE.BufferAttribute(this.uvs, 2);
    uvAttr.setUsage(THREE.DynamicDrawUsage);

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('uv', uvAttr);
    this.geometry.setIndex(indices);
    this.geometry.setDrawRange(0, 0);

    this.uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.94 },
      uCoreColor: { value: new THREE.Color(0xfffbeb) },
      uMidColor: { value: new THREE.Color(0xff7b00) },
      uEdgeColor: { value: new THREE.Color(0xdc2626) }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: SWORD_TRAIL_VERT,
      fragmentShader: SWORD_TRAIL_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'FireDemon_DynamicSwordTrail';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 18;
    this.mesh.visible = false;
  }

  public reset(): void {
    this.samples.length = 0;
    this.sampleAccum = 0;
    this.geometry.setDrawRange(0, 0);
    this.mesh.visible = false;
  }

  public step(
    dt: number,
    time: number,
    isSwinging: boolean,
    swordBaseWorld: THREE.Vector3 | null,
    swordTipWorld: THREE.Vector3 | null,
    opacityScale = 1.0
  ): void {
    this.uniforms.uTime.value = time;
    this.uniforms.uOpacity.value = 0.94 * opacityScale;

    for (let i = this.samples.length - 1; i >= 0; i--) {
      this.samples[i].age += dt;
      // Subtle organic upward flame drift on older trail samples
      this.samples[i].base.y += dt * 4.5;
      this.samples[i].tip.y += dt * 8.5;
      if (this.samples[i].age >= this.maxAgeSec) {
        this.samples.splice(i, 1);
      }
    }

    if (isSwinging && swordBaseWorld && swordTipWorld) {
      this.sampleAccum += dt;
      const latest = this.samples[0];
      const movedEnough =
        !latest ||
        latest.tip.distanceToSquared(swordTipWorld) > 1.2 ||
        this.sampleAccum >= 0.016;

      if (movedEnough) {
        this.sampleAccum = 0;
        this.samples.unshift({
          base: swordBaseWorld.clone(),
          tip: swordTipWorld.clone(),
          age: 0
        });
        if (this.samples.length > this.maxSamples) {
          this.samples.length = this.maxSamples;
        }
      } else if (latest) {
        // Keep the live leading edge locked tightly to the actual blade position every frame
        latest.base.copy(swordBaseWorld);
        latest.tip.copy(swordTipWorld);
        latest.age = 0;
      }
    } else {
      this.sampleAccum = 0;
    }

    const count = this.samples.length;
    if (count < 2) {
      this.geometry.setDrawRange(0, 0);
      this.mesh.visible = false;
      return;
    }

    for (let i = 0; i < count; i++) {
      const s = this.samples[i];
      const uAge = Math.min(1, s.age / this.maxAgeSec);
      const pIdx = i * 6;
      this.positions[pIdx] = s.base.x;
      this.positions[pIdx + 1] = s.base.y;
      this.positions[pIdx + 2] = s.base.z;
      this.positions[pIdx + 3] = s.tip.x;
      this.positions[pIdx + 4] = s.tip.y;
      this.positions[pIdx + 5] = s.tip.z;

      const uIdx = i * 4;
      this.uvs[uIdx] = uAge;
      this.uvs[uIdx + 1] = 0;
      this.uvs[uIdx + 2] = uAge;
      this.uvs[uIdx + 3] = 1;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.attributes.uv as THREE.BufferAttribute).needsUpdate = true;
    this.geometry.setDrawRange(0, (count - 1) * 6);
    this.mesh.visible = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}

// -----------------------------------------------------------------------------
// Translucent Fiery Energy Ribbon / Flame Arc Shader (for Ruptura Infernal & Slam)
// -----------------------------------------------------------------------------

export interface FlameEnergyUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uCoreColor: THREE.IUniform<THREE.Color>;
  uMidColor: THREE.IUniform<THREE.Color>;
  uOuterColor: THREE.IUniform<THREE.Color>;
  uSeed: THREE.IUniform<number>;
}

const FLAME_ARC_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uCoreColor;
  uniform vec3 uMidColor;
  uniform vec3 uOuterColor;
  uniform float uSeed;
  varying vec2 vUv;

  void main() {
    // vUv.x: 0..1 along arc / curve, vUv.y: 0 (base) -> 1 (flame tip)
    float archMask = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
    float lick = 0.5 + 0.5 * sin(vUv.x * 16.0 - uTime * 15.0 + uSeed)
                     * cos(vUv.x * 9.0 + uTime * 11.0 - uSeed * 0.7);
    float flameHeight = mix(0.48, 1.0, archMask) * (0.72 + 0.28 * lick);
    float vertMask = smoothstep(0.0, 0.16, vUv.y) * (1.0 - smoothstep(flameHeight * 0.45, flameHeight, vUv.y));

    float alpha = clamp(pow(archMask, 0.65) * vertMask * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    float heat = (1.0 - vUv.y * 0.85) * (0.55 + 0.45 * archMask);
    vec3 col = mix(uOuterColor, uMidColor, smoothstep(0.15, 0.55, heat));
    col = mix(col, uCoreColor, smoothstep(0.58, 0.96, heat));
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createFlameEnergyArcMaterial(
  coreColorHex = 0xfffbeb,
  midColorHex = 0xff7b00,
  outerColorHex = 0xdc2626,
  seed = 0
): { material: THREE.ShaderMaterial; uniforms: FlameEnergyUniforms } {
  const uniforms: FlameEnergyUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.9 },
    uCoreColor: { value: new THREE.Color(coreColorHex) },
    uMidColor: { value: new THREE.Color(midColorHex) },
    uOuterColor: { value: new THREE.Color(outerColorHex) },
    uSeed: { value: seed }
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: ENERGY_LINE_VERT,
    fragmentShader: FLAME_ARC_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  return { material, uniforms };
}

/**
 * Builds an organic forward-swept 3D fiery energy arc ribbon (used for Ruptura Infernal
 * crests and Corte Devastador flame arcs) — zero blocky cylinders or flat cones.
 */
export function buildSweptFlameArcGeo(
  innerR: number,
  outerR: number,
  arcAngle: number,
  height: number,
  forwardLean: number,
  segments = 24
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = -arcAngle * 0.5 + u * arcAngle;
    const env = Math.sin(u * Math.PI);
    const r0 = THREE.MathUtils.lerp(outerR * 0.92, innerR, env);
    const r1 = outerR + env * forwardLean;

    const ca = Math.cos(ang);
    const sa = Math.sin(ang);

    // Base edge near unit / ground
    positions.push(ca * r0, 1.5 + env * height * 0.14, sa * r0);
    uvs.push(u, 0);

    // Curling incandescent upper flame crest
    positions.push(ca * r1, 2.0 + env * height, sa * r1);
    uvs.push(u, 1);
  }

  for (let i = 0; i < segments; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

// -----------------------------------------------------------------------------
// Dynamic 3D Magic Puppet Threads (zero per-frame allocations)
// -----------------------------------------------------------------------------

export interface PuppetThreadUniforms {
  [uniform: string]: THREE.IUniform<unknown>;
  uTime: THREE.IUniform<number>;
  uOpacity: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
  uPulseColor: THREE.IUniform<THREE.Color>;
  uExtend: THREE.IUniform<number>;
}

const PUPPET_THREAD_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColor;
  uniform vec3 uPulseColor;
  uniform float uExtend;
  varying vec2 vUv;

  void main() {
    if (vUv.x > uExtend) discard;
    float headFade = 1.0 - smoothstep(max(0.0, uExtend - 0.12), uExtend + 0.01, vUv.x);
    float endSoft = smoothstep(0.0, 0.045, vUv.x) * (1.0 - smoothstep(0.93, 1.0, vUv.x));
    float ySin = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    float sheath = pow(ySin, 0.95);
    float core = pow(ySin, 2.25);

    // Dual-harmonic traveling control beads moving from puppeteer fingers to target
    float beadA = pow(0.5 + 0.5 * sin(vUv.x * 19.0 - uTime * 11.5), 3.2);
    float beadB = pow(0.5 + 0.5 * sin(vUv.x * 9.5 - uTime * 6.4 + 1.4), 2.2);
    float pulse = clamp(beadA * 0.72 + beadB * 0.45, 0.0, 1.0);

    // Subtle luminous anchor tension flare near hands & puppetized victim
    float startFlare = exp(-vUv.x * 14.0) * 0.45;
    float endFlare = exp(-max(0.0, uExtend - vUv.x) * 14.0) * 0.50;
    float flare = startFlare + endFlare;

    float strandIntensity = sheath * 0.42 + core * (0.68 + 0.55 * pulse + flare);
    float alpha = clamp(strandIntensity * endSoft * headFade * uOpacity, 0.0, 1.0);
    if (alpha < 0.01) discard;

    vec3 col = mix(uColor, uPulseColor, clamp(pulse * 0.78 + core * 0.35 + flare * 0.45, 0.0, 1.0));
    gl_FragColor = vec4(col, alpha);
  }
`;

export class DynamicPuppetThreadRibbon {
  public readonly mesh: THREE.Mesh;
  public readonly geometry: THREE.BufferGeometry;
  public readonly material: THREE.ShaderMaterial;
  public readonly uniforms: PuppetThreadUniforms;
  private readonly segments: number;
  private readonly positions: Float32Array;
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpPt = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);

  constructor(segments = 16, baseColorHex = 0xa855f7, pulseColorHex = 0xf5d0fe) {
    this.segments = segments;
    const vertCount = (segments + 1) * 2;
    this.positions = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const u = i / segments;
      uvs[i * 4] = u;
      uvs[i * 4 + 1] = 0;
      uvs[i * 4 + 2] = u;
      uvs[i * 4 + 3] = 1;
    }
    for (let i = 0; i < segments; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }

    const posAttr = new THREE.BufferAttribute(this.positions, 3);
    posAttr.setUsage(THREE.DynamicDrawUsage);
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', posAttr);
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    this.geometry.setIndex(indices);

    this.uniforms = {
      uTime: { value: 0 },
      uOpacity: { value: 0.90 },
      uColor: { value: new THREE.Color(baseColorHex) },
      uPulseColor: { value: new THREE.Color(pulseColorHex) },
      uExtend: { value: 1.0 }
    };

    this.material = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: ENERGY_LINE_VERT,
      fragmentShader: PUPPET_THREAD_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });

    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.name = 'Puppeteer_DynamicThread';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 19;
    this.mesh.visible = false;
  }

  public update(
    start: THREE.Vector3,
    end: THREE.Vector3,
    timeSec: number,
    halfWidth: number,
    arcLift: number,
    lateralSway: number,
    phase: number,
    extendProgress = 1.0,
    opacity = 0.90
  ): void {
    this.uniforms.uTime.value = timeSec + phase;
    this.uniforms.uExtend.value = Math.min(1, Math.max(0.01, extendProgress));
    this.uniforms.uOpacity.value = opacity;

    this.tmpDir.subVectors(end, start);
    if (this.tmpDir.lengthSq() < 1e-4) {
      this.mesh.visible = false;
      return;
    }

    this.tmpSide.crossVectors(this.tmpDir, this.worldUp);
    if (this.tmpSide.lengthSq() < 1e-4) {
      this.tmpSide.set(1, 0, 0);
    } else {
      this.tmpSide.normalize();
    }

    for (let i = 0; i <= this.segments; i++) {
      const t = i / this.segments;
      const arch = Math.sin(t * Math.PI);
      const wave1 = Math.sin(t * Math.PI * 3.0 - timeSec * 7.6 + phase) * 0.72;
      const wave2 = Math.sin(t * Math.PI * 7.0 - timeSec * 14.5 + phase * 1.7) * 0.28;
      const wave = (wave1 + wave2) * arch * lateralSway;
      const yArc =
        arch * arcLift +
        Math.cos(t * Math.PI * 2.0 + timeSec * 5.2 + phase) * arch * (arcLift * 0.16) +
        Math.sin(t * Math.PI * 5.0 - timeSec * 11.0 + phase) * arch * (arcLift * 0.06);

      this.tmpPt.copy(start).lerp(end, t);
      this.tmpPt.y += yArc;
      this.tmpPt.addScaledVector(this.tmpSide, wave);

      const pulseTaper = 1.0 + 0.16 * Math.sin(t * Math.PI * 4.0 - timeSec * 10.5 + phase) * arch;
      const hw = halfWidth * (0.40 + 0.60 * arch) * pulseTaper;
      const pIdx = i * 6;
      this.positions[pIdx] = this.tmpPt.x - this.tmpSide.x * hw;
      this.positions[pIdx + 1] = this.tmpPt.y + hw * 0.28;
      this.positions[pIdx + 2] = this.tmpPt.z - this.tmpSide.z * hw;
      this.positions[pIdx + 3] = this.tmpPt.x + this.tmpSide.x * hw;
      this.positions[pIdx + 4] = this.tmpPt.y - hw * 0.28;
      this.positions[pIdx + 5] = this.tmpPt.z + this.tmpSide.z * hw;
    }

    (this.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    this.mesh.visible = true;
  }

  public dispose(): void {
    this.geometry.dispose();
    this.material.dispose();
  }
}


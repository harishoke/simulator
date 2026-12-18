import * as THREE from 'three';
import { clamp01 } from './math';

export type ParticleKind = 'smoke' | 'dust' | 'spark' | 'exhaust';

interface Particle {
  alive: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  grow: number;
  drag: number;
  gravity: number;
  r: number;
  g: number;
  b: number;
  a: number;
}

const MAX_PARTICLES = 600;

const KIND_PRESETS: Record<ParticleKind, {
  count: number;
  life: [number, number];
  size: [number, number];
  grow: number;
  speed: [number, number];
  spread: number;
  up: [number, number];
  drag: number;
  gravity: number;
  color: [number, number, number];
  opacity: number;
}> = {
  smoke: {
    count: 3, life: [0.7, 1.4], size: [0.5, 1.1], grow: 2.4,
    speed: [0.5, 1.8], spread: 0.6, up: [0.4, 1.2], drag: 1.8, gravity: -0.3,
    color: [0.82, 0.82, 0.85], opacity: 0.5,
  },
  dust: {
    count: 4, life: [0.5, 1.1], size: [0.4, 0.9], grow: 2.8,
    speed: [1.0, 3.0], spread: 1.2, up: [0.3, 1.0], drag: 2.2, gravity: -0.15,
    color: [0.72, 0.62, 0.46], opacity: 0.55,
  },
  spark: {
    count: 8, life: [0.15, 0.45], size: [0.06, 0.14], grow: -0.5,
    speed: [3.0, 8.0], spread: 2.5, up: [1.0, 4.0], drag: 0.5, gravity: 9.8,
    color: [1.0, 0.75, 0.25], opacity: 1.0,
  },
  exhaust: {
    count: 1, life: [0.4, 0.9], size: [0.15, 0.35], grow: 1.8,
    speed: [0.3, 0.8], spread: 0.15, up: [0.2, 0.6], drag: 1.2, gravity: -0.5,
    color: [0.35, 0.35, 0.38], opacity: 0.35,
  },
};

export class ParticleSystem {
  readonly points: THREE.Points;
  private particles: Particle[] = [];
  private positions: Float32Array;
  private colors: Float32Array;
  private sizes: Float32Array;
  private alphas: Float32Array;
  private geometry: THREE.BufferGeometry;
  private cursor = 0;

  constructor() {
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.sizes = new Float32Array(MAX_PARTICLES);
    this.alphas = new Float32Array(MAX_PARTICLES);

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        alive: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
        life: 0, maxLife: 1, size: 0, grow: 0, drag: 0, gravity: 0,
        r: 1, g: 1, b: 1, a: 0,
      });
      this.positions[i * 3 + 1] = -9999;
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.geometry.setAttribute('size', new THREE.BufferAttribute(this.sizes, 1));
    this.geometry.setAttribute('alpha', new THREE.BufferAttribute(this.alphas, 1));

    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexColors: true,
      blending: THREE.NormalBlending,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float size;
        attribute float alpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;
        void main() {
          vColor = color;
          vAlpha = alpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = size * uPixelRatio * (300.0 / -mv.z);
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(uv);
          if (d > 0.5) discard;
          float soft = smoothstep(0.5, 0.15, d);
          gl_FragColor = vec4(vColor, vAlpha * soft);
        }
      `,
    });

    this.points = new THREE.Points(this.geometry, material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;
  }

  emit(kind: ParticleKind, x: number, y: number, z: number, dirX: number, dirZ: number, intensity = 1): void {
    const preset = KIND_PRESETS[kind];
    const count = Math.max(1, Math.round(preset.count * intensity));
    for (let i = 0; i < count; i++) {
      const p = this.particles[this.cursor];
      this.cursor = (this.cursor + 1) % MAX_PARTICLES;
      const angle = Math.random() * Math.PI * 2;
      const spread = Math.random() * preset.spread;
      const speed = preset.speed[0] + Math.random() * (preset.speed[1] - preset.speed[0]);
      p.alive = true;
      p.x = x + (Math.random() - 0.5) * 0.3;
      p.y = y + Math.random() * 0.2;
      p.z = z + (Math.random() - 0.5) * 0.3;
      p.vx = dirX * speed * 0.3 + Math.cos(angle) * spread;
      p.vy = preset.up[0] + Math.random() * (preset.up[1] - preset.up[0]);
      p.vz = dirZ * speed * 0.3 + Math.sin(angle) * spread;
      p.maxLife = preset.life[0] + Math.random() * (preset.life[1] - preset.life[0]);
      p.life = p.maxLife;
      p.size = preset.size[0] + Math.random() * (preset.size[1] - preset.size[0]);
      p.grow = preset.grow;
      p.drag = preset.drag;
      p.gravity = preset.gravity;
      p.r = preset.color[0];
      p.g = preset.color[1];
      p.b = preset.color[2];
      p.a = preset.opacity;
    }
  }

  update(dt: number): void {
    const pos = this.positions;
    const col = this.colors;
    const siz = this.sizes;
    const alp = this.alphas;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.alive) {
        alp[i] = 0;
        pos[i * 3 + 1] = -9999;
        continue;
      }
      p.life -= dt;
      if (p.life <= 0) {
        p.alive = false;
        alp[i] = 0;
        pos[i * 3 + 1] = -9999;
        continue;
      }
      const dragFactor = Math.max(0, 1 - p.drag * dt);
      p.vx *= dragFactor;
      p.vz *= dragFactor;
      p.vy = p.vy * dragFactor - p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.size = Math.max(0.01, p.size + p.grow * dt);

      const t = clamp01(p.life / p.maxLife);
      pos[i * 3] = p.x;
      pos[i * 3 + 1] = p.y;
      pos[i * 3 + 2] = p.z;
      col[i * 3] = p.r;
      col[i * 3 + 1] = p.g;
      col[i * 3 + 2] = p.b;
      siz[i] = p.size;
      alp[i] = p.a * t;
    }

    (this.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('size') as THREE.BufferAttribute).needsUpdate = true;
    (this.geometry.getAttribute('alpha') as THREE.BufferAttribute).needsUpdate = true;
  }
}

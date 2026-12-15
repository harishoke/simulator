import * as THREE from 'three';
import { MAP_SIZE, TIME_SCALE } from './config';
import { clamp01, lerp, smoothstep } from '../core/math';
import { Rng } from '../core/rand';

const SKY_VERTEX = `
varying vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

const SKY_FRAGMENT = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uNight;
varying vec3 vWorld;

void main() {
  vec3 dir = normalize(vWorld);
  float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 color = mix(uHorizon, uZenith, pow(smoothstep(0.46, 1.0, h), 0.8));
  float sun = max(dot(dir, normalize(uSunDir)), 0.0);
  color += uSunColor * pow(sun, 220.0) * (1.0 - uNight * 0.85);
  color += uSunColor * pow(sun, 8.0) * 0.16 * (1.0 - uNight);
  float haze = smoothstep(0.545, 0.46, h);
  color = mix(color, uHorizon * 1.06, haze * 0.55);
  gl_FragColor = vec4(color, 1.0);
}
`;

export class Sky {
  readonly group = new THREE.Group();
  readonly sunLight: THREE.DirectionalLight;
  readonly ambient: THREE.HemisphereLight;
  private dome: THREE.Mesh;
  private material: THREE.ShaderMaterial;
  private stars: THREE.Points;
  private starMaterial: THREE.PointsMaterial;
  private fog: THREE.FogExp2;
  hours = 8.4;

  constructor() {
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color('#2f6fb5') },
        uHorizon: { value: new THREE.Color('#bcd7e8') },
        uSunColor: { value: new THREE.Color('#fff1cf') },
        uSunDir: { value: new THREE.Vector3(0.4, 0.8, 0.3) },
        uNight: { value: 0 },
      },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });

    this.dome = new THREE.Mesh(new THREE.SphereGeometry(MAP_SIZE * 1.35, 32, 20), this.material);
    this.dome.frustumCulled = false;
    this.group.add(this.dome);

    this.sunLight = new THREE.DirectionalLight('#fff0d2', 2.1);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 620;
    this.sunLight.shadow.camera.left = -190;
    this.sunLight.shadow.camera.right = 190;
    this.sunLight.shadow.camera.top = 190;
    this.sunLight.shadow.camera.bottom = -190;
    this.sunLight.shadow.bias = -0.0006;
    this.group.add(this.sunLight);
    this.group.add(this.sunLight.target);

    this.ambient = new THREE.HemisphereLight('#cfe3f2', '#54483a', 0.85);
    this.group.add(this.ambient);

    this.fog = new THREE.FogExp2('#bcd7e8', 0.00019);

    const rng = new Rng(31337);
    const count = 1400;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const u = rng.next() * 2 - 1;
      const theta = rng.next() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const radius = MAP_SIZE * 1.15;
      positions[i * 3] = Math.cos(theta) * r * radius;
      positions[i * 3 + 1] = Math.abs(u) * radius * 0.9 + 120;
      positions[i * 3 + 2] = Math.sin(theta) * r * radius;
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.starMaterial = new THREE.PointsMaterial({
      color: '#fdf6e3',
      size: 9,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.stars = new THREE.Points(starGeometry, this.starMaterial);
    this.stars.frustumCulled = false;
    this.group.add(this.stars);

    this.setHours(this.hours);
  }

  get nightFactor(): number {
    return this.nightFactorFor(this.hours);
  }

  private nightFactorFor(hours: number): number {
    const elevation = this.sunElevation(hours);
    return clamp01(smoothstep(0.12, -0.16, elevation));
  }

  private sunElevation(hours: number): number {
    const angle = ((hours - 6) / 12) * Math.PI;
    return Math.sin(angle);
  }

  sunDirection(hours: number, target = new THREE.Vector3()): THREE.Vector3 {
    const angle = ((hours - 6) / 12) * Math.PI;
    return target.set(Math.cos(angle) * 0.85, Math.sin(angle), Math.cos(angle) * 0.22 + 0.32).normalize();
  }

  setHours(hours: number): void {
    this.hours = ((hours % 24) + 24) % 24;
    const night = this.nightFactorFor(this.hours);
    const elevation = this.sunElevation(this.hours);
    const direction = this.sunDirection(this.hours);
    const daylight = clamp01(smoothstep(-0.14, 0.2, elevation));

    const zenithDay = new THREE.Color('#2f6fb5');
    const zenithDusk = new THREE.Color('#3c4a75');
    const zenithNight = new THREE.Color('#050a18');
    const horizonDay = new THREE.Color('#c3dcea');
    const horizonDusk = new THREE.Color('#e8a06a');
    const horizonNight = new THREE.Color('#111a2e');

    const zenith = zenithNight.clone().lerp(zenithDay, daylight);
    zenith.lerp(zenithDusk, clamp01(1 - Math.abs(elevation) * 4) * 0.7);
    const horizon = horizonNight.clone().lerp(horizonDay, daylight);
    horizon.lerp(horizonDusk, clamp01(1 - Math.abs(elevation) * 3.4) * 0.75);

    const uniforms = this.material.uniforms;
    (uniforms.uZenith.value as THREE.Color).copy(zenith);
    (uniforms.uHorizon.value as THREE.Color).copy(horizon);
    (uniforms.uSunDir.value as THREE.Vector3).copy(direction);
    uniforms.uNight.value = night;

    this.sunLight.position.set(
      direction.x * 420,
      Math.max(30, direction.y * 420),
      direction.z * 420,
    );
    this.sunLight.intensity = lerp(0.06, 2.5, daylight);
    this.sunLight.color.setRGB(
      lerp(0.55, 1, daylight),
      lerp(0.62, 0.95, daylight),
      lerp(0.85, 0.84, daylight),
    );
    this.ambient.intensity = lerp(0.18, 0.95, daylight);
    this.ambient.color.copy(horizon).lerp(new THREE.Color('#b9d7ee'), 0.5);
    this.ambient.groundColor.setRGB(lerp(0.04, 0.33, daylight), lerp(0.05, 0.28, daylight), lerp(0.09, 0.2, daylight));
    this.starMaterial.opacity = night;
    this.fog.color.copy(horizon);
    this.fog.density = lerp(0.00042, 0.00016, daylight);
    this.dome.position.set(0, 0, 0);
  }

  update(dt: number, focus: THREE.Vector3): void {
    const before = this.hours;
    this.hours = (this.hours + (dt * 24) / (TIME_SCALE * 24)) % 24;
    if (Math.abs(this.hours - before) > 1e-5) this.setHours(this.hours);
    this.dome.position.copy(focus);
    this.stars.position.copy(focus);
    this.sunLight.target.position.copy(focus);
    this.sunLight.target.updateMatrixWorld();
    const sun = this.sunDirection(this.hours);
    this.sunLight.position.set(
      focus.x + sun.x * 330,
      focus.y + Math.max(24, sun.y * 330),
      focus.z + sun.z * 330,
    );
  }

  get fogEffect(): THREE.FogExp2 {
    return this.fog;
  }

  clockLabel(): string {
    const h = Math.floor(this.hours);
    const m = Math.floor((this.hours - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}

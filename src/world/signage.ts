import * as THREE from 'three';
import type { RoadNetwork } from './roads';
import type { Surface } from './terrain';
import { Rng } from '../core/rand';
import { clamp } from '../core/math';

export type SignKind = 'warning' | 'regulatory' | 'info';

export interface SignRecord {
  slug: string;
  en: string;
  si: string;
  cat: string;
  kind: SignKind;
}

const ROAD_SKIP = new Set(['expressway']);
const MANIFEST = 'assets/signs/signs.json';

function baseUrl(): string {
  const meta = import.meta as unknown as { env?: { BASE_URL?: string } };
  return meta?.env?.BASE_URL ?? '/';
}

export class Signage {
  readonly group = new THREE.Group();
  records: SignRecord[] = [];
  placed = 0;
  private network: RoadNetwork;
  private surface: Surface;
  private rng = new Rng(7717);

  constructor(network: RoadNetwork, surface: Surface) {
    this.network = network;
    this.surface = surface;
  }

  async load(): Promise<void> {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;
    let records: SignRecord[];
    try {
      const response = await fetch(baseUrl() + MANIFEST);
      if (!response.ok) return;
      records = (await response.json()) as SignRecord[];
    } catch {
      return;
    }
    if (!Array.isArray(records) || records.length === 0) return;
    this.records = records;

    const loadTexture = (slug: string): Promise<THREE.Texture | null> =>
      new Promise((resolve) => {
        new THREE.TextureLoader().load(
          `${baseUrl()}assets/signs/${slug}.webp`,
          (texture) => {
            texture.colorSpace = THREE.SRGBColorSpace;
            texture.anisotropy = 4;
            resolve(texture);
          },
          undefined,
          () => resolve(null),
        );
      });

    const bySlug = new Map(records.map((record) => [record.slug, record]));
    const planned = this.plan();
    const used = [...new Set(planned.map((placement) => placement.slug))];
    const textures = new Map<string, THREE.Texture>();
    await Promise.all(
      used.map(async (slug) => {
        if (!bySlug.has(slug)) return;
        const texture = await loadTexture(slug);
        if (texture) textures.set(slug, texture);
      }),
    );
    this.build(planned, textures);
  }

  private signFor(kind: SignKind): SignRecord[] {
    return this.records.filter((record) => record.kind === kind);
  }

  private plan(): { slug: string; x: number; y: number; z: number; rot: number; scale: number }[] {
    const warnings = this.signFor('warning');
    const regulatory = this.signFor('regulatory');
    const info = this.signFor('info');
    const placements: { slug: string; x: number; y: number; z: number; rot: number; scale: number }[] = [];

    for (const road of this.network.roads) {
      if (ROAD_SKIP.has(road.spec.klass)) continue;
      const rural = road.spec.klass === 'rural' || road.spec.klass === 'hill';
      const pool = rural ? warnings : regulatory.length > 0 ? regulatory : info;
      if (pool.length === 0) continue;
      const spacing = rural ? 420 : 560;

      for (let s = 90; s < road.length - 60; s += spacing) {
        const brickOffset = this.rng.range(0, spacing * 0.5);
        const at = s + brickOffset;
        if (at > road.length - 40) continue;
        const sample = this.network.sampleAt(road, at);
        const side = this.rng.chance(0.5) ? 1 : -1;
        const offset = side * (road.halfWidth + road.profile.shoulder + 1.35);
        const x = sample.x + sample.tz * offset;
        const z = sample.z - sample.tx * offset;
        const y = this.surface.heightAt(x, z);
        const record = pool[this.rng.int(pool.length)];
        const yaw = Math.atan2(-sample.tx, -sample.tz);
        placements.push({ slug: record.slug, x, y, z, rot: yaw, scale: record.kind === 'warning' ? 1 : 1 });
      }
    }

    for (const junction of this.network.junctions) {
      if (regulatory.length === 0) continue;
      const record = regulatory[this.rng.int(regulatory.length)];
      const angle = this.rng.range(0, Math.PI * 2);
      const reach = junction.radius + 2.4;
      const x = junction.x + Math.cos(angle) * reach;
      const z = junction.z + Math.sin(angle) * reach;
      placements.push({ slug: record.slug, x, y: this.surface.heightAt(x, z), z, rot: 0, scale: 1 });
    }

    return placements;
  }

  private build(
    placements: { slug: string; x: number; y: number; z: number; rot: number; scale: number }[],
    textures: Map<string, THREE.Texture>,
  ): void {
    if (placements.length === 0) return;
    const byslug = new Map<string, { x: number; y: number; z: number; rot: number; scale: number }[]>();
    for (const placement of placements) {
      if (!textures.has(placement.slug)) continue;
      const list = byslug.get(placement.slug);
      if (list) list.push(placement);
      else byslug.set(placement.slug, [placement]);
    }

    const faceGeometry = new THREE.PlaneGeometry(1.55, 1.55);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    let count = 0;

    for (const [slug, list] of byslug) {
      const texture = textures.get(slug);
      if (!texture) continue;
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        transparent: true,
        alphaTest: 0.35,
        roughness: 0.55,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.InstancedMesh(faceGeometry, material, list.length);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.name = `sign:${slug}`;
      for (let i = 0; i < list.length; i++) {
        const placement = list[i];
        position.set(placement.x, placement.y + 2.35, placement.z);
        quaternion.setFromAxisAngle(up, placement.rot);
        const size = clamp(placement.scale, 0.6, 1.6);
        scale.set(size, size, size);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(i, matrix);
        count++;
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.group.add(mesh);
    }

    const poleGeometry = new THREE.CylinderGeometry(0.055, 0.055, 2.4, 6);
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#b9bcc0', roughness: 0.5, metalness: 0.6 });
    const poles = new THREE.InstancedMesh(poleGeometry, poleMaterial, count);
    poles.name = 'signposts';
    let index = 0;
    for (const list of byslug.values()) {
      for (const placement of list) {
        matrix.compose(
          position.set(placement.x, placement.y + 1.2, placement.z),
          quaternion.identity(),
          scale.set(1, 1, 1),
        );
        poles.setMatrixAt(index++, matrix);
      }
    }
    poles.count = index;
    poles.instanceMatrix.needsUpdate = true;
    this.group.add(poles);
    this.placed = count;
  }

  static forTests(network: RoadNetwork, surface: Surface): Signage {
    const signage = new Signage(network, surface);
    return signage;
  }
}

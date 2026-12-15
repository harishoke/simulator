import * as THREE from 'three';
import { DISTRICTS, MAP_SIZE, WATER_LEVEL, type District } from './config';
import type { RoadNetwork } from './roads';
import type { Surface } from './terrain';
import { facadeTexture, type FacadeKind } from '../core/textures';
import { Rng } from '../core/rand';
import { clamp01 } from '../core/math';

export interface BuildingInstance {
  x: number;
  z: number;
  y: number;
  w: number;
  d: number;
  h: number;
  rot: number;
  kind: FacadeKind;
}

const PALETTE: Record<FacadeKind, string[]> = {
  glass: ['#8fb4c8', '#a9c6d6', '#7d9fb4', '#b9cbd6'],
  concrete: ['#cfc7b6', '#bdb4a2', '#d8d2c4', '#b3ada0'],
  house: ['#e6d3b3', '#dfc6a4', '#d8b598', '#ecdcc0', '#cbb99c'],
  village: ['#c2a07a', '#b08a63', '#cbb08c'],
  industrial: ['#9aa2a8', '#8b939a', '#a8b0b6'],
  temple: ['#f0e9d8'],
};

const SPACING: Record<string, number> = { city: 27, suburb: 34, village: 40, industrial: 52 };

export class Buildings {
  readonly group = new THREE.Group();
  readonly instances: BuildingInstance[] = [];
  private grid = new Map<number, number[]>();

  constructor(network: RoadNetwork, surface: Surface) {
    this.generate(network, surface);
    this.buildMeshes();
  }

  private static cellKey(cx: number, cz: number): number {
    return cx * 73856093 + cz;
  }

  private generate(network: RoadNetwork, surface: Surface): void {
    let seed = 1234;
    for (const district of DISTRICTS) {
      if (district.kind === 'park' || district.kind === 'paddy') continue;
      seed += 977;
      const rng = new Rng(seed);
      this.populate(district, rng, network, surface);
    }
    for (let i = 0; i < this.instances.length; i++) {
      const b = this.instances[i];
      const cx = Math.floor((b.x + MAP_SIZE / 2) / 96);
      const cz = Math.floor((b.z + MAP_SIZE / 2) / 96);
      const key = Buildings.cellKey(cx, cz);
      let list = this.grid.get(key);
      if (!list) {
        list = [];
        this.grid.set(key, list);
      }
      list.push(i);
    }
  }

  private populate(district: District, rng: Rng, network: RoadNetwork, surface: Surface): void {
    const spacing = SPACING[district.kind] ?? 32;
    const angle = rng.range(0, Math.PI);
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const radius = district.radius;
    const limit = district.kind === 'city' ? 900 : 620;
    const before = this.instances.length;

    for (let u = -radius; u <= radius; u += spacing) {
      for (let v = -radius; v <= radius; v += spacing) {
        if (this.instances.length - before > limit) return;
        const dist = Math.hypot(u, v) / radius;
        if (dist > 1) continue;
        if (!rng.chance(district.density * (1.15 - 0.45 * dist))) continue;

        const uu = u + rng.range(-spacing * 0.28, spacing * 0.28);
        const vv = v + rng.range(-spacing * 0.28, spacing * 0.28);
        const x = district.center[0] + uu * cos - vv * sin;
        const z = district.center[1] + uu * sin + vv * cos;

        const ground = surface.heightAt(x, z);
        if (ground < WATER_LEVEL + 0.6) continue;

        const near = network.nearest(x, z, 40);
        if (near) {
          const clear = near.road.halfWidth + near.road.profile.shoulder + near.road.profile.sidewalk + 3.5;
          if (near.distance < clear) continue;
        }

        const step = 4;
        const slope =
          Math.hypot(
            surface.heightAt(x + step, z) - surface.heightAt(x - step, z),
            surface.heightAt(x, z + step) - surface.heightAt(x, z - step),
          ) /
          (2 * step);
        if (slope > 0.42) continue;

        const nearCentre = clamp01(1 - dist);
        let kind: FacadeKind = 'house';
        let h = 0;
        let footprint = 12;

        if (district.kind === 'city') {
          const tall = rng.next() < 0.16 + nearCentre * 0.28;
          if (tall) {
            kind = rng.chance(0.55) ? 'glass' : 'concrete';
            h = rng.range(26, 46) + nearCentre * rng.range(10, 68);
            footprint = rng.range(16, 26);
          } else {
            kind = rng.chance(0.4) ? 'concrete' : 'house';
            h = rng.range(7, 16);
            footprint = rng.range(11, 18);
          }
        } else if (district.kind === 'suburb') {
          kind = rng.chance(0.72) ? 'house' : 'concrete';
          h = rng.range(5, 11) + (rng.chance(0.12) ? 12 : 0);
          footprint = rng.range(10, 16);
        } else if (district.kind === 'village') {
          kind = rng.chance(0.7) ? 'village' : 'house';
          h = rng.range(3.6, 6.5);
          footprint = rng.range(7, 12);
        } else {
          kind = 'industrial';
          h = rng.range(6, 13);
          footprint = rng.range(18, 34);
        }

        this.instances.push({
          x,
          z,
          y: ground,
          w: footprint * rng.range(0.82, 1.25),
          d: footprint * rng.range(0.82, 1.25),
          h,
          rot: angle + rng.range(-0.14, 0.14),
          kind,
        });
      }
    }
  }

  private buildMeshes(): void {
    const kinds: FacadeKind[] = ['glass', 'concrete', 'house', 'village', 'industrial'];
    const byKind = new Map<FacadeKind, number[]>();
    for (const kind of kinds) byKind.set(kind, []);
    for (let i = 0; i < this.instances.length; i++) {
      const list = byKind.get(this.instances[i].kind);
      if (list) list.push(i);
    }

    const box = new THREE.BoxGeometry(1, 1, 1);
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const position = new THREE.Vector3();
    const scale = new THREE.Vector3();
    const color = new THREE.Color();

    for (const kind of kinds) {
      const indices = byKind.get(kind) ?? [];
      if (indices.length === 0) continue;
      const texture = facadeTexture(kind);
      const cloned = texture.clone();
      cloned.needsUpdate = true;
      cloned.wrapS = THREE.RepeatWrapping;
      cloned.wrapT = THREE.RepeatWrapping;
      cloned.repeat.set(kind === 'glass' ? 3 : 2, kind === 'glass' ? 6 : 2);
      const material = new THREE.MeshStandardMaterial({
        map: cloned,
        roughness: kind === 'glass' ? 0.28 : 0.85,
        metalness: kind === 'glass' ? 0.42 : 0.04,
        emissive: new THREE.Color('#ffd9a0'),
        emissiveMap: cloned,
        emissiveIntensity: 0,
      });
      const mesh = new THREE.InstancedMesh(box, material, indices.length);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = `buildings:${kind}`;

      for (let k = 0; k < indices.length; k++) {
        const b = this.instances[indices[k]];
        position.set(b.x, b.y + b.h / 2 - 0.4, b.z);
        quaternion.setFromAxisAngle(up, b.rot);
        scale.set(b.w, b.h, b.d);
        matrix.compose(position, quaternion, scale);
        mesh.setMatrixAt(k, matrix);
        const palette = PALETTE[kind];
        color.set(palette[(k * 7 + 3) % palette.length]);
        mesh.setColorAt(k, color);
      }
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.group.add(mesh);
    }
  }

  setNightIntensity(value: number): void {
    for (const child of this.group.children) {
      const mesh = child as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material.emissiveIntensity !== value) material.emissiveIntensity = value;
    }
  }

  queryNear(x: number, z: number, radius: number): number[] {
    const result: number[] = [];
    const reach = Math.ceil(radius / 96) + 1;
    const cx = Math.floor((x + MAP_SIZE / 2) / 96);
    const cz = Math.floor((z + MAP_SIZE / 2) / 96);
    for (let ix = cx - reach; ix <= cx + reach; ix++) {
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        const list = this.grid.get(Buildings.cellKey(ix, iz));
        if (!list) continue;
        for (const index of list) result.push(index);
      }
    }
    return result;
  }

  pushOut(x: number, z: number, radius: number, out: THREE.Vector2): boolean {
    let hit = false;
    for (const index of this.queryNear(x, z, radius + 30)) {
      const b = this.instances[index];
      const dx = x - b.x;
      const dz = z - b.z;
      if (Math.abs(dx) > b.w + radius && Math.abs(dz) > b.d + radius) continue;
      const c = Math.cos(-b.rot);
      const s = Math.sin(-b.rot);
      const lx = dx * c - dz * s;
      const lz = dx * s + dz * c;
      const hx = b.w / 2;
      const hz = b.d / 2;
      const clampedX = Math.max(-hx, Math.min(hx, lx));
      const clampedZ = Math.max(-hz, Math.min(hz, lz));
      const ox = lx - clampedX;
      const oz = lz - clampedZ;
      const dist = Math.hypot(ox, oz);
      if (dist > radius) continue;
      let pushX: number;
      let pushZ: number;
      if (dist > 1e-4) {
        const strength = (radius - dist) / dist;
        pushX = ox * strength;
        pushZ = oz * strength;
      } else {
        const penX = hx + radius - Math.abs(lx);
        const penZ = hz + radius - Math.abs(lz);
        if (penX < penZ) {
          pushX = Math.sign(lx || 1) * penX;
          pushZ = 0;
        } else {
          pushX = 0;
          pushZ = Math.sign(lz || 1) * penZ;
        }
      }
      const cBack = Math.cos(b.rot);
      const sBack = Math.sin(b.rot);
      out.x += pushX * cBack - pushZ * sBack;
      out.y += pushX * sBack + pushZ * cBack;
      hit = true;
    }
    return hit;
  }
}

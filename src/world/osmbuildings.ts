import * as THREE from 'three';
import { MAP_SIZE, WATER_LEVEL } from './config';
import type { OsmData } from './osmdata';
import { rawHeightAt } from './heightfield';

export interface OsmFootprint {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  rot: number;
}

const CHUNK = 1200;
const MIN_AREA = 60;

function polygonArea(points: [number, number][]): number {
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, z1] = points[i];
    const [x2, z2] = points[(i + 1) % points.length];
    area += x1 * z2 - x2 * z1;
  }
  return Math.abs(area) / 2;
}

function pushQuad(
  positions: number[],
  colors: number[],
  a: [number, number, number],
  b: [number, number, number],
  c: [number, number, number],
  d: [number, number, number],
  color: [number, number, number],
): void {
  const tri = [a, b, c, a, c, d];
  for (const vertex of tri) {
    positions.push(vertex[0], vertex[1], vertex[2]);
    colors.push(color[0], color[1], color[2]);
  }
}

export class OsmBuildings {
  readonly group = new THREE.Group();
  readonly instances: OsmFootprint[] = [];
  private grid = new Map<number, number[]>();

  constructor(data: OsmData, maxBuildings = 26000) {
    const chunks = new Map<number, { positions: number[]; colors: number[] }>();

    const candidates = data.buildings
      .map((way) => ({ way, area: polygonArea(way.p) }))
      .filter((entry) => entry.way.p.length >= 3 && entry.area >= MIN_AREA)
      .sort((a, b) => b.area - a.area)
      .slice(0, maxBuildings);

    for (const { way } of candidates) {
      const points = way.p;
      let minX = Infinity;
      let maxX = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;
      let sumX = 0;
      let sumZ = 0;
      for (const [x, z] of points) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (z < minZ) minZ = z;
        if (z > maxZ) maxZ = z;
        sumX += x;
        sumZ += z;
      }
      const cx = sumX / points.length;
      const cz = sumZ / points.length;
      const ground = rawHeightAt(cx, cz);
      if (ground < WATER_LEVEL + 0.4) continue;

      const height = Math.max(3, Math.min(140, way.h || 8));
      const base = ground - 0.6;
      const top = base + height;
      const shade = 0.55 + Math.min(0.32, height / 320);
      const wallColor: [number, number, number] = [shade, shade * 0.97, shade * 0.92];
      const roofColor: [number, number, number] = [shade * 0.78, shade * 0.76, shade * 0.73];

      const chunkKey = Math.floor((cx + MAP_SIZE / 2) / CHUNK) * 4096 + Math.floor((cz + MAP_SIZE / 2) / CHUNK);
      let chunk = chunks.get(chunkKey);
      if (!chunk) {
        chunk = { positions: [], colors: [] };
        chunks.set(chunkKey, chunk);
      }

      for (let i = 0; i < points.length; i++) {
        const [x1, z1] = points[i];
        const [x2, z2] = points[(i + 1) % points.length];
        pushQuad(
          chunk.positions,
          chunk.colors,
          [x1, base, z1],
          [x2, base, z2],
          [x2, top, z2],
          [x1, top, z1],
          wallColor,
        );
      }
      for (let i = 1; i + 1 < points.length; i++) {
        const [x1, z1] = points[0];
        const [x2, z2] = points[i];
        const [x3, z3] = points[i + 1];
        pushQuad(
          chunk.positions,
          chunk.colors,
          [x1, top, z1],
          [x2, top, z2],
          [x3, top, z3],
          [x3, top, z3],
          roofColor,
        );
      }

      this.instances.push({ x: cx, z: cz, w: maxX - minX, d: maxZ - minZ, h: height, rot: 0 });
    }

    const material = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.82,
      metalness: 0.06,
      emissive: new THREE.Color('#ffcf9a'),
      emissiveIntensity: 0,
    });

    for (const chunk of chunks.values()) {
      if (chunk.positions.length === 0) continue;
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(chunk.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(chunk.colors, 3));
      geometry.computeVertexNormals();
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'osm-buildings';
      this.group.add(mesh);
    }

    for (let i = 0; i < this.instances.length; i++) {
      const b = this.instances[i];
      const cx = Math.floor((b.x + MAP_SIZE / 2) / 96);
      const cz = Math.floor((b.z + MAP_SIZE / 2) / 96);
      const key = cx * 73856093 + cz;
      const list = this.grid.get(key);
      if (list) list.push(i);
      else this.grid.set(key, [i]);
    }
  }

  setNightIntensity(value: number): void {
    for (const child of this.group.children) {
      const mesh = child as THREE.Mesh;
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material.emissiveIntensity !== value) material.emissiveIntensity = value;
    }
  }

  pushOut(x: number, z: number, radius: number, out: THREE.Vector2): boolean {
    let hit = false;
    const reach = Math.ceil(radius / 96) + 1;
    const cx = Math.floor((x + MAP_SIZE / 2) / 96);
    const cz = Math.floor((z + MAP_SIZE / 2) / 96);
    for (let ix = cx - reach; ix <= cx + reach; ix++) {
      for (let iz = cz - reach; iz <= cz + reach; iz++) {
        const list = this.grid.get(ix * 73856093 + iz);
        if (!list) continue;
        for (const index of list) {
          const b = this.instances[index];
          const dx = x - b.x;
          const dz = z - b.z;
          const hx = b.w / 2 + radius;
          const hz = b.d / 2 + radius;
          if (Math.abs(dx) > hx || Math.abs(dz) > hz) continue;
          const penX = hx - Math.abs(dx);
          const penZ = hz - Math.abs(dz);
          if (penX < penZ) out.x += Math.sign(dx || 1) * penX;
          else out.y += Math.sign(dz || 1) * penZ;
          hit = true;
        }
      }
    }
    return hit;
  }
}

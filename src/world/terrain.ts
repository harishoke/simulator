import * as THREE from 'three';
import { MAP_HALF, MAP_SIZE, WATER_LEVEL, DISTRICTS } from './config';
import { rawHeightAt } from './heightfield';
import type { RoadNetwork } from './roads';
import { clamp01, lerp, smoothstep } from '../core/math';
import { grassTexture, waterTexture } from '../core/textures';

export class Surface {
  readonly res: number;
  readonly cell: number;
  readonly heights: Float32Array;

  constructor(network: RoadNetwork, res = 448) {
    this.res = res;
    this.cell = MAP_SIZE / (res - 1);
    this.heights = new Float32Array(res * res);
    for (let iz = 0; iz < res; iz++) {
      const z = -MAP_HALF + iz * this.cell;
      for (let ix = 0; ix < res; ix++) {
        const x = -MAP_HALF + ix * this.cell;
        let h = rawHeightAt(x, z);
        const near = network.nearest(x, z, 46);
        if (near) {
          const edge = near.road.halfWidth + near.road.profile.shoulder;
          const w = 1 - smoothstep(edge + 1.5, edge + 16, near.distance);
          if (w > 0) h = lerp(h, near.y - 0.06, w);
        }
        this.heights[iz * res + ix] = h;
      }
    }
  }

  heightAt(x: number, z: number): number {
    const fx = (x + MAP_HALF) / this.cell;
    const fz = (z + MAP_HALF) / this.cell;
    const x0 = Math.floor(fx);
    const z0 = Math.floor(fz);
    const x1 = Math.min(this.res - 1, x0 + 1);
    const z1 = Math.min(this.res - 1, z0 + 1);
    const cx = Math.min(this.res - 1, Math.max(0, x0));
    const cz = Math.min(this.res - 1, Math.max(0, z0));
    const tx = fx - cx;
    const tz = fz - cz;
    const h00 = this.heights[cz * this.res + cx];
    const h10 = this.heights[cz * this.res + x1];
    const h01 = this.heights[z1 * this.res + cx];
    const h11 = this.heights[z1 * this.res + x1];
    return lerp(lerp(h00, h10, tx), lerp(h01, h11, tx), tz);
  }

  normalAt(x: number, z: number, target = new THREE.Vector3()): THREE.Vector3 {
    const d = this.cell;
    const hl = this.heightAt(x - d, z);
    const hr = this.heightAt(x + d, z);
    const hd = this.heightAt(x, z - d);
    const hu = this.heightAt(x, z + d);
    return target.set(hl - hr, 2 * d, hd - hu).normalize();
  }
}

interface Tint {
  color: THREE.Color;
  blend: number;
}

const GRASS = new THREE.Color('#4c6b34');
const CITY = new THREE.Color('#726f68');
const PADDY = new THREE.Color('#6f9a3e');
const ROCK = new THREE.Color('#7a7266');
const SAND = new THREE.Color('#c9b083');
const PARK = new THREE.Color('#5a7c3a');
const TEA = new THREE.Color('#40632f');
const WET = new THREE.Color('#3f4a2c');

function terrainTint(x: number, z: number, h: number, slope: number): Tint {
  let urban = 0;
  let paddy = 0;
  let park = 0;
  for (const district of DISTRICTS) {
    const d = Math.hypot(x - district.center[0], z - district.center[1]);
    if (d > district.radius * 1.15) continue;
    const w = 1 - smoothstep(district.radius * 0.55, district.radius * 1.1, d);
    if (district.kind === 'paddy') paddy = Math.max(paddy, w);
    else if (district.kind === 'park') park = Math.max(park, w);
    else urban = Math.max(urban, w * district.density * 1.25);
  }

  let color = GRASS.clone();
  color.lerp(TEA, smoothstep(40, 160, h) * 0.35);
  color.lerp(WET, smoothstep(WATER_LEVEL + 0.4, WATER_LEVEL - 0.2, h) * 0.5);
  color.lerp(PADDY, paddy * 0.8);
  color.lerp(PARK, park * 0.7);
  color.lerp(CITY, urban * 0.62);
  color.lerp(SAND, smoothstep(2.6, 0.2, h) * 0.85);
  color.lerp(ROCK, smoothstep(0.35, 0.72, slope) * 0.8);

  return { color, blend: clamp01(urban + paddy) };
}

export class Terrain {
  readonly group = new THREE.Group();
  readonly surface: Surface;
  readonly water: THREE.Mesh;
  private waterTexture: THREE.Texture;

  constructor(surface: Surface) {
    this.surface = surface;
    const chunks = 8;
    const chunkSize = MAP_SIZE / chunks;
    const segments = 56;

    const grass = grassTexture();
    const detail = grass.clone();
    detail.repeat.set(1, 1);
    detail.needsUpdate = true;

    const material = new THREE.MeshStandardMaterial({
      map: detail,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0,
    });

    const color = new THREE.Color();

    for (let cz = 0; cz < chunks; cz++) {
      for (let cx = 0; cx < chunks; cx++) {
        const ox = -MAP_HALF + cx * chunkSize;
        const oz = -MAP_HALF + cz * chunkSize;
        const verts = (segments + 1) * (segments + 1);
        const positions = new Float32Array(verts * 3);
        const colors = new Float32Array(verts * 3);
        const uvs = new Float32Array(verts * 2);
        const indices: number[] = [];

        for (let iz = 0; iz <= segments; iz++) {
          for (let ix = 0; ix <= segments; ix++) {
            const i = iz * (segments + 1) + ix;
            const x = ox + (ix / segments) * chunkSize;
            const z = oz + (iz / segments) * chunkSize;
            const h = surface.heightAt(x, z);
            positions[i * 3] = x;
            positions[i * 3 + 1] = h;
            positions[i * 3 + 2] = z;
            uvs[i * 2] = (x + MAP_HALF) / 14;
            uvs[i * 2 + 1] = (z + MAP_HALF) / 14;

            const step = chunkSize / segments;
            const hx = surface.heightAt(x + step, z) - surface.heightAt(x - step, z);
            const hz = surface.heightAt(x, z + step) - surface.heightAt(x, z - step);
            const slope = Math.hypot(hx, hz) / (2 * step);
            const tint = terrainTint(x, z, h, slope);
            color.copy(tint.color);
            colors[i * 3] = color.r;
            colors[i * 3 + 1] = color.g;
            colors[i * 3 + 2] = color.b;
          }
        }

        for (let iz = 0; iz < segments; iz++) {
          for (let ix = 0; ix < segments; ix++) {
            const a = iz * (segments + 1) + ix;
            const b = a + 1;
            const c = a + segments + 1;
            const d = c + 1;
            indices.push(a, c, b, b, c, d);
          }
        }

        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
        geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
        geometry.setIndex(indices);
        geometry.computeVertexNormals();
        geometry.computeBoundingSphere();

        const mesh = new THREE.Mesh(geometry, material);
        mesh.receiveShadow = true;
        mesh.castShadow = false;
        this.group.add(mesh);
      }
    }

    this.waterTexture = waterTexture();
    this.waterTexture.repeat.set(120, 120);
    const waterGeometry = new THREE.PlaneGeometry(MAP_SIZE * 2.4, MAP_SIZE * 2.4, 1, 1);
    const waterMaterial = new THREE.MeshStandardMaterial({
      map: this.waterTexture,
      color: '#2c7f94',
      roughness: 0.22,
      metalness: 0.32,
      transparent: true,
      opacity: 0.94,
    });
    this.water = new THREE.Mesh(waterGeometry, waterMaterial);
    this.water.rotation.x = -Math.PI / 2;
    this.water.position.y = WATER_LEVEL;
    this.water.receiveShadow = false;
    this.group.add(this.water);
  }

  update(dt: number): void {
    this.waterTexture.offset.x += dt * 0.006;
    this.waterTexture.offset.y += dt * 0.0035;
  }
}

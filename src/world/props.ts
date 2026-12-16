import * as THREE from 'three';
import { DISTRICTS, MAP_SIZE, WATER_LEVEL } from './config';
import { coastX } from './heightfield';
import type { Road, RoadNetwork } from './roads';
import type { Surface } from './terrain';
import { boardTexture, paddyTexture, speedSignTexture } from '../core/textures';
import { Rng } from '../core/rand';
import { ROAD_LIFT } from './roadmesh';
import { lerp } from '../core/math';

interface Placement {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
}

function instanced(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  placements: Placement[],
  name: string,
  shadows = true,
): THREE.InstancedMesh | null {
  if (placements.length === 0) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, placements.length);
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  for (let i = 0; i < placements.length; i++) {
    const p = placements[i];
    position.set(p.x, p.y, p.z);
    quaternion.setFromAxisAngle(up, p.rot);
    scale.set(p.scale, p.scale, p.scale);
    matrix.compose(position, quaternion, scale);
    mesh.setMatrixAt(i, matrix);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = shadows;
  mesh.receiveShadow = false;
  mesh.name = name;
  return mesh;
}

export class Props {
  readonly group = new THREE.Group();
  readonly streetlamps: THREE.Vector3[] = [];
  private lampMaterial: THREE.MeshStandardMaterial;
  private paddyMaterial: THREE.MeshStandardMaterial;

  constructor(network: RoadNetwork, surface: Surface) {
    this.lampMaterial = new THREE.MeshStandardMaterial({
      color: '#3b3a36',
      emissive: new THREE.Color('#ffcf8a'),
      emissiveIntensity: 0,
      roughness: 0.6,
    });
    const paddyMap = paddyTexture();
    paddyMap.repeat.set(8, 8);
    this.paddyMaterial = new THREE.MeshStandardMaterial({
      map: paddyMap,
      roughness: 0.92,
      metalness: 0,
      transparent: true,
      opacity: 0.96,
    });

    this.buildStreetlights(network, surface);
    this.buildSigns(network, surface);
    this.buildPalms(network, surface);
    this.buildTea(surface);
    this.buildPaddy(surface);
    this.buildBusHalts(network, surface);
    this.buildExpresswayBarriers(network, surface);
    this.buildBoards(network, surface);
  }

  private buildStreetlights(network: RoadNetwork, surface: Surface): void {
    const poles: Placement[] = [];
    const heads: Placement[] = [];
    const rng = new Rng(8181);

    const lampBudget = 900;
    for (const road of network.roads) {
      if (poles.length >= lampBudget) break;
      if (road.profile.sidewalk < 1) continue;
      if (road.spec.klass !== 'urban' && road.spec.klass !== 'arterial') continue;
      const spacing = road.spec.klass === 'arterial' ? 46 : 38;
      for (let s = 12; s < road.length - 12; s += spacing) {
        if (poles.length >= lampBudget) break;
        const side = Math.round(s / spacing) % 2 === 0 ? 1 : -1;
        const sample = network.sampleAt(road, s);
        const offset = side * (road.halfWidth + road.profile.shoulder + 0.9);
        const x = sample.x + sample.tz * offset;
        const z = sample.z - sample.tx * offset;
        const y = surface.heightAt(x, z) + 0.1;
        const yaw = Math.atan2(sample.tx, sample.tz);
        poles.push({ x, y, z, rot: yaw, scale: rng.range(0.94, 1.06) });
        const headX = sample.x + sample.tz * (road.halfWidth + 0.4);
        const headZ = sample.z - sample.tx * (road.halfWidth + 0.4);
        heads.push({ x: headX, y: surface.heightAt(headX, headZ) + 7.4, z: headZ, rot: yaw, scale: 1 });
        this.streetlamps.push(new THREE.Vector3(headX, y + 7.4, headZ));
      }
    }

    const poleGeometry = new THREE.CylinderGeometry(0.11, 0.17, 7.6, 6);
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#4a4a46', roughness: 0.75, metalness: 0.25 });
    const poleMesh = instanced(poleGeometry, poleMaterial, poles, 'lampposts');
    if (poleMesh) this.group.add(poleMesh);

    const headGeometry = new THREE.BoxGeometry(0.55, 0.2, 1.5);
    const headMesh = instanced(headGeometry, this.lampMaterial, heads, 'lampheads', false);
    if (headMesh) this.group.add(headMesh);
  }

  private buildSigns(network: RoadNetwork, surface: Surface): void {
    const signGeometry = new THREE.PlaneGeometry(1.25, 1.25);
    const poleGeometry = new THREE.CylinderGeometry(0.055, 0.055, 2.5, 5);
    const poleMaterial = new THREE.MeshStandardMaterial({ color: '#9aa0a6', roughness: 0.7, metalness: 0.4 });
    const byLimit = new Map<number, Placement[]>();
    const poles: Placement[] = [];

    const push = (road: Road, s: number, sign: number): void => {
      const sample = network.sampleAt(road, s);
      const offset = road.halfWidth + road.profile.shoulder + 0.7;
      for (const side of [1, -1]) {
        const x = sample.x + sample.tz * offset * side;
        const z = sample.z - sample.tx * offset * side;
        const y = surface.heightAt(x, z);
        const yaw = Math.atan2(-sample.tx * side, -sample.tz * side);
        let list = byLimit.get(sign);
        if (!list) {
          list = [];
          byLimit.set(sign, list);
        }
        list.push({ x, y: y + 1.9, z, rot: yaw, scale: 1 });
        poles.push({ x, y: y + 1.2, z, rot: 0, scale: 1 });
      }
    };

    let budget = 320;
    for (const road of network.roads) {
      if (budget <= 0) break;
      if (road.spec.klass === 'lane') continue;
      const every = road.spec.klass === 'expressway' ? 700 : 460;
      for (let s = every; s < road.length && budget > 0; s += every) {
        push(road, s, road.spec.limit);
        budget--;
      }
    }

    for (const [limit, placements] of byLimit) {
      const material = new THREE.MeshStandardMaterial({
        map: speedSignTexture(limit),
        transparent: true,
        roughness: 0.55,
        metalness: 0.05,
        side: THREE.DoubleSide,
      });
      const mesh = instanced(signGeometry, material, placements, `sign ${limit}`, false);
      if (mesh) this.group.add(mesh);
    }

    const poleMesh = instanced(poleGeometry, poleMaterial, poles, 'signpoles', false);
    if (poleMesh) this.group.add(poleMesh);
  }

  private buildPalms(network: RoadNetwork, surface: Surface): void {
    const rng = new Rng(5150);
    const trunks: Placement[] = [];
    const crowns: Placement[] = [];

    for (let i = 0; i < 2600; i++) {
      const x = rng.range(-2600, 3600);
      const z = rng.range(-3200, 3600);
      const coast = coastX(z);
      const inland = x - coast;
      if (inland < 30 || inland > 700) continue;
      const y = surface.heightAt(x, z);
      if (y < WATER_LEVEL + 0.5) continue;
      const near = network.nearest(x, z, 30);
      if (near && near.distance < near.road.halfWidth + 5) continue;
      const h = rng.range(5.5, 9.5);
      trunks.push({ x, y, z, rot: rng.range(0, 6.28), scale: h / 7 });
      crowns.push({ x, y: y + h * 0.96, z, rot: rng.range(0, 6.28), scale: rng.range(0.85, 1.2) });
    }

    for (const district of DISTRICTS) {
      if (district.kind !== 'village' && district.kind !== 'suburb') continue;
      for (let i = 0; i < 130; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.next()) * district.radius;
        const x = district.center[0] + Math.cos(a) * r;
        const z = district.center[1] + Math.sin(a) * r;
        const y = surface.heightAt(x, z);
        if (y < WATER_LEVEL + 0.6) continue;
        const near = network.nearest(x, z, 26);
        if (near && near.distance < near.road.halfWidth + 4.5) continue;
        const h = rng.range(5, 9);
        trunks.push({ x, y, z, rot: rng.range(0, 6.28), scale: h / 7 });
        crowns.push({ x, y: y + h * 0.96, z, rot: rng.range(0, 6.28), scale: rng.range(0.8, 1.15) });
      }
    }

    const trunkGeometry = new THREE.CylinderGeometry(0.16, 0.28, 7, 5);
    const trunkMaterial = new THREE.MeshStandardMaterial({ color: '#8a7358', roughness: 0.9 });
    const trunkMesh = instanced(trunkGeometry, trunkMaterial, trunks, 'palmtrunks');
    if (trunkMesh) this.group.add(trunkMesh);

    const crownGeometry = new THREE.ConeGeometry(2.6, 1.5, 7);
    const crownMaterial = new THREE.MeshStandardMaterial({ color: '#3f7a34', roughness: 0.85, flatShading: true });
    const crownMesh = instanced(crownGeometry, crownMaterial, crowns, 'palmcrowns');
    if (crownMesh) this.group.add(crownMesh);
  }

  private buildTea(surface: Surface): void {
    const rng = new Rng(6060);
    const bushes: Placement[] = [];
    const centres: [number, number][] = [
      [2600, 2380],
      [2760, 1750],
      [2350, 1150],
      [2000, 1500],
    ];
    for (const [cx, cz] of centres) {
      for (let i = 0; i < 900; i++) {
        const a = rng.range(0, Math.PI * 2);
        const r = Math.sqrt(rng.next()) * 520;
        const x = cx + Math.cos(a) * r;
        const z = cz + Math.sin(a) * r;
        const y = surface.heightAt(x, z);
        if (y < 60) continue;
        const step = 6;
        const slope =
          Math.hypot(
            surface.heightAt(x + step, z) - surface.heightAt(x - step, z),
            surface.heightAt(x, z + step) - surface.heightAt(x, z - step),
          ) /
          (2 * step);
        if (slope > 0.5) continue;
        bushes.push({ x, y: y + 0.5, z, rot: rng.range(0, 6.28), scale: rng.range(0.7, 1.25) });
      }
    }
    const geometry = new THREE.IcosahedronGeometry(1.05, 0);
    const material = new THREE.MeshStandardMaterial({ color: '#3d6b30', roughness: 0.9, flatShading: true });
    const mesh = instanced(geometry, material, bushes, 'teabushes');
    if (mesh) this.group.add(mesh);
  }

  private buildPaddy(surface: Surface): void {
    const rng = new Rng(7070);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (const district of DISTRICTS) {
      if (district.kind !== 'paddy') continue;
      const step = 46;
      for (let u = -district.radius; u < district.radius; u += step) {
        for (let v = -district.radius; v < district.radius; v += step) {
          const cx = district.center[0] + u;
          const cz = district.center[1] + v;
          const d = Math.hypot(u, v) / district.radius;
          if (d > 1 || rng.next() < 0.22) continue;
          const w = step * rng.range(0.62, 0.9);
          const h = step * rng.range(0.62, 0.9);
          const base = surface.heightAt(cx, cz);
          if (Math.abs(surface.heightAt(cx + w / 2, cz + h / 2) - base) > 2.6) continue;
          const y = base + 0.16;
          const start = positions.length / 3;
          positions.push(cx - w / 2, y, cz - h / 2);
          positions.push(cx + w / 2, y, cz - h / 2);
          positions.push(cx + w / 2, y, cz + h / 2);
          positions.push(cx - w / 2, y, cz + h / 2);
          uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
          indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
        }
      }
    }

    if (positions.length === 0) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const mesh = new THREE.Mesh(geometry, this.paddyMaterial);
    mesh.name = 'paddy';
    mesh.receiveShadow = true;
    this.group.add(mesh);
  }

  private buildBusHalts(network: RoadNetwork, surface: Surface): void {
    const shelters: Placement[] = [];
    const roofs: Placement[] = [];
    let haltBudget = 60;
    for (const road of network.roads) {
      if (haltBudget <= 0) break;
      if (road.spec.klass !== 'urban') continue;
      for (let s = 120; s < road.length && haltBudget > 0; s += 640) {
        haltBudget--;
        const sample = network.sampleAt(road, s);
        const offset = road.halfWidth + road.profile.shoulder + road.profile.sidewalk + 1.6;
        const x = sample.x + sample.tz * offset;
        const z = sample.z - sample.tx * offset;
        const y = surface.heightAt(x, z);
        const yaw = Math.atan2(sample.tx, sample.tz);
        shelters.push({ x, y: y + 1.3, z, rot: yaw, scale: 1 });
        roofs.push({ x, y: y + 2.7, z, rot: yaw, scale: 1 });
      }
    }
    const shelterGeometry = new THREE.BoxGeometry(3.4, 2.6, 1.4);
    const shelterMaterial = new THREE.MeshStandardMaterial({
      color: '#d9d2c2',
      roughness: 0.8,
      transparent: true,
      opacity: 0.9,
    });
    const shelterMesh = instanced(shelterGeometry, shelterMaterial, shelters, 'bushalts');
    if (shelterMesh) this.group.add(shelterMesh);

    const roofGeometry = new THREE.BoxGeometry(4.1, 0.16, 2.1);
    const roofMaterial = new THREE.MeshStandardMaterial({ color: '#1f5d8c', roughness: 0.6, metalness: 0.2 });
    const roofMesh = instanced(roofGeometry, roofMaterial, roofs, 'bushaltroofs');
    if (roofMesh) this.group.add(roofMesh);
  }

  private buildExpresswayBarriers(network: RoadNetwork, surface: Surface): void {
    const barriers: Placement[] = [];
    for (const road of network.roads) {
      if (road.spec.klass !== 'expressway') continue;
      for (let s = 6; s < road.length; s += 7) {
        const sample = network.sampleAt(road, s);
        const y = surface.heightAt(sample.x, sample.z);
        barriers.push({ x: sample.x, y: y + ROAD_LIFT + 0.5, z: sample.z, rot: Math.atan2(sample.tx, sample.tz), scale: 1 });
      }
    }
    const geometry = new THREE.BoxGeometry(0.42, 1, 7.2);
    const material = new THREE.MeshStandardMaterial({ color: '#cfcabd', roughness: 0.85 });
    const mesh = instanced(geometry, material, barriers, 'barriers');
    if (mesh) this.group.add(mesh);
  }

  private buildBoards(network: RoadNetwork, surface: Surface): void {
    const rng = new Rng(9090);
    for (const district of DISTRICTS) {
      const road = network.nearest(district.center[0], district.center[1], 400);
      if (!road) continue;
      const sample = network.sampleAt(road.road, Math.max(20, road.s - 260));
      const offset = road.road.halfWidth + road.road.profile.shoulder + 2.6;
      const x = sample.x + sample.tz * offset;
      const z = sample.z - sample.tx * offset;
      const y = surface.heightAt(x, z);
      const texture = boardTexture(district.name, 'SRI LANKA', rng.chance(0.5) ? '#0b5d3b' : '#7a1420');
      const material = new THREE.MeshStandardMaterial({
        map: texture,
        roughness: 0.7,
        side: THREE.DoubleSide,
      });
      const board = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.6), material);
      board.position.set(x, y + 3.1, z);
      board.rotation.y = Math.atan2(-sample.tx, -sample.tz);
      this.group.add(board);

      const postMaterial = new THREE.MeshStandardMaterial({ color: '#8d8d86', roughness: 0.7 });
      for (const dx of [-2.1, 2.1]) {
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 5), postMaterial);
        post.position.set(x + dx * Math.cos(board.rotation.y), y + 1.5, z - dx * Math.sin(board.rotation.y));
        this.group.add(post);
      }
    }
  }

  setNight(amount: number): void {
    this.lampMaterial.emissiveIntensity = lerp(0, 2.4, amount);
    this.paddyMaterial.color.setRGB(lerp(1, 0.35, amount), lerp(1, 0.4, amount), lerp(1, 0.45, amount));
  }

  static readonly mapSize = MAP_SIZE;
}

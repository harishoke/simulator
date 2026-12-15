import * as THREE from 'three';
import type { Road, RoadNetwork, Junction } from '../world/roads';
import type { World } from '../world/world';
import type { SignalSystem } from '../world/signals';
import { ROAD_LIFT } from '../world/roadmesh';
import { clamp, clamp01, damp } from '../core/math';
import { Rng } from '../core/rand';

export type TrafficKind = 'car' | 'van' | 'tuk' | 'bus' | 'lorry' | 'bike';

interface KindSpec {
  weight: number;
  speedScale: number;
  length: number;
  dwell: boolean;
}

const KINDS: Record<TrafficKind, KindSpec> = {
  car: { weight: 34, speedScale: 1, length: 4.3, dwell: false },
  van: { weight: 16, speedScale: 0.95, length: 5, dwell: false },
  tuk: { weight: 22, speedScale: 0.68, length: 2.6, dwell: true },
  bus: { weight: 11, speedScale: 0.82, length: 10.5, dwell: true },
  lorry: { weight: 12, speedScale: 0.78, length: 7.4, dwell: false },
  bike: { weight: 15, speedScale: 0.9, length: 1.9, dwell: false },
};

const BODY_COLORS = ['#e7e4dc', '#c9ccd0', '#8f1537', '#1f3f6b', '#8a8f93', '#d8b23a', '#f0efe9', '#5f6b74'];
const TUK_COLORS = ['#1d2b1f', '#2f4f2f', '#3a3a3a', '#1f3d5c'];
const BUS_COLORS = ['#b8231f', '#d8d5c8', '#1f5aa8', '#b8231f'];
const LORRY_COLORS = ['#2f6ea8', '#8a4a1e', '#5b5b5b', '#c9a227'];

const tyreMaterial = new THREE.MeshStandardMaterial({ color: '#141416', roughness: 0.95 });
const glassMaterial = new THREE.MeshStandardMaterial({
  color: '#1d2e38',
  roughness: 0.12,
  metalness: 0.7,
  transparent: true,
  opacity: 0.85,
});

interface GeometryKit {
  body: THREE.BufferGeometry[];
  glass: THREE.BufferGeometry[];
  wheels: { geometry: THREE.BufferGeometry; x: number; y: number; z: number }[];
}

const kits = new Map<TrafficKind, GeometryKit>();

function pushBox(
  target: THREE.BufferGeometry[],
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
): void {
  const geometry = new THREE.BoxGeometry(w, h, d);
  geometry.translate(x, y, z);
  target.push(geometry);
}

function wheelGeometry(radius: number, width: number): THREE.BufferGeometry {
  const geometry = new THREE.CylinderGeometry(radius, radius, width, 12);
  geometry.rotateZ(Math.PI / 2);
  return geometry;
}

function buildKit(kind: TrafficKind): GeometryKit {
  const cached = kits.get(kind);
  if (cached) return cached;
  const body: THREE.BufferGeometry[] = [];
  const glass: THREE.BufferGeometry[] = [];
  const wheels: { geometry: THREE.BufferGeometry; x: number; y: number; z: number }[] = [];
  const addWheel = (x: number, z: number, radius: number): void => {
    wheels.push({ geometry: wheelGeometry(radius, 0.24), x, y: radius, z });
  };

  if (kind === 'car') {
    pushBox(body, 1.8, 0.55, 4.2, 0, 0.62, 0);
    pushBox(body, 1.62, 0.5, 1.95, 0, 1.12, -0.15);
    pushBox(glass, 1.5, 0.42, 1.7, 0, 1.14, -0.15);
    addWheel(-0.82, 1.32, 0.32);
    addWheel(0.82, 1.32, 0.32);
    addWheel(-0.82, -1.32, 0.32);
    addWheel(0.82, -1.32, 0.32);
  } else if (kind === 'van') {
    pushBox(body, 1.94, 1.15, 4.9, 0, 0.92, 0);
    pushBox(body, 1.86, 0.6, 1.2, 0, 1.72, 1.5);
    pushBox(glass, 1.72, 0.5, 1.1, 0, 1.72, 1.52);
    addWheel(-0.86, 1.6, 0.34);
    addWheel(0.86, 1.6, 0.34);
    addWheel(-0.86, -1.55, 0.34);
    addWheel(0.86, -1.55, 0.34);
  } else if (kind === 'tuk') {
    pushBox(body, 1.34, 0.72, 2.4, 0, 0.66, 0);
    pushBox(body, 1.28, 0.82, 1.5, 0, 1.32, -0.35);
    pushBox(glass, 1.14, 0.55, 0.9, 0, 1.36, 0.32);
    addWheel(0, 1.05, 0.26);
    addWheel(-0.6, -0.85, 0.27);
    addWheel(0.6, -0.85, 0.27);
  } else if (kind === 'bus') {
    pushBox(body, 2.46, 2.1, 10.4, 0, 1.5, 0);
    pushBox(body, 2.4, 0.5, 10.2, 0, 2.72, 0);
    pushBox(glass, 2.3, 1.05, 9.4, 0, 2.0, 0);
    pushBox(glass, 2.2, 1.3, 0.12, 0, 1.9, 5.2);
    addWheel(-1.1, 3.4, 0.5);
    addWheel(1.1, 3.4, 0.5);
    addWheel(-1.1, -3.1, 0.5);
    addWheel(1.1, -3.1, 0.5);
  } else if (kind === 'lorry') {
    pushBox(body, 2.24, 1.75, 2.3, 0, 1.42, 2.5);
    pushBox(glass, 2.05, 0.62, 0.14, 0, 1.72, 3.66);
    pushBox(body, 2.3, 1.05, 5.1, 0, 1.05, -1.35);
    pushBox(body, 2.36, 0.3, 5.2, 0, 1.62, -1.35);
    addWheel(-1.02, 2.6, 0.46);
    addWheel(1.02, 2.6, 0.46);
    addWheel(-1.02, -2.7, 0.46);
    addWheel(1.02, -2.7, 0.46);
    addWheel(-1.02, -3.6, 0.46);
    addWheel(1.02, -3.6, 0.46);
  } else {
    pushBox(body, 0.44, 0.46, 1.9, 0, 0.62, 0);
    pushBox(body, 0.4, 0.82, 0.42, 0, 1.24, -0.1);
    pushBox(glass, 0.34, 0.3, 0.36, 0, 1.42, 0.28);
    addWheel(0, 0.78, 0.3);
    addWheel(0, -0.78, 0.3);
  }

  const kit = { body, glass, wheels };
  kits.set(kind, kit);
  return kit;
}

function mergeAll(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  if (parts.length === 1) return parts[0];
  let positionCount = 0;
  let indexCount = 0;
  for (const part of parts) {
    positionCount += part.getAttribute('position').count;
    indexCount += part.getIndex() ? part.getIndex()!.count : part.getAttribute('position').count;
  }
  const positions = new Float32Array(positionCount * 3);
  const normals = new Float32Array(positionCount * 3);
  const indices = new Uint32Array(indexCount);
  let vertexOffset = 0;
  let indexOffset = 0;
  for (const part of parts) {
    const pos = part.getAttribute('position');
    const nor = part.getAttribute('normal');
    positions.set(pos.array as Float32Array, vertexOffset * 3);
    normals.set(nor.array as Float32Array, vertexOffset * 3);
    const index = part.getIndex();
    if (index) {
      for (let i = 0; i < index.count; i++) indices[indexOffset + i] = index.getX(i) + vertexOffset;
      indexOffset += index.count;
    } else {
      for (let i = 0; i < pos.count; i++) indices[indexOffset + i] = i + vertexOffset;
      indexOffset += pos.count;
    }
    vertexOffset += pos.count;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeBoundingSphere();
  return geometry;
}

interface Agent {
  kind: TrafficKind;
  root: THREE.Group;
  wheels: THREE.Mesh[];
  road: Road;
  s: number;
  dir: number;
  lane: number;
  speed: number;
  cruise: number;
  dwellTimer: number;
  nextDwell: number;
  spin: number;
  stopping: boolean;
}

interface RoadJunction {
  junction: Junction;
  s: number;
}

export class Traffic {
  readonly group = new THREE.Group();
  readonly agents: Agent[] = [];
  private network: RoadNetwork;
  private world: World;
  private signals: SignalSystem;
  private rng = new Rng(24680);
  private junctionsByRoad = new Map<number, RoadJunction[]>();
  private meshes = new Map<TrafficKind, { body: THREE.BufferGeometry; glass: THREE.BufferGeometry; wheels: { geometry: THREE.BufferGeometry; x: number; y: number; z: number }[] }>();
  private maxAgents = 44;
  private lastFocus = new THREE.Vector3();

  constructor(world: World, spawnFocus: THREE.Vector3) {
    this.world = world;
    this.network = world.network;
    this.signals = world.signals;

    for (const junction of this.network.junctions) {
      const seen = new Set<number>();
      for (const leg of junction.legs) {
        if (seen.has(leg.road)) continue;
        seen.add(leg.road);
        let list = this.junctionsByRoad.get(leg.road);
        if (!list) {
          list = [];
          this.junctionsByRoad.set(leg.road, list);
        }
        list.push({ junction, s: leg.s });
      }
    }
    for (const list of this.junctionsByRoad.values()) list.sort((a, b) => a.s - b.s);

    for (let i = 0; i < this.maxAgents; i++) this.spawn(spawnFocus);
  }

  private pickKind(): TrafficKind {
    const total = Object.values(KINDS).reduce((sum, spec) => sum + spec.weight, 0);
    let roll = this.rng.next() * total;
    for (const [kind, spec] of Object.entries(KINDS)) {
      roll -= spec.weight;
      if (roll <= 0) return kind as TrafficKind;
    }
    return 'car';
  }

  private makeVehicle(kind: TrafficKind, color: string): { root: THREE.Group; wheels: THREE.Mesh[] } {
    const kit = buildKit(kind);
    let cached = this.meshes.get(kind);
    if (!cached) {
      cached = {
        body: mergeAll(kit.body),
        glass: mergeAll(kit.glass.length > 0 ? kit.glass : [new THREE.BoxGeometry(0.01, 0.01, 0.01)]),
        wheels: kit.wheels,
      };
      this.meshes.set(kind, cached);
    }
    const root = new THREE.Group();
    const bodyMaterial = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.35 });
    const bodyMesh = new THREE.Mesh(cached.body, bodyMaterial);
    bodyMesh.castShadow = true;
    bodyMesh.receiveShadow = true;
    root.add(bodyMesh);
    if (kit.glass.length > 0) {
      const glassMesh = new THREE.Mesh(cached.glass, glassMaterial);
      root.add(glassMesh);
    }
    const wheels: THREE.Mesh[] = [];
    for (const wheel of cached.wheels) {
      const mesh = new THREE.Mesh(wheel.geometry, tyreMaterial);
      mesh.position.set(wheel.x, wheel.y, wheel.z);
      mesh.castShadow = true;
      root.add(mesh);
      wheels.push(mesh);
    }
    return { root, wheels };
  }

  private colorFor(kind: TrafficKind): string {
    if (kind === 'tuk') return this.rng.pick(TUK_COLORS);
    if (kind === 'bus') return this.rng.pick(BUS_COLORS);
    if (kind === 'lorry') return this.rng.pick(LORRY_COLORS);
    if (kind === 'bike') return this.rng.pick(['#1d1d20', '#8f1537', '#1f3f6b']);
    return this.rng.pick(BODY_COLORS);
  }

  private randomSpotNear(focus: THREE.Vector3, minRadius: number, maxRadius: number): { road: Road; s: number } | null {
    for (let attempt = 0; attempt < 12; attempt++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const radius = this.rng.range(minRadius, maxRadius);
      const x = focus.x + Math.cos(angle) * radius;
      const z = focus.z + Math.sin(angle) * radius;
      const near = this.network.nearest(x, z, 140);
      if (!near) continue;
      if (near.s < 12 || near.s > near.road.length - 12) continue;
      const sample = this.network.sampleAt(near.road, near.s);
      const distance = Math.hypot(sample.x - focus.x, sample.z - focus.z);
      if (distance < minRadius * 0.7 || distance > maxRadius * 1.2) continue;
      return { road: near.road, s: near.s };
    }
    return null;
  }

  private spawn(focus: THREE.Vector3): void {
    const spot = this.randomSpotNear(focus, 60, 430);
    if (!spot) return;
    const { road, s } = spot;
    const kind = this.pickKind();
    const spec = KINDS[kind];
    const { root, wheels } = this.makeVehicle(kind, this.colorFor(kind));
    this.group.add(root);
    const cruise = (road.spec.limit / 3.6) * spec.speedScale * this.rng.range(0.72, 1.02);
    const agent: Agent = {
      kind,
      root,
      wheels,
      road,
      s,
      dir: road.spec.oneway ? 1 : this.rng.sign(),
      lane: this.rng.int(road.lanes),
      speed: cruise * 0.6,
      cruise,
      dwellTimer: 0,
      nextDwell: this.rng.range(18, 90),
      spin: 0,
      stopping: false,
    };
    this.syncTransform(agent);
    this.agents.push(agent);
  }

  private nextJunctionAhead(agent: Agent): RoadJunction | null {
    const list = this.junctionsByRoad.get(agent.road.index);
    if (!list) return null;
    if (agent.dir > 0) {
      for (const entry of list) if (entry.s > agent.s + 2) return entry;
    } else {
      for (let i = list.length - 1; i >= 0; i--) if (list[i].s < agent.s - 2) return list[i];
    }
    return null;
  }

  private updateAgent(agent: Agent, dt: number, vehiclePos: THREE.Vector3): void {
    const spec = KINDS[agent.kind];
    const road = agent.road;
    const limitSpeed = road.spec.limit / 3.6;

    if (agent.dwellTimer > 0) {
      agent.dwellTimer -= dt;
      agent.speed = damp(agent.speed, 0, 6, dt);
    } else {
      agent.nextDwell -= dt;
      if (spec.dwell && agent.nextDwell <= 0 && agent.speed < 4) {
        agent.dwellTimer = this.rng.range(1.8, 5.4);
        agent.nextDwell = this.rng.range(30, 140);
      }
      let target = Math.min(agent.cruise, limitSpeed);

      const ahead = this.nextJunctionAhead(agent);
      if (ahead) {
        const distance = Math.abs(ahead.s - agent.s);
        if (ahead.junction.signal) {
          const headingX = agent.dir * this.network.sampleAt(road, agent.s).tx;
          const headingZ = agent.dir * this.network.sampleAt(road, agent.s).tz;
          const state = this.signals.lightForHeading(ahead.junction, headingX, headingZ);
          const stopDistance = ahead.junction.radius + spec.length * 0.5 + 1.2;
          if (state === 'red' || (state === 'amber' && distance < 26)) {
            if (distance < stopDistance + 30) {
              const factor = clamp01((distance - stopDistance) / 26);
              target = Math.min(target, 12 * factor);
              if (distance < stopDistance + 1.5) target = 0;
              agent.stopping = true;
            }
          } else {
            agent.stopping = false;
          }
        } else if (distance < ahead.junction.radius + 8) {
          target = Math.min(target, 7.5);
        }
      }

      for (const other of this.agents) {
        if (other === agent) continue;
        if (other.road !== road || other.dir !== agent.dir || other.lane !== agent.lane) continue;
        const gap = (other.s - agent.s) * agent.dir;
        if (gap > 0.5 && gap < 16) {
          const needed = (gap - 5.5) / 16;
          target = Math.min(target, other.speed * clamp01(needed) + 0.4);
        }
      }

      const toPlayer = (vehiclePos.x - agent.root.position.x) ** 2 + (vehiclePos.z - agent.root.position.z) ** 2;
      const playerForward =
        (vehiclePos.x - agent.root.position.x) * Math.sin(agent.root.rotation.y) +
        (vehiclePos.z - agent.root.position.z) * Math.cos(agent.root.rotation.y);
      if (toPlayer < 90 && playerForward > 0) target = Math.min(target, 3);

      agent.speed = damp(agent.speed, Math.max(0, target), target < agent.speed ? 3.2 : 1.6, dt);
    }

    agent.s += agent.speed * dt * agent.dir;

    if (agent.s < 2 || agent.s > road.length - 2) {
      agent.speed = 0;
      agent.s = clamp(agent.s, 2, road.length - 2);
      agent.dwellTimer = Math.max(agent.dwellTimer, 0.5);
      this.relocate(agent);
      return;
    }

    agent.spin += (agent.speed / 0.34) * dt;
    for (const wheel of agent.wheels) wheel.rotation.x = agent.spin;
    this.syncTransform(agent);
  }

  private syncTransform(agent: Agent): void {
    const sample = this.network.sampleAt(agent.road, agent.s);
    const offset = this.network.laneOffset(agent.road, agent.dir, agent.lane);
    const x = sample.x + sample.tz * offset;
    const z = sample.z - sample.tx * offset;
    const y = this.world.surfaceHeight(x, z) + ROAD_LIFT;
    agent.root.position.set(x, y, z);
    agent.root.rotation.y = Math.atan2(agent.dir * sample.tx, agent.dir * sample.tz);
  }

  private relocate(agent: Agent): void {
    const spot = this.randomSpotNear(this.lastFocus, 70, 430);
    if (!spot) {
      agent.dwellTimer = 1.5;
      return;
    }
    agent.road = spot.road;
    agent.s = spot.s;
    agent.dir = spot.road.spec.oneway ? 1 : this.rng.sign();
    agent.lane = this.rng.int(spot.road.lanes);
    agent.speed = 2;
    agent.dwellTimer = 0;
    this.syncTransform(agent);
  }

  update(dt: number, focus: THREE.Vector3, vehiclePos: THREE.Vector3): void {
    this.lastFocus.copy(focus);
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const agent = this.agents[i];
      const dx = agent.root.position.x - focus.x;
      const dz = agent.root.position.z - focus.z;
      if (dx * dx + dz * dz > 620 * 620) {
        this.group.remove(agent.root);
        this.agents.splice(i, 1);
        continue;
      }
      this.updateAgent(agent, dt, vehiclePos);
    }

    let tries = 0;
    while (this.agents.length < this.maxAgents && tries < 8) {
      const before = this.agents.length;
      this.spawn(focus);
      tries++;
      if (this.agents.length === before) break;
    }
  }

  nearestDistance(pos: THREE.Vector3, radius: number): { distance: number; agent: Agent | null } {
    let best = radius;
    let found: Agent | null = null;
    for (const agent of this.agents) {
      const d = Math.hypot(agent.root.position.x - pos.x, agent.root.position.z - pos.z);
      if (d < best) {
        best = d;
        found = agent;
      }
    }
    return { distance: best, agent: found };
  }
}

interface Walker {
  road: Road;
  s: number;
  dir: number;
  side: number;
  speed: number;
  phase: number;
}

export class Pedestrians {
  readonly group = new THREE.Group();
  private walkers: Walker[] = [];
  private bodyMesh: THREE.InstancedMesh;
  private headMesh: THREE.InstancedMesh;
  private rng = new Rng(55321);
  private network: RoadNetwork;
  private world: World;
  private matrix = new THREE.Matrix4();
  private tempPosition = new THREE.Vector3();
  private tempQuaternion = new THREE.Quaternion();
  private unitScale = new THREE.Vector3(1, 1, 1);
  private upAxis = new THREE.Vector3(0, 1, 0);

  constructor(world: World, focus: THREE.Vector3, count = 80) {
    this.world = world;
    this.network = world.network;

    const bodyGeometry = new THREE.CapsuleGeometry(0.24, 0.94, 3, 6);
    const bodyMaterial = new THREE.MeshStandardMaterial({ color: '#d8cbb4', roughness: 0.85 });
    const headGeometry = new THREE.SphereGeometry(0.14, 8, 6);
    const headMaterial = new THREE.MeshStandardMaterial({ color: '#5a4433', roughness: 0.7 });

    this.bodyMesh = new THREE.InstancedMesh(bodyGeometry, bodyMaterial, count);
    this.headMesh = new THREE.InstancedMesh(headGeometry, headMaterial, count);
    this.bodyMesh.castShadow = true;
    this.bodyMesh.frustumCulled = false;
    this.headMesh.frustumCulled = false;
    this.group.add(this.bodyMesh);
    this.group.add(this.headMesh);

    for (let i = 0; i < count; i++) this.walkers.push(this.makeWalker(focus));
    const colors = new THREE.Color();
    for (let i = 0; i < count; i++) {
      colors.setHSL(this.rng.next(), 0.4, this.rng.range(0.35, 0.75));
      this.bodyMesh.setColorAt(i, colors);
    }
    if (this.bodyMesh.instanceColor) this.bodyMesh.instanceColor.needsUpdate = true;
    this.update(0, focus);
  }

  private makeWalker(focus: THREE.Vector3): Walker {
    for (let attempt = 0; attempt < 24; attempt++) {
      const road = this.rng.pick(this.network.roads);
      if (road.profile.sidewalk < 0.4) continue;
      const s = this.rng.range(4, Math.max(8, road.length - 4));
      const sample = this.network.sampleAt(road, s);
      const dist = Math.hypot(sample.x - focus.x, sample.z - focus.z);
      if (dist > 260 || dist < 12) continue;
      return {
        road,
        s,
        dir: this.rng.sign(),
        side: this.rng.sign(),
        speed: this.rng.range(0.8, 1.6),
        phase: this.rng.range(0, 6.28),
      };
    }
    const road = this.network.roads[0];
    return { road, s: 20, dir: 1, side: 1, speed: 1.1, phase: 0 };
  }

  update(dt: number, focus: THREE.Vector3): void {
    for (let i = 0; i < this.walkers.length; i++) {
      const walker = this.walkers[i];
      walker.s += walker.speed * dt * walker.dir;
      if (walker.s < 3 || walker.s > walker.road.length - 3) {
        this.walkers[i] = this.makeWalker(focus);
        continue;
      }
      walker.phase += dt * walker.speed * 6;
      const sample = this.network.sampleAt(walker.road, walker.s);
      const offset = walker.side * (walker.road.halfWidth + walker.road.profile.shoulder + 0.9);
      const x = sample.x + sample.tz * offset;
      const z = sample.z - sample.tx * offset;
      const ground = this.world.surfaceHeight(x, z);
      const bob = Math.abs(Math.sin(walker.phase)) * 0.06;
      const yaw = Math.atan2(walker.dir * sample.tx, walker.dir * sample.tz);

      this.tempQuaternion.setFromAxisAngle(this.upAxis, yaw);
      this.tempPosition.set(x, ground + 0.72 + bob, z);
      this.matrix.compose(this.tempPosition, this.tempQuaternion, this.unitScale);
      this.bodyMesh.setMatrixAt(i, this.matrix);
      this.tempQuaternion.identity();
      this.tempPosition.set(x, ground + 1.42 + bob, z);
      this.matrix.compose(this.tempPosition, this.tempQuaternion, this.unitScale);
      this.headMesh.setMatrixAt(i, this.matrix);
    }
    this.bodyMesh.instanceMatrix.needsUpdate = true;
    this.headMesh.instanceMatrix.needsUpdate = true;
  }

  hitTest(position: THREE.Vector3, radius = 1.1): boolean {
    for (const walker of this.walkers) {
      const sample = this.network.sampleAt(walker.road, walker.s);
      const offset = walker.side * (walker.road.halfWidth + walker.road.profile.shoulder + 0.9);
      const x = sample.x + sample.tz * offset;
      const z = sample.z - sample.tx * offset;
      if ((x - position.x) ** 2 + (z - position.z) ** 2 < radius * radius) return true;
    }
    return false;
  }
}

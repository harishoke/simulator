import { CLASS_PROFILE, DISTRICTS, MAP_SIZE, ROAD_STEP, ROADS, type RoadSpec } from './config';
import { rawHeightAt } from './heightfield';
import { clamp } from '../core/math';

export interface RoadSample {
  x: number;
  z: number;
  y: number;
  tx: number;
  tz: number;
  s: number;
}

export interface Road {
  index: number;
  spec: RoadSpec;
  samples: RoadSample[];
  length: number;
  laneWidth: number;
  lanes: number;
  halfWidth: number;
  profile: (typeof CLASS_PROFILE)[keyof typeof CLASS_PROFILE];
  loop: boolean;
}

export interface JunctionLeg {
  road: number;
  s: number;
  ox: number;
  oz: number;
  axis: number;
}

export interface Junction {
  id: number;
  x: number;
  z: number;
  y: number;
  radius: number;
  legs: JunctionLeg[];
  signal: boolean;
}

export interface NearestRoad {
  road: Road;
  s: number;
  lateral: number;
  distance: number;
  tx: number;
  tz: number;
  y: number;
  index: number;
}

const CELL = 64;

interface Bucket {
  cells: Map<number, number[]>;
  flat: { ri: number; si: number }[];
}

function cellKey(cx: number, cz: number): number {
  return cx * 100003 + cz;
}

function buildIndex(roads: Road[]): Bucket {
  const bucket: Bucket = { cells: new Map(), flat: [] };
  for (let ri = 0; ri < roads.length; ri++) {
    const samples = roads[ri].samples;
    for (let si = 0; si < samples.length; si++) {
      const s = samples[si];
      const cx = Math.floor((s.x + MAP_SIZE / 2) / CELL);
      const cz = Math.floor((s.z + MAP_SIZE / 2) / CELL);
      const key = cellKey(cx, cz);
      let list = bucket.cells.get(key);
      if (!list) {
        list = [];
        bucket.cells.set(key, list);
      }
      const flatIndex = bucket.flat.length;
      bucket.flat.push({ ri, si });
      list.push(flatIndex);
    }
  }
  return bucket;
}

function smoothPass(values: number[], radius: number, weight: number): number[] {
  if (radius < 1) return values;
  const out = new Array<number>(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let count = 0;
    for (let k = -radius; k <= radius; k++) {
      const j = Math.min(values.length - 1, Math.max(0, i + k));
      sum += values[j];
      count++;
    }
    out[i] = values[i] + (sum / count - values[i]) * weight;
  }
  return out;
}

function buildRoads(): Road[] {
  const roads: Road[] = [];
  for (let index = 0; index < ROADS.length; index++) {
    const spec = ROADS[index];
    const profile = CLASS_PROFILE[spec.klass];
    const pts = spec.points;
    const cumulative: number[] = [0];
    for (let i = 1; i < pts.length; i++) {
      cumulative.push(cumulative[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    }
    const length = cumulative[cumulative.length - 1];
    const closed =
      Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < 1;

    const count = Math.max(8, Math.ceil(length / ROAD_STEP) + 1);
    const step = length / (count - 1);
    const samples: RoadSample[] = [];
    let seg = 0;

    for (let i = 0; i < count; i++) {
      const target = i * step;
      while (seg < cumulative.length - 2 && cumulative[seg + 1] < target) seg++;
      const segLen = cumulative[seg + 1] - cumulative[seg] || 1;
      const t = clamp((target - cumulative[seg]) / segLen, 0, 1);
      const ax = pts[seg][0];
      const az = pts[seg][1];
      const bx = pts[seg + 1][0];
      const bz = pts[seg + 1][1];
      samples.push({
        x: ax + (bx - ax) * t,
        z: az + (bz - az) * t,
        y: 0,
        tx: 0,
        tz: 0,
        s: target,
      });
    }

    for (let i = 0; i < samples.length; i++) {
      const prev = samples[Math.max(0, i - 1)];
      const next = samples[Math.min(samples.length - 1, i + 1)];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      samples[i].tx = dx / len;
      samples[i].tz = dz / len;
    }

    for (let i = 0; i < samples.length; i++) samples[i].y = 0;

    const lanes = spec.oneway ? 1 : spec.lanes;
    roads.push({
      index,
      spec,
      samples,
      length,
      laneWidth: spec.laneWidth,
      lanes,
      halfWidth: lanes * spec.laneWidth,
      profile,
      loop: closed,
    });
  }
  return roads;
}

function segmentsIntersect(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number,
): { x: number; z: number } | null {
  const r1x = bx - ax;
  const r1z = bz - az;
  const r2x = dx - cx;
  const r2z = dz - cz;
  const denom = r1x * r2z - r1z * r2x;
  if (Math.abs(denom) < 1e-9) return null;
  const t = ((cx - ax) * r2z - (cz - az) * r2x) / denom;
  const u = ((cx - ax) * r1z - (cz - az) * r1x) / denom;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { x: ax + r1x * t, z: az + r1z * t };
}

function findJunctions(roads: Road[]): Junction[] {
  const segments: { ri: number; si: number; key: number }[] = [];
  const cells = new Map<number, number[]>();
  for (let ri = 0; ri < roads.length; ri++) {
    const samples = roads[ri].samples;
    for (let si = 0; si < samples.length - 1; si++) {
      const mx = (samples[si].x + samples[si + 1].x) / 2;
      const mz = (samples[si].z + samples[si + 1].z) / 2;
      const cx = Math.floor((mx + MAP_SIZE / 2) / CELL);
      const cz = Math.floor((mz + MAP_SIZE / 2) / CELL);
      const key = cellKey(cx, cz);
      let list = cells.get(key);
      if (!list) {
        list = [];
        cells.set(key, list);
      }
      const index = segments.length;
      segments.push({ ri, si, key });
      list.push(index);
    }
  }

  const hits: { x: number; z: number; roads: number[]; s: number[] }[] = [];
  const neighbours: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  const cellCoords = new Map<number, [number, number]>();
  for (let ri = 0; ri < roads.length; ri++) {
    const samples = roads[ri].samples;
    for (let si = 0; si < samples.length - 1; si++) {
      const mx = (samples[si].x + samples[si + 1].x) / 2;
      const mz = (samples[si].z + samples[si + 1].z) / 2;
      cellCoords.set(cellKey(Math.floor((mx + MAP_SIZE / 2) / CELL), Math.floor((mz + MAP_SIZE / 2) / CELL)), [
        Math.floor((mx + MAP_SIZE / 2) / CELL),
        Math.floor((mz + MAP_SIZE / 2) / CELL),
      ]);
    }
  }

  const visited = new Set<string>();
  const compare = (listA: number[], listB: number[], sameCell: boolean): void => {
    for (let i = 0; i < listA.length; i++) {
      const startJ = sameCell ? i + 1 : 0;
      for (let j = startJ; j < listB.length; j++) {
        const a = segments[listA[i]];
        const b = segments[listB[j]];
        if (a.ri === b.ri) continue;
        const ra = roads[a.ri].samples;
        const rb = roads[b.ri].samples;
        const hit = segmentsIntersect(
          ra[a.si].x,
          ra[a.si].z,
          ra[a.si + 1].x,
          ra[a.si + 1].z,
          rb[b.si].x,
          rb[b.si].z,
          rb[b.si + 1].x,
          rb[b.si + 1].z,
        );
        if (!hit) continue;
        const key = `${a.si}:${b.si}:${a.ri}:${b.ri}`;
        if (visited.has(key)) continue;
        visited.add(key);
        hits.push({
          x: hit.x,
          z: hit.z,
          roads: [a.ri, b.ri],
          s: [ra[a.si].s, rb[b.si].s],
        });
      }
    }
  };

  for (const [cx, cz] of cellCoords.values()) {
    const list = cells.get(cellKey(cx, cz));
    if (!list) continue;
    for (const [ox, oz] of neighbours) {
      const other = cells.get(cellKey(cx + ox, cz + oz));
      if (!other) continue;
      compare(list, other, ox === 0 && oz === 0);
    }
  }

  for (let ri = 0; ri < roads.length; ri++) {
    for (let rj = ri + 1; rj < roads.length; rj++) {
      const a = roads[ri];
      const b = roads[rj];
      const combos: [RoadSample, RoadSample][] = [
        [a.samples[0], b.samples[0]],
        [a.samples[0], b.samples[b.samples.length - 1]],
        [a.samples[a.samples.length - 1], b.samples[0]],
        [a.samples[a.samples.length - 1], b.samples[b.samples.length - 1]],
      ];
      for (const [sa, sb] of combos) {
        if (Math.hypot(sa.x - sb.x, sa.z - sb.z) < 14) {
          hits.push({
            x: (sa.x + sb.x) / 2,
            z: (sa.z + sb.z) / 2,
            roads: [ri, rj],
            s: [sa.s, sb.s],
          });
        }
      }
    }
  }

  const merged: { x: number; z: number; roads: Set<number> }[] = [];
  for (const hit of hits) {
    let target = merged.find((m) => Math.hypot(m.x - hit.x, m.z - hit.z) < 19);
    if (!target) {
      target = { x: hit.x, z: hit.z, roads: new Set<number>() };
      merged.push(target);
    }
    for (const r of hit.roads) target.roads.add(r);
  }

  const junctions: Junction[] = [];
  for (const m of merged) {
    if (m.roads.size < 2) continue;
    const legs: JunctionLeg[] = [];
    for (const ri of m.roads) {
      const road = roads[ri];
      let bestIndex = 0;
      let bestDist = Infinity;
      for (let i = 0; i < road.samples.length; i++) {
        const d = Math.hypot(road.samples[i].x - m.x, road.samples[i].z - m.z);
        if (d < bestDist) {
          bestDist = d;
          bestIndex = i;
        }
      }
      if (bestDist > 60) continue;
      const sample = road.samples[bestIndex];
      legs.push({ road: ri, s: sample.s, ox: sample.tx, oz: sample.tz, axis: 0 });
      legs.push({ road: ri, s: sample.s, ox: -sample.tx, oz: -sample.tz, axis: 0 });
    }
    if (legs.length < 2) continue;

    const repAngle = Math.atan2(legs[0].oz, legs[0].ox);
    for (const leg of legs) {
      const angle = Math.atan2(leg.oz, leg.ox);
      let diff = Math.abs((((angle - repAngle) % Math.PI) + Math.PI * 3) % Math.PI);
      diff = Math.min(diff, Math.PI - diff);
      leg.axis = diff < 0.7 ? 0 : 1;
    }

    let radius = 6;
    for (const leg of legs) {
      const road = roads[leg.road];
      radius = Math.max(radius, road.halfWidth + road.profile.shoulder + 3);
    }

    const inTown = DISTRICTS.some(
      (district) =>
        district.kind !== 'paddy' &&
        district.kind !== 'park' &&
        Math.hypot(m.x - district.center[0], m.z - district.center[1]) < district.radius * 1.15,
    );
    const signalsAllowed =
      inTown &&
      legs.some((leg) => {
        const klass = roads[leg.road].spec.klass;
        return klass === 'urban' || klass === 'arterial' || klass === 'lane';
      });

    junctions.push({
      id: junctions.length,
      x: m.x,
      z: m.z,
      y: 0,
      radius,
      legs,
      signal: signalsAllowed && legs.length >= 4,
    });
  }
  return junctions;
}

function assignHeights(roads: Road[], junctions: Junction[]): void {
  const rawSmoothed: number[][] = [];
  for (const road of roads) {
    let heights = road.samples.map((sample) => rawHeightAt(sample.x, sample.z) + 0.25);
    heights = smoothPass(heights, 6, 0.85);
    heights = smoothPass(heights, 3, 0.55);
    rawSmoothed.push(heights);
  }

  const pinned = roads.map((road) => new Uint8Array(road.samples.length));

  const padRadius = (junction: Junction): number => Math.max(9, junction.radius * 0.85);

  for (const junction of junctions) {
    const radius = padRadius(junction);
    let sum = 0;
    let count = 0;
    const pad: { road: number; index: number }[] = [];
    for (let ri = 0; ri < roads.length; ri++) {
      const road = roads[ri];
      for (let i = 0; i < road.samples.length; i++) {
        const sample = road.samples[i];
        if (Math.hypot(sample.x - junction.x, sample.z - junction.z) > radius) continue;
        pad.push({ road: ri, index: i });
        sum += rawSmoothed[ri][i];
        count++;
      }
    }
    if (count === 0) continue;
    const target = sum / count;
    junction.y = target;
    for (const entry of pad) {
      pinned[entry.road][entry.index] = 1;
      roads[entry.road].samples[entry.index].y = target;
    }
  }

  for (let ri = 0; ri < roads.length; ri++) {
    const road = roads[ri];
    for (let i = 0; i < road.samples.length; i++) {
      if (!pinned[ri][i]) road.samples[i].y = rawSmoothed[ri][i];
    }
  }

  const iterations = 220;
  for (let iter = 0; iter < iterations; iter++) {
    for (let ri = 0; ri < roads.length; ri++) {
      const road = roads[ri];
      const n = road.samples.length;
      const heights = new Float32Array(n);
      for (let i = 0; i < n; i++) heights[i] = road.samples[i].y;
      for (let i = 0; i < n; i++) {
        if (pinned[ri][i]) continue;
        const prev = i === 0 ? heights[n - 1] : heights[i - 1];
        const next = i === n - 1 ? heights[0] : heights[i + 1];
        if (i === 0 && !road.loop) continue;
        if (i === n - 1 && !road.loop) continue;
        const laplace = (prev + next) * 0.5;
        const value = heights[i];
        road.samples[i].y = value + (laplace - value) * 0.55 + (rawSmoothed[ri][i] - value) * 0.06;
      }
    }
  }

  for (let ri = 0; ri < roads.length; ri++) {
    const road = roads[ri];
    const step = road.length / (road.samples.length - 1);
    const heights = road.samples.map((sample) => sample.y);
    const limit = step * 0.16;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < heights.length; i++) {
        if (pinned[ri][i]) continue;
        const diff = heights[i] - heights[i - 1];
        if (diff > limit) heights[i] = heights[i - 1] + limit;
        else if (diff < -limit) heights[i] = heights[i - 1] - limit;
      }
      for (let i = heights.length - 2; i >= 0; i--) {
        if (pinned[ri][i]) continue;
        const diff = heights[i] - heights[i + 1];
        if (diff > limit) heights[i] = heights[i + 1] + limit;
        else if (diff < -limit) heights[i] = heights[i + 1] - limit;
      }
    }
    for (let i = 0; i < road.samples.length; i++) road.samples[i].y = heights[i];
  }
}

export interface RoadNetwork {
  roads: Road[];
  junctions: Junction[];
  junctionGrid: Map<number, Junction[]>;
  nearest(x: number, z: number, maxDist?: number): NearestRoad | null;
  sampleAt(road: Road, s: number): RoadSample;
  laneOffset(road: Road, dir: number, lane: number): number;
  nearestJunction(x: number, z: number, maxDist: number): Junction | null;
}

export function createRoadNetwork(): RoadNetwork {
  const roads = buildRoads();
  const junctions = findJunctions(roads);
  assignHeights(roads, junctions);
  return assembleNetwork(roads, junctions);
}

export function assembleNetwork(roads: Road[], junctions: Junction[]): RoadNetwork {
  const bucket = buildIndex(roads);

  const junctionGrid = new Map<number, Junction[]>();
  for (const junction of junctions) {
    const cx = Math.floor((junction.x + MAP_SIZE / 2) / 128);
    const cz = Math.floor((junction.z + MAP_SIZE / 2) / 128);
    const key = cellKey(cx, cz);
    let list = junctionGrid.get(key);
    if (!list) {
      list = [];
      junctionGrid.set(key, list);
    }
    list.push(junction);
  }

  function sampleAt(road: Road, s: number): RoadSample {
    const step = road.length / (road.samples.length - 1);
    const raw = clamp(s / step, 0, road.samples.length - 1);
    const i = Math.floor(raw);
    const j = Math.min(road.samples.length - 1, i + 1);
    const t = raw - i;
    const a = road.samples[i];
    const b = road.samples[j];
    return {
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      y: a.y + (b.y - a.y) * t,
      tx: a.tx + (b.tx - a.tx) * t,
      tz: a.tz + (b.tz - a.tz) * t,
      s,
    };
  }

  function nearest(x: number, z: number, maxDist = 90): NearestRoad | null {
    const radius = Math.max(1, Math.ceil(maxDist / CELL));
    const cx = Math.floor((x + MAP_SIZE / 2) / CELL);
    const cz = Math.floor((z + MAP_SIZE / 2) / CELL);
    let best = -1;
    let bestDist = Infinity;
    for (let ix = cx - radius; ix <= cx + radius; ix++) {
      for (let iz = cz - radius; iz <= cz + radius; iz++) {
        const list = bucket.cells.get(cellKey(ix, iz));
        if (!list) continue;
        for (const flatIndex of list) {
          const entry = bucket.flat[flatIndex];
          const sample = roads[entry.ri].samples[entry.si];
          const dx = sample.x - x;
          const dz = sample.z - z;
          const d = dx * dx + dz * dz;
          if (d < bestDist) {
            bestDist = d;
            best = flatIndex;
          }
        }
      }
    }
    if (best < 0 || Math.sqrt(bestDist) > maxDist + ROAD_STEP) return null;
    const entry = bucket.flat[best];
    const road = roads[entry.ri];
    let bestS = road.samples[entry.si].s;
    let bestLat = 0;
    let bestLocal = Infinity;
    for (const offset of [-1, 0, 1]) {
      const i = entry.si + offset;
      if (i < 0 || i >= road.samples.length - 1) continue;
      const a = road.samples[i];
      const b = road.samples[i + 1];
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const lenSq = ex * ex + ez * ez || 1;
      let t = ((x - a.x) * ex + (z - a.z) * ez) / lenSq;
      t = clamp(t, 0, 1);
      const px = a.x + ex * t;
      const pz = a.z + ez * t;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestLocal) {
        bestLocal = d;
        bestS = a.s + Math.sqrt(lenSq) * t;
        const leftX = a.tz;
        const leftZ = -a.tx;
        bestLat = (x - px) * leftX + (z - pz) * leftZ;
      }
    }
    const sample = sampleAt(road, bestS);
    return {
      road,
      s: bestS,
      lateral: bestLat,
      distance: Math.abs(bestLat),
      tx: sample.tx,
      tz: sample.tz,
      y: sample.y,
      index: entry.si,
    };
  }

  function laneOffset(road: Road, dir: number, lane: number): number {
    return dir * (lane + 0.5) * road.laneWidth;
  }

  function nearestJunction(x: number, z: number, maxDist: number): Junction | null {
    const radius = Math.max(1, Math.ceil(maxDist / 128));
    const cx = Math.floor((x + MAP_SIZE / 2) / 128);
    const cz = Math.floor((z + MAP_SIZE / 2) / 128);
    let best: Junction | null = null;
    let bestDist = maxDist * maxDist;
    for (let ix = cx - radius; ix <= cx + radius; ix++) {
      for (let iz = cz - radius; iz <= cz + radius; iz++) {
        const list = junctionGrid.get(cellKey(ix, iz));
        if (!list) continue;
        for (const junction of list) {
          const d = (junction.x - x) ** 2 + (junction.z - z) ** 2;
          if (d < bestDist) {
            bestDist = d;
            best = junction;
          }
        }
      }
    }
    return best;
  }

  return { roads, junctions, junctionGrid, nearest, sampleAt, laneOffset, nearestJunction };
}

import { CLASS_PROFILE, MAP_SIZE, type RoadClass } from './config';
import { assembleNetwork, type Junction, type JunctionLeg, type Road, type RoadNetwork, type RoadSample } from './roads';
import type { OsmData, OsmRoadWay } from './osmdata';
import { clamp } from '../core/math';

export interface OsmNetworkStats {
  roads: number;
  samples: number;
  junctions: number;
  signals: number;
  skipped: number;
}

const CLASS_MAP: Record<string, RoadClass> = {
  motorway: 'expressway',
  motorway_link: 'expressway',
  trunk: 'expressway',
  trunk_link: 'expressway',
  primary: 'arterial',
  primary_link: 'arterial',
  secondary: 'arterial',
  secondary_link: 'arterial',
  tertiary: 'urban',
  tertiary_link: 'urban',
  unclassified: 'urban',
  residential: 'urban',
  living_street: 'urban',
  road: 'urban',
  service: 'lane',
};

const MIN_LENGTH = 30;
const OSM_STEP = 9;
const MAX_ROADS = 16000;
const JUNCTION_RADIUS = 13;

function resample(points: [number, number][], step: number): RoadSample[] {
  const samples: RoadSample[] = [];
  let s = 0;
  let prevX = points[0][0];
  let prevZ = points[0][1];
  samples.push({ x: prevX, z: prevZ, y: 0, tx: 0, tz: 1, s: 0 });

  for (let i = 1; i < points.length; i++) {
    const [x, z] = points[i];
    const dx = x - prevX;
    const dz = z - prevZ;
    const segment = Math.hypot(dx, dz);
    if (segment < 1e-6) continue;
    const steps = Math.max(1, Math.ceil(segment / step));
    for (let k = 1; k <= steps; k++) {
      const t = k / steps;
      s += segment / steps;
      samples.push({ x: prevX + dx * t, z: prevZ + dz * t, y: 0, tx: 0, tz: 1, s });
    }
    prevX = x;
    prevZ = z;
  }

  for (let i = 0; i < samples.length; i++) {
    const before = samples[Math.max(0, i - 1)];
    const after = samples[Math.min(samples.length - 1, i + 1)];
    const dx = after.x - before.x;
    const dz = after.z - before.z;
    const length = Math.hypot(dx, dz) || 1;
    samples[i].tx = dx / length;
    samples[i].tz = dz / length;
  }
  return samples;
}

function toRoad(way: OsmRoadWay, index: number, landY: number): Road | null {
  const klass = CLASS_MAP[way.c];
  if (!klass) return null;
  if (way.c === 'service') return null;
  if (!Array.isArray(way.p) || way.p.length < 2) return null;

  const samples = resample(way.p, OSM_STEP);
  const length = samples[samples.length - 1].s;
  if (length < MIN_LENGTH) return null;

  const profile = CLASS_PROFILE[klass];
  const laneWidth = profile.laneWidth;
  const totalLanes = Math.max(1, Math.min(8, way.l || 2));
  const lanes = way.o ? Math.max(1, Math.round(totalLanes / 2)) : Math.max(1, Math.round(totalLanes / 2));
  for (const sample of samples) sample.y = landY;

  return {
    index,
    spec: {
      id: `osm-${index}`,
      name: way.n || way.sd || 'Unnamed road',
      klass,
      points: way.p,
      lanes,
      laneWidth,
      oneway: way.o === 1,
      hatched: false,
      limit: clamp(Math.round(way.s || 40), 20, 120),
    },
    samples,
    length,
    laneWidth,
    lanes,
    halfWidth: lanes * laneWidth,
    profile,
    loop: false,
  };
}

interface EndpointCluster {
  x: number;
  z: number;
  entries: { road: number; atStart: boolean }[];
}

export function createOsmNetwork(data: OsmData, landY = 2.2): { network: RoadNetwork; stats: OsmNetworkStats } {
  const roads: Road[] = [];
  let skipped = 0;
  for (const way of data.roads) {
    if (roads.length >= MAX_ROADS) break;
    const road = toRoad(way, roads.length, landY);
    if (road) roads.push(road);
    else skipped++;
  }

  const cell = 16;
  const grid = new Map<number, EndpointCluster[]>();
  const key = (cx: number, cz: number): number => cx * 200003 + cz;
  const clusters: EndpointCluster[] = [];

  const addEndpoint = (roadIndex: number, atStart: boolean): void => {
    const road = roads[roadIndex];
    const sample = atStart ? road.samples[0] : road.samples[road.samples.length - 1];
    const cx = Math.floor((sample.x + MAP_SIZE / 2) / cell);
    const cz = Math.floor((sample.z + MAP_SIZE / 2) / cell);
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const list = grid.get(key(ix, iz));
        if (!list) continue;
        for (const cluster of list) {
          if (Math.hypot(cluster.x - sample.x, cluster.z - sample.z) < JUNCTION_RADIUS) {
            cluster.entries.push({ road: roadIndex, atStart });
            return;
          }
        }
      }
    }
    const cluster: EndpointCluster = { x: sample.x, z: sample.z, entries: [{ road: roadIndex, atStart }] };
    const bucket = key(cx, cz);
    const list = grid.get(bucket);
    if (list) list.push(cluster);
    else grid.set(bucket, [cluster]);
    clusters.push(cluster);
  };

  for (let i = 0; i < roads.length; i++) {
    addEndpoint(i, true);
    addEndpoint(i, false);
  }

  const junctions: Junction[] = [];
  for (const cluster of clusters) {
    const unique = new Set<number>();
    for (const entry of cluster.entries) unique.add(entry.road);
    if (unique.size < 2) continue;

    const legs: JunctionLeg[] = [];
    let radius = 6;
    let axisDone = false;
    let firstAngle = 0;
    for (const entry of cluster.entries) {
      const road = roads[entry.road];
      const sample = entry.atStart ? road.samples[0] : road.samples[road.samples.length - 1];
      radius = Math.max(radius, road.halfWidth + 3);
      const s = entry.atStart ? 0 : road.length;
      const outX = entry.atStart ? -sample.tx : sample.tx;
      const outZ = entry.atStart ? -sample.tz : sample.tz;
      const angle = Math.atan2(outZ, outX);
      if (!axisDone) {
        firstAngle = angle;
        axisDone = true;
      }
      const delta = Math.abs(((angle - firstAngle + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
      const axis = delta < 0.9 ? 0 : 1;
      legs.push({ road: entry.road, s, ox: outX, oz: outZ, axis });
      legs.push({ road: entry.road, s, ox: -outX, oz: -outZ, axis });
    }

    const roadCount = legs.length / 2;
    const central = Math.hypot(cluster.x, cluster.z) < 7000;
    const signal = central && roadCount >= 3 && junctions.length % 2 === 0;

    junctions.push({
      id: junctions.length,
      x: cluster.x,
      z: cluster.z,
      y: landY,
      radius,
      legs,
      signal,
    });
  }

  const network = assembleNetwork(roads, junctions);
  let sampleCount = 0;
  for (const road of roads) sampleCount += road.samples.length;

  return {
    network,
    stats: {
      roads: roads.length,
      samples: sampleCount,
      junctions: junctions.length,
      signals: junctions.filter((junction) => junction.signal).length,
      skipped,
    },
  };
}

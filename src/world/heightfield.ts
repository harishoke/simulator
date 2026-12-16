import { clamp01, lerp, smoothstep } from '../core/math';
import { fbm2 } from '../core/rand';
import { DISTRICTS, LAKES, MAP_SIZE, SEA_BED, WATER_LEVEL } from './config';

interface Hill {
  x: number;
  z: number;
  amp: number;
  sx: number;
  sz: number;
}

const HILLS: Hill[] = [
  { x: 2520, z: 1900, amp: 235, sx: 1000, sz: 820 },
  { x: 2060, z: 820, amp: 95, sx: 620, sz: 620 },
  { x: 3080, z: 3020, amp: 275, sx: 880, sz: 820 },
  { x: 1420, z: 1520, amp: 60, sx: 820, sz: 900 },
  { x: -420, z: -1900, amp: 22, sx: 1300, sz: 950 },
  { x: 2600, z: 2380, amp: 55, sx: 420, sz: 420 },
];

export function coastX(z: number): number {
  const osm = osmCoastX(z);
  if (osm !== null) return osm;
  return -1500 + 95 * Math.sin(z / 950) + 38 * Math.sin(z / 240 + 1.7);
}

export function lakeFactor(x: number, z: number): number {
  let best = 0;
  for (const lake of LAKES) {
    const dx = x - lake.x;
    const dz = z - lake.z;
    const c = Math.cos(lake.rot);
    const s = Math.sin(lake.rot);
    const u = (dx * c + dz * s) / lake.rx;
    const v = (-dx * s + dz * c) / lake.rz;
    const d = Math.sqrt(u * u + v * v);
    if (d < 1) best = Math.max(best, 1 - d);
  }
  return best;
}

function paddyFactor(x: number, z: number): number {
  let best = 0;
  for (const d of DISTRICTS) {
    if (d.kind !== 'paddy') continue;
    const dx = x - d.center[0];
    const dz = z - d.center[1];
    best = Math.max(best, 1 - smoothstep(d.radius * 0.35, d.radius, Math.hypot(dx, dz)));
  }
  return best;
}

function urbanFactor(x: number, z: number): number {
  let best = 0;
  for (const d of DISTRICTS) {
    if (d.kind === 'paddy' || d.kind === 'park') continue;
    const dx = x - d.center[0];
    const dz = z - d.center[1];
    const dist = Math.hypot(dx, dz);
    best = Math.max(best, (1 - smoothstep(d.radius * 0.45, d.radius * 1.1, dist)) * d.density);
  }
  return best;
}

interface OsmTerrain {
  coastline: Float32Array;
  start: number;
  cell: number;
  lake: Uint8Array;
  lakeRes: number;
  landY: number;
}

let osmTerrain: OsmTerrain | null = null;

export function setOsmTerrain(terrain: OsmTerrain | null): void {
  osmTerrain = terrain;
}

export function osmCoastX(z: number): number | null {
  if (!osmTerrain) return null;
  const index = Math.round((z - osmTerrain.start) / osmTerrain.cell);
  if (index < 0 || index >= osmTerrain.coastline.length) return null;
  return osmTerrain.coastline[index];
}

function lakeAt(x: number, z: number): number {
  if (!osmTerrain) return 0;
  const t = osmTerrain;
  const ix = Math.floor(((x + MAP_SIZE / 2) / MAP_SIZE) * t.lakeRes);
  const iz = Math.floor(((z + MAP_SIZE / 2) / MAP_SIZE) * t.lakeRes);
  if (ix < 0 || iz < 0 || ix >= t.lakeRes || iz >= t.lakeRes) return 0;
  return t.lake[iz * t.lakeRes + ix];
}

export function rawHeightAt(x: number, z: number): number {
  if (osmTerrain) {
    const coast = osmCoastX(z);
    if (coast !== null) {
      if (x < coast) {
        const t = smoothstep(0, 700, coast - x);
        return lerp(-1.1, SEA_BED, t);
      }
      if (lakeAt(x, z) > 0) return WATER_LEVEL - 4.2;
      const inland = x - coast;
      return lerp(-1.1, osmTerrain.landY, smoothstep(0, 90, inland));
    }
  }
  const cx = coastX(z);
  const inland = x - cx;
  if (inland < 0) {
    const t = clamp01(-inland / 900);
    return lerp(-0.9, SEA_BED, smoothstep(0, 1, t));
  }

  const beach = -0.9 + 3.6 * smoothstep(0, 340, inland);
  const inlandWeight = smoothstep(120, 820, inland);

  let hills = 0;
  for (const hill of HILLS) {
    const dx = x - hill.x;
    const dz = z - hill.z;
    hills += hill.amp * Math.exp(-((dx * dx) / (hill.sx * hill.sx) + (dz * dz) / (hill.sz * hill.sz)));
  }

  const plain = (fbm2(x / 1150, z / 1150, 41, 4) - 0.45) * 30;
  const detail = (fbm2(x / 235, z / 235, 977, 3) - 0.5) * 5.5;
  const urban = urbanFactor(x, z);
  const relief = Math.max(0, hills + plain * (1 - 0.78 * urban) + detail);

  let h = beach + inlandWeight * relief;

  const paddy = paddyFactor(x, z);
  if (paddy > 0) h = lerp(h, 2.1, paddy * 0.9);

  const lake = lakeFactor(x, z);
  if (lake > 0) h = lerp(h, WATER_LEVEL - 5.5, smoothstep(0, 0.85, lake));

  return h;
}

export function isWater(x: number, z: number): boolean {
  return rawHeightAt(x, z) < WATER_LEVEL;
}

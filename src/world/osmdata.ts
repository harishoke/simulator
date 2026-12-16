import { MAP_SIZE, WATER_LEVEL } from './config';

export interface OsmRoadWay {
  c: string;
  n: string;
  sd: string;
  l: number;
  s: number;
  o: number;
  b: number;
  p: [number, number][];
}

export interface OsmBuildingWay {
  p: [number, number][];
  h: number;
  k: string;
}

export interface OsmWaterWay {
  p: [number, number][];
}

export interface OsmParkWay {
  p: [number, number][];
  k: string;
}

export interface OsmData {
  meta: { bbox: number[]; origin: number[]; source: string };
  roads: OsmRoadWay[];
  buildings: OsmBuildingWay[];
  water: OsmWaterWay[];
  parks: OsmParkWay[];
}

export interface OsmTerrainProfile {
  coastline: Float32Array;
  start: number;
  cell: number;
  lake: Uint8Array;
  lakeRes: number;
  landY: number;
}

export function parseOsmData(raw: unknown): OsmData {
  const data = raw as OsmData;
  if (!data || !Array.isArray(data.roads)) throw new Error('osm data: missing roads');
  return {
    meta: data.meta ?? { bbox: [], origin: [0, 0], source: '' },
    roads: data.roads ?? [],
    buildings: data.buildings ?? [],
    water: data.water ?? [],
    parks: data.parks ?? [],
  };
}

const COAST_CELL = 60;
const LAKE_RES = 512;

export function buildTerrainProfile(data: OsmData, landY = 2.2): OsmTerrainProfile {
  const start = -MAP_SIZE / 2;
  const bands = Math.ceil(MAP_SIZE / COAST_CELL);
  const coastline = new Float32Array(bands).fill(-Infinity);
  const consider = (x: number, z: number): void => {
    const index = Math.floor((z - start) / COAST_CELL);
    if (index < 0 || index >= bands) return;
    if (x > coastline[index]) coastline[index] = x;
  };
  void consider;

  const inland = new Float32Array(bands).fill(Infinity);
  const note = (x: number, z: number): void => {
    const index = Math.floor((z - start) / COAST_CELL);
    if (index < 0 || index >= bands) return;
    if (x < inland[index]) inland[index] = x;
  };
  for (const way of data.buildings) for (const [x, z] of way.p) note(x, z);
  for (const way of data.roads) for (const [x, z] of way.p) note(x, z);
  for (const way of data.parks) for (const [x, z] of way.p) note(x, z);

  let last = -Infinity;
  for (let i = 0; i < bands; i++) {
    if (inland[i] < Infinity) last = inland[i];
    coastline[i] = last;
  }
  let next = -Infinity;
  for (let i = bands - 1; i >= 0; i--) {
    if (coastline[i] > -Infinity) next = coastline[i];
    else coastline[i] = next;
  }
  for (let i = 0; i < bands; i++) {
    if (!Number.isFinite(coastline[i])) coastline[i] = 0;
    coastline[i] -= 28;
  }

  const lake = new Uint8Array(LAKE_RES * LAKE_RES);
  const toPixel = (value: number): number => ((value + MAP_SIZE / 2) / MAP_SIZE) * LAKE_RES;
  for (const way of data.water) {
    const points = way.p;
    if (points.length < 3) continue;
    const projected = points.map(([x, z]) => [toPixel(x), toPixel(z)] as [number, number]);
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, py] of projected) {
      if (py < minY) minY = py;
      if (py > maxY) maxY = py;
    }
    const y0 = Math.max(0, Math.floor(minY));
    const y1 = Math.min(LAKE_RES - 1, Math.ceil(maxY));
    for (let py = y0; py <= y1; py++) {
      const crossings: number[] = [];
      for (let i = 0; i < projected.length; i++) {
        const [x1, y1p] = projected[i];
        const [x2, y2p] = projected[(i + 1) % projected.length];
        if ((y1p <= py && y2p > py) || (y2p <= py && y1p > py)) {
          crossings.push(x1 + ((py - y1p) * (x2 - x1)) / (y2p - y1p));
        }
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, Math.round(crossings[k]));
        const to = Math.min(LAKE_RES - 1, Math.round(crossings[k + 1]));
        for (let px = from; px <= to; px++) lake[py * LAKE_RES + px] = 1;
      }
    }
  }

  return { coastline, start, cell: COAST_CELL, lake, lakeRes: LAKE_RES, landY };
}

export const OSM_WATER_LEVEL = WATER_LEVEL;

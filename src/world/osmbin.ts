import type { OsmBuildingWay, OsmData, OsmParkWay, OsmRoadWay, OsmWaterWay } from './osmdata';

const KLASS_NAMES = ['motorway', 'primary', 'residential', 'service'];
const SCALE = 4;

export function decodeOsmBinary(buffer: ArrayBuffer): OsmData {
  const view = new DataView(buffer);
  let offset = 0;

  const magic = String.fromCharCode(
    view.getUint8(0),
    view.getUint8(1),
    view.getUint8(2),
    view.getUint8(3),
  );
  if (magic !== 'SDM1') throw new Error(`map data: bad magic "${magic}"`);
  offset = 4;

  const u8 = (): number => {
    const value = view.getUint8(offset);
    offset += 1;
    return value;
  };
  const u16 = (): number => {
    const value = view.getUint16(offset, true);
    offset += 2;
    return value;
  };
  const i16 = (): number => {
    const value = view.getInt16(offset, true);
    offset += 2;
    return value;
  };
  const u32 = (): number => {
    const value = view.getUint32(offset, true);
    offset += 4;
    return value;
  };
  const i32 = (): number => {
    const value = view.getInt32(offset, true);
    offset += 4;
    return value;
  };

  const stringCount = u32();
  const strings: string[] = new Array(stringCount);
  const decoder = new TextDecoder();
  for (let i = 0; i < stringCount; i++) {
    const length = u16();
    strings[i] = decoder.decode(new Uint8Array(buffer, offset, length));
    offset += length;
  }

  const readPoints = (count: number): [number, number][] => {
    const points: [number, number][] = new Array(count);
    let x = i32();
    let z = i32();
    points[0] = [x / SCALE, z / SCALE];
    for (let i = 1; i < count; i++) {
      x += i16();
      z += i16();
      points[i] = [x / SCALE, z / SCALE];
    }
    return points;
  };

  const roadCount = u32();
  const roads: OsmRoadWay[] = new Array(roadCount);
  for (let i = 0; i < roadCount; i++) {
    const klass = u8();
    const nameIndex = u16();
    const lanes = u8();
    const speed = u8();
    const flags = u8();
    const pointCount = u16();
    const points = readPoints(pointCount);
    roads[i] = {
      c: KLASS_NAMES[klass] ?? 'residential',
      n: strings[nameIndex] ?? '',
      sd: '',
      l: lanes,
      s: speed,
      o: flags & 1,
      b: (flags & 2) >> 1,
      p: points,
    };
  }

  const buildingCount = u32();
  const buildings: OsmBuildingWay[] = new Array(buildingCount);
  for (let i = 0; i < buildingCount; i++) {
    const height = u8();
    const pointCount = u16();
    buildings[i] = { p: readPoints(pointCount), h: height / 2, k: 'yes' };
  }

  const readPolygons = (count: number): [number, number][][] => {
    const polygons: [number, number][][] = new Array(count);
    for (let i = 0; i < count; i++) {
      const pointCount = u16();
      polygons[i] = readPoints(pointCount);
    }
    return polygons;
  };

  const waterPoints = readPolygons(u32());
  const parkPoints = readPolygons(u32());

  const water: OsmWaterWay[] = waterPoints.map((p) => ({ p }));
  const parks: OsmParkWay[] = parkPoints.map((p) => ({ p, k: 'park' }));

  return {
    meta: { bbox: [], origin: [0, 0], source: 'OpenStreetMap ODbL 1.0 via Geofabrik' },
    roads,
    buildings,
    water,
    parks,
  };
}

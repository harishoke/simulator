import { readFileSync } from 'node:fs';
import type { OsmData } from '../src/world/osmdata.ts';
import { decodeOsmBinary } from '../src/world/osmbin.ts';

export function loadOsmFromDisk(path = 'assets/maps/colombo.osm.bin'): OsmData {
  const buffer = readFileSync(path);
  const view = new Uint8Array(buffer);
  return decodeOsmBinary(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer);
}

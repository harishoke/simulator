import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parseOsmData, type OsmData } from '../src/world/osmdata.ts';

export function loadOsmFromDisk(path = 'public/data/colombo.osm.json.gz'): OsmData {
  const buffer = readFileSync(path);
  return parseOsmData(JSON.parse(gunzipSync(buffer).toString('utf8')));
}

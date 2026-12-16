import './domstub.ts';
import { loadOsmFromDisk } from './osm-load.ts';
import { createOsmNetwork } from '../src/world/osmnetwork.ts';
import { buildTerrainProfile } from '../src/world/osmdata.ts';

let failures = 0;
function check(name: string, condition: boolean, detail = ''): void {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const started = Date.now();
const osm = loadOsmFromDisk();
const profile = buildTerrainProfile(osm);
const { network, stats } = createOsmNetwork(osm, profile.landY);
const buildMs = Date.now() - started;

console.log(`osm -> ${stats.roads} roads, ${stats.samples} samples, ${stats.junctions} junctions, ${stats.signals} signals (${buildMs}ms)`);
console.log(`raw: ${osm.roads.length} ways, ${osm.buildings.length} buildings, ${osm.water.length} water, ${osm.parks.length} parks`);

check('roads imported', stats.roads > 5000, String(stats.roads));
check('junctions detected', stats.junctions > 1000, String(stats.junctions));
check('signals placed', stats.signals > 50, String(stats.signals));
check('network builds in reasonable time', buildMs < 20000, `${buildMs}ms`);

const named = network.roads.filter((road) => road.spec.name !== 'Unnamed road');
check('roads keep their real names', named.length > 1000, String(named.length));
const galle = network.roads.find((road) => /galle/i.test(road.spec.name));
check('Galle Road exists in the real data', Boolean(galle), galle?.spec.name ?? 'none');

let bad = 0;
for (const road of network.roads) {
  if (road.length <= 0 || road.samples.length < 2) bad++;
  for (const sample of road.samples) {
    if (!Number.isFinite(sample.x) || !Number.isFinite(sample.z) || !Number.isFinite(sample.tx)) bad++;
  }
  if (Math.abs(Math.hypot(road.samples[0].tx, road.samples[0].tz) - 1) > 0.01) bad++;
}
check('every road has finite geometry and unit tangents', bad === 0, String(bad));

const probe = galle ?? network.roads[0];
const mid = network.sampleAt(probe, probe.length / 2);
const near = network.nearest(mid.x, mid.z, 30);
check('nearest() resolves onto a real road', Boolean(near));
check('nearest distance is small on the road', (near?.distance ?? 99) < 2, String(near?.distance.toFixed(2)));

const offset = network.laneOffset(probe, 1, 0);
check('lane offset is half a lane from the centre', Math.abs(offset - probe.laneWidth / 2) < 0.01, String(offset));

let signalLegs = 0;
for (const junction of network.junctions) {
  if (junction.signal && junction.legs.length >= 4) signalLegs++;
}
check('signalised junctions have two axes of legs', signalLegs > 50, String(signalLegs));

const junction = network.junctions.find((j) => j.signal);
if (junction) {
  const found = network.nearestJunction(junction.x, junction.z, 40);
  check('nearestJunction finds the junction back', found?.id === junction.id);
}

const limits = new Set(network.roads.map((road) => road.spec.limit));
console.log(`speed limits in use: ${[...limits].sort((a, b) => a - b).join(', ')}`);

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall network checks passed');

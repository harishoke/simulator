import { createRoadNetwork } from '../src/world/roads.ts';
import { ROADS } from '../src/world/config.ts';

let failures = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) {
    console.log(`  ok   ${name}`);
  } else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const network = createRoadNetwork();
console.log(`roads: ${network.roads.length} junctions: ${network.junctions.length}`);

const totalSamples = network.roads.reduce((sum, r) => sum + r.samples.length, 0);
console.log(`samples: ${totalSamples}`);
console.log(`signals: ${network.junctions.filter((j) => j.signal).length}`);

const byId = new Map(network.roads.map((r) => [r.spec.id, r]));

check('all configured roads built', network.roads.length === ROADS.length);

let badSample = 0;
let steepest = 0;
for (const road of network.roads) {
  const step = road.length / (road.samples.length - 1);
  for (let i = 0; i < road.samples.length; i++) {
    const s = road.samples[i];
    if (!Number.isFinite(s.x) || !Number.isFinite(s.y) || !Number.isFinite(s.z)) badSample++;
    if (i > 0) {
      const grade = Math.abs(s.y - road.samples[i - 1].y) / step;
      if (grade > steepest) steepest = grade;
    }
  }
}
console.log(`steepest grade: ${(steepest * 100).toFixed(1)}%`);
check('no NaN samples', badSample === 0, String(badSample));
check('grades stay drivable', steepest < 0.2, steepest.toFixed(3));

check('junction network detected', network.junctions.length >= 12, String(network.junctions.length));
check('signals on city junctions', network.junctions.filter((j) => j.signal).length >= 4);

const galle = byId.get('galle-fort');
check('galle road present', !!galle);

if (galle) {
  const idx = Math.min(120, galle.samples.length - 2);
  const sample = galle.samples[idx];
  const leftX = sample.tz;
  const leftZ = -sample.tx;
  const px = sample.x + leftX * 1.75;
  const pz = sample.z + leftZ * 1.75;
  const near = network.nearest(px, pz, 60);
  check('nearest finds galle road', near?.road.spec.id === 'galle-fort', near?.road.spec.id ?? 'none');
  check(
    'lateral sign is positive on the left of travel',
    !!near && near.lateral > 1.2 && near.lateral < 2.3,
    near ? near.lateral.toFixed(2) : 'none',
  );
  check('speed limit resolved', near?.road.spec.limit === 40, String(near?.road.spec.limit));
  check('off map returns null', network.nearest(px + 3000, pz + 3000, 80) === null);

  const lane = network.laneOffset(galle, 1, 1);
  check('lane offset maths', Math.abs(lane - 1.5 * galle.laneWidth) < 1e-6, String(lane));
}

let worstLegGap = 0;
let legsOk = true;
for (const junction of network.junctions) {
  if (junction.legs.length < 2) legsOk = false;
  for (const leg of junction.legs) {
    const road = network.roads[leg.road];
    const sample = network.sampleAt(road, leg.s);
    worstLegGap = Math.max(worstLegGap, Math.abs(sample.y - junction.y));
  }
}
check('every junction has two legs', legsOk);
check('junction heights are shared', worstLegGap < 2.5, worstLegGap.toFixed(2));

let minPair = Infinity;
for (let i = 0; i < network.junctions.length; i++) {
  for (let j = i + 1; j < network.junctions.length; j++) {
    const a = network.junctions[i];
    const b = network.junctions[j];
    minPair = Math.min(minPair, Math.hypot(a.x - b.x, a.z - b.z));
  }
}
check('junctions are distinct', minPair > 20, minPair.toFixed(1));

const start = network.nearest(-1145, -280, 40);
check('start position on a road', !!start, start?.road.spec.id ?? 'none');
if (start) {
  const p = network.sampleAt(start.road, start.s);
  console.log(
    `start: ${start.road.spec.name} at (${p.x.toFixed(0)}, ${p.y.toFixed(1)}, ${p.z.toFixed(0)}) lateral ${start.lateral.toFixed(2)}`,
  );
}

const limits = new Map<number, number>();
for (const road of network.roads) limits.set(road.spec.limit, (limits.get(road.spec.limit) ?? 0) + 1);
console.log('speed limits in use:', [...limits.entries()].sort((a, b) => a[0] - b[0]).map(([k, v]) => `${k}km/h:${v}`).join(' '));

const legCounts = network.junctions.map((j) => j.legs.length);
const histogram = new Map<number, number>();
for (const n of legCounts) histogram.set(n, (histogram.get(n) ?? 0) + 1);
console.log('junction legs:', [...histogram.entries()].map(([k, v]) => `${k}:${v}`).join(' '));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall network checks passed');

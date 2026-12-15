import './domstub.ts';
import * as THREE from 'three';
import { World } from '../src/world/world.ts';
import { Vehicle } from '../src/vehicle/vehicle.ts';
import { Traffic, Pedestrians } from '../src/traffic/traffic.ts';
import { TrafficRules } from '../src/rules/rules.ts';
import { START_POINT } from '../src/world/config.ts';

let failures = 0;

function check(name: string, condition: boolean, detail = ''): void {
  if (condition) console.log(`  ok   ${name}`);
  else {
    failures++;
    console.log(`  FAIL ${name} ${detail}`);
  }
}

const scene = new THREE.Scene();
const started = Date.now();
const world = new World(scene, () => {});
const buildMs = Date.now() - started;
console.log(`world built in ${buildMs}ms, ${scene.children.length} top level objects`);
console.log(`road meshes: ${world.roadMeshes.group.children.length}, buildings: ${world.buildings.instances.length}`);
console.log(`streetlamps: ${world.props.streetlamps.length}, junctions: ${world.network.junctions.length}`);

check('world built under 20s', buildMs < 20000, `${buildMs}ms`);
check('buildings generated', world.buildings.instances.length > 300, String(world.buildings.instances.length));
check('terrain chunks present', world.terrain.group.children.length > 2);

const spawnNear = world.network.nearest(START_POINT.x, START_POINT.z, 80);
if (!spawnNear) throw new Error('no spawn');
const sample = world.network.sampleAt(spawnNear.road, spawnNear.s);
const offset = world.network.laneOffset(spawnNear.road, 1, Math.max(0, spawnNear.road.lanes - 1));
const spawnX = sample.x + sample.tz * offset;
const spawnZ = sample.z - sample.tx * offset;
const spawnYaw = Math.atan2(sample.tx, sample.tz);

const vehicle = new Vehicle();
vehicle.reset(spawnX, spawnZ, spawnYaw, world);
scene.add(vehicle.visual.root);

const traffic = new Traffic(world, vehicle.position);
const pedestrians = new Pedestrians(world, vehicle.position, 24);
const rules = new TrafficRules();

const startPos = vehicle.position.clone();
const startAgentPositions = new Map<object, THREE.Vector3>();
for (const agent of traffic.agents) startAgentPositions.set(agent, agent.root.position.clone());
const dt = 1 / 60;
let nanSeen = false;
let minClearance = Infinity;
let maxSpeed = 0;

const throttleFor = (t: number): number => (t < 5 ? 1 : t < 8 ? 0.45 : 0);

for (let step = 0; step < 60 * 30; step++) {
  const t = step * dt;
  const steer = t > 5 && t < 9 ? Math.sin(t * 0.9) : t > 12 && t < 16 ? Math.sin(t * 0.4) : 0;
  vehicle.update(
    dt,
    {
      throttle: throttleFor(t),
      brake: t > 20 && t < 22 ? 1 : 0,
      steer,
      handbrake: t > 24 && t < 25,
      shiftUp: false,
      shiftDown: false,
    },
    world,
  );
  traffic.update(dt, vehicle.position, vehicle.position);
  pedestrians.update(dt, vehicle.position);
  rules.update(dt, vehicle, world, pedestrians, 0);

  if (!Number.isFinite(vehicle.position.x) || !Number.isFinite(vehicle.position.z) || !Number.isFinite(vehicle.position.y)) {
    nanSeen = true;
    break;
  }
  const ground = world.surfaceHeight(vehicle.position.x, vehicle.position.z);
  minClearance = Math.min(minClearance, vehicle.position.y - ground);
  maxSpeed = Math.max(maxSpeed, vehicle.speedKmh);
}

const travelled = Math.hypot(vehicle.position.x - startPos.x, vehicle.position.z - startPos.z);
console.log(`max speed ${maxSpeed.toFixed(0)} km/h, travelled ${travelled.toFixed(0)}m, min clearance ${minClearance.toFixed(2)}m`);
console.log(`road: ${rules.state.roadName} limit ${rules.state.limit} fines ${rules.fines} points ${rules.points}`);
console.log(`traffic agents ${traffic.agents.length}, incidents ${rules.events.length}`);

check('vehicle state stays finite', !nanSeen);
check('vehicle reaches driving speed', maxSpeed > 40, `${maxSpeed.toFixed(0)} km/h`);
check('vehicle travels a useful distance', travelled > 60, `${travelled.toFixed(0)}m`);
check('vehicle stays on top of the surface', minClearance > -0.6, minClearance.toFixed(2));
check('rules observe a real road', rules.state.limit > 0 && rules.state.roadName.length > 3);
check('traffic keeps flowing', traffic.agents.length > 10, String(traffic.agents.length));

let moved = 0;
for (const agent of traffic.agents) {
  const before = startAgentPositions.get(agent);
  if (!before) continue;
  const after = agent.root.position;
  if (Math.hypot(after.x - before.x, after.z - before.z) > 1) moved++;
}
check('most traffic agents are moving', moved >= Math.floor(traffic.agents.length * 0.5), `${moved}/${traffic.agents.length}`);

let agentsOnRoad = 0;
for (const agent of traffic.agents) {
  const near = world.network.nearest(agent.root.position.x, agent.root.position.z, 30);
  if (near && near.distance < near.road.halfWidth + 1.2) agentsOnRoad++;
}
check('traffic hugs its lane', agentsOnRoad >= Math.floor(traffic.agents.length * 0.75), `${agentsOnRoad}/${traffic.agents.length}`);

const signalJunction = world.network.junctions.find((j) => j.signal);
if (signalJunction) {
  const states = new Set<string>();
  for (let i = 0; i < 60; i++) {
    world.signals.update(1, 12);
    states.add(world.signals.stateFor(signalJunction, 0));
    states.add(world.signals.stateFor(signalJunction, 1));
  }
  check('signals cycle through all states', states.has('green') && states.has('amber') && states.has('red'), [...states].join(','));
  const night = world.signals;
  night.update(1, 23.5);
  check('late night uses flashing amber', night.stateFor(signalJunction, 0) === 'flashing');
}

scene.updateMatrixWorld(true);

const ray = new THREE.Raycaster();
const down = new THREE.Vector3(0, -1, 0);
const probe = (x: number, z: number, objects: THREE.Object3D[]): number | null => {
  ray.set(new THREE.Vector3(x, 400, z), down);
  const hits = ray.intersectObjects(objects, false);
  return hits.length > 0 ? hits[0].point.y : null;
};

const roadMeshes = world.roadMeshes.group.children;
let ribbonErrors = 0;
let ribbons = 0;
for (const road of world.network.roads) {
  for (const fraction of [0.2, 0.5, 0.8]) {
    const sample = world.network.sampleAt(road, road.length * fraction);
    const hit = probe(sample.x, sample.z, roadMeshes);
    if (hit === null) continue;
    ribbons++;
    if (Math.abs(hit - (sample.y + 0.03)) > 0.35) ribbonErrors++;
  }
}
check('road ribbon geometry matches its profile', ribbons > 20 && ribbonErrors === 0, `${ribbonErrors}/${ribbons} off`);

const wheelWorld = new THREE.Vector3();
let worstWheel = 0;
for (const wheel of vehicle.visual.wheels) {
  wheel.pivot.getWorldPosition(wheelWorld);
  const ground = world.surfaceHeight(wheelWorld.x, wheelWorld.z);
  worstWheel = Math.max(worstWheel, Math.abs(wheelWorld.y - (ground + 0.34)));
}
check('wheels sit on the road surface', worstWheel < 0.45, worstWheel.toFixed(2));

let sunkBuildings = 0;
for (const b of world.buildings.instances) {
  const base = b.y - 0.4;
  const ground = world.surface.heightAt(b.x, b.z);
  if (base > ground + 1.5) sunkBuildings++;
}
check('buildings are grounded', sunkBuildings === 0, `${sunkBuildings} floating`);

const camera = new THREE.PerspectiveCamera(68, 16 / 9, 0.4, 12000);
camera.position.set(spawnX - Math.sin(spawnYaw) * 8, world.surfaceHeight(spawnX, spawnZ) + 3, spawnZ - Math.cos(spawnYaw) * 8);
camera.lookAt(spawnX, world.surfaceHeight(spawnX, spawnZ) + 1, spawnZ);
camera.updateMatrixWorld(true);
const ndc = vehicle.position.clone().project(camera);
check('car projects near the centre of the view', Math.abs(ndc.x) < 0.25 && ndc.y < 0.35, `${ndc.x.toFixed(2)},${ndc.y.toFixed(2)}`);
const aheadPoint = new THREE.Vector3(
  spawnX + Math.sin(spawnYaw) * 25,
  world.surfaceHeight(spawnX, spawnZ) + 1,
  spawnZ + Math.cos(spawnYaw) * 25,
).project(camera);
check('the road ahead stays in frame', aheadPoint.y > ndc.y - 0.1 && Math.abs(aheadPoint.x) < 0.9, `${aheadPoint.x.toFixed(2)},${aheadPoint.y.toFixed(2)}`);

const heightOnRoad = world.surfaceHeight(spawnX, spawnZ);
check('road surface resolves a height', Number.isFinite(heightOnRoad) && heightOnRoad > -20, heightOnRoad.toFixed(2));

if (failures > 0) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall simulation checks passed');

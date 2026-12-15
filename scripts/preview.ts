import './domstub.ts';
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { World } from '../src/world/world.ts';
import { MAP_HALF, MAP_SIZE, WATER_LEVEL, DISTRICTS } from '../src/world/config.ts';

const size = 1100;
const pixels = new Uint8Array(size * size * 4);
const network = {
  world: null as unknown as World,
};

const world = new World({ add: () => {}, children: [] } as unknown as never, () => {});
network.world = world;

const toPixel = (x: number, z: number): [number, number] => [
  Math.round(((x + MAP_HALF) / MAP_SIZE) * size),
  Math.round(((z + MAP_HALF) / MAP_SIZE) * size),
];

const setPixel = (px: number, py: number, r: number, g: number, b: number): void => {
  if (px < 0 || py < 0 || px >= size || py >= size) return;
  const index = (py * size + px) * 4;
  pixels[index] = r;
  pixels[index + 1] = g;
  pixels[index + 2] = b;
  pixels[index + 3] = 255;
};

for (let py = 0; py < size; py++) {
  for (let px = 0; px < size; px++) {
    const x = (px / size) * MAP_SIZE - MAP_HALF;
    const z = (py / size) * MAP_SIZE - MAP_HALF;
    const h = world.surface.heightAt(x, z);
    let r: number;
    let g: number;
    let b: number;
    if (h < WATER_LEVEL) {
      r = 24;
      g = 72;
      b = 104;
    } else if (h < WATER_LEVEL + 3.5) {
      r = 198;
      g = 178;
      b = 132;
    } else {
      const shade = Math.min(1, h / 260);
      r = Math.round(84 - shade * 24);
      g = Math.round(116 - shade * 26);
      b = Math.round(58 - shade * 10);
      if (h > 120) {
        r = Math.round(96 - shade * 20);
        g = Math.round(96 - shade * 16);
        b = Math.round(78 - shade * 10);
      }
    }
    setPixel(px, py, r, g, b);
  }
}

for (const district of DISTRICTS) {
  const radius = district.radius * 0.25;
  for (const building of world.buildings.instances) {
    void building;
    break;
  }
  void radius;
}

for (const building of world.buildings.instances) {
  const [px, py] = toPixel(building.x, building.z);
  const w = Math.max(1, Math.round((building.w / MAP_SIZE) * size));
  const d = Math.max(1, Math.round((building.d / MAP_SIZE) * size));
  const tone = building.h > 40 ? 210 : building.h > 18 ? 176 : 150;
  for (let dy = 0; dy < d; dy++) {
    for (let dx = 0; dx < w; dx++) setPixel(px + dx - (w >> 1), py + dy - (d >> 1), tone, tone - 6, tone - 16);
  }
}

for (const road of world.network.roads) {
  const width = road.spec.klass === 'expressway' ? 4 : road.spec.klass === 'lane' ? 1 : 2;
  for (let i = 0; i < road.samples.length - 1; i++) {
    const a = road.samples[i];
    const b = road.samples[i + 1];
    const [ax, ay] = toPixel(a.x, a.z);
    const [bx, by] = toPixel(b.x, b.z);
    const steps = Math.max(Math.abs(bx - ax), Math.abs(by - ay));
    for (let s = 0; s <= steps; s++) {
      const t = steps === 0 ? 0 : s / steps;
      const px = Math.round(ax + (bx - ax) * t);
      const py = Math.round(ay + (by - ay) * t);
      for (let w = -width; w <= width; w++) {
        const tone = road.spec.klass === 'expressway' ? 235 : 205;
        setPixel(px + w, py, tone, tone, tone - 8);
      }
    }
  }
}

for (const junction of world.network.junctions) {
  const [px, py] = toPixel(junction.x, junction.z);
  for (let dy = -3; dy <= 3; dy++) {
    for (let dx = -3; dx <= 3; dx++) {
      setPixel(px + dx, py + dy, junction.signal ? 235 : 200, junction.signal ? 60 : 190, junction.signal ? 60 : 180);
    }
  }
}

const raw = Buffer.alloc(size * (size * 4 + 1));
for (let y = 0; y < size; y++) {
  raw[y * (size * 4 + 1)] = 0;
  for (let x = 0; x < size * 4; x++) {
    raw[y * (size * 4 + 1) + 1 + x] = pixels[y * size * 4 + x];
  }
}

function crc32(buffer: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])));
  return Buffer.concat([length, typeBuffer, data, crc]);
}

const header = Buffer.alloc(13);
header.writeUInt32BE(size, 0);
header.writeUInt32BE(size, 4);
header[8] = 8;
header[9] = 6;

const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', header),
  chunk('IDAT', deflateSync(raw, { level: 6 })),
  chunk('IEND', Buffer.alloc(0)),
]);

mkdirSync('.tmp', { recursive: true });
writeFileSync('.tmp/map-preview.png', png);
console.log(`wrote .tmp/map-preview.png (${(png.length / 1024).toFixed(0)} kB) with ${world.buildings.instances.length} buildings`);

import * as THREE from 'three';
import type { Road, RoadNetwork } from './roads';
import { asphaltTexture, sidewalkTexture } from '../core/textures';

export const ROAD_LIFT = 0.03;

interface Corner {
  x: number;
  y: number;
  z: number;
  u: number;
  v: number;
}

const WHITE = new THREE.Color('#f2efe6');
const YELLOW = new THREE.Color('#e8c33c');
const KERB = new THREE.Color('#bdb6a6');
const PAVE = new THREE.Color('#c3bdb0');
const SHOULDER = new THREE.Color('#7a736a');

class Builder {
  private positions: number[] = [];
  private uvs: number[] = [];
  private colors: number[] = [];
  private indices: number[] = [];

  quad(a: Corner, b: Corner, c: Corner, d: Corner, color: THREE.Color): void {
    const base = this.positions.length / 3;
    for (const corner of [a, b, c, d]) {
      this.positions.push(corner.x, corner.y, corner.z);
      this.uvs.push(corner.u, corner.v);
      this.colors.push(color.r, color.g, color.b);
    }
    this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  build(): THREE.BufferGeometry | null {
    if (this.indices.length === 0) return null;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeVertexNormals();
    const normal = geometry.getAttribute('normal');
    let sum = 0;
    for (let i = 0; i < normal.count; i++) sum += normal.getY(i);
    if (sum < 0) {
      const index = geometry.getIndex();
      if (index) {
        for (let i = 0; i < index.count; i += 3) {
          const b = index.getX(i + 1);
          const c = index.getX(i + 2);
          index.setX(i + 1, c);
          index.setX(i + 2, b);
        }
        index.needsUpdate = true;
      }
      geometry.computeVertexNormals();
    }
    geometry.computeBoundingSphere();
    return geometry;
  }
}

interface SweepOptions {
  offsetA: number;
  offsetB: number;
  yOff: number;
  uScale: number;
  vScale: number;
  color: THREE.Color;
  s0?: number;
  s1?: number;
  step?: number;
}

function sweep(builder: Builder, road: Road, network: RoadNetwork, options: SweepOptions): void {
  const s0 = Math.max(0, options.s0 ?? 0);
  const s1 = Math.min(road.length, options.s1 ?? road.length);
  if (s1 - s0 < 0.05) return;
  const step = options.step ?? 4;
  const uMax = Math.abs(options.offsetB - options.offsetA) / options.uScale;

  const corner = (s: number, offset: number, u: number): Corner => {
    const sample = network.sampleAt(road, s);
    const nx = sample.tz;
    const nz = -sample.tx;
    return {
      x: sample.x + nx * offset,
      y: sample.y + options.yOff,
      z: sample.z + nz * offset,
      u,
      v: s / options.vScale,
    };
  };

  let previousA = corner(s0, options.offsetA, 0);
  let previousB = corner(s0, options.offsetB, uMax);
  const count = Math.max(1, Math.ceil((s1 - s0) / step));
  for (let i = 1; i <= count; i++) {
    const s = s0 + ((s1 - s0) * i) / count;
    const a = corner(s, options.offsetA, 0);
    const b = corner(s, options.offsetB, uMax);
    builder.quad(previousA, previousB, b, a, options.color);
    previousA = a;
    previousB = b;
  }
}

function dashed(
  builder: Builder,
  road: Road,
  network: RoadNetwork,
  offset: number,
  width: number,
  color: THREE.Color,
  dash = 3,
  gap = 4.5,
): void {
  const period = dash + gap;
  for (let s = 2; s < road.length - 1; s += period) {
    sweep(builder, road, network, {
      offsetA: offset - width / 2,
      offsetB: offset + width / 2,
      yOff: ROAD_LIFT + 0.012,
      uScale: 1,
      vScale: 1,
      color,
      s0: s,
      s1: Math.min(s + dash, road.length - 1),
      step: 1.5,
    });
  }
}

function solid(
  builder: Builder,
  road: Road,
  network: RoadNetwork,
  offset: number,
  width: number,
  color: THREE.Color,
  s0 = 0,
  s1 = road.length,
  step = 4,
): void {
  sweep(builder, road, network, {
    offsetA: offset - width / 2,
    offsetB: offset + width / 2,
    yOff: ROAD_LIFT + 0.012,
    uScale: 1,
    vScale: 1,
    color,
    s0,
    s1,
    step: Math.max(3, step),
  });
}

function disc(
  builder: Builder,
  x: number,
  y: number,
  z: number,
  radius: number,
  color: THREE.Color,
  segments = 26,
): void {
  const centre: Corner = { x, y, z, u: 0.5, v: 0.5 };
  for (let i = 0; i < segments; i++) {
    const a0 = (i / segments) * Math.PI * 2;
    const a1 = ((i + 1) / segments) * Math.PI * 2;
    const p0: Corner = {
      x: x + Math.cos(a0) * radius,
      y,
      z: z + Math.sin(a0) * radius,
      u: 0.5 + Math.cos(a0) * 0.5,
      v: 0.5 + Math.sin(a0) * 0.5,
    };
    const p1: Corner = {
      x: x + Math.cos(a1) * radius,
      y,
      z: z + Math.sin(a1) * radius,
      u: 0.5 + Math.cos(a1) * 0.5,
      v: 0.5 + Math.sin(a1) * 0.5,
    };
    builder.quad(centre, p0, p1, p1, color);
  }
}

export class RoadMeshes {
  readonly group = new THREE.Group();

  constructor(network: RoadNetwork) {
    const asphalt = new Builder();
    const markings = new Builder();
    const pavement = new Builder();
    const kerbs = new Builder();

    for (const road of network.roads) {
      const minor = road.spec.klass === 'urban' || road.spec.klass === 'lane';
      const step = road.spec.klass === 'expressway' ? 4 : minor ? 11 : 6;
      const half = road.halfWidth;
      const shoulder = road.profile.shoulder;
      const edge = half + shoulder;
      const y = ROAD_LIFT;

      sweep(asphalt, road, network, {
        offsetA: -edge,
        offsetB: edge,
        yOff: y,
        uScale: 5,
        vScale: 5,
        color: WHITE,
        step,
      });

      if (shoulder > 0.2 && !minor) {
        for (const sign of [-1, 1]) {
          sweep(asphalt, road, network, {
            offsetA: sign * half,
            offsetB: sign * edge,
            yOff: y + 0.004,
            uScale: 4,
            vScale: 4,
            color: SHOULDER,
            step,
          });
        }
      }

      solid(markings, road, network, -half + 0.22, 0.14, WHITE, 0, road.length, step);
      solid(markings, road, network, half - 0.22, 0.14, WHITE, 0, road.length, step);

      if (!road.spec.oneway) {
        if (road.spec.hatched) {
          solid(markings, road, network, -0.18, 0.13, YELLOW);
          solid(markings, road, network, 0.18, 0.13, YELLOW);
        } else if (road.spec.klass === 'expressway' || road.spec.klass === 'arterial') {
          solid(markings, road, network, -0.17, 0.13, WHITE);
          solid(markings, road, network, 0.17, 0.13, WHITE);
        } else if (!minor) {
          dashed(markings, road, network, 0, 0.12, WHITE, 3.5, 5);
        }
      }

      for (let lane = 1; lane < road.lanes && !minor; lane++) {
        for (const sign of [-1, 1]) {
          if (road.spec.oneway && sign < 0) continue;
          dashed(markings, road, network, sign * lane * road.laneWidth, 0.11, WHITE, 2.5, 5.5);
        }
      }

      if (road.profile.kerb && !minor) {
        for (const sign of [-1, 1]) {
          sweep(kerbs, road, network, {
            offsetA: sign * edge,
            offsetB: sign * (edge + 0.45),
            yOff: y + 0.14,
            uScale: 1.6,
            vScale: 1.6,
            color: KERB,
            step: 16,
          });
          if (road.profile.sidewalk > 0.2) {
            sweep(pavement, road, network, {
              offsetA: sign * (edge + 0.45),
              offsetB: sign * (edge + 0.45 + road.profile.sidewalk),
              yOff: y + 0.145,
              uScale: 2,
              vScale: 2,
              color: PAVE,
              step: 16,
            });
          }
        }
      } else if (road.profile.sidewalk > 0.2 && !minor) {
        for (const sign of [-1, 1]) {
          sweep(pavement, road, network, {
            offsetA: sign * edge,
            offsetB: sign * (edge + road.profile.sidewalk),
            yOff: y + 0.12,
            uScale: 2,
            vScale: 2,
            color: PAVE,
            step: 16,
          });
        }
      }
    }

    for (const junction of network.junctions) {
      if (junction.radius >= 5) {
        disc(asphalt, junction.x, junction.y + ROAD_LIFT + 0.001, junction.z, junction.radius, WHITE, junction.signal ? 14 : 8);
      }
      if (!junction.signal) continue;
      for (const leg of junction.legs) {
        const road = network.roads[leg.road];
        if (road.profile.sidewalk < 0.2) continue;
        const back = junction.radius + 2.6;
        for (const direction of [1, -1]) {
          const centre = leg.s + direction * back;
          if (centre < 1 || centre > road.length - 1) continue;
          const laneSign = direction;
          sweep(markings, road, network, {
            offsetA: laneSign > 0 ? 0.3 : -road.halfWidth + 0.2,
            offsetB: laneSign > 0 ? road.halfWidth - 0.2 : -0.3,
            yOff: ROAD_LIFT + 0.014,
            uScale: 1,
            vScale: 1,
            color: WHITE,
            s0: direction > 0 ? centre - 0.22 : centre,
            s1: direction > 0 ? centre : centre + 0.22,
            step: 0.22,
          });
        }
      }
    }

    const asphaltMaterial = new THREE.MeshStandardMaterial({
      map: asphaltTexture(),
      vertexColors: true,
      roughness: 0.93,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });

    const markingMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.72,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      side: THREE.DoubleSide,
    });

    const sidewalk = sidewalkTexture();
    sidewalk.repeat.set(1, 1);
    const pavementMaterial = new THREE.MeshStandardMaterial({
      map: sidewalk,
      vertexColors: true,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
    });

    const kerbMaterial = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.8,
      side: THREE.DoubleSide,
    });

    const asphaltGeometry = asphalt.build();
    if (asphaltGeometry) {
      const mesh = new THREE.Mesh(asphaltGeometry, asphaltMaterial);
      mesh.receiveShadow = true;
      mesh.name = 'asphalt';
      this.group.add(mesh);
    }

    const markingGeometry = markings.build();
    if (markingGeometry) {
      const mesh = new THREE.Mesh(markingGeometry, markingMaterial);
      mesh.receiveShadow = false;
      mesh.name = 'markings';
      this.group.add(mesh);
    }

    const pavementGeometry = pavement.build();
    if (pavementGeometry) {
      const mesh = new THREE.Mesh(pavementGeometry, pavementMaterial);
      mesh.receiveShadow = true;
      mesh.name = 'sidewalk';
      this.group.add(mesh);
    }

    const kerbGeometry = kerbs.build();
    if (kerbGeometry) {
      const mesh = new THREE.Mesh(kerbGeometry, kerbMaterial);
      mesh.receiveShadow = true;
      mesh.name = 'kerbs';
      this.group.add(mesh);
    }
  }
}

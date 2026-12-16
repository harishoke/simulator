import * as THREE from 'three';
import { createRoadNetwork, type RoadNetwork } from './roads';
import { Surface, Terrain } from './terrain';
import { RoadMeshes, ROAD_LIFT } from './roadmesh';
import { Buildings } from './buildings';
import { Props } from './props';
import { Landmarks } from './landmarks';
import { Sky } from './sky';
import { SignalSystem } from './signals';
import { Signage } from './signage';
import { lerp } from '../core/math';

export class World {
  readonly network: RoadNetwork;
  readonly signals: SignalSystem;
  readonly surface: Surface;
  readonly terrain: Terrain;
  readonly roadMeshes: RoadMeshes;
  readonly buildings: Buildings;
  readonly props: Props;
  readonly signage: Signage;
  readonly landmarks: Landmarks;
  readonly sky: Sky;
  private lastNight = -1;

  constructor(scene: THREE.Scene, onProgress: (message: string) => void) {
    onProgress('Surveying the island');
    this.network = createRoadNetwork();
    this.signals = new SignalSystem(this.network.junctions);

    onProgress('Shaping hills and coastline');
    this.surface = new Surface(this.network);
    this.terrain = new Terrain(this.surface);
    scene.add(this.terrain.group);

    onProgress('Paving Galle Road and the expressways');
    this.roadMeshes = new RoadMeshes(this.network);
    scene.add(this.roadMeshes.group);

    onProgress('Raising Colombo and Kandy');
    this.buildings = new Buildings(this.network, this.surface);
    scene.add(this.buildings.group);

    onProgress('Planting palms and paddy');
    this.props = new Props(this.network, this.surface);
    scene.add(this.props.group);

    onProgress('Finishing landmarks');
    this.landmarks = new Landmarks(this.surface);
    scene.add(this.landmarks.group);

    this.signage = new Signage(this.network, this.surface);
    scene.add(this.signage.group);
    void this.signage.load();

    this.sky = new Sky();
    scene.add(this.sky.group);
    scene.fog = this.sky.fogEffect;
    scene.background = new THREE.Color('#bcd7e8');
  }

  surfaceHeight(x: number, z: number): number {
    const grid = this.surface.heightAt(x, z);
    const near = this.network.nearest(x, z, 50);
    if (!near) return grid;
    const edge = near.road.halfWidth + near.road.profile.shoulder;
    if (near.distance <= edge) return near.y + ROAD_LIFT;
    if (near.distance > edge + 6) return grid;
    return lerp(near.y + ROAD_LIFT, grid, (near.distance - edge) / 6);
  }

  collide(x: number, z: number, radius: number, out: THREE.Vector2): boolean {
    out.set(0, 0);
    return this.buildings.pushOut(x, z, radius, out);
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.sky.update(dt, focus);
    this.terrain.update(dt);
    const night = this.sky.nightFactor;
    if (Math.abs(night - this.lastNight) > 0.01) {
      this.props.setNight(night);
      this.buildings.setNightIntensity(night * 0.55);
      this.lastNight = night;
    }
    this.signals.update(dt, this.sky.hours);
  }

  get nightFactor(): number {
    return this.sky.nightFactor;
  }
}

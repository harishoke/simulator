import * as THREE from 'three';
import type { Vehicle } from './vehicle';
import type { World } from '../world/world';
import { damp } from '../core/math';

export type CameraMode = 'chase' | 'far' | 'hood' | 'cinematic';

const ORDER: CameraMode[] = ['chase', 'far', 'hood', 'cinematic'];

export class ChaseCamera {
  readonly camera: THREE.PerspectiveCamera;
  mode: CameraMode = 'chase';
  private position = new THREE.Vector3();
  private lookAt = new THREE.Vector3();
  private orbit = 0;
  private fov = 68;

  constructor(aspect: number) {
    this.camera = new THREE.PerspectiveCamera(68, aspect, 0.4, 12000);
    this.camera.position.set(0, 12, -20);
  }

  cycle(): CameraMode {
    const index = ORDER.indexOf(this.mode);
    this.mode = ORDER[(index + 1) % ORDER.length];
    return this.mode;
  }

  snap(vehicle: Vehicle): void {
    const target = this.targetFor(vehicle);
    this.position.copy(target.position);
    this.lookAt.copy(target.look);
    this.camera.position.copy(this.position);
    this.camera.lookAt(this.lookAt);
  }

  private targetFor(vehicle: Vehicle): { position: THREE.Vector3; look: THREE.Vector3; fov: number } {
    const sinYaw = Math.sin(vehicle.yaw);
    const cosYaw = Math.cos(vehicle.yaw);
    const speed = vehicle.speedKmh;
    const base = vehicle.position;

    if (this.mode === 'hood') {
      const position = new THREE.Vector3(
        base.x + sinYaw * 0.55,
        base.y + 0.92,
        base.z + cosYaw * 0.55,
      );
      const look = new THREE.Vector3(base.x + sinYaw * 12, base.y + 0.8, base.z + cosYaw * 12);
      return { position, look, fov: 74 };
    }

    if (this.mode === 'cinematic') {
      const radius = 9 + speed * 0.06;
      const position = new THREE.Vector3(
        base.x + Math.cos(this.orbit) * radius,
        base.y + 3.4 + Math.sin(this.orbit * 0.7) * 1.1,
        base.z + Math.sin(this.orbit) * radius,
      );
      return { position, look: new THREE.Vector3(base.x, base.y + 0.8, base.z), fov: 52 };
    }

    const distance = this.mode === 'far' ? 12.5 + speed * 0.05 : 7.4 + speed * 0.028;
    const height = this.mode === 'far' ? 4.7 : 2.9;
    const position = new THREE.Vector3(base.x - sinYaw * distance, base.y + height, base.z - cosYaw * distance);
    const look = new THREE.Vector3(
      base.x + sinYaw * 6.5,
      base.y + 1.05,
      base.z + cosYaw * 6.5,
    );
    return { position, look, fov: this.mode === 'far' ? 62 : 68 };
  }

  update(dt: number, vehicle: Vehicle, world: World, lookBack: boolean): void {
    this.orbit += dt * 0.45;
    const target = this.targetFor(vehicle);
    const stiffness = this.mode === 'hood' ? 22 : 7.5;
    this.position.x = damp(this.position.x, target.position.x, stiffness, dt);
    this.position.y = damp(this.position.y, target.position.y, stiffness * 0.8, dt);
    this.position.z = damp(this.position.z, target.position.z, stiffness, dt);

    const push = new THREE.Vector2();
    if (world.collide(this.position.x, this.position.z, 1.6, push)) {
      this.position.x += push.x;
      this.position.z += push.y;
      this.position.y += 0.6;
    }

    const floor = world.surfaceHeight(this.position.x, this.position.z) + 0.8;
    if (this.position.y < floor) this.position.y = floor;

    this.lookAt.x = damp(this.lookAt.x, target.look.x, 12, dt);
    this.lookAt.y = damp(this.lookAt.y, target.look.y, 12, dt);
    this.lookAt.z = damp(this.lookAt.z, target.look.z, 12, dt);

    if (lookBack) {
      const sinYaw = Math.sin(vehicle.yaw);
      const cosYaw = Math.cos(vehicle.yaw);
      this.camera.position.set(
        vehicle.position.x - sinYaw * 9,
        vehicle.position.y + 3.2,
        vehicle.position.z - cosYaw * 9,
      );
      this.camera.lookAt(
        vehicle.position.x + sinYaw * 4,
        vehicle.position.y + 1,
        vehicle.position.z + cosYaw * 4,
      );
    } else {
      this.camera.position.copy(this.position);
      this.camera.lookAt(this.lookAt);
    }

    this.fov = damp(this.fov, target.fov + Math.min(13, vehicle.speedKmh * 0.14), 3, dt);
    if (Math.abs(this.camera.fov - this.fov) > 0.02) {
      this.camera.fov = this.fov;
      this.camera.updateProjectionMatrix();
    }
  }
}

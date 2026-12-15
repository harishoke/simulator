import * as THREE from 'three';
import type { World } from '../world/world';
import { createCar, type CarVisual } from './car';
import { clamp, clamp01, damp, lerp } from '../core/math';

export interface VehicleControls {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  shiftUp: boolean;
  shiftDown: boolean;
}

const MASS = 1420;
const INERTIA = 2150;
const WHEELBASE = 2.62;
const CG_FRONT = 1.31;
const CG_REAR = 1.31;
const TRACK = 1.64;
const WHEEL_RADIUS = 0.34;
const MAX_STEER = 0.52;
const GRAVITY = 9.81;
const GEAR_RATIOS = [3.62, 2.18, 1.52, 1.13, 0.89, 0.72];
const FINAL_DRIVE = 3.68;
const DRIVE_EFFICIENCY = 0.9;

export class Vehicle {
  readonly visual: CarVisual;
  readonly position = new THREE.Vector3();
  yaw = 0;
  forwardSpeed = 0;
  lateralSpeed = 0;
  yawRate = 0;
  gear = 1;
  rpm = 900;
  autoGearbox = true;
  absActive = false;
  tractionLimited = false;
  steerAngle = 0;
  damage = 0;
  impact = 0;
  engineOn = true;
  headlightsOn = false;
  private shiftTimer = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private wheelSpin = 0;
  private slopePitch = 0;
  private groundPitch = 0;
  private slopeRoll = 0;
  private wheelHeights = [0, 0, 0, 0];

  constructor() {
    this.visual = createCar();
  }

  get speedKmh(): number {
    return Math.abs(this.forwardSpeed) * 3.6;
  }

  get wheelSpinAngle(): number {
    return this.wheelSpin;
  }

  get gearLabel(): string {
    if (this.gear === 0) return 'N';
    if (this.gear === -1) return 'R';
    return String(this.gear);
  }

  reset(x: number, z: number, yaw: number, world: World): void {
    this.position.set(x, world.surfaceHeight(x, z), z);
    this.yaw = yaw;
    this.forwardSpeed = 0;
    this.lateralSpeed = 0;
    this.yawRate = 0;
    this.gear = 1;
    this.rpm = 900;
    this.damage = 0;
    this.syncVisual(world);
  }

  private gearRatio(): number {
    if (this.gear === -1) return 3.4;
    if (this.gear === 0) return 0;
    return GEAR_RATIOS[Math.min(GEAR_RATIOS.length - 1, this.gear - 1)];
  }

  private engineTorque(rpm: number): number {
    const x = clamp01((rpm - 900) / 6100);
    return 232 * (1 - Math.pow(x - 0.62, 2) * 1.15);
  }

  update(dt: number, controls: VehicleControls, world: World): void {
    dt = Math.min(dt, 1 / 30);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    const aheadY = world.surfaceHeight(this.position.x + sinYaw * 2.2, this.position.z + cosYaw * 2.2);
    const behindY = world.surfaceHeight(this.position.x - sinYaw * 2.2, this.position.z - cosYaw * 2.2);
    const uphill = -(aheadY - behindY) / 4.4;

    const speed = Math.hypot(this.forwardSpeed, this.lateralSpeed);
    const onRoad = world.network.nearest(this.position.x, this.position.z, 40);
    const onAsphalt = onRoad
      ? onRoad.distance < onRoad.road.halfWidth + onRoad.road.profile.shoulder + 0.6
      : false;
    const mu = onAsphalt ? 0.98 : 0.58;

    const speedSteerScale = 1 - 0.58 * clamp01(speed / 40);
    const targetSteer = controls.steer * MAX_STEER * speedSteerScale;
    this.steerAngle = damp(this.steerAngle, targetSteer, 9, dt);

    if (controls.shiftUp) this.shift(1);
    if (controls.shiftDown) this.shift(-1);
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);

    let driveForce = 0;
    if (this.gear === 0) {
      driveForce = 0;
    } else {
      const ratio = this.gearRatio() * FINAL_DRIVE;
      const rpmTarget = (Math.abs(this.forwardSpeed) / WHEEL_RADIUS) * ratio * (60 / (Math.PI * 2));
      this.rpm = damp(this.rpm, clamp(Math.max(rpmTarget, 900), 900, 7200), 12, dt);
      const throttle = controls.throttle;
      const torque = this.engineTorque(this.rpm) * throttle * 1.35;
      driveForce = (torque * ratio * DRIVE_EFFICIENCY) / WHEEL_RADIUS;
      if (this.gear === -1) driveForce = -driveForce * 0.8;
      if (this.rpm > 7050) driveForce *= 0.25;
    }

    if (this.autoGearbox && this.gear > 0) {
      if (this.rpm > 6500 && this.gear < GEAR_RATIOS.length && this.shiftTimer === 0) this.shift(1);
      else if (this.rpm < 2100 && this.gear > 1 && this.shiftTimer === 0) this.shift(-1);
    }

    let brakeForce = 0;
    this.absActive = false;
    if (controls.brake > 0) {
      const lockup = speed > 2 && Math.sign(controls.brake) * this.forwardSpeed > -0.2;
      const slipRatio = onAsphalt ? 1 : 0.62;
      let maxBrake = 14500 * controls.brake * slipRatio;
      if (lockup && speed > 12) {
        maxBrake *= 0.82;
        this.absActive = true;
      }
      brakeForce = -Math.sign(this.forwardSpeed || 1) * Math.min(maxBrake, Math.abs(this.forwardSpeed) * MASS * 2.6);
    }

    let rearGrip = 1;
    if (controls.handbrake) {
      rearGrip = 0.36;
      brakeForce += -Math.sign(this.forwardSpeed || 1) * 5200;
    }

    const drag = 0.42 * this.forwardSpeed * Math.abs(this.forwardSpeed);
    const rolling = 0.016 * MASS * GRAVITY * Math.sign(this.forwardSpeed) * clamp01(Math.abs(this.forwardSpeed));

    const loadFront = (MASS * GRAVITY * CG_REAR) / WHEELBASE;
    const loadRear = (MASS * GRAVITY * CG_FRONT) / WHEELBASE;
    const stiffnessFront = 64000;
    const stiffnessRear = 72000;

    let fyFront = 0;
    let fyRear = 0;

    const vx = this.forwardSpeed;
    const vy = this.lateralSpeed;
    if (speed < 1.2) {
      const spin = vx === 0 ? 0 : Math.tan(this.steerAngle) * vx / WHEELBASE;
      this.yawRate = damp(this.yawRate, spin, 10, dt);
      this.lateralSpeed = damp(this.lateralSpeed, 0, 12, dt);
    } else {
      const dir = Math.sign(vx || 1);
      const slipFront = Math.atan2(vy + this.yawRate * CG_FRONT, Math.abs(vx)) - this.steerAngle * dir;
      const slipRear = Math.atan2(vy - this.yawRate * CG_REAR, Math.abs(vx));
      const gripFront = mu * loadFront;
      const gripRear = mu * loadRear * rearGrip;
      fyFront = clamp(-stiffnessFront * slipFront, -gripFront, gripFront);
      fyRear = clamp(-stiffnessRear * slipRear, -gripRear, gripRear);
      this.tractionLimited = Math.abs(stiffnessRear * slipRear) > gripRear;
    }

    const accelLong =
      (driveForce + brakeForce - drag - rolling) / MASS + this.yawRate * this.lateralSpeed + uphill * GRAVITY * 0.9;
    const accelLat =
      (fyFront * Math.cos(this.steerAngle) + fyRear) / MASS - this.yawRate * this.forwardSpeed;
    const yawAccel =
      (CG_FRONT * fyFront * Math.cos(this.steerAngle) - CG_REAR * fyRear) / INERTIA;

    this.forwardSpeed += accelLong * dt;
    this.lateralSpeed += accelLat * dt;
    this.yawRate = damp(this.yawRate + yawAccel * dt, 0, 0.6, dt);

    if (Math.abs(this.forwardSpeed) < 0.06 && controls.throttle === 0 && controls.brake === 0) {
      this.forwardSpeed = 0;
    }

    const worldVx = sinYaw * this.forwardSpeed + cosYaw * this.lateralSpeed;
    const worldVz = cosYaw * this.forwardSpeed - sinYaw * this.lateralSpeed;

    this.position.x += worldVx * dt;
    this.position.z += worldVz * dt;
    this.yaw += this.yawRate * dt;

    const push = new THREE.Vector2();
    if (world.collide(this.position.x, this.position.z, 1.35, push)) {
      const magnitude = Math.hypot(push.x, push.y);
      this.position.x += push.x;
      this.position.z += push.y;
      if (magnitude > 0.001) {
        const impactSpeed = speed;
        this.forwardSpeed *= 0.35;
        this.lateralSpeed *= 0.35;
        this.impact = Math.max(this.impact, clamp01(impactSpeed / 22));
        this.damage = clamp01(this.damage + impactSpeed * 0.006);
      }
    }

    const limit = 3990;
    this.position.x = clamp(this.position.x, -limit, limit);
    this.position.z = clamp(this.position.z, -limit, limit);

    this.impact = Math.max(0, this.impact - dt * 2.4);
    this.wheelSpin += (this.forwardSpeed / WHEEL_RADIUS) * dt;

    this.updateSuspension(world, accelLong, accelLat);
    this.syncVisual(world);
  }

  private updateSuspension(world: World, accelLong: number, accelLat: number): void {
    const surfaceY = world.surfaceHeight(this.position.x, this.position.z);
    const sinYaw = Math.sin(this.yaw);
    const cosYaw = Math.cos(this.yaw);
    const sample = (forward: number, lateral: number): number => {
      const x = this.position.x + sinYaw * forward + cosYaw * lateral;
      const z = this.position.z + cosYaw * forward - sinYaw * lateral;
      return world.surfaceHeight(x, z);
    };
    const frontLeft = sample(CG_FRONT, TRACK / 2);
    const frontRight = sample(CG_FRONT, -TRACK / 2);
    const rearLeft = sample(-CG_REAR, TRACK / 2);
    const rearRight = sample(-CG_REAR, -TRACK / 2);
    this.wheelHeights = [frontLeft, frontRight, rearLeft, rearRight];

    const frontAvg = (frontLeft + frontRight) / 2;
    const rearAvg = (rearLeft + rearRight) / 2;
    const leftAvg = (frontLeft + rearLeft) / 2;
    const rightAvg = (frontRight + rearRight) / 2;

    this.slopePitch = -Math.atan2(frontAvg - rearAvg, WHEELBASE);
    this.groundPitch = Math.atan2(frontAvg - rearAvg, WHEELBASE);
    this.slopeRoll = Math.atan2(leftAvg - rightAvg, TRACK);

    this.bodyPitch = damp(this.bodyPitch, clamp(accelLong * 0.0055, -0.06, 0.06), 6, 0.016);
    this.bodyRoll = damp(this.bodyRoll, clamp(-accelLat * 0.0075, -0.09, 0.09), 6, 0.016);

    const target = Math.max((frontAvg + rearAvg) / 2, surfaceY - 0.02);
    this.position.y = damp(this.position.y, target, 18, 0.016);
    if (this.position.y < surfaceY - 0.05) this.position.y = surfaceY - 0.05;
  }

  private syncVisual(world: World): void {
    this.visual.root.position.copy(this.position);
    this.visual.root.rotation.order = 'YXZ';
    this.visual.root.rotation.set(this.slopePitch, this.yaw, this.slopeRoll);
    this.visual.body.rotation.set(this.bodyPitch, 0, this.bodyRoll);

    for (const wheel of this.visual.wheels) {
      wheel.mesh.rotation.x = this.wheelSpin;
      if (wheel.front) wheel.pivot.rotation.y = this.steerAngle;
    }

    this.visual.beam.intensity = this.headlightsOn ? 2.6 : 0;
    const nightGlow = 1 - clamp01(world.nightFactor);
    for (const light of this.visual.headlights) {
      const material = light.material as THREE.MeshStandardMaterial;
      material.emissiveIntensity = this.headlightsOn ? lerp(1.4, 2.6, nightGlow) : 0.35;
    }
  }

  setBrakeLights(on: boolean): void {
    this.visual.brakeMaterial.emissiveIntensity = on ? 2.4 : 0.3;
  }

  shift(direction: number): void {
    if (this.shiftTimer > 0) return;
    const next = this.gear + direction;
    if (next < -1 || next > GEAR_RATIOS.length) return;
    if (next === 0 && direction < 0) {
      this.gear = 0;
    } else if (this.gear === 0 && direction < 0) {
      this.gear = -1;
    } else if (this.gear === -1 && direction > 0) {
      this.gear = 0;
    } else {
      this.gear = next === 0 ? 1 : next;
    }
    this.shiftTimer = 0.28;
  }

  get wheelGroundHeights(): number[] {
    return this.wheelHeights;
  }

  get rollAngle(): number {
    return this.slopeRoll;
  }

  get pitchAngle(): number {
    return this.groundPitch;
  }
}

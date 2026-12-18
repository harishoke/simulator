import * as THREE from 'three';
import { World } from '../world/world';
import { START_POINT } from '../world/config';
import { Vehicle } from '../vehicle/vehicle';
import { ChaseCamera } from '../vehicle/camera';
import { Traffic, Pedestrians } from '../traffic/traffic';
import { TrafficRules } from '../rules/rules';
import { Hud, type GameMode, type HudView } from '../ui/hud';
import { Minimap, type MapBlip } from '../ui/minimap';
import { Input } from '../core/input';
import { AudioEngine } from '../core/audio';
import { ParticleSystem } from '../core/particles';
import { SkidMarks } from '../core/skidmarks';
import { clamp01, damp, fmtLkr } from '../core/math';
import { Rng } from '../core/rand';

type GameState = 'menu' | 'playing' | 'paused' | 'finished';

interface Job {
  kind: GameMode;
  stage: 'pickup' | 'dropoff' | 'targets';
  targetX: number;
  targetZ: number;
  timeLeft: number;
  timeLimit: number;
  progress: number;
  total: number;
  reward: number;
  label: string;
}

export class Game {
  readonly world: World;
  readonly vehicle: Vehicle;
  readonly traffic: Traffic;
  readonly pedestrians: Pedestrians;
  readonly rules = new TrafficRules();
  private hud: Hud;
  private minimap: Minimap;
  private chase: ChaseCamera;
  private audio = new AudioEngine();
  private input = new Input();
  private particles = new ParticleSystem();
  private skidmarks = new SkidMarks();
  private scene: THREE.Scene;
  private rng = new Rng(9182);
  private exhaustTimer = 0;
  private prevImpact = 0;
  private prevTrafficImpact = 0;
  state: GameState = 'menu';
  mode: GameMode = 'free';
  private job: Job | null = null;
  private markers: THREE.Group;
  private ring: THREE.Mesh;
  private beam: THREE.Mesh;
  private crates: THREE.Mesh[] = [];
  private cratePositions: THREE.Vector3[] = [];
  private indicator: 'none' | 'left' | 'right' = 'none';
  private elapsed = 0;
  private fpsSmooth = 60;
  private spawn = { x: START_POINT.x, z: START_POINT.z, yaw: 0 };
  private trafficImpact = 0;
  private audioReady = false;
  private distance = 0;

  constructor(scene: THREE.Scene, world: World, uiRoot: HTMLElement) {
    this.scene = scene;
    this.world = world;
    this.minimap = new Minimap(world.network);
    this.hud = new Hud(uiRoot, this.minimap);
    this.vehicle = new Vehicle();
    this.chase = new ChaseCamera(window.innerWidth / Math.max(1, window.innerHeight));
    scene.add(this.vehicle.visual.root);
    scene.add(this.chase.camera);

    const spawnNear = world.network.nearest(START_POINT.x, START_POINT.z, 80);
    if (spawnNear) {
      const sample = world.network.sampleAt(spawnNear.road, spawnNear.s);
      const offset = world.network.laneOffset(spawnNear.road, 1, Math.max(0, spawnNear.road.lanes - 1));
      this.spawn = {
        x: sample.x + sample.tz * offset,
        z: sample.z - sample.tx * offset,
        yaw: Math.atan2(sample.tx, sample.tz),
      };
    }

    this.vehicle.reset(this.spawn.x, this.spawn.z, this.spawn.yaw, world);
    this.chase.snap(this.vehicle);

    this.traffic = new Traffic(world, this.vehicle.position);
    scene.add(this.traffic.group);
    this.pedestrians = new Pedestrians(world, this.vehicle.position, 64);
    scene.add(this.pedestrians.group);

    this.markers = new THREE.Group();
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(7, 0.35, 8, 40),
      new THREE.MeshStandardMaterial({ color: '#ffcf3f', emissive: new THREE.Color('#ffcf3f'), emissiveIntensity: 1.2 }),
    );
    this.ring.rotation.x = -Math.PI / 2;
    this.beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.6, 3.4, 34, 12, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#ffd76a',
        transparent: true,
        opacity: 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.beam.position.y = 17;
    this.markers.add(this.ring);
    this.markers.add(this.beam);
    this.markers.visible = false;
    scene.add(this.markers);

    scene.add(this.particles.points);
    scene.add(this.skidmarks.group);

    this.input.attach(window);
    this.hud.mainMenu((mode) => this.start(mode));
    const unlock = (): void => {
      if (this.audioReady) return;
      this.audioReady = true;
      void this.audio.start();
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  get camera(): THREE.PerspectiveCamera {
    return this.chase.camera;
  }

  start(mode: GameMode): void {
    this.mode = mode;
    this.rules.reset();
    this.vehicle.reset(this.spawn.x, this.spawn.z, this.spawn.yaw, this.world);
    this.skidmarks.reset();
    this.indicator = 'none';
    this.job = null;
    this.clearCrates();
    this.hud.hideOverlay();
    this.hud.setVisible(true);
    this.state = 'playing';
    this.elapsed = 0;
    this.distance = 0;
    this.seenEvents = 0;
    this.prevImpact = 0;
    if (mode === 'free') {
      this.setJobCard('Colombo, Sri Lanka', 'Keep left, obey the signals, mind the tuk-tuks.');
      this.markers.visible = false;
    } else if (mode === 'delivery') {
      this.beginDelivery();
    } else if (mode === 'trial') {
      this.beginTrial();
    } else {
      this.beginCollect();
    }
  }

  private pickPoint(minRadius: number, maxRadius: number): { x: number; z: number } | null {
    for (let attempt = 0; attempt < 60; attempt++) {
      const road = this.rng.pick(this.world.network.roads);
      const sample = this.world.network.sampleAt(road, this.rng.range(10, Math.max(12, road.length - 10)));
      const distance = Math.hypot(sample.x - this.vehicle.position.x, sample.z - this.vehicle.position.z);
      if (distance < minRadius || distance > maxRadius) continue;
      const offset = this.world.network.laneOffset(road, 1, 0);
      return { x: sample.x + sample.tz * offset, z: sample.z - sample.tx * offset };
    }
    return null;
  }

  private setJobCard(title: string, detail: string): void {
    this.jobTitle = title;
    this.jobDetail = detail;
  }

  private jobTitle = '';
  private jobDetail = '';

  private beginDelivery(): void {
    const pickup = this.pickPoint(180, 900);
    if (!pickup) return;
    this.job = {
      kind: 'delivery',
      stage: 'pickup',
      targetX: pickup.x,
      targetZ: pickup.z,
      timeLeft: 210,
      timeLimit: 210,
      progress: 0,
      total: 2,
      reward: 18000,
      label: 'Pick up the tea consignment',
    };
    this.moveMarker(pickup.x, pickup.z);
    this.setJobCard('Delivery Run', 'Pick up the tea consignment, then deliver it across town.');
  }

  private beginTrial(): void {
    const first = this.pickPoint(90, 320);
    if (!first) return;
    this.job = {
      kind: 'trial',
      stage: 'targets',
      targetX: first.x,
      targetZ: first.z,
      timeLeft: 0,
      timeLimit: 0,
      progress: 0,
      total: 10,
      reward: 26000,
      label: 'Checkpoint 1 of 10',
    };
    this.moveMarker(first.x, first.z);
    this.setJobCard('Time Trial', 'Ten checkpoints. The clock starts now.');
  }

  private beginCollect(): void {
    this.clearCrates();
    this.job = {
      kind: 'collect',
      stage: 'targets',
      targetX: 0,
      targetZ: 0,
      timeLeft: 300,
      timeLimit: 300,
      progress: 0,
      total: 24,
      reward: 22000,
      label: 'Tea crates',
    };
    const geometry = new THREE.BoxGeometry(1.5, 1.1, 1.5);
    const material = new THREE.MeshStandardMaterial({
      color: '#b98b3f',
      emissive: new THREE.Color('#ffcf60'),
      emissiveIntensity: 0.55,
      roughness: 0.6,
    });
    for (let i = 0; i < 24; i++) {
      const point = this.pickPoint(20, 700);
      if (!point) continue;
      const crate = new THREE.Mesh(geometry, material);
      const y = this.world.surfaceHeight(point.x, point.z);
      crate.position.set(point.x, y + 1.1, point.z);
      crate.rotation.y = this.rng.range(0, Math.PI);
      this.scene.add(crate);
      this.crates.push(crate);
      this.cratePositions.push(new THREE.Vector3(point.x, y, point.z));
    }
    this.job.total = Math.max(6, this.crates.length);
    this.markers.visible = false;
    this.setJobCard('Tea Crate Hunt', 'Collect the tea crates scattered along the roads.');
  }

  private clearCrates(): void {
    for (const crate of this.crates) this.scene.remove(crate);
    this.crates = [];
    this.cratePositions = [];
  }

  private moveMarker(x: number, z: number): void {
    const y = this.world.surfaceHeight(x, z);
    this.markers.position.set(x, y + 0.6, z);
    this.markers.visible = true;
  }

  pause(): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.hud.pauseMenu({
      resume: () => {
        this.hud.hideOverlay();
        this.state = 'playing';
      },
      restart: () => this.start(this.mode),
      menu: () => this.toMenu(),
      mute: () => this.audio.setMuted(!this.audio.muted),
    });
  }

  private toMenu(): void {
    this.state = 'menu';
    this.hud.hideOverlay();
    this.hud.setVisible(false);
    this.markers.visible = false;
    this.clearCrates();
    this.job = null;
    this.hud.mainMenu((mode) => this.start(mode));
  }

  private finish(title: string): void {
    this.state = 'finished';
    const rows: [string, string][] = [
      ['Distance driven', `${this.distance.toFixed(1)} km`],
      ['Fines paid', fmtLkr(this.rules.fines)],
      ['Licence points', String(this.rules.points)],
      ['Cash', fmtLkr(this.rules.cash)],
      ['Law rating', `${this.rules.stars} / 5`],
    ];
    this.hud.results(
      title,
      rows,
      () => this.start(this.mode),
      () => this.toMenu(),
    );
  }

  private nextTarget(): void {
    const job = this.job;
    if (!job) return;
    if (job.kind === 'delivery' && job.stage === 'pickup') {
      const drop = this.pickPoint(250, 1200);
      if (!drop) return;
      job.stage = 'dropoff';
      job.targetX = drop.x;
      job.targetZ = drop.z;
      job.progress = 1;
      job.timeLeft = Math.max(120, job.timeLeft);
      job.reward += 9000;
      job.label = 'Deliver the consignment';
      this.moveMarker(drop.x, drop.z);
      this.setJobCard('Delivery Run', 'Consignment loaded. Deliver it before the clock runs out.');
      this.hud.notify('Pickup complete', 'Deliver the consignment to the marked drop-off.', 'reward');
      return;
    }
    if (job.kind === 'delivery' && job.stage === 'dropoff') {
      this.hud.notify('Delivered', `Earned ${fmtLkr(job.reward)}. Ayubowan!`, 'reward');
      this.rules.cash += job.reward;
      this.markers.visible = false;
      this.job = null;
      this.beginDelivery();
      return;
    }
    if (job.kind === 'trial') {
      job.progress++;
      if (job.progress >= job.total) {
        this.rules.cash += job.reward;
        this.markers.visible = false;
        this.job = null;
        this.finish('Trial complete');
        return;
      }
      const next = this.pickPoint(140, 480);
      if (!next) return;
      job.targetX = next.x;
      job.targetZ = next.z;
      job.label = `Checkpoint ${job.progress + 1} of ${job.total}`;
      this.moveMarker(next.x, next.z);
      this.setJobCard('Time Trial', `${job.progress + 1} of ${job.total} checkpoints.`);
      this.hud.notify('Checkpoint', `${job.progress} / ${job.total} cleared`, 'info');
    }
  }

  private updateJobs(dt: number): void {
    const job = this.job;
    if (!job) return;

    this.ring.rotation.z += dt * 1.4;
    if (job.kind !== 'collect') {
      const distance = Math.hypot(job.targetX - this.vehicle.position.x, job.targetZ - this.vehicle.position.z);
      if (distance < 11) this.nextTarget();
    }

    if (job.kind === 'delivery' || job.kind === 'collect') {
      job.timeLeft -= dt;
      if (job.timeLeft <= 0) {
        this.hud.notify('Out of time', 'The job expired. Try another.', 'warn');
        this.job = null;
        this.markers.visible = false;
        this.setJobCard('Free Roam', 'Job expired. Press Tab for a new one.');
        return;
      }
    } else if (job.kind === 'trial') {
      job.timeLeft += dt;
    }

    if (job.kind === 'collect') {
      for (let i = this.crates.length - 1; i >= 0; i--) {
        const crate = this.crates[i];
        crate.rotation.y += dt * 1.6;
        crate.position.y = this.cratePositions[i].y + 1.1 + Math.sin(this.elapsed * 2 + i) * 0.18;
        const distance = Math.hypot(crate.position.x - this.vehicle.position.x, crate.position.z - this.vehicle.position.z);
        if (distance < 7) {
          this.scene.remove(crate);
          this.crates.splice(i, 1);
          this.cratePositions.splice(i, 1);
          job.progress++;
          this.rules.cash += 900;
          this.hud.notify('Crate collected', `+ ${fmtLkr(900)}`, 'reward');
          if (job.progress >= job.total) {
            this.rules.cash += job.reward;
            this.job = null;
            this.finish('All crates collected');
            return;
          }
        }
      }
    }
  }

  private updateTrafficImpact(): void {
    const nearest = this.traffic.nearestDistance(this.vehicle.position, 12);
    this.trafficImpact = 0;
    if (nearest.agent && nearest.distance < 3.6) {
      this.trafficImpact = clamp01(1 - nearest.distance / 3.6);
      this.vehicle.forwardSpeed *= 0.42;
      this.vehicle.lateralSpeed *= 0.42;
      if (this.trafficImpact > 0.35 && this.audioReady) this.audio.crash(this.trafficImpact);
    }
  }

  private updateVehicleEffects(dt: number): void {
    const v = this.vehicle;
    const sinYaw = Math.sin(v.yaw);
    const cosYaw = Math.cos(v.yaw);
    const speed = Math.abs(v.forwardSpeed);
    const slip = Math.abs(v.lateralSpeed);

    const near = this.world.network.nearest(v.position.x, v.position.z, 40);
    const onAsphalt = near
      ? near.distance < near.road.halfWidth + near.road.profile.shoulder + 0.6
      : false;

    const rearOffset = -1.35;
    const wheelTrack = 0.82;
    const rearLeftX = v.position.x + sinYaw * rearOffset + cosYaw * wheelTrack;
    const rearLeftZ = v.position.z + cosYaw * rearOffset - sinYaw * wheelTrack;
    const rearRightX = v.position.x + sinYaw * rearOffset - cosYaw * wheelTrack;
    const rearRightZ = v.position.z + cosYaw * rearOffset + sinYaw * wheelTrack;
    const rearY = this.world.surfaceHeight(v.position.x + sinYaw * rearOffset, v.position.z + cosYaw * rearOffset);

    const handbrake = this.input.isDown('handbrake');
    const skidding = (handbrake && speed > 3) || (slip > 2.5 && speed > 5) || (v.tractionLimited && speed > 8);
    const burningOut = v.tractionLimited && this.input.throttle > 0.7 && speed < 12;

    if (skidding || burningOut) {
      const intensity = clamp01(slip / 5 + (handbrake ? 0.4 : 0) + (burningOut ? 0.5 : 0));
      this.particles.emit('smoke', rearLeftX, rearY + 0.15, rearLeftZ, -sinYaw, -cosYaw, intensity);
      this.particles.emit('smoke', rearRightX, rearY + 0.15, rearRightZ, -sinYaw, -cosYaw, intensity);

      const leftY = this.world.surfaceHeight(rearLeftX, rearLeftZ);
      const rightY = this.world.surfaceHeight(rearRightX, rearRightZ);
      this.skidmarks.addSegment(
        rearLeftX, leftY, rearLeftZ,
        rearRightX, rightY, rearRightZ,
        intensity,
      );
    } else {
      this.skidmarks.breakTrail();
    }

    if (!onAsphalt && speed > 5) {
      const dustIntensity = clamp01(speed / 20);
      this.particles.emit('dust', rearLeftX, rearY + 0.1, rearLeftZ, -sinYaw, -cosYaw, dustIntensity);
      this.particles.emit('dust', rearRightX, rearY + 0.1, rearRightZ, -sinYaw, -cosYaw, dustIntensity);
    }

    this.exhaustTimer -= dt;
    if (this.exhaustTimer <= 0) {
      const throttle = this.input.throttle;
      const exhaustRate = throttle > 0.1 ? 0.06 : 0.25;
      this.exhaustTimer = exhaustRate;
      const exhaustX = v.position.x + sinYaw * -2.2 + cosYaw * 0.35;
      const exhaustZ = v.position.z + cosYaw * -2.2 - sinYaw * 0.35;
      const exhaustY = this.world.surfaceHeight(exhaustX, exhaustZ) + 0.3;
      const intensity = throttle > 0.5 ? 1.5 : throttle > 0.1 ? 1.0 : 0.5;
      this.particles.emit('exhaust', exhaustX, exhaustY, exhaustZ, -sinYaw, -cosYaw, intensity);
    }

    if (v.impact > this.prevImpact && v.impact > 0.15) {
      const sparkCount = Math.round(v.impact * 2);
      const frontX = v.position.x + sinYaw * 2.0;
      const frontZ = v.position.z + cosYaw * 2.0;
      const frontY = this.world.surfaceHeight(frontX, frontZ) + 0.4;
      for (let i = 0; i < sparkCount; i++) {
        this.particles.emit('spark', frontX, frontY, frontZ, sinYaw, cosYaw, v.impact);
      }
      this.chase.addShake(v.impact * 0.8);
    }
    this.prevImpact = v.impact;

    if (this.trafficImpact > 0.35 && this.trafficImpact > this.prevTrafficImpact) {
      this.chase.addShake(this.trafficImpact * 0.6);
    }
    this.prevTrafficImpact = this.trafficImpact;

    this.particles.update(dt);
    this.skidmarks.update(dt);
  }

  update(dt: number): void {
    this.input.update();
    if (this.input.justPressed('pause')) {
      if (this.state === 'playing') this.pause();
      else if (this.state === 'paused') {
        this.hud.hideOverlay();
        this.state = 'playing';
      }
    }
    const running = this.state === 'playing';
    if (running) {
      this.elapsed += dt;
      if (this.input.justPressed('camera')) {
        const mode = this.chase.cycle();
        this.hud.notify('Camera', mode === 'chase' ? 'Chase' : mode === 'far' ? 'Far chase' : mode === 'hood' ? 'Hood' : 'Cinematic', 'info');
      }
      if (this.input.justPressed('headlights')) this.vehicle.headlightsOn = !this.vehicle.headlightsOn;
      if (this.input.justPressed('indicatorLeft')) this.indicator = this.indicator === 'left' ? 'none' : 'left';
      if (this.input.justPressed('indicatorRight')) this.indicator = this.indicator === 'right' ? 'none' : 'right';
      if (this.input.justPressed('horn') && this.audioReady) this.audio.horn();
      if (this.input.justPressed('reset')) this.vehicle.reset(this.spawn.x, this.spawn.z, this.spawn.yaw, this.world);
      if (this.input.justPressed('job') && this.mode === 'free') this.beginDelivery();

      const controls = {
        throttle: this.input.throttle,
        brake: this.input.brake,
        steer: this.input.steer,
        handbrake: this.input.isDown('handbrake'),
        shiftUp: this.input.justPressed('gearUp'),
        shiftDown: this.input.justPressed('gearDown'),
      };
      this.vehicle.update(dt, controls, this.world);
      this.distance += (Math.abs(this.vehicle.forwardSpeed) * dt) / 1000;
      if (this.input.brake > 0.2) this.vehicle.setBrakeLights(true);
      else this.vehicle.setBrakeLights(false);
      if (this.vehicle.impact > 0.5 && this.audioReady) this.audio.crash(this.vehicle.impact);

      this.updateTrafficImpact();
      this.updateVehicleEffects(dt);
      this.traffic.update(dt, this.vehicle.position, this.vehicle.position);
      this.pedestrians.update(dt, this.vehicle.position);
      this.rules.update(dt, this.vehicle, this.world, this.pedestrians, this.trafficImpact);
      this.updateJobs(dt);
      this.checkRuleEvents();
    }

    this.chase.update(running ? dt : dt * 0.2, this.vehicle, this.world, this.input.isDown('lookBack'));
    this.world.update(dt, this.vehicle.position);

    if (this.audioReady) {
      const slip = clamp01(Math.abs(this.vehicle.lateralSpeed) / 7);
      this.audio.update(dt, this.vehicle.rpm, this.input.throttle, slip, this.vehicle.speedKmh, this.vehicle.gear);
      this.audio.setIndicator(this.indicator !== 'none' || this.input.isDown('hazard'));
    }

    this.fpsSmooth = damp(this.fpsSmooth, 1 / Math.max(dt, 1e-4), 3, dt);
    this.renderHud();
    this.input.endFrame();
  }

  private seenEvents = 0;

  private checkRuleEvents(): void {
    if (this.rules.events.length === 0) return;
    if (this.rules.total === this.seenEvents) return;
    this.seenEvents = this.rules.total;
    const event = this.rules.events[0];
    this.hud.notify(event.text, `${event.detail}${event.fine > 0 ? ` Fine ${fmtLkr(event.fine)}.` : ''}`, event.fine > 0 ? 'fine' : 'warn');
    this.hud.setIncidents(this.rules.events);
  }

  private renderHud(): void {
    const state = this.rules.state;
    const job = this.job;
    const blips: MapBlip[] = [];
    for (const agent of this.traffic.agents) {
      const color =
        agent.kind === 'bus' ? '#d94a3d' : agent.kind === 'tuk' ? '#8fd14f' : agent.kind === 'lorry' ? '#5aa9e6' : '#c9cfd6';
      blips.push({ x: agent.root.position.x, z: agent.root.position.z, color, size: agent.kind === 'bus' ? 2.6 : 1.8 });
    }
    for (const crate of this.crates) {
      blips.push({ x: crate.position.x, z: crate.position.z, color: '#ffcf3f', size: 2.2 });
    }

    const timer =
      job && (job.kind === 'delivery' || job.kind === 'collect')
        ? `${Math.max(0, Math.floor(job.timeLeft))}s left`
        : job && job.kind === 'trial'
          ? `${job.timeLeft.toFixed(1)}s elapsed`
          : '';

    const view: HudView = {
      vehicle: this.vehicle,
      minimap: this.minimap,
      blips,
      target: job && job.kind !== 'collect' ? { x: job.targetX, z: job.targetZ, label: job.label } : null,
      clock: this.world.sky.clockLabel(),
      roadName: state.roadName,
      limit: state.limit,
      cash: this.rules.cash,
      stars: this.rules.stars,
      points: this.rules.points,
      signal: state.signalAhead,
      signalDistance: state.signalDistance,
      indLeft: this.indicator === 'left',
      indRight: this.indicator === 'right',
      hazard: this.input.isDown('hazard'),
      headlights: this.vehicle.headlightsOn,
      damage: this.vehicle.damage,
      mode: this.mode,
      jobTitle: this.jobTitle,
      jobDetail: this.jobDetail,
      jobTimer: timer,
      fps: Math.round(this.fpsSmooth),
    };
    this.hud.update(0, view);
  }

  get speedKmh(): number {
    return this.vehicle.speedKmh;
  }

  get cash(): number {
    return this.rules.cash;
  }

}

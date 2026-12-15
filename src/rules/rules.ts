import type { World } from '../world/world';
import type { Vehicle } from '../vehicle/vehicle';
import type { Pedestrians } from '../traffic/traffic';
import type { SignalState } from '../world/signals';
import { clamp } from '../core/math';

export interface RuleEvent {
  text: string;
  detail: string;
  fine: number;
  points: number;
  at: number;
  repeat: boolean;
}

export interface RuleState {
  roadName: string;
  roadClass: string;
  limit: number;
  speed: number;
  over: number;
  lateral: number;
  lane: number;
  onRoad: boolean;
  oneway: boolean;
  hatched: boolean;
  againstTraffic: boolean;
  signalAhead: SignalState | null;
  signalDistance: number;
  distanceToRoad: number;
}

const SPEEDING_TOLERANCE = 5;
const RED_LIGHT_FINE = 5000;
const WRONG_SIDE_FINE = 3500;
const HATCHED_FINE = 3000;
const PEDESTRIAN_FINE = 10000;
const ONE_WAY_FINE = 4000;

export class TrafficRules {
  readonly state: RuleState = {
    roadName: '',
    roadClass: '',
    limit: 0,
    speed: 0,
    over: 0,
    lateral: 0,
    lane: 0,
    onRoad: false,
    oneway: false,
    hatched: false,
    againstTraffic: false,
    signalAhead: null,
    signalDistance: 0,
    distanceToRoad: 0,
  };

  cash = 48500;
  total = 0;
  fines = 0;
  points = 0;
  rating = 100;
  events: RuleEvent[] = [];
  private speedingTimer = 0;
  private cooldowns = new Map<string, number>();
  private elapsed = 0;

  reset(): void {
    this.cash = 48500;
    this.total = 0;
    this.fines = 0;
    this.points = 0;
    this.rating = 100;
    this.events = [];
    this.speedingTimer = 0;
    this.cooldowns.clear();
    this.elapsed = 0;
  }

  private ready(key: string): boolean {
    return (this.cooldowns.get(key) ?? 0) <= 0;
  }

  private ticket(key: string, cooldown: number, event: Omit<RuleEvent, 'at' | 'repeat'>): void {
    this.cooldowns.set(key, cooldown);
    const repeat = this.events.some((e) => e.text === event.text);
    this.total++;
    this.cash = Math.max(0, this.cash - event.fine);
    this.fines += event.fine;
    this.points += event.points;
    this.rating = clamp(this.rating - event.points * 1.6 - (event.fine > 0 ? 1.5 : 0), 0, 100);
    this.events.unshift({ ...event, at: this.elapsed, repeat });
    if (this.events.length > 40) this.events.pop();
  }

  update(
    dt: number,
    vehicle: Vehicle,
    world: World,
    pedestrians: Pedestrians,
    trafficImpact: number,
  ): void {
    this.elapsed += dt;
    for (const [key, value] of this.cooldowns) {
      if (value > 0) this.cooldowns.set(key, value - dt);
    }

    const speed = vehicle.speedKmh;
    this.state.speed = speed;

    const near = world.network.nearest(vehicle.position.x, vehicle.position.z, 40);
    if (!near) {
      this.state.onRoad = false;
      this.state.roadName = 'Off road';
      this.state.roadClass = '';
      this.state.limit = 0;
      this.state.over = 0;
      this.state.signalAhead = null;
      this.state.signalDistance = 0;
      if (speed > 25 && this.ready('offroad')) {
        this.ticket('offroad', 24, {
          text: 'Driving off the carriageway',
          detail: 'Rejoin the road. Off-road driving damages the vehicle and is an offence.',
          fine: 1500,
          points: 1,
        });
      }
      return;
    }

    const road = near.road;
    const sinYaw = Math.sin(vehicle.yaw);
    const cosYaw = Math.cos(vehicle.yaw);
    const along = sinYaw * near.tx + cosYaw * near.tz;
    const lateral = near.lateral;
    const laneWidth = road.laneWidth;

    this.state.onRoad = near.distance < road.halfWidth + road.profile.shoulder + 0.8;
    this.state.roadName = road.spec.name;
    this.state.roadClass = road.spec.klass;
    this.state.limit = road.spec.limit;
    this.state.over = speed - road.spec.limit;
    this.state.lateral = lateral;
    this.state.lane = Math.floor(Math.abs(lateral) / laneWidth);
    this.state.oneway = road.spec.oneway;
    this.state.hatched = road.spec.hatched;
    this.state.distanceToRoad = near.distance;
    this.state.signalAhead = null;
    this.state.signalDistance = 0;

    const againstTraffic = road.spec.oneway ? along < -0.35 : false;
    this.state.againstTraffic = againstTraffic;

    const onWrongSide = road.spec.oneway
      ? false
      : (along > 0.35 && lateral < -0.4) || (along < -0.35 && lateral > 0.4);

    if (againstTraffic && speed > 8 && this.ready('oneway')) {
      this.ticket('oneway', 12, {
        text: 'Wrong way on a one-way street',
        detail: `${road.spec.name} is one-way. Sri Lanka drives on the left.`,
        fine: ONE_WAY_FINE,
        points: 3,
      });
    } else if (onWrongSide && speed > 10 && this.ready('hatched')) {
      this.ticket('hatched', 14, {
        text: road.spec.hatched ? 'Crossed the hatched line' : 'Driving on the wrong side',
        detail: road.spec.hatched
          ? `No overtaking on ${road.spec.name}. The continuous yellow line means stay in lane.`
          : 'Keep left. Traffic in Sri Lanka keeps to the left of the road.',
        fine: road.spec.hatched ? HATCHED_FINE : WRONG_SIDE_FINE,
        points: 2,
      });
    }

    if (speed > road.spec.limit + SPEEDING_TOLERANCE && this.state.onRoad) {
      this.speedingTimer += dt;
      if (this.speedingTimer > 2.4 && this.ready('speeding')) {
        const over = Math.round(speed - road.spec.limit);
        const fine = clamp(Math.round((over / 5) * 750), 1500, 12000);
        this.ticket('speeding', 18, {
          text: `Speeding by ${over} km/h`,
          detail: `${road.spec.name} is limited to ${road.spec.limit} km/h.`,
          fine,
          points: over > 25 ? 3 : 2,
        });
        this.speedingTimer = 0;
      }
    } else {
      this.speedingTimer = Math.max(0, this.speedingTimer - dt);
    }

    const junction = world.network.nearestJunction(vehicle.position.x, vehicle.position.z, 60);
    if (junction && junction.signal) {
      const distance = Math.hypot(junction.x - vehicle.position.x, junction.z - vehicle.position.z);
      const heading = Math.atan2(sinYaw, cosYaw);
      const toward =
        (junction.x - vehicle.position.x) * Math.sin(heading) +
        (junction.z - vehicle.position.z) * Math.cos(heading);
      if (toward > 0 && distance < 60) {
        const signalState = world.signals.lightForHeading(junction, sinYaw, cosYaw);
        this.state.signalAhead = signalState;
        this.state.signalDistance = distance;
        if ((signalState === 'red' || signalState === 'amber') && speed > 10 && distance < 22 && this.ready('redlight')) {
          this.ticket('redlight', 12, {
            text: `Jumped a ${signalState} light`,
            detail: 'Signals must be obeyed. Stop before the stop line.',
            fine: RED_LIGHT_FINE,
            points: 3,
          });
        }
      }
    }

    if (trafficImpact > 0.28 && this.ready('collision')) {
      this.ticket('collision', 6, {
        text: 'Collision with traffic',
        detail: 'Maintain a safe following distance.',
        fine: Math.round(2500 + trafficImpact * 6000),
        points: 1,
      });
    }

    if (speed > 4 && pedestrians.hitTest(vehicle.position)) {
      if (this.ready('pedestrian')) {
        this.ticket('pedestrian', 14, {
          text: 'Hit a pedestrian',
          detail: 'Pedestrians have priority at zebra crossings.',
          fine: PEDESTRIAN_FINE,
          points: 6,
        });
      }
    }

    if (vehicle.damage > 0.5 && this.ready('damage')) {
      this.ticket('damage', 30, {
        text: 'Vehicle badly damaged',
        detail: 'Visit a garage to repair.',
        fine: 0,
        points: 0,
      });
    }

    this.rating = clamp(this.rating + dt * 0.35 * (this.state.onRoad ? 1 : 0), 0, 100);
  }

  get recent(): RuleEvent[] {
    return this.events.slice(0, 6);
  }

  get stars(): number {
    return clamp(Math.round((this.rating / 100) * 5), 1, 5);
  }
}

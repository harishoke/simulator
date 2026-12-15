import type { Junction } from './roads';

export type SignalState = 'green' | 'amber' | 'red' | 'flashing';

const CYCLE = 42;
const GREEN = 16;
const AMBER = 3;
const ALL_RED = 2;

export class SignalSystem {
  private junctions: Junction[];
  private offsets: number[] = [];
  private time = 0;
  flashing = false;

  constructor(junctions: Junction[]) {
    this.junctions = junctions;
    for (const junction of junctions) {
      this.offsets[junction.id] = (junction.id * 9.7) % CYCLE;
    }
  }

  update(dt: number, hours: number): void {
    this.time = (this.time + dt) % (CYCLE * 1000);
    this.flashing = hours >= 22.5 || hours < 5.5;
  }

  get clock(): number {
    return this.time;
  }

  private phase(junction: Junction): number {
    return (this.time + (this.offsets[junction.id] ?? 0)) % CYCLE;
  }

  stateFor(junction: Junction, axis: number): SignalState {
    if (this.flashing) return 'flashing';
    const t = this.phase(junction);
    const secondStart = GREEN + AMBER + ALL_RED;
    if (axis === 0) {
      if (t < GREEN) return 'green';
      if (t < GREEN + AMBER) return 'amber';
      return 'red';
    }
    if (t < secondStart) return 'red';
    if (t < secondStart + GREEN) return 'green';
    if (t < secondStart + GREEN + AMBER) return 'amber';
    return 'red';
  }

  timeToChange(junction: Junction, axis: number): number {
    const t = this.phase(junction);
    const secondStart = GREEN + AMBER + ALL_RED;
    if (axis === 0) {
      if (t < GREEN) return GREEN - t;
      if (t < GREEN + AMBER) return GREEN + AMBER - t;
      return CYCLE - t;
    }
    if (t < secondStart) return secondStart - t;
    if (t < secondStart + GREEN) return secondStart + GREEN - t;
    if (t < secondStart + GREEN + AMBER) return secondStart + GREEN + AMBER - t;
    return CYCLE - t;
  }

  axisForHeading(junction: Junction, hx: number, hz: number): number {
    let best = -Infinity;
    let axis = 0;
    for (const leg of junction.legs) {
      const dot = leg.ox * -hx + leg.oz * -hz;
      if (dot > best) {
        best = dot;
        axis = leg.axis;
      }
    }
    return axis;
  }

  lightForHeading(junction: Junction, hx: number, hz: number): SignalState {
    return this.stateFor(junction, this.axisForHeading(junction, hx, hz));
  }

  nearestSignal(x: number, z: number, maxDist: number): Junction | null {
    let best: Junction | null = null;
    let bestDist = maxDist * maxDist;
    for (const junction of this.junctions) {
      if (!junction.signal) continue;
      const d = (junction.x - x) ** 2 + (junction.z - z) ** 2;
      if (d < bestDist) {
        bestDist = d;
        best = junction;
      }
    }
    return best;
  }
}

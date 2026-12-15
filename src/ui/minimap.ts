import type { RoadNetwork } from '../world/roads';
import type { Vehicle } from '../vehicle/vehicle';

export interface MapBlip {
  x: number;
  z: number;
  color: string;
  size: number;
}

export interface MapTarget {
  x: number;
  z: number;
  label: string;
}

interface Polyline {
  points: Float32Array;
  width: number;
  color: string;
}

const ROAD_COLORS: Record<string, string> = {
  expressway: '#e6b64c',
  arterial: '#c9cfd6',
  urban: '#9aa3ac',
  rural: '#8d949b',
  hill: '#a9a08f',
  lane: '#7c848c',
};

export class Minimap {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private polylines: Polyline[] = [];
  private size: number;
  zoom = 0.4;

  constructor(network: RoadNetwork, size = 210) {
    this.size = size;
    this.canvas = document.createElement('canvas');
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = size * ratio;
    this.canvas.height = size * ratio;
    this.canvas.style.width = `${size}px`;
    this.canvas.style.height = `${size}px`;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('minimap context');
    this.ctx = ctx;
    this.ctx.scale(ratio, ratio);

    for (const road of network.roads) {
      const step = 26;
      const count = Math.max(2, Math.floor(road.length / step));
      const points = new Float32Array(count * 2);
      for (let i = 0; i < count; i++) {
        const sample = network.sampleAt(road, (i / (count - 1)) * road.length);
        points[i * 2] = sample.x;
        points[i * 2 + 1] = sample.z;
      }
      const width =
        road.spec.klass === 'expressway' ? 3.4 : road.spec.klass === 'arterial' ? 2.4 : road.spec.klass === 'lane' ? 1.2 : 1.8;
      this.polylines.push({ points, width, color: ROAD_COLORS[road.spec.klass] ?? '#9aa3ac' });
    }
  }

  render(vehicle: Vehicle, blips: MapBlip[], target: MapTarget | null, limit: number): void {
    const ctx = this.ctx;
    const size = this.size;
    const half = size / 2;
    const scale = this.zoom;
    const px = vehicle.position.x;
    const pz = vehicle.position.z;
    const sinYaw = Math.sin(vehicle.yaw);
    const cosYaw = Math.cos(vehicle.yaw);
    const range = half / scale;

    ctx.clearRect(0, 0, size, size);
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = 'rgba(10,12,16,0.82)';
    ctx.fillRect(0, 0, size, size);

    const project = (x: number, z: number): [number, number] => {
      const dx = x - px;
      const dz = z - pz;
      const forward = dx * sinYaw + dz * cosYaw;
      const left = dx * cosYaw - dz * sinYaw;
      return [half - left * scale, half - forward * scale];
    };

    for (const line of this.polylines) {
      const points = line.points;
      ctx.beginPath();
      let started = false;
      for (let i = 0; i < points.length; i += 2) {
        const x = points[i];
        const z = points[i + 1];
        if (Math.abs(x - px) > range + 400 || Math.abs(z - pz) > range + 400) {
          started = false;
          continue;
        }
        const [sx, sy] = project(x, z);
        if (!started) {
          ctx.moveTo(sx, sy);
          started = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.width;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    if (target) {
      const [tx, ty] = project(target.x, target.z);
      const clampedX = Math.max(10, Math.min(size - 10, tx));
      const clampedY = Math.max(10, Math.min(size - 10, ty));
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 6, 0, Math.PI * 2);
      ctx.fillStyle = '#ffcf3f';
      ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.6)';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const blip of blips) {
      if (Math.abs(blip.x - px) > range || Math.abs(blip.z - pz) > range) continue;
      const [bx, by] = project(blip.x, blip.z);
      ctx.beginPath();
      ctx.arc(bx, by, blip.size, 0, Math.PI * 2);
      ctx.fillStyle = blip.color;
      ctx.fill();
    }

    ctx.save();
    ctx.translate(half, half);
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(6.5, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6.5, 7);
    ctx.closePath();
    ctx.fillStyle = '#f4f1e8';
    ctx.fill();
    ctx.strokeStyle = '#8d153a';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    ctx.restore();

    ctx.beginPath();
    ctx.arc(half, half, half - 2, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(244,241,232,0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();

    const northX = half - Math.cos(vehicle.yaw) * (half - 14);
    const northY = half - Math.sin(vehicle.yaw) * (half - 14);
    ctx.beginPath();
    ctx.arc(northX, northY, 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(141,21,58,0.9)';
    ctx.fill();
    ctx.fillStyle = '#f4f1e8';
    ctx.font = 'bold 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', northX, northY + 0.5);

    ctx.fillStyle = 'rgba(244,241,232,0.75)';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(limit > 0 ? `${limit} km/h` : '--', half, size - 10);
  }
}

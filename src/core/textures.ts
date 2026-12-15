import * as THREE from 'three';
import { Rng } from './rand';

const cache = new Map<string, THREE.Texture>();

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2d context unavailable');
  return { canvas, ctx };
}

function finish(canvas: HTMLCanvasElement, repeat: number, srgb = true): THREE.Texture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(repeat, repeat);
  texture.anisotropy = 8;
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function grain(ctx: CanvasRenderingContext2D, size: number, amount: number, rng: Rng): void {
  const image = ctx.getImageData(0, 0, size, size);
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    const n = (rng.next() - 0.5) * amount;
    data[i] = Math.max(0, Math.min(255, data[i] + n));
    data[i + 1] = Math.max(0, Math.min(255, data[i + 1] + n));
    data[i + 2] = Math.max(0, Math.min(255, data[i + 2] + n));
  }
  ctx.putImageData(image, 0, 0);
}

export function asphaltTexture(): THREE.Texture {
  const hit = cache.get('asphalt');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(1177);
  ctx.fillStyle = '#3b3a38';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    const v = 40 + rng.int(44);
    ctx.fillStyle = `rgba(${v},${v - 1},${v - 3},${0.35 + rng.next() * 0.5})`;
    const size = 1 + rng.next() * 2.6;
    ctx.fillRect(rng.next() * 256, rng.next() * 256, size, size);
  }
  for (let i = 0; i < 16; i++) {
    ctx.strokeStyle = `rgba(24,24,26,${0.25 + rng.next() * 0.3})`;
    ctx.lineWidth = 0.7 + rng.next() * 1.4;
    ctx.beginPath();
    let x = rng.next() * 256;
    let y = rng.next() * 256;
    ctx.moveTo(x, y);
    for (let k = 0; k < 5; k++) {
      x += (rng.next() - 0.5) * 46;
      y += (rng.next() - 0.5) * 46;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  grain(ctx, 256, 16, rng);
  const texture = finish(canvas, 1);
  cache.set('asphalt', texture);
  return texture;
}

export function sidewalkTexture(): THREE.Texture {
  const hit = cache.get('sidewalk');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(3311);
  ctx.fillStyle = '#8f8c85';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const shade = 132 + rng.int(28);
      ctx.fillStyle = `rgb(${shade},${shade - 2},${shade - 8})`;
      ctx.fillRect(x + 1.5, y + 1.5, 29, 29);
    }
  }
  grain(ctx, 256, 14, rng);
  const texture = finish(canvas, 1);
  cache.set('sidewalk', texture);
  return texture;
}

export function grassTexture(): THREE.Texture {
  const hit = cache.get('grass');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(5521);
  ctx.fillStyle = '#4e7134';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5200; i++) {
    const g = 78 + rng.int(70);
    ctx.fillStyle = `rgba(${Math.round(g * 0.62)},${g},${Math.round(g * 0.42)},${0.35 + rng.next() * 0.45})`;
    ctx.fillRect(rng.next() * 256, rng.next() * 256, 1 + rng.next() * 2, 1 + rng.next() * 3);
  }
  const texture = finish(canvas, 1);
  cache.set('grass', texture);
  return texture;
}

export function paddyTexture(): THREE.Texture {
  const hit = cache.get('paddy');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(7723);
  ctx.fillStyle = '#6f9a3c';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 10) {
    ctx.fillStyle = `rgba(${120 + rng.int(40)},${170 + rng.int(40)},${60 + rng.int(30)},0.6)`;
    ctx.fillRect(0, y, 256, 4);
  }
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = `rgba(150,190,80,${0.2 + rng.next() * 0.4})`;
    ctx.fillRect(rng.next() * 256, rng.next() * 256, 1.5, 4);
  }
  const texture = finish(canvas, 1);
  cache.set('paddy', texture);
  return texture;
}

export function sandTexture(): THREE.Texture {
  const hit = cache.get('sand');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(9931);
  ctx.fillStyle = '#cbb182';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const v = 180 + rng.int(50);
    ctx.fillStyle = `rgba(${v},${v - 22},${v - 62},${0.25 + rng.next() * 0.4})`;
    ctx.fillRect(rng.next() * 256, rng.next() * 256, 1.6, 1.6);
  }
  const texture = finish(canvas, 1);
  cache.set('sand', texture);
  return texture;
}

export function waterTexture(): THREE.Texture {
  const hit = cache.get('water');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(4111);
  ctx.fillStyle = '#1d5c6e';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 240; i++) {
    ctx.strokeStyle = `rgba(180,225,235,${0.05 + rng.next() * 0.16})`;
    ctx.lineWidth = 0.8 + rng.next() * 1.6;
    ctx.beginPath();
    const y = rng.next() * 256;
    const x = rng.next() * 256;
    ctx.moveTo(x, y);
    ctx.bezierCurveTo(x + 18, y - 5, x + 40, y + 5, x + 62, y);
    ctx.stroke();
  }
  const texture = finish(canvas, 1);
  cache.set('water', texture);
  return texture;
}

export type FacadeKind = 'glass' | 'concrete' | 'house' | 'village' | 'industrial' | 'temple';

const FACADE_BASE: Record<FacadeKind, string> = {
  glass: '#3d5566',
  concrete: '#b3ac9f',
  house: '#d8c7a8',
  village: '#a9764f',
  industrial: '#8d949b',
  temple: '#e8e1cf',
};

export function facadeTexture(kind: FacadeKind): THREE.Texture {
  const key = 'facade:' + kind;
  const hit = cache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  const rng = new Rng(kind.length * 977 + 13);
  ctx.fillStyle = FACADE_BASE[kind];
  ctx.fillRect(0, 0, 256, 256);

  if (kind === 'glass') {
    for (let y = 0; y < 256; y += 16) {
      for (let x = 0; x < 256; x += 16) {
        const lit = rng.chance(0.22);
        ctx.fillStyle = lit ? '#cfe6f2' : `rgba(60,96,120,${0.4 + rng.next() * 0.4})`;
        ctx.fillRect(x + 1, y + 1, 13, 12);
      }
    }
    ctx.fillStyle = 'rgba(220,235,245,0.16)';
    ctx.fillRect(0, 0, 256, 3);
  } else if (kind === 'concrete') {
    for (let y = 0; y < 256; y += 42) {
      for (let x = 0; x < 256; x += 30) {
        ctx.fillStyle = rng.chance(0.5) ? 'rgba(58,72,86,0.85)' : 'rgba(96,108,118,0.7)';
        ctx.fillRect(x + 6, y + 8, 18, 22);
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 6, y + 8, 18, 2);
      }
      ctx.fillStyle = 'rgba(0,0,0,0.12)';
      ctx.fillRect(0, y + 40, 256, 2);
    }
  } else if (kind === 'house') {
    for (let y = 12; y < 256; y += 54) {
      for (let x = 14; x < 256; x += 52) {
        ctx.fillStyle = 'rgba(63,74,84,0.9)';
        ctx.fillRect(x, y, 26, 30);
        ctx.fillStyle = 'rgba(190,90,60,0.9)';
        ctx.fillRect(x - 4, y + 30, 34, 4);
      }
    }
    ctx.fillStyle = 'rgba(120,80,60,0.2)';
    for (let i = 0; i < 40; i++) {
      ctx.fillRect(rng.next() * 256, rng.next() * 256, 2, 10 + rng.next() * 20);
    }
  } else if (kind === 'village') {
    for (let y = 0; y < 256; y += 8) {
      ctx.fillStyle = `rgba(${140 + rng.int(30)},${88 + rng.int(24)},${56 + rng.int(20)},0.55)`;
      ctx.fillRect(0, y, 256, 6);
    }
    ctx.fillStyle = 'rgba(60,44,34,0.8)';
    ctx.fillRect(96, 150, 48, 70);
  } else if (kind === 'industrial') {
    for (let x = 0; x < 256; x += 10) {
      ctx.fillStyle = x % 20 === 0 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.14)';
      ctx.fillRect(x, 0, 5, 256);
    }
    ctx.fillStyle = 'rgba(150,90,70,0.5)';
    ctx.fillRect(0, 0, 256, 18);
  } else {
    for (let y = 0; y < 256; y += 6) {
      ctx.fillStyle = `rgba(226,218,199,${0.35 + rng.next() * 0.2})`;
      ctx.fillRect(0, y, 256, 4);
    }
    ctx.fillStyle = 'rgba(150,120,70,0.35)';
    ctx.fillRect(0, 120, 256, 8);
  }

  grain(ctx, 256, kind === 'glass' ? 6 : 13, rng);
  const texture = finish(canvas, 1);
  cache.set(key, texture);
  return texture;
}

export function speedSignTexture(limit: number): THREE.Texture {
  const key = 'speed:' + limit;
  const hit = cache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.beginPath();
  ctx.arc(128, 128, 122, 0, Math.PI * 2);
  ctx.fillStyle = '#f4f1ea';
  ctx.fill();
  ctx.lineWidth = 26;
  ctx.strokeStyle = '#b42127';
  ctx.stroke();
  ctx.fillStyle = '#141414';
  ctx.font = 'bold 120px "Arial Narrow", Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(limit), 128, 136);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}

export function boardTexture(title: string, sub: string, bg = '#0b5d3b', fg = '#fdf8ec'): THREE.Texture {
  const key = 'board:' + title + sub;
  const hit = cache.get(key);
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(512, 256);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 256);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 8;
  ctx.strokeRect(12, 12, 488, 232);
  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.font = 'bold 62px Arial, sans-serif';
  ctx.fillText(title, 256, 120);
  ctx.font = '38px Arial, sans-serif';
  ctx.fillText(sub, 256, 190);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  cache.set(key, texture);
  return texture;
}

export function glowTexture(): THREE.Texture {
  const hit = cache.get('glow');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(128, 128);
  const gradient = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gradient.addColorStop(0, 'rgba(255,236,190,1)');
  gradient.addColorStop(0.35, 'rgba(255,214,150,0.55)');
  gradient.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  cache.set('glow', texture);
  return texture;
}

export function noiseNormalTexture(): THREE.Texture {
  const hit = cache.get('normal');
  if (hit) return hit;
  const { canvas, ctx } = makeCanvas(128, 128);
  const rng = new Rng(2027);
  ctx.fillStyle = '#8080ff';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2400; i++) {
    const r = 128 + rng.int(30) - 15;
    const g = 128 + rng.int(30) - 15;
    ctx.fillStyle = `rgba(${r},${g},255,0.5)`;
    ctx.fillRect(rng.next() * 128, rng.next() * 128, 2, 2);
  }
  const texture = finish(canvas, 1, false);
  cache.set('normal', texture);
  return texture;
}

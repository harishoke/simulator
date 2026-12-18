import * as THREE from 'three';

const MAX_SEGMENTS = 400;
const SEGMENT_LIFE = 12;

interface SkidSegment {
  mesh: THREE.Mesh;
  life: number;
}

export class SkidMarks {
  readonly group = new THREE.Group();
  private segments: SkidSegment[] = [];
  private cursor = 0;
  private geometry: THREE.PlaneGeometry;
  private lastLeft = new THREE.Vector3();
  private lastRight = new THREE.Vector3();
  private hasLast = false;

  constructor() {
    this.geometry = new THREE.PlaneGeometry(0.28, 1);
    this.geometry.rotateX(-Math.PI / 2);
    for (let i = 0; i < MAX_SEGMENTS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: '#1a1a1c',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
      const mesh = new THREE.Mesh(this.geometry, material);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.segments.push({ mesh, life: 0 });
    }
  }

  reset(): void {
    this.hasLast = false;
    for (const seg of this.segments) {
      seg.life = 0;
      seg.mesh.visible = false;
    }
  }

  addSegment(
    leftX: number, leftY: number, leftZ: number,
    rightX: number, rightY: number, rightZ: number,
    intensity: number,
  ): void {
    if (this.hasLast) {
      this.emitQuad(this.lastLeft.x, this.lastLeft.y, this.lastLeft.z, leftX, leftY, leftZ, intensity);
      this.emitQuad(this.lastRight.x, this.lastRight.y, this.lastRight.z, rightX, rightY, rightZ, intensity);
    }
    this.lastLeft.set(leftX, leftY, leftZ);
    this.lastRight.set(rightX, rightY, rightZ);
    this.hasLast = true;
  }

  breakTrail(): void {
    this.hasLast = false;
  }

  private emitQuad(
    x0: number, y0: number, z0: number,
    x1: number, y1: number, z1: number,
    intensity: number,
  ): void {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.05 || len > 4) return;

    const seg = this.segments[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_SEGMENTS;
    const mesh = seg.mesh;
    mesh.visible = true;
    mesh.position.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.03, (z0 + z1) / 2);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.scale.set(1, 1, len);
    (mesh.material as THREE.MeshBasicMaterial).opacity = Math.min(0.55, 0.2 + intensity * 0.4);
    seg.life = SEGMENT_LIFE;
  }

  update(dt: number): void {
    for (const seg of this.segments) {
      if (seg.life <= 0) continue;
      seg.life -= dt;
      const mat = seg.mesh.material as THREE.MeshBasicMaterial;
      if (seg.life <= 0) {
        seg.mesh.visible = false;
        mat.opacity = 0;
      } else if (seg.life < 3) {
        mat.opacity = Math.max(0, mat.opacity - dt * 0.18);
      }
    }
  }
}

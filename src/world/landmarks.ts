import * as THREE from 'three';
import { MAP_SIZE, WATER_LEVEL } from './config';
import type { Surface } from './terrain';
import { boardTexture } from '../core/textures';

export class Landmarks {
  readonly group = new THREE.Group();

  constructor(surface: Surface) {
    this.lotusTower(surface);
    this.kelaniyaTemple(surface);
    this.kandyTemple(surface);
    this.nuwaraHotel(surface);
    this.galleFace(surface);
    this.independenceSquare(surface);
    this.clockTower(surface);
    this.airport(surface);
    this.railway(surface);
  }

  private lotusTower(surface: Surface): void {
    const x = -940;
    const z = 40;
    const base = surface.heightAt(x, z);
    const material = new THREE.MeshStandardMaterial({ color: '#d8d9d4', roughness: 0.35, metalness: 0.5 });
    const accent = new THREE.MeshStandardMaterial({ color: '#b0453f', roughness: 0.45, metalness: 0.35 });

    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(26, 32, 16, 12), material);
    plinth.position.set(x, base + 8, z);
    this.group.add(plinth);

    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 12, 150, 10), material);
    shaft.position.set(x, base + 16 + 75, z);
    this.group.add(shaft);

    const bulb = new THREE.Mesh(new THREE.SphereGeometry(26, 14, 10), accent);
    bulb.scale.set(1, 0.72, 1);
    bulb.position.set(x, base + 178, z);
    this.group.add(bulb);

    for (let i = 0; i < 6; i++) {
      const petal = new THREE.Mesh(new THREE.ConeGeometry(9, 26, 6), material);
      const angle = (i / 6) * Math.PI * 2;
      petal.position.set(x + Math.cos(angle) * 22, base + 186, z + Math.sin(angle) * 22);
      petal.rotation.z = Math.cos(angle) * 0.5;
      petal.rotation.x = -Math.sin(angle) * 0.5;
      this.group.add(petal);
    }

    const spire = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3.4, 78, 8), material);
    spire.position.set(x, base + 232, z);
    this.group.add(spire);
  }

  private kelaniyaTemple(surface: Surface): void {
    const x = -652;
    const z = -1668;
    const base = surface.heightAt(x, z);
    const white = new THREE.MeshStandardMaterial({ color: '#f2ece0', roughness: 0.85 });
    const gold = new THREE.MeshStandardMaterial({ color: '#c9a227', roughness: 0.35, metalness: 0.6 });

    const plinth = new THREE.Mesh(new THREE.BoxGeometry(56, 5, 56), white);
    plinth.position.set(x, base + 2.5, z);
    this.group.add(plinth);

    const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2), white);
    dome.position.set(x, base + 5, z);
    this.group.add(dome);

    const box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), gold);
    box.position.set(x, base + 26, z);
    this.group.add(box);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(2.4, 18, 8), gold);
    spire.position.set(x, base + 37, z);
    this.group.add(spire);
  }

  private kandyTemple(surface: Surface): void {
    const x = 2088;
    const z = 742;
    const base = surface.heightAt(x, z);
    const white = new THREE.MeshStandardMaterial({ color: '#efe9dc', roughness: 0.8 });
    const roofMaterial = new THREE.MeshStandardMaterial({ color: '#b0731f', roughness: 0.55, metalness: 0.25 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(46, 12, 30), white);
    body.position.set(x, base + 6, z);
    this.group.add(body);

    const roof = new THREE.Mesh(new THREE.ConeGeometry(30, 12, 8), roofMaterial);
    roof.position.set(x, base + 18, z);
    this.group.add(roof);

    const spire = new THREE.Mesh(new THREE.ConeGeometry(3, 16, 8), roofMaterial);
    spire.position.set(x, base + 30, z);
    this.group.add(spire);

    const wall = new THREE.Mesh(new THREE.BoxGeometry(56, 2.4, 40), white);
    wall.position.set(x, base + 1.2, z + 1);
    this.group.add(wall);
  }

  private nuwaraHotel(surface: Surface): void {
    const x = 2660;
    const z = 2452;
    const base = surface.heightAt(x, z);
    const white = new THREE.MeshStandardMaterial({ color: '#f4f1e8', roughness: 0.75 });
    const roofMaterial = new THREE.MeshStandardMaterial({ color: '#7d2b2b', roughness: 0.7 });

    const body = new THREE.Mesh(new THREE.BoxGeometry(72, 16, 26), white);
    body.position.set(x, base + 8, z);
    this.group.add(body);

    for (const side of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.BoxGeometry(18, 13, 34), white);
      wing.position.set(x + side * 26, base + 6.5, z + 12);
      this.group.add(wing);
      const wingRoof = new THREE.Mesh(new THREE.BoxGeometry(20, 1.2, 36), roofMaterial);
      wingRoof.position.set(x + side * 26, base + 13.6, z + 12);
      this.group.add(wingRoof);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(74, 1.4, 28), roofMaterial);
    roof.position.set(x, base + 16.6, z);
    this.group.add(roof);
  }

  private galleFace(surface: Surface): void {
    const x = -1330;
    const z = 340;
    const base = surface.heightAt(x, z);
    const green = new THREE.MeshStandardMaterial({ color: '#4f7a37', roughness: 0.95 });
    const lawn = new THREE.Mesh(new THREE.PlaneGeometry(420, 260, 1, 1), green);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.set(x, base + 0.3, z);
    lawn.receiveShadow = true;
    this.group.add(lawn);

    const white = new THREE.MeshStandardMaterial({ color: '#f6f2e7', roughness: 0.7 });
    const hotel = new THREE.Mesh(new THREE.BoxGeometry(120, 26, 34), white);
    hotel.position.set(x + 40, surface.heightAt(x + 40, z + 170) + 13, z + 170);
    this.group.add(hotel);

    for (let i = 0; i < 5; i++) {
      const canopy = new THREE.Mesh(new THREE.ConeGeometry(3.2, 6, 4), white);
      canopy.position.set(x - 120 + i * 26, surface.heightAt(x - 120 + i * 26, z - 120) + 3, z - 120);
      this.group.add(canopy);
    }
  }

  private independenceSquare(surface: Surface): void {
    const x = -430;
    const z = 130;
    const base = surface.heightAt(x, z);
    const stone = new THREE.MeshStandardMaterial({ color: '#cfc6b2', roughness: 0.8 });
    for (let i = 0; i < 5; i++) {
      for (let j = 0; j < 3; j++) {
        const column = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1, 11, 8), stone);
        column.position.set(x + (i - 2) * 5.5, base + 5.5, z + (j - 1) * 5.5);
        this.group.add(column);
      }
    }
    const slab = new THREE.Mesh(new THREE.BoxGeometry(32, 1.4, 20), stone);
    slab.position.set(x, base + 11.7, z);
    this.group.add(slab);
  }

  private clockTower(surface: Surface): void {
    const x = -1148;
    const z = -912;
    const base = surface.heightAt(x, z);
    const brick = new THREE.MeshStandardMaterial({ color: '#9c5a3c', roughness: 0.85 });
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 26, 5), brick);
    tower.position.set(x, base + 13, z);
    this.group.add(tower);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(4, 6, 4), brick);
    cap.position.set(x, base + 29, z);
    this.group.add(cap);
  }

  private airport(surface: Surface): void {
    const cx = -980;
    const cz = -3120;
    const base = surface.heightAt(cx, cz);
    const runway = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 48),
      new THREE.MeshStandardMaterial({ color: '#3a3a38', roughness: 0.9 }),
    );
    runway.rotation.x = -Math.PI / 2;
    runway.position.set(cx, base + 0.4, cz);
    this.group.add(runway);

    for (let i = -20; i <= 20; i++) {
      const stripe = new THREE.Mesh(
        new THREE.PlaneGeometry(14, 1.6),
        new THREE.MeshStandardMaterial({ color: '#e8e4d8', roughness: 0.8 }),
      );
      stripe.rotation.x = -Math.PI / 2;
      stripe.position.set(cx + i * 55, base + 0.5, cz);
      this.group.add(stripe);
    }

    const terminal = new THREE.Mesh(
      new THREE.BoxGeometry(260, 14, 60),
      new THREE.MeshStandardMaterial({ color: '#dcd6c6', roughness: 0.7 }),
    );
    terminal.position.set(cx + 260, base + 7, cz + 90);
    this.group.add(terminal);

    const planeMaterial = new THREE.MeshStandardMaterial({ color: '#eef0f2', roughness: 0.4, metalness: 0.3 });
    const fuselage = new THREE.Mesh(new THREE.CapsuleGeometry(3.4, 34, 4, 8), planeMaterial);
    fuselage.rotation.z = Math.PI / 2;
    fuselage.position.set(cx - 120, base + 5, cz + 30);
    this.group.add(fuselage);
    const wing = new THREE.Mesh(new THREE.BoxGeometry(9, 0.8, 34), planeMaterial);
    wing.position.set(cx - 120, base + 5, cz + 30);
    this.group.add(wing);
  }

  private railway(surface: Surface): void {
    const railGeometry = new THREE.BoxGeometry(3.2, 0.16, 0.24);
    const railMaterial = new THREE.MeshStandardMaterial({ color: '#5b5b58', roughness: 0.6, metalness: 0.5 });
    const tieGeometry = new THREE.BoxGeometry(3.6, 0.14, 0.5);
    const tieMaterial = new THREE.MeshStandardMaterial({ color: '#6b5340', roughness: 0.9 });
    const count = Math.ceil((2600 + 2700) / 7);
    const rails = new THREE.InstancedMesh(railGeometry, railMaterial, count);
    const ties = new THREE.InstancedMesh(tieGeometry, tieMaterial, count);
    const matrix = new THREE.Matrix4();
    let i = 0;
    for (let z = -2700; z < 2600; z += 7) {
      const x = -1420;
      const y = surface.heightAt(x, z);
      matrix.makeTranslation(x, y + 0.32, z);
      rails.setMatrixAt(i, matrix);
      matrix.makeTranslation(x, y + 0.16, z);
      ties.setMatrixAt(i, matrix);
      i++;
    }
    rails.count = i;
    ties.count = i;
    rails.instanceMatrix.needsUpdate = true;
    ties.instanceMatrix.needsUpdate = true;
    rails.name = 'rails';
    ties.name = 'sleepers';
    this.group.add(rails);
    this.group.add(ties);

    const station = new THREE.Mesh(
      new THREE.BoxGeometry(48, 12, 22),
      new THREE.MeshStandardMaterial({ color: '#efe7d4', roughness: 0.85 }),
    );
    station.position.set(-1380, surface.heightAt(-1380, -880) + 6, -880);
    this.group.add(station);

    const signMaterial = new THREE.MeshStandardMaterial({
      map: boardTexture('Fort Railway', 'ෆෝර්ට් දුම්රිය ස්ථානය', '#1b3a5c'),
      side: THREE.DoubleSide,
      roughness: 0.7,
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12, 6), signMaterial);
    sign.position.set(-1380, surface.heightAt(-1380, -868) + 9, -868);
    this.group.add(sign);
  }

  static readonly extent = MAP_SIZE / 2 + 1000;
  static readonly water = WATER_LEVEL;
}

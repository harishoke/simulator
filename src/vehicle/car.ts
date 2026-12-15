import * as THREE from 'three';

export interface WheelRig {
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  radius: number;
  front: boolean;
}

export interface CarVisual {
  root: THREE.Group;
  body: THREE.Group;
  wheels: WheelRig[];
  headlights: THREE.Mesh[];
  taillights: THREE.Mesh[];
  brakeMaterial: THREE.MeshStandardMaterial;
  paint: THREE.MeshStandardMaterial;
  beam: THREE.PointLight;
}

const WHEEL_RADIUS = 0.34;

function box(
  w: number,
  h: number,
  d: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function createCar(color = '#8d153a'): CarVisual {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.34, metalness: 0.55 });
  const trim = new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.65, metalness: 0.2 });
  const glass = new THREE.MeshStandardMaterial({
    color: '#20323d',
    roughness: 0.08,
    metalness: 0.85,
    transparent: true,
    opacity: 0.86,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9ccd1', roughness: 0.22, metalness: 0.9 });
  const headlightMaterial = new THREE.MeshStandardMaterial({
    color: '#fdf6e3',
    emissive: new THREE.Color('#fff0c4'),
    emissiveIntensity: 1.1,
    roughness: 0.2,
  });
  const brakeMaterial = new THREE.MeshStandardMaterial({
    color: '#8c1f1f',
    emissive: new THREE.Color('#ff2b1c'),
    emissiveIntensity: 0.35,
    roughness: 0.3,
  });

  body.add(box(1.82, 0.44, 4.28, paint, 0, 0.58, 0));
  body.add(box(1.86, 0.3, 4.02, paint, 0, 0.37, 0));
  body.add(box(1.74, 0.12, 1.5, paint, 0, 0.86, 1.32));
  body.add(box(1.74, 0.12, 1.42, paint, 0, 0.86, -1.38));

  const cabin = box(1.6, 0.5, 2.02, paint, 0, 1.03, -0.12);
  body.add(cabin);
  body.add(box(1.5, 0.36, 1.86, glass, 0, 1.09, -0.12));
  body.add(box(1.62, 0.06, 1.94, paint, 0, 1.29, -0.14));

  body.add(box(1.46, 0.34, 0.7, glass, 0, 1.02, 0.94));
  body.add(box(1.44, 0.3, 0.42, glass, 0, 1.02, -1.16));

  body.add(box(1.9, 0.18, 0.36, trim, 0, 0.42, 2.12));
  body.add(box(1.9, 0.18, 0.36, trim, 0, 0.42, -2.14));

  for (const side of [-1, 1]) {
    body.add(box(0.16, 0.16, 0.34, trim, side * 0.98, 0.94, 0.68));
    body.add(box(0.06, 0.14, 1.1, chrome, side * 0.93, 0.74, -0.1));
    const skirt = box(0.1, 0.16, 2.4, trim, side * 0.94, 0.36, -0.1);
    body.add(skirt);
  }

  const headlights: THREE.Mesh[] = [];
  const taillights: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const head = box(0.42, 0.18, 0.12, headlightMaterial, side * 0.62, 0.66, 2.14);
    body.add(head);
    headlights.push(head);
    const tail = box(0.4, 0.16, 0.1, brakeMaterial, side * 0.64, 0.68, -2.15);
    body.add(tail);
    taillights.push(tail);
  }

  body.add(box(0.6, 0.14, 0.06, chrome, 0, 0.46, 2.16));
  body.add(box(0.62, 0.15, 0.05, chrome, 0, 0.5, -2.18));

  const wheels: WheelRig[] = [];
  const tyreGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.26, 16);
  tyreGeometry.rotateZ(Math.PI / 2);
  const rimGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS * 0.58, WHEEL_RADIUS * 0.58, 0.28, 12);
  rimGeometry.rotateZ(Math.PI / 2);
  const tyreMaterial = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.92 });
  const rimMaterial = new THREE.MeshStandardMaterial({ color: '#b9bfc6', roughness: 0.32, metalness: 0.85 });

  for (const [x, z, front] of [
    [-0.82, 1.31, true],
    [0.82, 1.31, true],
    [-0.82, -1.31, false],
    [0.82, -1.31, false],
  ] as [number, number, boolean][]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, WHEEL_RADIUS, z);
    const mesh = new THREE.Mesh(tyreGeometry, tyreMaterial);
    mesh.castShadow = true;
    const rim = new THREE.Mesh(rimGeometry, rimMaterial);
    mesh.add(rim);
    pivot.add(mesh);
    root.add(pivot);
    wheels.push({ pivot, mesh, radius: WHEEL_RADIUS, front });
  }

  const beam = new THREE.PointLight('#ffe9b8', 0, 46, 1.4);
  beam.position.set(0, 0.7, 2.2);
  root.add(beam);

  root.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
    }
  });

  return { root, body, wheels, headlights, taillights, brakeMaterial, paint, beam };
}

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

function roundedBox(
  w: number,
  h: number,
  d: number,
  radius: number,
  material: THREE.Material,
  x: number,
  y: number,
  z: number,
): THREE.Mesh {
  const shape = new THREE.Shape();
  const hw = w / 2 - radius;
  const hh = h / 2 - radius;
  shape.moveTo(-hw, -h / 2);
  shape.lineTo(hw, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh);
  shape.lineTo(w / 2, hh);
  shape.quadraticCurveTo(w / 2, h / 2, hw, h / 2);
  shape.lineTo(-hw, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh);
  shape.lineTo(-w / 2, -hh);
  shape.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2);
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: d,
    bevelEnabled: true,
    bevelThickness: radius * 0.4,
    bevelSize: radius * 0.4,
    bevelSegments: 3,
    curveSegments: 6,
  });
  geometry.center();
  const mesh = new THREE.Mesh(geometry, material);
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

  body.add(roundedBox(1.82, 0.46, 4.28, 0.12, paint, 0, 0.58, 0));
  body.add(roundedBox(1.88, 0.32, 4.04, 0.1, paint, 0, 0.36, 0));

  const hood = roundedBox(1.7, 0.14, 1.42, 0.06, paint, 0, 0.85, 1.34);
  hood.rotation.x = -0.04;
  body.add(hood);
  const trunk = roundedBox(1.7, 0.14, 1.36, 0.06, paint, 0, 0.85, -1.4);
  trunk.rotation.x = 0.03;
  body.add(trunk);

  const cabin = roundedBox(1.58, 0.52, 2.04, 0.14, paint, 0, 1.04, -0.12);
  body.add(cabin);
  body.add(roundedBox(1.48, 0.38, 1.88, 0.08, glass, 0, 1.1, -0.12));
  body.add(roundedBox(1.6, 0.07, 1.96, 0.03, paint, 0, 1.31, -0.14));

  const windshield = roundedBox(1.44, 0.36, 0.06, 0.03, glass, 0, 1.04, 0.92);
  windshield.rotation.x = -0.35;
  body.add(windshield);
  const rearGlass = roundedBox(1.42, 0.32, 0.06, 0.03, glass, 0, 1.04, -1.14);
  rearGlass.rotation.x = 0.3;
  body.add(rearGlass);

  for (const side of [-1, 1]) {
    const sideWindow = roundedBox(0.04, 0.3, 1.5, 0.02, glass, side * 0.76, 1.08, -0.12);
    body.add(sideWindow);
  }

  body.add(roundedBox(1.92, 0.2, 0.38, 0.06, trim, 0, 0.42, 2.12));
  body.add(roundedBox(1.92, 0.2, 0.38, 0.06, trim, 0, 0.42, -2.14));

  const spoilerBar = roundedBox(1.5, 0.06, 0.28, 0.02, trim, 0, 1.02, -2.08);
  body.add(spoilerBar);
  for (const side of [-1, 1]) {
    body.add(box(0.06, 0.22, 0.1, trim, side * 0.62, 0.92, -2.04));
  }

  for (const side of [-1, 1]) {
    const mirrorArm = box(0.04, 0.04, 0.12, trim, side * 0.92, 0.98, 0.72);
    body.add(mirrorArm);
    const mirror = roundedBox(0.14, 0.1, 0.2, 0.03, paint, side * 1.0, 1.0, 0.72);
    body.add(mirror);
    body.add(box(0.06, 0.12, 1.1, chrome, side * 0.93, 0.74, -0.1));
    const skirt = roundedBox(0.1, 0.16, 2.4, 0.03, trim, side * 0.94, 0.36, -0.1);
    body.add(skirt);
  }

  const headlights: THREE.Mesh[] = [];
  const taillights: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const head = roundedBox(0.44, 0.16, 0.1, 0.04, headlightMaterial, side * 0.6, 0.66, 2.15);
    head.rotation.x = -0.08;
    body.add(head);
    headlights.push(head);
    const tail = roundedBox(0.42, 0.14, 0.08, 0.03, brakeMaterial, side * 0.62, 0.68, -2.16);
    body.add(tail);
    taillights.push(tail);
  }

  body.add(roundedBox(0.62, 0.14, 0.06, 0.02, chrome, 0, 0.46, 2.17));
  body.add(roundedBox(0.64, 0.15, 0.05, 0.02, chrome, 0, 0.5, -2.19));

  const exhaustMat = new THREE.MeshStandardMaterial({ color: '#3a3a3c', roughness: 0.4, metalness: 0.9 });
  for (const side of [-1, 1]) {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.18, 10), exhaustMat);
    pipe.rotation.x = Math.PI / 2;
    pipe.position.set(side * 0.35, 0.3, -2.2);
    pipe.castShadow = true;
    body.add(pipe);
  }

  const grilleMat = new THREE.MeshStandardMaterial({ color: '#111114', roughness: 0.8 });
  body.add(roundedBox(0.7, 0.16, 0.04, 0.02, grilleMat, 0, 0.56, 2.18));

  const wheels: WheelRig[] = [];
  const tyreGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.26, 20);
  tyreGeometry.rotateZ(Math.PI / 2);
  const rimGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS * 0.62, WHEEL_RADIUS * 0.62, 0.28, 5);
  rimGeometry.rotateZ(Math.PI / 2);
  const hubGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS * 0.18, WHEEL_RADIUS * 0.18, 0.3, 10);
  hubGeometry.rotateZ(Math.PI / 2);
  const tyreMaterial = new THREE.MeshStandardMaterial({ color: '#151516', roughness: 0.92 });
  const rimMaterial = new THREE.MeshStandardMaterial({ color: '#c5ccd4', roughness: 0.25, metalness: 0.9 });
  const hubMaterial = new THREE.MeshStandardMaterial({ color: '#8a9098', roughness: 0.3, metalness: 0.85 });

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
    rim.castShadow = true;
    mesh.add(rim);
    const hub = new THREE.Mesh(hubGeometry, hubMaterial);
    mesh.add(hub);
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

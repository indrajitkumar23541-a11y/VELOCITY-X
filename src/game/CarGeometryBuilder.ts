// VELOCITY X - Sculpted Aerodynamic 3D Car Geometry Builder (Zero-Box, Merged Low-Poly)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export interface SculptedCarParts {
  bodyGeom: THREE.BufferGeometry;
  glassGeom: THREE.BufferGeometry;
  darkTrimGeom: THREE.BufferGeometry;
  chromeGeom: THREE.BufferGeometry;
  headlightGeom: THREE.BufferGeometry;
  taillightGeom: THREE.BufferGeometry;
}

function normalizeForMerge(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIdx = g.index ? g.toNonIndexed() : g.clone();
  if (!nonIdx.attributes.normal) {
    nonIdx.computeVertexNormals();
  }
  if (!nonIdx.attributes.uv) {
    const count = nonIdx.attributes.position.count;
    nonIdx.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIdx;
}

function mergeSafe(geoms: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = geoms.map(normalizeForMerge);
  for (const g of geoms) g.dispose();
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged || new THREE.BoxGeometry(0.1, 0.1, 0.1);
}

function extrudeSideProfile(
  points: [number, number][],
  width: number,
  bevelSize = 0.08,
  bevelThickness = 0.12
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    shape.lineTo(points[i][0], points[i][1]);
  }
  shape.closePath();

  const innerWidth = Math.max(0.2, width - bevelThickness * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: innerWidth,
    bevelEnabled: bevelSize > 0,
    bevelSegments: 2,
    steps: 1,
    bevelSize,
    bevelThickness,
  });
  // Center extrusion depth around 0, then rotate so +X becomes +Z (forward)
  geom.translate(0, 0, -innerWidth / 2);
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFourWheels(
  wheelPositions: [number, number, number][],
  radius: number,
  width: number,
  rimRadius: number
): { tireGeom: THREE.BufferGeometry; rimGeom: THREE.BufferGeometry } {
  const tires: THREE.BufferGeometry[] = [];
  const rims: THREE.BufferGeometry[] = [];

  for (const [wx, wy, wz] of wheelPositions) {
    const t = new THREE.CylinderGeometry(radius, radius, width, 14);
    t.rotateZ(Math.PI / 2);
    t.translate(wx, wy, wz);
    tires.push(t);

    const r = new THREE.CylinderGeometry(rimRadius, rimRadius, width + 0.02, 10);
    r.rotateZ(Math.PI / 2);
    r.translate(wx, wy, wz);
    rims.push(r);
  }

  return {
    tireGeom: mergeSafe(tires),
    rimGeom: mergeSafe(rims),
  };
}

/**
 * Builds a sleek, sculpted aerodynamic Supercar / Sports Coupe (~4.6m long)
 */
export function buildSculptedCoupe(): SculptedCarParts {
  // 1. Sculpted Aerodynamic Lower & Fastback Body Profile
  const bodyGeomParts: THREE.BufferGeometry[] = [];
  const mainBody = extrudeSideProfile(
    [
      [-2.18, 0.24], // Rear diffuser lip
      [-2.22, 0.78], // Rear fascia
      [-2.05, 0.92], // Integrated ducktail kick
      [-1.15, 0.88], // Rear engine deck
      [-0.78, 1.18], // Fastback roof rear
      [0.12, 1.21],  // Roofline peak
      [0.88, 0.74],  // Hood base / cowl
      [1.88, 0.58],  // Sloped hood
      [2.22, 0.36],  // Low nose cone
      [2.24, 0.20],  // Front splitter edge
      [-2.18, 0.20], // Flat underbody
    ],
    1.94,
    0.07,
    0.13
  );
  bodyGeomParts.push(mainBody);

  // Flared Rear Quarter Haunches (Left & Right)
  for (const side of [-1, 1]) {
    const haunch = extrudeSideProfile(
      [
        [-2.05, 0.32],
        [-2.0, 0.82],
        [-0.95, 0.84],
        [-0.75, 0.45],
      ],
      0.26,
      0.04,
      0.06
    );
    haunch.translate(side * 0.92, 0, 0);
    bodyGeomParts.push(haunch);

    const frontFender = extrudeSideProfile(
      [
        [0.85, 0.30],
        [0.95, 0.72],
        [1.95, 0.56],
        [2.05, 0.30],
      ],
      0.22,
      0.04,
      0.05
    );
    frontFender.translate(side * 0.91, 0, 0);
    bodyGeomParts.push(frontFender);
  }

  // 2. Curved Tinted Glass Cockpit Canopy
  const glass = extrudeSideProfile(
    [
      [-1.08, 0.82],
      [-0.68, 1.22],
      [0.12, 1.24],
      [0.86, 0.74],
      [-1.08, 0.74],
    ],
    1.50,
    0.03,
    0.06
  );

  // 3. Dark Carbon Trim (Splitter, Rear Diffuser, Side Skirts, Tires)
  const darkParts: THREE.BufferGeometry[] = [];
  const splitter = new THREE.BoxGeometry(2.04, 0.06, 0.48);
  splitter.translate(0, 0.17, 2.10);
  darkParts.push(splitter);

  const diffuser = new THREE.BoxGeometry(1.96, 0.14, 0.36);
  diffuser.translate(0, 0.22, -2.12);
  darkParts.push(diffuser);

  const skirt = new THREE.BoxGeometry(2.06, 0.06, 2.3);
  skirt.translate(0, 0.18, 0);
  darkParts.push(skirt);

  const wheels = createFourWheels(
    [
      [-0.94, 0.34, 1.38],
      [0.94, 0.34, 1.38],
      [-0.96, 0.35, -1.36],
      [0.96, 0.35, -1.36],
    ],
    0.34,
    0.24,
    0.21
  );
  darkParts.push(wheels.tireGeom);

  // Chrome Rims + Twin Exhaust Tips
  const chromeParts: THREE.BufferGeometry[] = [wheels.rimGeom];
  for (const ex of [-0.46, -0.32, 0.32, 0.46]) {
    const tip = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 8);
    tip.rotateX(Math.PI / 2);
    tip.translate(ex, 0.27, -2.24);
    chromeParts.push(tip);
  }

  // 4. Aggressive Angled Xenon Headlights
  const hlParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.BoxGeometry(0.36, 0.08, 0.18);
    hl.rotateY(side * -0.18);
    hl.rotateX(0.22);
    hl.translate(side * 0.68, 0.48, 2.15);
    hlParts.push(hl);
  }

  // 5. Full-Width Supercar LED Taillight Lightbar
  const tlParts: THREE.BufferGeometry[] = [];
  const bar = new THREE.BoxGeometry(1.76, 0.07, 0.08);
  bar.translate(0, 0.68, -2.23);
  tlParts.push(bar);
  for (const side of [-1, 1]) {
    const pod = new THREE.BoxGeometry(0.38, 0.11, 0.10);
    pod.translate(side * 0.68, 0.68, -2.22);
    tlParts.push(pod);
  }

  return {
    bodyGeom: mergeSafe(bodyGeomParts),
    glassGeom: mergeSafe([glass]),
    darkTrimGeom: mergeSafe(darkParts),
    chromeGeom: mergeSafe(chromeParts),
    headlightGeom: mergeSafe(hlParts),
    taillightGeom: mergeSafe(tlParts),
  };
}

/**
 * Builds a sleek, sculpted Performance SUV (Lamborghini Urus / Cayenne Coupe style)
 */
export function buildSculptedSUV(): SculptedCarParts {
  const mainBody = extrudeSideProfile(
    [
      [-2.25, 0.32],
      [-2.28, 0.96],
      [-1.92, 1.56], // Fastback SUV tailgate
      [-0.55, 1.60], // Roofline
      [0.45, 1.54],  // Windshield top
      [1.15, 1.06],  // Muscular SUV hood
      [2.15, 0.88],  // Front grille brow
      [2.28, 0.42],  // Front bumper
      [2.22, 0.28],
      [-2.25, 0.28],
    ],
    2.02,
    0.08,
    0.14
  );

  const glass = extrudeSideProfile(
    [
      [-1.96, 1.02],
      [-1.68, 1.54],
      [0.42, 1.56],
      [1.12, 1.04],
      [-1.96, 0.98],
    ],
    1.68,
    0.03,
    0.05
  );

  const darkParts: THREE.BufferGeometry[] = [];
  const grille = new THREE.BoxGeometry(1.45, 0.36, 0.14);
  grille.translate(0, 0.58, 2.28);
  darkParts.push(grille);

  const diffuser = new THREE.BoxGeometry(1.88, 0.16, 0.28);
  diffuser.translate(0, 0.30, -2.26);
  darkParts.push(diffuser);

  const wheels = createFourWheels(
    [
      [-1.0, 0.40, 1.48],
      [1.0, 0.40, 1.48],
      [-1.0, 0.40, -1.48],
      [1.0, 0.40, -1.48],
    ],
    0.40,
    0.26,
    0.24
  );
  darkParts.push(wheels.tireGeom);

  const chromeParts: THREE.BufferGeometry[] = [wheels.rimGeom];
  for (const ex of [-0.58, 0.58]) {
    const tip = new THREE.CylinderGeometry(0.065, 0.065, 0.16, 8);
    tip.rotateX(Math.PI / 2);
    tip.translate(ex, 0.34, -2.32);
    chromeParts.push(tip);
  }

  const hlParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.BoxGeometry(0.40, 0.11, 0.14);
    hl.translate(side * 0.72, 0.76, 2.28);
    hlParts.push(hl);
  }

  const tlParts: THREE.BufferGeometry[] = [];
  const bar = new THREE.BoxGeometry(1.82, 0.09, 0.08);
  bar.translate(0, 0.94, -2.30);
  tlParts.push(bar);

  return {
    bodyGeom: mergeSafe([mainBody]),
    glassGeom: mergeSafe([glass]),
    darkTrimGeom: mergeSafe(darkParts),
    chromeGeom: mergeSafe(chromeParts),
    headlightGeom: mergeSafe(hlParts),
    taillightGeom: mergeSafe(tlParts),
  };
}

/**
 * Builds an aerodynamic Modern Express Courier Van (~4.8m long)
 */
export function buildSculptedVan(): SculptedCarParts {
  const mainBody = extrudeSideProfile(
    [
      [-2.35, 0.32],
      [-2.38, 1.88], // Rear vertical van door
      [-2.10, 1.98], // Roof rear bevel
      [0.85, 1.98],  // Roof line
      [1.35, 1.82],  // Windshield top
      [1.92, 1.12],  // Sloped windshield base
      [2.32, 0.88],  // Aerodynamic nose
      [2.38, 0.36],
      [-2.35, 0.30],
    ],
    2.0,
    0.07,
    0.12
  );

  const glass = extrudeSideProfile(
    [
      [1.15, 1.16],
      [1.32, 1.80],
      [1.92, 1.12],
      [1.15, 1.10],
    ],
    1.76,
    0.02,
    0.04
  );

  const darkParts: THREE.BufferGeometry[] = [];
  const bumper = new THREE.BoxGeometry(2.04, 0.24, 0.24);
  bumper.translate(0, 0.38, 2.34);
  darkParts.push(bumper);

  const wheels = createFourWheels(
    [
      [-0.98, 0.38, 1.52],
      [0.98, 0.38, 1.52],
      [-0.98, 0.38, -1.52],
      [0.98, 0.38, -1.52],
    ],
    0.38,
    0.25,
    0.22
  );
  darkParts.push(wheels.tireGeom);

  const hlParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const hl = new THREE.BoxGeometry(0.38, 0.14, 0.10);
    hl.translate(side * 0.72, 0.68, 2.38);
    hlParts.push(hl);
  }

  const tlParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const tl = new THREE.BoxGeometry(0.18, 0.56, 0.08);
    tl.translate(side * 0.86, 0.96, -2.40);
    tlParts.push(tl);
  }

  return {
    bodyGeom: mergeSafe([mainBody]),
    glassGeom: mergeSafe([glass]),
    darkTrimGeom: mergeSafe(darkParts),
    chromeGeom: mergeSafe([wheels.rimGeom]),
    headlightGeom: mergeSafe(hlParts),
    taillightGeom: mergeSafe(tlParts),
  };
}

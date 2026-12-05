// VELOCITY X - Highway Traffic Engine & Near-Miss Multiplier System (Zero-GC, Real 3D GLB Vehicles)
import * as THREE from 'three';
import { RoadManager } from './RoadManager';
import {
  SculptedCarParts,
  buildSculptedCoupe,
  buildSculptedSUV,
  buildSculptedVan,
} from './CarGeometryBuilder';
import { RealVehicleModelKey, VehicleModelCache } from './VehicleModelCache';

export type TrafficType = 'van' | 'sedan' | 'suv' | 'truck';

export interface TrafficVehicle {
  mesh: THREE.Group;
  type: TrafficType;
  modelKey: RealVehicleModelKey;
  paintMaterial: THREE.Material;
  usingRealModel: boolean;
  speedKmh: number;
  targetSpeedKmh: number;
  laneIndex: number;
  targetLaneIndex: number;
  isChangingLane: boolean;
  laneChangeProgress: number;
  startX: number;
  targetX: number;
  laneChangeCooldown: number;
  bounds: THREE.Box3;
  size: THREE.Vector3;
  active: boolean;
  nearMissed: boolean;
  isOncoming: boolean;
  hitCooldown: number;
}

export class TrafficManager {
  private scene: THREE.Scene;
  private poolSize = 16;
  public vehicles: TrafficVehicle[] = [];
  public isTwoWayMode: boolean = false;

  // 12 Authentic Automotive Highway Paint Finishes for Traffic Supercars
  public static readonly TRAFFIC_COLORS: number[] = [
    0xf8fafc, // Polar White
    0x94a3b8, // Slate Metallic Silver
    0x18181b, // Obsidian Midnight Black
    0xdc2626, // Crimson Sport Red
    0x2563eb, // Royal Blue
    0xf59e0b, // Taxi Amber / Sunset Gold
    0x065f46, // Forest Emerald Green
    0x334155, // Charcoal Graphite
    0x1d4ed8, // Deep Logistics Navy Blue
    0xeab308, // Cyber Gold
    0x0284c7, // Sky Blue
    0x7c3aed, // Electric Violet
  ];

  // Heavy Commercial Truck Materials
  private truckCabMaterials: THREE.MeshStandardMaterial[] = [];
  private truckBoxMaterial: THREE.MeshStandardMaterial;
  private trimMaterial: THREE.MeshStandardMaterial;
  private chromeMaterial: THREE.MeshStandardMaterial;
  private glassMaterial: THREE.MeshPhysicalMaterial;
  private tireMaterial: THREE.MeshStandardMaterial;
  private rimMaterial: THREE.MeshStandardMaterial;
  private headlightMaterial: THREE.MeshBasicMaterial;
  private taillightMaterial: THREE.MeshBasicMaterial;

  // Scratch vector for zero-GC bounding box updates
  private scratchBoundsCenter = new THREE.Vector3();

  // Shared Geometries (Allocated once, reused by all 16 vehicles — Law 3 Draw Call Budget)
  private sharedTireGeom: THREE.CylinderGeometry;
  private sharedRimGeom: THREE.CylinderGeometry;
  private sharedTruckWheelTireGeom: THREE.CylinderGeometry;
  private sharedTruckWheelRimGeom: THREE.CylinderGeometry;
  private sharedBodyMaterials: THREE.MeshPhysicalMaterial[] = [];
  private coupeParts: SculptedCarParts;
  private suvParts: SculptedCarParts;
  private vanParts: SculptedCarParts;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Build shared sculpted aerodynamic 3D vehicle geometries once
    this.coupeParts = buildSculptedCoupe();
    this.suvParts = buildSculptedSUV();
    this.vanParts = buildSculptedVan();

    // Shared wheel geometries
    this.sharedTireGeom = new THREE.CylinderGeometry(0.35, 0.35, 0.24, 12);
    this.sharedTireGeom.rotateZ(Math.PI / 2);
    this.sharedRimGeom = new THREE.CylinderGeometry(0.21, 0.21, 0.25, 10);
    this.sharedRimGeom.rotateZ(Math.PI / 2);

    this.sharedTruckWheelTireGeom = new THREE.CylinderGeometry(0.48, 0.48, 0.35, 12);
    this.sharedTruckWheelTireGeom.rotateZ(Math.PI / 2);
    this.sharedTruckWheelRimGeom = new THREE.CylinderGeometry(0.28, 0.28, 0.36, 10);
    this.sharedTruckWheelRimGeom.rotateZ(Math.PI / 2);

    // Pre-build shared automotive clearcoat paint materials
    this.sharedBodyMaterials = TrafficManager.TRAFFIC_COLORS.map(
      (hex) =>
        new THREE.MeshPhysicalMaterial({
          color: hex,
          metalness: 0.78,
          roughness: 0.25,
          clearcoat: 0.85,
          clearcoatRoughness: 0.14,
        })
    );

    // Heavy Freight Truck Cab Finishes
    this.truckCabMaterials = [
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, metalness: 0.65, roughness: 0.32 }), // Highway Crimson Red
      new THREE.MeshStandardMaterial({ color: 0x1e3a8a, metalness: 0.65, roughness: 0.32 }), // Freight Navy Blue
    ];

    // Shared Components
    this.truckBoxMaterial = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, metalness: 0.35, roughness: 0.55 });
    this.trimMaterial = new THREE.MeshStandardMaterial({ color: 0x18181b, metalness: 0.2, roughness: 0.85 });
    this.chromeMaterial = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.14 });
    this.glassMaterial = new THREE.MeshPhysicalMaterial({ color: 0x0f172a, roughness: 0.08, metalness: 0.85, opacity: 0.88, transparent: true });
    this.tireMaterial = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.85, metalness: 0.08 });
    this.rimMaterial = new THREE.MeshStandardMaterial({ color: 0xd1d5db, metalness: 0.9, roughness: 0.22 });
    
    // Safety & Navigation Lights
    this.headlightMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.taillightMaterial = new THREE.MeshBasicMaterial({ color: 0xff002b });

    this.initPool();
    // Kick off non-blocking staggered preload for all real GLB traffic models
    VehicleModelCache.preloadExtendedInBackground();
  }

  private initPool(): void {
    // 16 diverse real-world highway vehicles: sedans, SUVs, pickups, vans, box trucks & 18-wheeler semis
    const plan: { type: TrafficType; modelKey: RealVehicleModelKey; variant: number }[] = [
      { type: 'van', modelKey: 'van', variant: 0 },
      { type: 'sedan', modelKey: 'sedan', variant: 1 },
      { type: 'suv', modelKey: 'suv', variant: 4 },
      { type: 'van', modelKey: 'cargo_van', variant: 5 },
      { type: 'truck', modelKey: 'box_truck', variant: 0 },
      { type: 'sedan', modelKey: 'sedan', variant: 2 },
      { type: 'suv', modelKey: 'pickup', variant: 8 },
      { type: 'suv', modelKey: 'suv', variant: 6 },
      { type: 'sedan', modelKey: 'sedan', variant: 3 },
      { type: 'van', modelKey: 'van', variant: 7 },
      { type: 'truck', modelKey: 'semi_truck', variant: 1 },
      { type: 'suv', modelKey: 'pickup', variant: 9 },
      { type: 'van', modelKey: 'cargo_van', variant: 0 },
      { type: 'sedan', modelKey: 'sedan', variant: 10 },
      { type: 'van', modelKey: 'van', variant: 11 },
      { type: 'truck', modelKey: 'box_truck', variant: 0 },
    ];

    for (let i = 0; i < this.poolSize; i++) {
      const item = plan[i];
      const vehicle = this.createVehicleModel(item.type, item.modelKey, item.variant);
      vehicle.mesh.position.set(0, -999, 0);
      this.scene.add(vehicle.mesh);
      this.vehicles.push(vehicle);
    }
  }

  /**
   * Builds an alloy wheel with rubber tire and metallic rim using shared geometry
   */
  private createWheelMesh(isTruck = false): THREE.Group {
    const wheelGroup = new THREE.Group();
    const tire = new THREE.Mesh(
      isTruck ? this.sharedTruckWheelTireGeom : this.sharedTireGeom,
      this.tireMaterial
    );
    wheelGroup.add(tire);

    const rim = new THREE.Mesh(
      isTruck ? this.sharedTruckWheelRimGeom : this.sharedRimGeom,
      this.rimMaterial
    );
    wheelGroup.add(rim);

    return wheelGroup;
  }

  /**
   * Constructs vehicle using cached real-3D GLB model if available,
   * or lightweight fallback until the background GLB finishes decoding.
   */
  private createVehicleModel(
    type: TrafficType,
    modelKey: RealVehicleModelKey,
    variant: number = 0
  ): TrafficVehicle {
    const group = new THREE.Group();
    const paintMaterial = this.sharedBodyMaterials[variant % this.sharedBodyMaterials.length];
    let size: THREE.Vector3;
    let usingRealModel = false;

    const realInstance = VehicleModelCache.instantiate(modelKey, paintMaterial);
    if (realInstance) {
      group.add(realInstance.group);
      size = realInstance.size;
      usingRealModel = true;
    } else if (type === 'truck') {
      size = this.buildTruckModel(group, variant);
    } else if (type === 'suv') {
      size = this.buildSUVModel(group, variant);
    } else if (type === 'van') {
      size = this.buildVanModel(group, variant);
    } else {
      size = this.buildSedanModel(group, variant);
    }

    return {
      mesh: group,
      type,
      modelKey,
      paintMaterial,
      usingRealModel,
      speedKmh: 85,
      targetSpeedKmh: 85,
      laneIndex: 0,
      targetLaneIndex: 0,
      isChangingLane: false,
      laneChangeProgress: 0,
      startX: 0,
      targetX: 0,
      laneChangeCooldown: 5 + Math.random() * 8,
      bounds: new THREE.Box3(),
      size,
      active: false,
      nearMissed: false,
      isOncoming: false,
      hitCooldown: 0,
    };
  }

  private disposeNonSharedGeometries(obj: THREE.Object3D): void {
    obj.traverse((child) => {
      if (child instanceof THREE.Mesh && !child.userData.sharedTemplateGeom) {
        const g = child.geometry;
        if (
          g &&
          g !== this.sharedTireGeom &&
          g !== this.sharedRimGeom &&
          g !== this.sharedTruckWheelTireGeom &&
          g !== this.sharedTruckWheelRimGeom &&
          g !== this.coupeParts.bodyGeom &&
          g !== this.coupeParts.glassGeom &&
          g !== this.coupeParts.darkTrimGeom &&
          g !== this.coupeParts.chromeGeom &&
          g !== this.coupeParts.headlightGeom &&
          g !== this.coupeParts.taillightGeom &&
          g !== this.suvParts.bodyGeom &&
          g !== this.suvParts.glassGeom &&
          g !== this.suvParts.darkTrimGeom &&
          g !== this.suvParts.chromeGeom &&
          g !== this.suvParts.headlightGeom &&
          g !== this.suvParts.taillightGeom &&
          g !== this.vanParts.bodyGeom &&
          g !== this.vanParts.glassGeom &&
          g !== this.vanParts.darkTrimGeom &&
          g !== this.vanParts.chromeGeom &&
          g !== this.vanParts.headlightGeom &&
          g !== this.vanParts.taillightGeom
        ) {
          g.dispose();
        }
      }
    });
  }

  private tryUpgradeToRealModel(v: TrafficVehicle): void {
    if (v.usingRealModel) return;
    const realInstance = VehicleModelCache.instantiate(v.modelKey, v.paintMaterial);
    if (!realInstance) return;

    // Clear fallback children safely without disposing shared sculpted/wheel geometries
    while (v.mesh.children.length > 0) {
      const c = v.mesh.children[0];
      v.mesh.remove(c);
      this.disposeNonSharedGeometries(c);
    }
    v.mesh.add(realInstance.group);
    v.size.copy(realInstance.size);
    v.usingRealModel = true;
  }

  public syncRealModels(): void {
    for (let i = 0; i < this.vehicles.length; i++) {
      this.tryUpgradeToRealModel(this.vehicles[i]);
    }
  }

  /**
   * Constructs heavy commercial freight box truck (10-meter highway hauler)
   */
  private buildTruckModel(group: THREE.Group, variant: number): THREE.Vector3 {
    const size = new THREE.Vector3(2.5, 3.4, 10.0);
    const cabMat = this.truckCabMaterials[variant % this.truckCabMaterials.length];

    // 1. Tractor Sleeper Cab & Sloped Deflector
    const cabGeom = new THREE.BoxGeometry(2.38, 2.0, 2.6);
    const cab = new THREE.Mesh(cabGeom, cabMat);
    cab.position.set(0, 1.6, 3.2);
    group.add(cab);

    const hoodGeom = new THREE.BoxGeometry(2.18, 1.15, 1.3);
    const hood = new THREE.Mesh(hoodGeom, cabMat);
    hood.position.set(0, 1.1, 4.8);
    group.add(hood);

    // Roof Air Fairing Deflector Wedge
    const deflectorGeom = new THREE.BoxGeometry(2.2, 0.6, 1.6);
    const deflector = new THREE.Mesh(deflectorGeom, cabMat);
    deflector.position.set(0, 2.8, 2.8);
    group.add(deflector);

    // Cab Windshield & Glass
    const cabGlassGeom = new THREE.BoxGeometry(2.24, 0.72, 1.1);
    const cabGlass = new THREE.Mesh(cabGlassGeom, this.glassMaterial);
    cabGlass.position.set(0, 1.95, 3.6);
    group.add(cabGlass);

    // Heavy Front Radiator Grille & Steel Bumper
    const grilleGeom = new THREE.BoxGeometry(1.5, 0.9, 0.1);
    const grille = new THREE.Mesh(grilleGeom, this.chromeMaterial);
    grille.position.set(0, 1.05, 5.46);
    group.add(grille);

    const bumperGeom = new THREE.BoxGeometry(2.45, 0.45, 0.25);
    const bumper = new THREE.Mesh(bumperGeom, this.trimMaterial);
    bumper.position.set(0, 0.5, 5.42);
    group.add(bumper);

    // Front Headlights
    const hlGeom = new THREE.BoxGeometry(0.38, 0.18, 0.08);
    const hlLeft = new THREE.Mesh(hlGeom, this.headlightMaterial);
    hlLeft.position.set(-0.95, 0.55, 5.5);
    group.add(hlLeft);

    const hlRight = new THREE.Mesh(hlGeom, this.headlightMaterial);
    hlRight.position.set(0.95, 0.55, 5.5);
    group.add(hlRight);

    // Twin Vertical Chrome Exhaust Stacks
    const stackGeom = new THREE.CylinderGeometry(0.08, 0.08, 2.4, 8);
    const stackLeft = new THREE.Mesh(stackGeom, this.chromeMaterial);
    stackLeft.position.set(-1.18, 2.4, 1.8);
    group.add(stackLeft);

    const stackRight = new THREE.Mesh(stackGeom, this.chromeMaterial);
    stackRight.position.set(1.18, 2.4, 1.8);
    group.add(stackRight);

    // 2. Freight Cargo Container Box
    const boxGeom = new THREE.BoxGeometry(2.48, 2.4, 6.8);
    const box = new THREE.Mesh(boxGeom, this.truckBoxMaterial);
    box.position.set(0, 2.1, -1.6);
    group.add(box);

    // Container Frame & Chassis
    const frameGeom = new THREE.BoxGeometry(2.52, 0.15, 6.84);
    const frame = new THREE.Mesh(frameGeom, this.trimMaterial);
    frame.position.set(0, 3.28, -1.6);
    group.add(frame);

    const chassisGeom = new THREE.BoxGeometry(2.2, 0.4, 7.2);
    const chassis = new THREE.Mesh(chassisGeom, this.trimMaterial);
    chassis.position.set(0, 0.7, -1.6);
    group.add(chassis);

    // 3. Rear Cargo Swing Doors & Steel Underride Crash Bar
    const doorSeamGeom = new THREE.BoxGeometry(0.04, 2.2, 0.04);
    const doorSeam = new THREE.Mesh(doorSeamGeom, this.trimMaterial);
    doorSeam.position.set(0, 2.1, -5.02);
    group.add(doorSeam);

    const crashBarGeom = new THREE.BoxGeometry(2.3, 0.18, 0.15);
    const crashBar = new THREE.Mesh(crashBarGeom, this.trimMaterial);
    crashBar.position.set(0, 0.55, -5.02);
    group.add(crashBar);

    // High-Visibility Rear LED Taillights
    const truckTLGeom = new THREE.BoxGeometry(0.42, 0.22, 0.08);
    const tlLeft = new THREE.Mesh(truckTLGeom, this.taillightMaterial);
    tlLeft.position.set(-0.92, 0.65, -5.04);
    group.add(tlLeft);

    const tlRight = new THREE.Mesh(truckTLGeom, this.taillightMaterial);
    tlRight.position.set(0.92, 0.65, -5.04);
    group.add(tlRight);

    // Top Roof Clearance Markers
    const markerGeom = new THREE.BoxGeometry(0.2, 0.1, 0.06);
    const mLeft = new THREE.Mesh(markerGeom, this.taillightMaterial);
    mLeft.position.set(-1.05, 3.22, -5.02);
    group.add(mLeft);

    const mRight = new THREE.Mesh(markerGeom, this.taillightMaterial);
    mRight.position.set(1.05, 3.22, -5.02);
    group.add(mRight);

    // 4. Heavy Commercial Wheels (10 wheels)
    const truckWheels = [
      [-1.18, 0.48, 4.4],
      [1.18, 0.48, 4.4],
      [-1.18, 0.48, 2.2],
      [1.18, 0.48, 2.2],
      [-1.18, 0.48, 1.0],
      [1.18, 0.48, 1.0],
      [-1.18, 0.48, -3.2],
      [1.18, 0.48, -3.2],
      [-1.18, 0.48, -4.4],
      [1.18, 0.48, -4.4],
    ];
    for (const [wx, wy, wz] of truckWheels) {
      const w = this.createWheelMesh(true);
      w.position.set(wx, wy, wz);
      group.add(w);
    }

    return size;
  }

  private buildSedanModel(group: THREE.Group, variant: number): THREE.Vector3 {
    const bodyMat = this.sharedBodyMaterials[variant % this.sharedBodyMaterials.length];
    this.attachSculptedParts(group, this.coupeParts, bodyMat);
    return new THREE.Vector3(2.05, 1.32, 4.55);
  }

  private buildSUVModel(group: THREE.Group, variant: number): THREE.Vector3 {
    const bodyMat = this.sharedBodyMaterials[(variant + 4) % this.sharedBodyMaterials.length];
    this.attachSculptedParts(group, this.suvParts, bodyMat);
    return new THREE.Vector3(2.1, 1.62, 4.65);
  }

  private buildVanModel(group: THREE.Group, variant: number): THREE.Vector3 {
    const bodyMat = this.sharedBodyMaterials[(variant + 7) % this.sharedBodyMaterials.length];
    this.attachSculptedParts(group, this.vanParts, bodyMat);
    return new THREE.Vector3(2.08, 1.98, 4.85);
  }

  private attachSculptedParts(
    group: THREE.Group,
    parts: SculptedCarParts,
    bodyMat: THREE.Material
  ): void {
    group.add(new THREE.Mesh(parts.bodyGeom, bodyMat));
    group.add(new THREE.Mesh(parts.glassGeom, this.glassMaterial));
    group.add(new THREE.Mesh(parts.darkTrimGeom, this.trimMaterial));
    group.add(new THREE.Mesh(parts.chromeGeom, this.chromeMaterial));
    group.add(new THREE.Mesh(parts.headlightGeom, this.headlightMaterial));
    group.add(new THREE.Mesh(parts.taillightGeom, this.taillightMaterial));
  }

  /**
   * Returns a realistic cruising speed adhering to strict lane hierarchy.
   * Ensures natural speed deltas between lanes so cars never pace side-by-side.
   */
  private calculateLaneSpeed(lane: number, type: TrafficType): number {
    switch (lane) {
      case 0: { // Slowest Freight / Truck Lane (Far Left)
        const base = type === 'truck' ? 74 : 78;
        return base + (Math.random() * 4 - 2);
      }
      case 1: { // Medium Cruising Lane (Middle Left)
        const base = type === 'truck' ? 84 : (type === 'van' ? 88 : 94);
        return base + (Math.random() * 4 - 2);
      }
      case 2: { // Fast Cruising Lane (Middle Right)
        const base = type === 'truck' ? 95 : 108;
        return base + (Math.random() * 5 - 2.5);
      }
      case 3: // Express Passing Lane (Far Right)
      default: {
        const base = 124;
        return base + (Math.random() * 6 - 3);
      }
    }
  }

  /**
   * Initializes highway traffic in staggered, balanced slalom waves across 500m.
   * Guarantees at least 2 open escape corridors at all times for cuts and overtaking.
   */
  public setTwoWayMode(enabled: boolean): void {
    this.isTwoWayMode = enabled;
  }

  public reset(playerZ: number): void {
    // 16 vehicles arranged across staggered slalom waves spread over 520 meters
    // Each wave leaves at least 2 adjacent or diagonal corridors 100% open
    const initialConfig: { lane: number; zOffset: number }[] = this.isTwoWayMode
      ? [
          { lane: 3, zOffset: 85 },
          { lane: 1, zOffset: 145 },
          { lane: 2, zOffset: 175 },
          { lane: 0, zOffset: 225 },
          { lane: 3, zOffset: 260 },
          { lane: 1, zOffset: 310 },
          { lane: 2, zOffset: 345 },
          { lane: 0, zOffset: 390 },
          { lane: 3, zOffset: 425 },
          { lane: 1, zOffset: 465 },
          { lane: 2, zOffset: 500 },
          { lane: 0, zOffset: 545 },
          { lane: 3, zOffset: 580 },
          { lane: 1, zOffset: 620 },
          { lane: 2, zOffset: 655 },
          { lane: 0, zOffset: 695 },
        ]
      : [
          { lane: 0, zOffset: 75 },   // Wave 1: Heavy freight on far-left (Lanes 1,2,3 completely clear)
          { lane: 2, zOffset: 110 },  // Wave 2: Mid-fast cruiser in Lane 2 (Cut through Lane 1 or 3)
          { lane: 1, zOffset: 155 },  // Wave 3: Delivery van in Lane 1 (Lanes 0,2,3 open)
          { lane: 3, zOffset: 195 },  // Wave 4: Express car in Lane 3 (Lanes 0,1,2 open)
          { lane: 0, zOffset: 240 },  // Wave 5: Slow freight
          { lane: 2, zOffset: 265 },  // Wave 5 staggered: Lane 2 (Lanes 1 and 3 open for zigzag weave)
          { lane: 1, zOffset: 310 },  // Wave 6: Lane 1
          { lane: 3, zOffset: 350 },  // Wave 7: Lane 3
          { lane: 0, zOffset: 395 },  // Wave 8: Lane 0
          { lane: 2, zOffset: 420 },  // Wave 8 staggered: Lane 2
          { lane: 1, zOffset: 460 },  // Wave 9: Lane 1
          { lane: 3, zOffset: 500 },  // Wave 10: Lane 3
          { lane: 0, zOffset: 540 },  // Wave 11: Lane 0
          { lane: 2, zOffset: 575 },  // Wave 12: Lane 2
          { lane: 1, zOffset: 615 },  // Wave 13: Lane 1
          { lane: 3, zOffset: 655 },  // Wave 14: Lane 3
        ];

    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      this.tryUpgradeToRealModel(v);
      const cfg = initialConfig[i % initialConfig.length];
      const lane = cfg.lane;
      const laneX = RoadManager.LANES[lane];
      const spawnZ = playerZ + cfg.zOffset;
      const isOncoming = this.isTwoWayMode && lane < 2;

      const cruiseSpeed = this.calculateLaneSpeed(lane, v.type);

      v.active = true;
      v.isOncoming = isOncoming;
      v.hitCooldown = 0;
      v.laneIndex = lane;
      v.targetLaneIndex = lane;
      v.isChangingLane = false;
      v.laneChangeProgress = 0;
      v.laneChangeCooldown = 10 + Math.random() * 10;
      v.nearMissed = false;
      v.speedKmh = cruiseSpeed;
      v.targetSpeedKmh = cruiseSpeed;
      v.mesh.rotation.y = isOncoming ? Math.PI : 0;
      v.mesh.position.set(laneX, 0, spawnZ);
      this.updateVehicleBounds(v);
    }
  }

  public update(
    delta: number,
    playerZ: number,
    playerX: number,
    playerSpeedKmh: number,
    playerBounds: THREE.Box3,
    onNearMiss: (pts: number, clearanceX: number, isOncoming: boolean) => void,
    onCollision: (vehicle: TrafficVehicle, isSideScrape: boolean) => void
  ): void {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v.active) continue;
      if (!v.usingRealModel && v.mesh.position.z > playerZ + 170) {
        this.tryUpgradeToRealModel(v);
      }
      if (v.hitCooldown > 0) v.hitCooldown = Math.max(0, v.hitCooldown - delta);

      // ── 1. ANTI-CLIPPING SAFE DISTANCE PACING ──
      // Find the closest vehicle ahead in the same lane or target lane
      let minLeaderDist = 999;
      let leaderSpeed = v.targetSpeedKmh;

      for (let j = 0; j < this.vehicles.length; j++) {
        if (i === j) continue;
        const other = this.vehicles[j];
        if (!other.active) continue;

        const sameLane = other.laneIndex === v.laneIndex || (v.isChangingLane && other.laneIndex === v.targetLaneIndex);
        if (sameLane) {
          const dz = v.isOncoming
            ? (v.mesh.position.z - other.mesh.position.z)
            : (other.mesh.position.z - v.mesh.position.z);
          if (dz > 0 && dz < minLeaderDist) {
            minLeaderDist = dz;
            leaderSpeed = other.speedKmh;
          }
        }
      }

      // Smoothly pace behind leader without forming an artificial traffic jam
      if (minLeaderDist < 28) {
        if (minLeaderDist < 14) {
          v.speedKmh = THREE.MathUtils.lerp(v.speedKmh, Math.min(v.speedKmh, leaderSpeed - 3), delta * 3.5);
        } else {
          v.speedKmh = THREE.MathUtils.lerp(v.speedKmh, leaderSpeed, delta * 2.0);
        }
      } else {
        v.speedKmh = THREE.MathUtils.lerp(v.speedKmh, v.targetSpeedKmh, delta * 1.2);
      }

      // ── 2. AUTONOMOUS CIVILIAN LANE CHANGING AI (PLAYER-AWARE) ──
      v.laneChangeCooldown -= delta;

      const dzToPlayer = v.mesh.position.z - playerZ;
      const playerApproaching = dzToPlayer > -10 && dzToPlayer < 75 && playerSpeedKmh > 105;

      // Oncoming vehicles hold their lanes cleanly in Two-Way mode
      if (!v.isOncoming && !v.isChangingLane && v.laneChangeCooldown <= 0 && !playerApproaching) {
        const stuckBehindSlower = minLeaderDist < 24 && leaderSpeed < (v.targetSpeedKmh - 5);
        if (stuckBehindSlower) {
          const minAllowedLane = this.isTwoWayMode ? 2 : 0;
          const candidateLanes: number[] = [];
          if (v.laneIndex > minAllowedLane) candidateLanes.push(v.laneIndex - 1);
          if (v.laneIndex < 3 && v.type !== 'truck') candidateLanes.push(v.laneIndex + 1);

          for (const candLane of candidateLanes) {
            const laneBlocked = this.vehicles.some(
              other => other !== v && other.active &&
              (other.laneIndex === candLane || (other.isChangingLane && other.targetLaneIndex === candLane)) &&
              Math.abs(other.mesh.position.z - v.mesh.position.z) < 34
            );

            const playerTooClose = Math.abs(playerZ - v.mesh.position.z) < 55 &&
              Math.abs(playerX - RoadManager.LANES[candLane]) < 2.5;

            if (!laneBlocked && !playerTooClose) {
              v.isChangingLane = true;
              v.laneChangeProgress = 0;
              v.startX = v.mesh.position.x;
              v.targetLaneIndex = candLane;
              v.targetX = RoadManager.LANES[candLane];
              v.targetSpeedKmh = this.calculateLaneSpeed(candLane, v.type);
              v.laneChangeCooldown = 12 + Math.random() * 10;
              break;
            }
          }
        }
      }

      // Smooth Lane Transition Interpolation with Body Steering Yaw
      if (v.isChangingLane) {
        v.laneChangeProgress += delta / 1.6;
        if (v.laneChangeProgress >= 1) {
          v.laneChangeProgress = 1;
          v.isChangingLane = false;
          v.laneIndex = v.targetLaneIndex;
          v.mesh.position.x = v.targetX;
          v.mesh.rotation.y = v.isOncoming ? Math.PI : 0;
        } else {
          const t = v.laneChangeProgress;
          const smoothT = t * t * (3 - 2 * t);
          v.mesh.position.x = THREE.MathUtils.lerp(v.startX, v.targetX, smoothT);
          const steerSign = v.targetX > v.startX ? 1 : -1;
          v.mesh.rotation.y = (v.isOncoming ? Math.PI : 0) + Math.sin(t * Math.PI) * 0.05 * steerSign;
        }
      }

      // Move vehicle along Z axis (+Z for normal traffic, -Z for oncoming in Two-Way mode)
      const metersPerSec = v.speedKmh / 3.6;
      v.mesh.position.z += (v.isOncoming ? -metersPerSec : metersPerSec) * delta;
      this.updateVehicleBounds(v);

      // ── 3. COLLISION CHECK WITH PLAYER (SIDE SCRAPE vs DIRECT IMPACT) ──
      if (v.hitCooldown <= 0 && playerBounds.intersectsBox(v.bounds)) {
        v.hitCooldown = 1.0;
        const dx = Math.abs(playerX - v.mesh.position.x);
        const lateralThreshold = (v.size.x * 0.5 + 1.05) * 0.62;
        // Side scrape only if glancing laterally on same-direction traffic; oncoming head-on is severe
        const isSideScrape = !v.isOncoming && dx > lateralThreshold;
        onCollision(v, isSideScrape);
      }

      // ── 4. HIGH-SPEED NEAR-MISS DETECTION ──
      if (!v.nearMissed && playerSpeedKmh > 115) {
        const dx = Math.abs(playerX - v.mesh.position.x);
        const dz = Math.abs(playerZ - v.mesh.position.z);
        const innerEdge = v.size.x / 2 + 0.95;
        const nearMissDistanceX = (v.size.x / 2 + 1.05) + 0.65;
        const overlapZ = (v.size.z / 2 + 2.3);

        if (dx < nearMissDistanceX && dz < overlapZ && dx > innerEdge) {
          v.nearMissed = true;
          const clearanceX = Math.max(0.05, dx - innerEdge);
          const basePts = v.isOncoming ? 300 : 150;
          onNearMiss(basePts, clearanceX, v.isOncoming);
        }
      }

      // ── 5. BIDIRECTIONAL TRAFFIC RECYCLING ──
      if (v.mesh.position.z < playerZ - 35 || v.mesh.position.z > playerZ + 520) {
        this.recycleVehicle(playerZ, v);
      }
    }
  }

  /**
   * Intelligently respawns vehicles ahead of player with guaranteed escape corridors.
   * Never forms a 3-lane or 4-lane wall across the highway.
   * Distributes traffic smoothly across an extended runway from +85m to +420m.
   */
  private recycleVehicle(playerZ: number, v: TrafficVehicle): void {
    // Target vehicle type to realistic lane categories
    let preferredLanes: number[];
    if (this.isTwoWayMode) {
      // Preserve oncoming vs same-direction balance
      preferredLanes = v.laneIndex < 2 ? [0, 1] : [2, 3];
    } else if (v.type === 'truck') {
      preferredLanes = [0, 1]; // Trucks belong strictly in slow/commercial freight lanes
    } else if (v.type === 'van') {
      preferredLanes = [0, 1, 2];
    } else {
      preferredLanes = [1, 2, 3]; // Sedans and sports SUVs in cruising and passing lanes
    }

    const willBeOncoming = this.isTwoWayMode && preferredLanes[0] < 2;

    // Try candidate distance gates spread across the highway runway
    const candidateDistances = willBeOncoming
      ? [
          240 + Math.random() * 45,
          300 + Math.random() * 45,
          360 + Math.random() * 45,
          420 + Math.random() * 50,
          470 + Math.random() * 40,
        ]
      : [
          85 + Math.random() * 30,
          130 + Math.random() * 35,
          180 + Math.random() * 35,
          230 + Math.random() * 40,
          285 + Math.random() * 40,
          340 + Math.random() * 45,
          395 + Math.random() * 45,
        ];

    let bestLane = preferredLanes[Math.floor(Math.random() * preferredLanes.length)];
    let bestSpawnZ = playerZ + 150 + Math.random() * 200;
    let bestScore = -9999;

    for (const dist of candidateDistances) {
      const testZ = playerZ + dist;

      // Check how many lanes are currently occupied in this 44m Z-window [testZ - 22, testZ + 22]
      const occupiedLanes = new Set<number>();
      for (const other of this.vehicles) {
        if (other === v || !other.active) continue;
        if (Math.abs(other.mesh.position.z - testZ) < 22) {
          occupiedLanes.add(other.laneIndex);
          if (other.isChangingLane) occupiedLanes.add(other.targetLaneIndex);
        }
      }

      // GUARANTEED ESCAPE CORRIDOR RULE:
      // Never spawn in a window where 2 or more lanes are already occupied!
      // This guarantees at least 2 lanes are ALWAYS 100% open for overtaking & cutting.
      if (occupiedLanes.size >= 2) {
        continue;
      }

      // Evaluate candidate lanes for this window
      for (const lane of preferredLanes) {
        if (occupiedLanes.has(lane)) continue;

        // Calculate clearance to nearest vehicle in this specific lane
        let minDzInLane = 999;
        for (const other of this.vehicles) {
          if (other === v || !other.active) continue;
          if (other.laneIndex === lane || (other.isChangingLane && other.targetLaneIndex === lane)) {
            const dz = Math.abs(other.mesh.position.z - testZ);
            if (dz < minDzInLane) minDzInLane = dz;
          }
        }

        // Must have at least 28m longitudinal clearance in this lane
        if (minDzInLane >= 28) {
          const score = minDzInLane + (4 - occupiedLanes.size) * 20;
          if (score > bestScore) {
            bestScore = score;
            bestLane = lane;
            bestSpawnZ = testZ;
          }
        }
      }
    }

    // Fallback if highway is exceptionally dense: pick the lane with the absolute biggest clearance
    if (bestScore === -9999) {
      let maxClearance = -1;
      const fallbackZ = playerZ + 160 + Math.random() * 180;
      for (const lane of preferredLanes) {
        let minDz = 999;
        for (const other of this.vehicles) {
          if (other === v || !other.active) continue;
          if (other.laneIndex === lane) {
            const dz = Math.abs(other.mesh.position.z - fallbackZ);
            if (dz < minDz) minDz = dz;
          }
        }
        if (minDz > maxClearance) {
          maxClearance = minDz;
          bestLane = lane;
          bestSpawnZ = fallbackZ;
        }
      }
    }

    // Upgrade to real GLB model smoothly when vehicle recycles far ahead
    this.tryUpgradeToRealModel(v);

    // Configure the recycled vehicle adhering to strict lane hierarchy
    const speed = this.calculateLaneSpeed(bestLane, v.type);
    const isOncoming = this.isTwoWayMode && bestLane < 2;

    v.active = true;
    v.isOncoming = isOncoming;
    v.hitCooldown = 0;
    v.laneIndex = bestLane;
    v.targetLaneIndex = bestLane;
    v.isChangingLane = false;
    v.laneChangeProgress = 0;
    v.laneChangeCooldown = 10 + Math.random() * 10;
    v.mesh.rotation.y = isOncoming ? Math.PI : 0;
    v.mesh.position.set(RoadManager.LANES[bestLane], 0, bestSpawnZ);
    v.speedKmh = speed;
    v.targetSpeedKmh = speed;
    v.nearMissed = false;
    this.updateVehicleBounds(v);
  }

  public getSlipstreamActive(playerZ: number, playerX: number, playerSpeedKmh: number): boolean {
    if (playerSpeedKmh < 100) return false;
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (!v.active || v.isOncoming) continue;
      const dz = v.mesh.position.z - playerZ;
      if (dz > 6.5 && dz < 26) {
        const dx = Math.abs(v.mesh.position.x - playerX);
        if (dx < 1.35) {
          return true;
        }
      }
    }
    return false;
  }

  private updateVehicleBounds(v: TrafficVehicle): void {
    this.scratchBoundsCenter.set(
      v.mesh.position.x,
      v.mesh.position.y + v.size.y / 2,
      v.mesh.position.z
    );
    v.bounds.setFromCenterAndSize(this.scratchBoundsCenter, v.size);
  }

  /**
   * Real-time Danger Proximity Detection for Early Left/Right Steer Warnings
   */
  public getProximityWarning(playerZ: number, playerX: number): { distance: number; lane: 'SAME' | 'LEFT' | 'RIGHT' } | null {
    let closestDist = 999;
    let closestLane: 'SAME' | 'LEFT' | 'RIGHT' = 'SAME';

    for (const v of this.vehicles) {
      if (!v.active) continue;
      const dz = v.mesh.position.z - playerZ;
      // Danger zone: ahead within 4m to 40m
      if (dz > 3.5 && dz < 40) {
        const dx = v.mesh.position.x - playerX;
        if (Math.abs(dx) < 3.2 && dz < closestDist) {
          closestDist = dz;
          if (Math.abs(dx) < 1.1) {
            closestLane = 'SAME';
          } else if (dx > 0) {
            // In game coordinate frame (+Z forward), +X is Screen Left
            closestLane = 'LEFT';
          } else {
            // -X is Screen Right
            closestLane = 'RIGHT';
          }
        }
      }
    }

    if (closestDist <= 40) {
      return { distance: Math.round(closestDist), lane: closestLane };
    }
    return null;
  }

  public dispose(): void {
    for (const v of this.vehicles) {
      this.scene.remove(v.mesh);
      v.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.sharedTemplateGeom) {
          const g = child.geometry;
          if (
            g &&
            g !== this.sharedTireGeom &&
            g !== this.sharedRimGeom &&
            g !== this.sharedTruckWheelTireGeom &&
            g !== this.sharedTruckWheelRimGeom
          ) {
            g.dispose();
          }
        }
      });
    }

    for (const parts of [this.coupeParts, this.suvParts, this.vanParts]) {
      parts.bodyGeom.dispose();
      parts.glassGeom.dispose();
      parts.darkTrimGeom.dispose();
      parts.chromeGeom.dispose();
      parts.headlightGeom.dispose();
      parts.taillightGeom.dispose();
    }
    this.sharedTireGeom.dispose();
    this.sharedRimGeom.dispose();
    this.sharedTruckWheelTireGeom.dispose();
    this.sharedTruckWheelRimGeom.dispose();
    for (const m of this.sharedBodyMaterials) m.dispose();
    for (const m of this.truckCabMaterials) m.dispose();

    this.truckBoxMaterial.dispose();
    this.trimMaterial.dispose();
    this.chromeMaterial.dispose();
    this.glassMaterial.dispose();
    this.tireMaterial.dispose();
    this.rimMaterial.dispose();
    this.headlightMaterial.dispose();
    this.taillightMaterial.dispose();
  }
}

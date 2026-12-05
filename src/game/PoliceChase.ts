// VELOCITY X - High-Speed Police Chase AI, Real 3D Interceptors & Anti-Merge Tactical Flanking
import * as THREE from 'three';
import { audioManager } from './AudioManager';
import { HapticsManager } from './HapticsManager';
import { buildSculptedCoupe } from './CarGeometryBuilder';
import { TrafficVehicle } from './TrafficManager';
import { RoadManager } from './RoadManager';
import { RealVehicleModelKey, VehicleModelCache } from './VehicleModelCache';

export type ChaseState = 'IDLE' | 'WARNING' | 'PURSUIT' | 'EVADED' | 'BUSTED';
type CruiserTactic = 'ENTRY' | 'FLANK' | 'PIT_WINDUP' | 'PIT_STRIKE' | 'RECOVER';

export interface PoliceCruiser {
  mesh: THREE.Group;
  bodyGroup: THREE.Group;
  strobeGroup: THREE.Group;
  modelKey: RealVehicleModelKey;
  usingRealModel: boolean;
  flankSide: -1 | 1;
  tactic: CruiserTactic;
  tacticTimer: number;
  pitCooldown: number;
  speedKmh: number;
  targetLaneX: number;
  lateralVel: number;
  bounds: THREE.Box3;
  size: THREE.Vector3;
  redGlowPlane: THREE.Mesh;
  blueGlowPlane: THREE.Mesh;
  redMesh: THREE.Mesh;
  blueMesh: THREE.Mesh;
  grilleRedMesh: THREE.Mesh;
  grilleBlueMesh: THREE.Mesh;
  active: boolean;
  hitCooldown: number;
  isDodging: boolean;
}

export class PoliceChase {
  private scene: THREE.Scene;
  public state: ChaseState = 'IDLE';
  public cruisers: PoliceCruiser[] = [];

  // Timers & Triggers
  public pursuitScore = 0;
  public heatLevel = 1; // 1..5 stars
  public empStunTimer = 0;
  private timeInPursuit = 0;
  private entryTimer = 0;
  private evasionTimer = 0;
  private strobeTimer = 0;
  private strobePhase = false;
  private activePitCruiserIdx = -1;
  private globalPitCooldown = 3.5;

  // Heat 3+ Police Roadblock Barricades
  private roadblockGroup: THREE.Group;
  private roadblockActive = false;
  private roadblockBounds: THREE.Box3[] = [];
  private roadblockCooldown = 10;

  // Heat 5 Police Helicopter Searchlight on Asphalt
  private heliSpotMesh: THREE.Mesh;
  private heliSweepPhase = 0;

  // Visual Alert State for HUD/Post-processing
  public redBlueFlashIntensity = 0;
  public distanceToClosest = 999;
  private scratchBoundsCenter = new THREE.Vector3();
  private scratchBlockSize = new THREE.Vector3(3.0, 1.4, 1.2);
  private readonly playerHalfSize = new THREE.Vector3(1.05, 0.6, 2.3);

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.initCruisers();
    this.roadblockGroup = this.buildRoadblockGroup();
    this.roadblockGroup.visible = false;
    this.scene.add(this.roadblockGroup);

    const heliGeom = new THREE.CircleGeometry(4.2, 24);
    heliGeom.rotateX(-Math.PI / 2);
    const heliMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      transparent: true,
      opacity: 0.28,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.heliSpotMesh = new THREE.Mesh(heliGeom, heliMat);
    this.heliSpotMesh.position.y = 0.05;
    this.heliSpotMesh.visible = false;
    this.scene.add(this.heliSpotMesh);

    // Preload real Police Sedan & SUV GLB models in background if not yet cached
    VehicleModelCache.load('police_sedan').catch(() => {});
    VehicleModelCache.load('police_suv').catch(() => {});
  }

  private initCruisers(): void {
    // Cruiser 0 = Left Flank Police Sedan Interceptor; Cruiser 1 = Right Flank Police SUV Enforcer
    const specs: { modelKey: RealVehicleModelKey; flankSide: -1 | 1 }[] = [
      { modelKey: 'police_sedan', flankSide: -1 },
      { modelKey: 'police_suv', flankSide: 1 },
    ];

    for (let i = 0; i < specs.length; i++) {
      const cruiser = this.buildPoliceCruiserModel(specs[i].modelKey, specs[i].flankSide);
      cruiser.mesh.position.set(specs[i].flankSide * 3.6, 0, -999);
      this.scene.add(cruiser.mesh);
      this.cruisers.push(cruiser);
    }
  }

  private buildPoliceCruiserModel(
    modelKey: RealVehicleModelKey,
    flankSide: -1 | 1
  ): PoliceCruiser {
    const group = new THREE.Group();
    const bodyGroup = new THREE.Group();
    const strobeGroup = new THREE.Group();
    group.add(bodyGroup);
    group.add(strobeGroup);

    let size = new THREE.Vector3(2.15, 1.65, 4.9);
    let usingRealModel = false;

    const realInstance = VehicleModelCache.instantiate(modelKey);
    if (realInstance) {
      bodyGroup.add(realInstance.group);
      size.copy(realInstance.size);
      usingRealModel = true;
    } else {
      this.attachProceduralFallback(bodyGroup);
    }

    // Strobe Materials for High-Intensity Bloom
    const redMat = new THREE.MeshStandardMaterial({
      color: 0xff002b,
      emissive: new THREE.Color(0xff002b),
      emissiveIntensity: 5.5,
      roughness: 0.0,
    });
    const blueMat = new THREE.MeshStandardMaterial({
      color: 0x0055ff,
      emissive: new THREE.Color(0x0055ff),
      emissiveIntensity: 5.5,
      roughness: 0.0,
    });

    // Position lightbar height according to Sedan vs SUV roof
    const barY = modelKey === 'police_suv' ? 1.88 : 1.56;
    const barZ = modelKey === 'police_suv' ? -0.15 : -0.18;
    const grilleZ = size.z * 0.5 + 0.02;

    // 1. Rooftop Emergency LED Lightbar Caps
    const barGroup = new THREE.Group();
    barGroup.position.set(0, barY, barZ);

    const strobeGeom = new THREE.BoxGeometry(0.42, 0.09, 0.16);
    const redMesh = new THREE.Mesh(strobeGeom, redMat);
    redMesh.position.set(-0.32, 0, 0);
    barGroup.add(redMesh);

    const blueMesh = new THREE.Mesh(strobeGeom, blueMat);
    blueMesh.position.set(0.32, 0, 0);
    barGroup.add(blueMesh);

    const takedownGeom = new THREE.BoxGeometry(0.14, 0.09, 0.16);
    const takedownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 3.5,
    });
    const takedownMesh = new THREE.Mesh(takedownGeom, takedownMat);
    barGroup.add(takedownMesh);
    strobeGroup.add(barGroup);

    // 2. Front Grille Wig-Wag Strobes
    const wigWagGeom = new THREE.BoxGeometry(0.24, 0.09, 0.06);
    const grilleRedMesh = new THREE.Mesh(wigWagGeom, redMat);
    grilleRedMesh.position.set(-0.55, 0.55, grilleZ);
    strobeGroup.add(grilleRedMesh);

    const grilleBlueMesh = new THREE.Mesh(wigWagGeom, blueMat);
    grilleBlueMesh.position.set(0.55, 0.55, grilleZ);
    strobeGroup.add(grilleBlueMesh);

    // 3. Lightweight Additive Strobe Ground Reflections
    const flashGeom = new THREE.PlaneGeometry(3.6, 5.2);
    flashGeom.rotateX(-Math.PI / 2);
    const redGlowMat = new THREE.MeshBasicMaterial({
      color: 0xff002b,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const blueGlowMat = new THREE.MeshBasicMaterial({
      color: 0x0055ff,
      transparent: true,
      opacity: 0.35,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const redGlowPlane = new THREE.Mesh(flashGeom, redGlowMat);
    redGlowPlane.position.set(-1.3, 0.04, 0);
    strobeGroup.add(redGlowPlane);

    const blueGlowPlane = new THREE.Mesh(flashGeom, blueGlowMat);
    blueGlowPlane.position.set(1.3, 0.04, 0);
    strobeGroup.add(blueGlowPlane);

    return {
      mesh: group,
      bodyGroup,
      strobeGroup,
      modelKey,
      usingRealModel,
      flankSide,
      tactic: 'ENTRY',
      tacticTimer: 0,
      pitCooldown: 4.5,
      speedKmh: 200,
      targetLaneX: flankSide * 3.6,
      lateralVel: 0,
      bounds: new THREE.Box3(),
      size,
      redGlowPlane,
      blueGlowPlane,
      redMesh,
      blueMesh,
      grilleRedMesh,
      grilleBlueMesh,
      active: false,
      hitCooldown: 0,
      isDodging: false,
    };
  }

  private attachProceduralFallback(bodyGroup: THREE.Group): void {
    const parts = buildSculptedCoupe();
    const policeBlackMat = new THREE.MeshPhysicalMaterial({
      color: 0x090b10,
      metalness: 0.88,
      roughness: 0.16,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
    });
    const policeWhiteMat = new THREE.MeshStandardMaterial({
      color: 0xf5f7fb,
      metalness: 0.35,
      roughness: 0.24,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x080e1a,
      metalness: 0.9,
      roughness: 0.08,
      opacity: 0.9,
      transparent: true,
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x15181e, roughness: 0.78, metalness: 0.2 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.96, roughness: 0.14 });
    const hlMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const tlMat = new THREE.MeshBasicMaterial({ color: 0xff002b });

    bodyGroup.add(new THREE.Mesh(parts.bodyGeom, policeBlackMat));
    bodyGroup.add(new THREE.Mesh(parts.glassGeom, glassMat));
    bodyGroup.add(new THREE.Mesh(parts.darkTrimGeom, trimMat));
    bodyGroup.add(new THREE.Mesh(parts.chromeGeom, chromeMat));
    bodyGroup.add(new THREE.Mesh(parts.headlightGeom, hlMat));
    bodyGroup.add(new THREE.Mesh(parts.taillightGeom, tlMat));

    const doorDecal = new THREE.Mesh(new THREE.BoxGeometry(2.06, 0.32, 1.38), policeWhiteMat);
    doorDecal.position.set(0, 0.5, 0.05);
    bodyGroup.add(doorDecal);
  }

  private tryUpgradeCruiserModel(c: PoliceCruiser): void {
    if (c.usingRealModel) return;
    const realInstance = VehicleModelCache.instantiate(c.modelKey);
    if (!realInstance) return;

    while (c.bodyGroup.children.length > 0) {
      const child = c.bodyGroup.children[0];
      c.bodyGroup.remove(child);
      child.traverse?.((obj) => {
        if (obj instanceof THREE.Mesh && !obj.userData.sharedTemplateGeom) {
          obj.geometry?.dispose();
        }
      });
    }
    c.bodyGroup.add(realInstance.group);
    c.size.copy(realInstance.size);
    c.usingRealModel = true;

    // Align strobe bar & grille wig-wags to exact real model roof/nose
    const grilleZ = c.size.z * 0.5 + 0.02;
    c.grilleRedMesh.position.z = grilleZ;
    c.grilleBlueMesh.position.z = grilleZ;
    const barY = c.modelKey === 'police_suv' ? c.size.y * 0.92 : c.size.y * 0.89;
    c.redMesh.parent?.position.set(0, barY, -0.15);
  }

  private buildRoadblockGroup(): THREE.Group {
    const grp = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.7 });
    const amberStripMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xff5500, roughness: 0.45 });
    const coneReflectMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const beaconRed = new THREE.MeshBasicMaterial({ color: 0xff0033 });
    const beaconBlue = new THREE.MeshBasicMaterial({ color: 0x0066ff });

    const barrierShape = new THREE.Shape();
    barrierShape.moveTo(-0.34, 0);
    barrierShape.lineTo(0.34, 0);
    barrierShape.lineTo(0.24, 0.22);
    barrierShape.lineTo(0.11, 0.78);
    barrierShape.lineTo(-0.11, 0.78);
    barrierShape.lineTo(-0.24, 0.22);
    barrierShape.closePath();

    const barrierGeom = new THREE.ExtrudeGeometry(barrierShape, {
      depth: 2.5,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 1,
    });
    barrierGeom.translate(0, 0, -1.25);
    barrierGeom.rotateY(Math.PI / 2);

    const coneGeom = new THREE.ConeGeometry(0.2, 0.62, 10);
    const coneStripeGeom = new THREE.CylinderGeometry(0.11, 0.14, 0.14, 10);

    for (let i = 0; i < 2; i++) {
      const unit = new THREE.Group();
      const body = new THREE.Mesh(barrierGeom, steelMat);
      unit.add(body);

      const strip = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.11, 0.28), amberStripMat);
      strip.position.y = 0.62;
      unit.add(strip);

      for (const cx of [-1.42, 1.42]) {
        const cone = new THREE.Mesh(coneGeom, coneMat);
        cone.position.set(cx, 0.31, 0);
        unit.add(cone);

        const cStripe = new THREE.Mesh(coneStripeGeom, coneReflectMat);
        cStripe.position.set(cx, 0.36, 0);
        unit.add(cStripe);
      }

      const lightL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.16), beaconRed);
      lightL.position.set(-0.85, 0.84, 0);
      unit.add(lightL);

      const lightR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.16), beaconBlue);
      lightR.position.set(0.85, 0.84, 0);
      unit.add(lightR);

      grp.add(unit);
      this.roadblockBounds.push(new THREE.Box3());
    }
    return grp;
  }

  public applyEmpStun(seconds: number): void {
    this.empStunTimer = Math.max(this.empStunTimer, seconds);
    for (const c of this.cruisers) {
      if (c.active) {
        c.speedKmh = Math.max(40, c.speedKmh - 130);
        c.tactic = 'RECOVER';
        c.tacticTimer = 2.5;
      }
    }
    this.activePitCruiserIdx = -1;
  }

  /**
   * Computes a safe flanking lane for a cruiser on its dedicated side (-1 Left, +1 Right).
   * Never flips sides across highway center, and tucks behind player if player hugs that road edge.
   */
  private computeFlankLane(playerX: number, flankSide: -1 | 1): { targetX: number; isRearTuck: boolean } {
    const idealX = playerX + flankSide * 3.35;
    // If player is hugging the edge on this cruiser's side, tuck cleanly behind in adjacent inner lane
    if (idealX < -6.1 || idealX > 6.1) {
      const innerOffset = flankSide === -1 ? 2.4 : -2.4;
      return {
        targetX: THREE.MathUtils.clamp(playerX + innerOffset, -5.8, 5.8),
        isRearTuck: true,
      };
    }
    return { targetX: idealX, isRearTuck: false };
  }

  public triggerPursuit(
    playerZ: number,
    playerLaneX: number,
    heat: number = 1,
    trafficVehicles?: TrafficVehicle[],
    playerSpeedKmh: number = 150
  ): void {
    if (this.state === 'PURSUIT') return;

    this.state = 'PURSUIT';
    this.heatLevel = Math.min(5, Math.max(1, heat));
    this.timeInPursuit = 0;
    this.entryTimer = 2.4; // Smooth non-ramming entry phase
    this.evasionTimer = 0;
    this.globalPitCooldown = 4.0;
    this.activePitCruiserIdx = -1;
    this.roadblockCooldown = 6;
    this.roadblockActive = false;
    this.roadblockGroup.visible = false;

    // Staggered spawn behind player (-26m and -42m) on dedicated Left/Right flanks
    const offsets = [-26, -42];

    this.cruisers.forEach((c, idx) => {
      this.tryUpgradeCruiserModel(c);

      const flank = this.computeFlankLane(playerLaneX, c.flankSide);
      let spawnX = flank.targetX;
      let spawnZ = playerZ + offsets[idx];

      // Pick nearest clear lane behind player if traffic occupies the spawn spot
      if (trafficVehicles && trafficVehicles.length > 0) {
        let bestX = spawnX;
        let bestClear = -1;
        for (const candX of RoadManager.LANES) {
          // Keep Left cruiser on left half preference and Right cruiser on right half preference
          if (idx === 0 && candX > 2.5) continue;
          if (idx === 1 && candX < -2.5) continue;

          let minDz = 999;
          for (const tv of trafficVehicles) {
            if (!tv.active) continue;
            if (Math.abs(tv.mesh.position.x - candX) < tv.size.x * 0.5 + 1.4) {
              minDz = Math.min(minDz, Math.abs(tv.mesh.position.z - spawnZ));
            }
          }
          if (minDz > bestClear) {
            bestClear = minDz;
            bestX = candX;
          }
        }
        if (bestClear >= 12) {
          spawnX = bestX;
        } else {
          // If lane behind is tight, push spawn further back cleanly
          spawnZ -= 12;
        }
      }

      c.active = true;
      c.tactic = 'ENTRY';
      c.tacticTimer = this.entryTimer;
      c.pitCooldown = 4.0 + idx * 2.5;
      c.speedKmh = Math.max(playerSpeedKmh + 34, 175);
      c.hitCooldown = 0.8;
      c.isDodging = false;
      c.targetLaneX = spawnX;
      c.mesh.position.set(spawnX, 0, spawnZ);
      this.updateCruiserBounds(c);
    });

    audioManager.updateSiren(true, 0.4, 0);
  }

  public update(
    delta: number,
    playerZ: number,
    playerX: number,
    playerSpeedKmh: number,
    playerBounds: THREE.Box3,
    trafficVehicles: TrafficVehicle[],
    onBusted: () => void,
    onEvaded: (bonus: number) => void,
    onPoliceRam?: (pushForceX: number) => void,
    onRoadblockHit?: () => void,
    onCruiserImpact?: (impactPos: THREE.Vector3) => void
  ): void {
    if (this.state !== 'PURSUIT') {
      this.redBlueFlashIntensity = 0;
      this.heliSpotMesh.visible = false;
      this.roadblockGroup.visible = false;
      this.roadblockActive = false;
      audioManager.updateSiren(false, 1, 0);
      return;
    }

    this.timeInPursuit += delta;
    if (this.entryTimer > 0) this.entryTimer = Math.max(0, this.entryTimer - delta);
    if (this.globalPitCooldown > 0) this.globalPitCooldown = Math.max(0, this.globalPitCooldown - delta);
    if (this.empStunTimer > 0) this.empStunTimer = Math.max(0, this.empStunTimer - delta);

    // Escalate Heat dynamically inside long pursuits
    if (this.timeInPursuit > 14 && this.heatLevel < 5) {
      const targetHeat = Math.min(5, 1 + Math.floor(this.timeInPursuit / 14));
      if (targetHeat > this.heatLevel) this.heatLevel = targetHeat;
    }

    // Heat 5: Police Helicopter Searchlight sweep on highway
    if (this.heatLevel >= 5 && this.empStunTimer <= 0) {
      this.heliSpotMesh.visible = true;
      this.heliSweepPhase += delta * 2.2;
      this.heliSpotMesh.position.set(
        playerX + Math.sin(this.heliSweepPhase) * 2.8,
        0.05,
        playerZ + 12 + Math.cos(this.heliSweepPhase * 0.7) * 4
      );
    } else {
      this.heliSpotMesh.visible = false;
    }

    // Heat 3+: Tactical roadblock barricades leaving at least 2 lanes clear
    if (this.heatLevel >= 3) {
      if (!this.roadblockActive) {
        this.roadblockCooldown -= delta;
        if (this.roadblockCooldown <= 0) {
          this.roadblockActive = true;
          this.roadblockGroup.visible = true;
          const spawnZ = playerZ + 185;
          const laneChoices = [-5.4, -1.8, 1.8, 5.4];
          const firstIdx = Math.floor(Math.random() * 4);
          const secondIdx = (firstIdx + 2) % 4;
          this.roadblockGroup.position.set(0, 0, spawnZ);
          this.roadblockGroup.children[0].position.set(laneChoices[firstIdx], 0, 0);
          this.roadblockGroup.children[1].position.set(laneChoices[secondIdx], 0, 0);
          this.roadblockCooldown = 14;
        }
      } else {
        const rbZ = this.roadblockGroup.position.z;
        for (let b = 0; b < 2; b++) {
          const child = this.roadblockGroup.children[b];
          this.scratchBoundsCenter.set(child.position.x, 0.7, rbZ);
          this.roadblockBounds[b].setFromCenterAndSize(this.scratchBoundsCenter, this.scratchBlockSize);
          if (playerBounds.intersectsBox(this.roadblockBounds[b])) {
            this.roadblockActive = false;
            this.roadblockGroup.visible = false;
            onRoadblockHit?.();
            break;
          }
        }
        if (rbZ < playerZ - 16) {
          this.roadblockActive = false;
          this.roadblockGroup.visible = false;
        }
      }
    }

    // 1. High-Frequency Strobe Animation (8 Hz alternating flashing)
    this.strobeTimer += delta * 16;
    if (this.strobeTimer > 1) {
      this.strobeTimer = 0;
      this.strobePhase = !this.strobePhase;
    }
    const redOn = this.strobePhase;
    const blueOn = !this.strobePhase;
    this.redBlueFlashIntensity = 0.45 + (this.strobePhase ? 0.35 : -0.2);

    let closestDist = 999;
    let avgPanX = 0;

    // 2. Cruiser AI Behaviors (Dedicated Left/Right Flanks, Yielding, Telegraphed PIT, Zero-Merge)
    for (let i = 0; i < this.cruisers.length; i++) {
      const c = this.cruisers[i];
      if (!c.active) continue;

      if (!c.usingRealModel && VehicleModelCache.has(c.modelKey)) {
        this.tryUpgradeCruiserModel(c);
      }

      if (c.hitCooldown > 0) c.hitCooldown = Math.max(0, c.hitCooldown - delta);
      if (c.pitCooldown > 0) c.pitCooldown = Math.max(0, c.pitCooldown - delta);
      if (c.tacticTimer > 0) c.tacticTimer = Math.max(0, c.tacticTimer - delta);
      c.isDodging = false;

      // Strobe emissive toggle
      const redEmissive = redOn ? 5.5 : 0.05;
      const blueEmissive = blueOn ? 5.5 : 0.05;
      (c.redGlowPlane.material as THREE.MeshBasicMaterial).opacity = redOn ? 0.36 : 0.02;
      (c.blueGlowPlane.material as THREE.MeshBasicMaterial).opacity = blueOn ? 0.36 : 0.02;
      (c.redMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redEmissive;
      (c.blueMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = blueEmissive;
      (c.grilleRedMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = redEmissive;
      (c.grilleBlueMesh.material as THREE.MeshStandardMaterial).emissiveIntensity = blueEmissive;

      const dz = c.mesh.position.z - playerZ;
      const absDz = Math.abs(dz);
      if (absDz < closestDist) {
        closestDist = absDz;
        avgPanX = c.mesh.position.x - playerX;
      }

      const other = this.cruisers[1 - i];
      const lateralDiff = Math.abs(c.mesh.position.x - playerX);
      const flank = this.computeFlankLane(playerX, c.flankSide);

      // Desired Z slot relative to player (keeps Cruiser 0 near rear-quarter, Cruiser 1 staggered slightly behind)
      const baseHoldDz = flank.isRearTuck ? -9.5 : (i === 0 ? -2.2 : -6.0);

      if (this.empStunTimer > 0) {
        c.speedKmh = Math.max(45, c.speedKmh - 130 * delta);
        c.targetLaneX = flank.targetX;
      } else {
        // ── TACTIC STATE TRANSITIONS ─────────────────────────────────────
        if (c.tactic === 'ENTRY' && this.entryTimer <= 0) {
          c.tactic = 'FLANK';
        } else if (c.tactic === 'RECOVER' && c.tacticTimer <= 0) {
          c.tactic = 'FLANK';
        } else if (c.tactic === 'PIT_WINDUP' && c.tacticTimer <= 0) {
          c.tactic = 'PIT_STRIKE';
          c.tacticTimer = 0.85;
        } else if (c.tactic === 'PIT_STRIKE' && c.tacticTimer <= 0) {
          c.tactic = 'RECOVER';
          c.tacticTimer = 2.6;
          c.pitCooldown = Math.max(4.5, 7.5 - this.heatLevel * 0.6);
          this.globalPitCooldown = 3.2;
          if (this.activePitCruiserIdx === i) this.activePitCruiserIdx = -1;
        }

        // Initiate a telegraphed PIT attempt only when cleanly flanked alongside and no other cruiser is PIT-ing
        if (
          c.tactic === 'FLANK' &&
          !flank.isRearTuck &&
          this.entryTimer <= 0 &&
          this.globalPitCooldown <= 0 &&
          c.pitCooldown <= 0 &&
          this.activePitCruiserIdx === -1 &&
          dz > -6.5 &&
          dz < 1.5 &&
          lateralDiff < 4.5
        ) {
          c.tactic = 'PIT_WINDUP';
          c.tacticTimer = 0.9;
          this.activePitCruiserIdx = i;
        }

        // ── TARGET LANE & SPEED PER TACTIC ───────────────────────────────
        let desiredSpeed = playerSpeedKmh;

        if (c.tactic === 'PIT_WINDUP') {
          // Pull cleanly alongside at 2.8m offset so player sees the incoming nudge
          c.targetLaneX = THREE.MathUtils.clamp(playerX + c.flankSide * 2.75, -5.8, 5.8);
          desiredSpeed = dz < -0.6 ? playerSpeedKmh + 16 : (dz > 0.6 ? playerSpeedKmh - 12 : playerSpeedKmh + 1);
        } else if (c.tactic === 'PIT_STRIKE') {
          // Smooth, readable inward nudge toward player's rear quarter
          c.targetLaneX = THREE.MathUtils.clamp(playerX + c.flankSide * 1.45, -5.8, 5.8);
          desiredSpeed = dz < -0.5 ? playerSpeedKmh + 10 : playerSpeedKmh - 2;
        } else if (c.tactic === 'RECOVER') {
          // Pull back out wide to give player breathing room
          c.targetLaneX = THREE.MathUtils.clamp(playerX + c.flankSide * 3.7, -5.8, 5.8);
          desiredSpeed = dz > -5.0 ? Math.max(70, playerSpeedKmh - 14) : playerSpeedKmh + 18;
        } else {
          // ENTRY or FLANK: Hold dedicated side lane and give side cleanly
          c.targetLaneX = flank.targetX;

          // Active "Side Dena" Yield: if inside player's corridor, step aside & avoid rear-ending
          if (dz > -7.0 && dz < 4.5 && lateralDiff < 2.6 && !flank.isRearTuck) {
            c.targetLaneX = THREE.MathUtils.clamp(playerX + c.flankSide * 3.55, -5.8, 5.8);
            if (dz < -1.0) {
              desiredSpeed = Math.min(playerSpeedKmh - 8, c.speedKmh);
            }
          }

          // Smooth speed matching around baseHoldDz
          const catchupGap = baseHoldDz - dz; // >0 means cruiser needs to catch up forward
          if (catchupGap > 6.0) {
            const catchBonus = c.tactic === 'ENTRY' ? 32 : 24 + this.heatLevel * 4;
            desiredSpeed = Math.max(playerSpeedKmh + catchBonus, 175 + this.heatLevel * 10);
          } else if (catchupGap > 1.2) {
            desiredSpeed = playerSpeedKmh + Math.min(18, catchupGap * 3.0);
          } else if (catchupGap < -2.0) {
            desiredSpeed = Math.max(70, playerSpeedKmh - Math.min(20, Math.abs(catchupGap) * 3.5));
          } else {
            desiredSpeed = playerSpeedKmh;
          }
        }

        // Prevent both cruisers from crowding the exact same Z/X pocket
        if (other && other.active) {
          const sameLateralCorridor = Math.abs(other.mesh.position.x - c.targetLaneX) < 2.4;
          const zDiffToOther = c.mesh.position.z - other.mesh.position.z;
          // If this cruiser is behind the other in the same lateral corridor, enforce 9.5m stagger
          if (sameLateralCorridor && zDiffToOther < 0 && zDiffToOther > -9.5) {
            desiredSpeed = Math.min(desiredSpeed, other.speedKmh - 12);
          }
        }

        c.speedKmh = THREE.MathUtils.lerp(c.speedKmh, desiredSpeed, Math.min(1, delta * 4.5));
      }

      // ── 2A. TRAFFIC RADAR & CRUISER-AWARE OBSTACLE DODGE AI ────────────
      let nearestAhead: TrafficVehicle | null = null;
      let nearestAheadDist = 999;
      const cz = c.mesh.position.z;
      const cx = c.mesh.position.x;

      for (let t = 0; t < trafficVehicles.length; t++) {
        const tv = trafficVehicles[t];
        if (!tv.active) continue;
        const tdz = tv.mesh.position.z - cz;
        const lookAhead = tv.isOncoming ? 56 : 36;
        if (tdz > 0 && tdz < lookAhead) {
          const tdx = Math.abs(tv.mesh.position.x - cx);
          if (tdx < tv.size.x * 0.5 + 1.25 && tdz < nearestAheadDist) {
            nearestAheadDist = tdz;
            nearestAhead = tv;
          }
        }
      }

      if (nearestAhead) {
        let bestLaneX = cx;
        let bestScore = -9999;

        for (let l = 0; l < RoadManager.LANES.length; l++) {
          const candX = RoadManager.LANES[l];
          let laneClear = true;

          // Check traffic clearance
          for (let t = 0; t < trafficVehicles.length; t++) {
            const tv = trafficVehicles[t];
            if (!tv.active) continue;
            if (Math.abs(tv.mesh.position.x - candX) < tv.size.x * 0.5 + 1.2) {
              const tdz = tv.mesh.position.z - cz;
              const frontBuffer = tv.isOncoming ? 48 : 28;
              if (tdz > -10 && tdz < frontBuffer) {
                laneClear = false;
                break;
              }
            }
          }

          // Reject lane if the OTHER police cruiser is already there or targeting it (Prevents Merging!)
          if (laneClear && other && other.active) {
            const otherOccupiesLane =
              Math.abs(other.mesh.position.x - candX) < 2.4 &&
              Math.abs(other.mesh.position.z - cz) < 15;
            const otherTargetsLane =
              Math.abs(other.targetLaneX - candX) < 2.2 &&
              Math.abs(other.mesh.position.z - cz) < 16;
            if (otherOccupiesLane || otherTargetsLane) {
              laneClear = false;
            }
          }

          // Prefer not swerving blindly directly into player's immediate Z box
          if (laneClear && Math.abs(candX - playerX) < 2.1 && Math.abs(cz - playerZ) < 7.0) {
            laneClear = false;
          }

          if (laneClear) {
            const distFromCur = Math.abs(candX - cx);
            const distFromTarget = Math.abs(candX - c.targetLaneX);
            const score = -(distFromCur * 1.4 + distFromTarget * 0.8);
            if (score > bestScore) {
              bestScore = score;
              bestLaneX = candX;
            }
          }
        }

        if (bestScore > -9999) {
          c.targetLaneX = bestLaneX;
          c.isDodging = true;
        }

        if (nearestAheadDist < 16 || bestScore === -9999) {
          const safeCap = nearestAhead.isOncoming
            ? Math.max(45, c.speedKmh - 140 * delta)
            : Math.max(45, nearestAhead.speedKmh - 6);
          c.speedKmh = Math.min(c.speedKmh, safeCap);
        }
      }

      // Smooth steering rate (PIT_STRIKE is deliberate and readable, Dodge is snappy)
      let steerRate = 3.8;
      if (c.isDodging) steerRate = 6.8;
      else if (c.tactic === 'PIT_STRIKE') steerRate = 2.6;
      else if (c.tactic === 'RECOVER') steerRate = 4.6;

      c.mesh.position.x = THREE.MathUtils.lerp(
        c.mesh.position.x,
        THREE.MathUtils.clamp(c.targetLaneX, -6.2, 6.2),
        Math.min(1, delta * steerRate)
      );

      // Forward motion
      c.mesh.position.z += (c.speedKmh / 3.6) * delta;
      this.updateCruiserBounds(c);

      // ── 2B. PHYSICAL TRAFFIC COLLISION SEPARATION ────────────────────────
      for (let t = 0; t < trafficVehicles.length; t++) {
        const tv = trafficVehicles[t];
        if (!tv.active) continue;
        if (c.bounds.intersectsBox(tv.bounds)) {
          const dx = c.mesh.position.x - tv.mesh.position.x;
          const dzDiff = c.mesh.position.z - tv.mesh.position.z;
          const minSepX = tv.size.x * 0.5 + c.size.x * 0.5 + 0.14;
          const minSepZ = tv.size.z * 0.5 + c.size.z * 0.5 + 0.16;
          const overlapX = minSepX - Math.abs(dx);
          const overlapZ = minSepZ - Math.abs(dzDiff);

          if (overlapZ < overlapX) {
            if (dzDiff <= 0) {
              c.mesh.position.z = tv.mesh.position.z - minSepZ;
              c.speedKmh = tv.isOncoming
                ? Math.max(40, c.speedKmh * 0.45)
                : Math.min(c.speedKmh, Math.max(40, tv.speedKmh * 0.72));
            } else {
              c.mesh.position.z = tv.mesh.position.z + minSepZ;
            }
          } else {
            const pushSign = dx >= 0 ? 1 : -1;
            c.mesh.position.x = THREE.MathUtils.clamp(
              tv.mesh.position.x + pushSign * minSepX,
              -6.5,
              6.5
            );
            c.speedKmh = Math.max(50, c.speedKmh * 0.85);
          }

          this.updateCruiserBounds(c);
          if (c.hitCooldown <= 0) {
            c.hitCooldown = 0.85;
            onCruiserImpact?.(c.mesh.position);
          }
        }
      }

      // ── 2C. CRUISER-VS-ROADBLOCK PHYSICAL SEPARATION ─────────────────────
      if (this.roadblockActive) {
        for (let b = 0; b < this.roadblockBounds.length; b++) {
          if (c.bounds.intersectsBox(this.roadblockBounds[b])) {
            const rbX = this.roadblockGroup.children[b].position.x;
            const rbZ = this.roadblockGroup.position.z;
            const dx = c.mesh.position.x - rbX;
            const dzDiff = c.mesh.position.z - rbZ;
            const minSepZ = this.scratchBlockSize.z * 0.5 + c.size.z * 0.5 + 0.15;
            const minSepX = this.scratchBlockSize.x * 0.5 + c.size.x * 0.5 + 0.12;
            if (Math.abs(dzDiff) > Math.abs(dx)) {
              c.mesh.position.z = rbZ + (dzDiff <= 0 ? -minSepZ : minSepZ);
            } else {
              c.mesh.position.x = THREE.MathUtils.clamp(rbX + (dx >= 0 ? minSepX : -minSepX), -6.5, 6.5);
            }
            c.speedKmh = Math.max(45, c.speedKmh * 0.6);
            this.updateCruiserBounds(c);
            if (c.hitCooldown <= 0) {
              c.hitCooldown = 0.85;
              onCruiserImpact?.(c.mesh.position);
            }
          }
        }
      }

      // ── 2D. PLAYER-VS-CRUISER PHYSICAL SEPARATION (NO CLIPPING THROUGH PLAYER!) ─
      if (playerBounds.intersectsBox(c.bounds)) {
        const dx = c.mesh.position.x - playerX;
        const dzDiff = c.mesh.position.z - playerZ;
        const minSepX = this.playerHalfSize.x + c.size.x * 0.5 + 0.15;
        const minSepZ = this.playerHalfSize.z + c.size.z * 0.5 + 0.18;
        const overlapX = minSepX - Math.abs(dx);
        const overlapZ = minSepZ - Math.abs(dzDiff);

        if (overlapX < overlapZ) {
          const pushCruiserSign = dx >= 0 ? 1 : -1;
          c.mesh.position.x = THREE.MathUtils.clamp(
            playerX + pushCruiserSign * minSepX,
            -6.5,
            6.5
          );
          if (c.hitCooldown <= 0) {
            c.hitCooldown = 0.9;
            HapticsManager.policeImpact();
            onPoliceRam?.(-pushCruiserSign * 0.42);
            onCruiserImpact?.(c.mesh.position);
          }
        } else {
          if (dzDiff <= 0) {
            c.mesh.position.z = playerZ - minSepZ;
            c.speedKmh = Math.min(c.speedKmh, Math.max(45, playerSpeedKmh - 12));
          } else {
            c.mesh.position.z = playerZ + minSepZ;
          }
          if (c.hitCooldown <= 0) {
            c.hitCooldown = 0.9;
            HapticsManager.policeImpact();
            onCruiserImpact?.(c.mesh.position);
          }
        }

        // Back off into RECOVER after physical contact so cruiser never grinds endlessly on player
        if (c.tactic !== 'ENTRY') {
          c.tactic = 'RECOVER';
          c.tacticTimer = 2.2;
          if (this.activePitCruiserIdx === i) this.activePitCruiserIdx = -1;
        }
        this.updateCruiserBounds(c);
      }
    }

    // ── 2E. CRUISER-VS-CRUISER SYMMETRIC SEPARATION (ZERO MERGING!) ────────
    if (this.cruisers.length >= 2 && this.cruisers[0].active && this.cruisers[1].active) {
      const c0 = this.cruisers[0];
      const c1 = this.cruisers[1];
      if (c0.bounds.intersectsBox(c1.bounds)) {
        const dx = c1.mesh.position.x - c0.mesh.position.x;
        const dzDiff = c1.mesh.position.z - c0.mesh.position.z;
        const minSepX = (c0.size.x + c1.size.x) * 0.5 + 0.35;
        const minSepZ = (c0.size.z + c1.size.z) * 0.5 + 0.45;
        const overlapX = minSepX - Math.abs(dx);
        const overlapZ = minSepZ - Math.abs(dzDiff);

        if (overlapX <= overlapZ) {
          const sign = dx >= 0 ? 1 : -1;
          const halfPush = overlapX * 0.55;
          c0.mesh.position.x = THREE.MathUtils.clamp(c0.mesh.position.x - sign * halfPush, -6.5, 6.5);
          c1.mesh.position.x = THREE.MathUtils.clamp(c1.mesh.position.x + sign * halfPush, -6.5, 6.5);
        } else {
          if (dzDiff >= 0) {
            // c1 is ahead of c0 -> push c0 back and slow c0
            c0.mesh.position.z = c1.mesh.position.z - minSepZ;
            c0.speedKmh = Math.min(c0.speedKmh, Math.max(50, c1.speedKmh - 15));
          } else {
            // c0 is ahead of c1 -> push c1 back and slow c1
            c1.mesh.position.z = c0.mesh.position.z - minSepZ;
            c1.speedKmh = Math.min(c1.speedKmh, Math.max(50, c0.speedKmh - 15));
          }
        }
        this.updateCruiserBounds(c0);
        this.updateCruiserBounds(c1);
      }
    }

    this.distanceToClosest = closestDist;

    // Update Siren Audio Volume & Pan based on closest cruiser
    const distanceFactor = Math.min(1, closestDist / 60);
    audioManager.updateSiren(true, distanceFactor, avgPanX);

    // 3. Evasion Check: If player is > 75 meters ahead of police for > 4.5 seconds
    if (closestDist > 75 && playerSpeedKmh > 180) {
      this.evasionTimer += delta;
      if (this.evasionTimer > 4.5) {
        this.state = 'EVADED';
        this.cruisers.forEach((c) => (c.active = false));
        this.roadblockActive = false;
        this.roadblockGroup.visible = false;
        this.heliSpotMesh.visible = false;
        audioManager.updateSiren(false, 1, 0);
        onEvaded(1000 + (this.heatLevel - 1) * 250);
      }
    } else {
      this.evasionTimer = Math.max(0, this.evasionTimer - delta * 0.8);
    }

    // 4. Busted Check: If player is trapped (speed < 22 km/h while cruisers are close)
    if (closestDist < 5.5 && playerSpeedKmh < 22 && this.timeInPursuit > 2) {
      this.state = 'BUSTED';
      audioManager.updateSiren(false, 1, 0);
      onBusted();
    }
  }

  private updateCruiserBounds(c: PoliceCruiser): void {
    this.scratchBoundsCenter.set(
      c.mesh.position.x,
      c.mesh.position.y + c.size.y / 2,
      c.mesh.position.z
    );
    c.bounds.setFromCenterAndSize(this.scratchBoundsCenter, c.size);
  }

  public reset(): void {
    this.state = 'IDLE';
    this.heatLevel = 1;
    this.empStunTimer = 0;
    this.timeInPursuit = 0;
    this.entryTimer = 0;
    this.evasionTimer = 0;
    this.activePitCruiserIdx = -1;
    this.globalPitCooldown = 3.5;
    this.redBlueFlashIntensity = 0;
    this.roadblockActive = false;
    this.roadblockGroup.visible = false;
    this.heliSpotMesh.visible = false;
    this.cruisers.forEach((c) => {
      c.active = false;
      c.tactic = 'ENTRY';
      c.tacticTimer = 0;
      c.mesh.position.set(c.flankSide * 3.6, -999, 0);
    });
    audioManager.updateSiren(false, 1, 0);
  }

  public dispose(): void {
    this.scene.remove(this.roadblockGroup);
    this.roadblockGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.geometry?.dispose();
        if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
        else if (child.material) child.material.dispose();
      }
    });
    this.scene.remove(this.heliSpotMesh);
    this.heliSpotMesh.geometry.dispose();
    (this.heliSpotMesh.material as THREE.Material).dispose();
    for (const c of this.cruisers) {
      this.scene.remove(c.mesh);
      c.mesh.traverse((child) => {
        if (child instanceof THREE.Mesh && !child.userData.sharedTemplateGeom) {
          child.geometry?.dispose();
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else if (child.material) {
            child.material.dispose();
          }
        }
      });
    }
  }
}

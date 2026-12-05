// VELOCITY X - Zero-GC Object-Pooled Highway Pickups & Power-Ups
import * as THREE from 'three';
import { RoadManager } from './RoadManager';

export type PickupType = 'COIN' | 'NITRO' | 'SHIELD' | 'EMP' | 'MAGNET';

interface PooledPickup {
  mesh: THREE.Group;
  coreMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  type: PickupType;
  active: boolean;
  laneIndex: number;
  bounds: THREE.Box3;
}

export class PickupManager {
  private scene: THREE.Scene;
  private pool: PooledPickup[] = [];
  private poolSize = 12;
  private nextSpawnZ = 140;
  private scratchCenter = new THREE.Vector3();
  private scratchSize = new THREE.Vector3(1.8, 1.8, 1.8);

  // Shared Geometries & Materials (Strict Law 3 Draw-Call Budget)
  private coinGeom: THREE.CylinderGeometry;
  private orbGeom: THREE.OctahedronGeometry;
  private ringGeom: THREE.TorusGeometry;
  private materials: Record<PickupType, THREE.MeshStandardMaterial>;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.coinGeom = new THREE.CylinderGeometry(0.55, 0.55, 0.14, 16);
    this.coinGeom.rotateX(Math.PI / 2);
    this.orbGeom = new THREE.OctahedronGeometry(0.55, 0);
    this.ringGeom = new THREE.TorusGeometry(0.82, 0.06, 8, 24);
    this.ringGeom.rotateX(Math.PI / 2);

    this.materials = {
      COIN: new THREE.MeshStandardMaterial({
        color: 0xffd700,
        emissive: 0xffaa00,
        emissiveIntensity: 1.4,
        metalness: 0.9,
        roughness: 0.15,
      }),
      NITRO: new THREE.MeshStandardMaterial({
        color: 0x00f3ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 1.8,
        metalness: 0.6,
        roughness: 0.2,
      }),
      SHIELD: new THREE.MeshStandardMaterial({
        color: 0x00ff88,
        emissive: 0x00ff66,
        emissiveIntensity: 1.6,
        metalness: 0.6,
        roughness: 0.2,
      }),
      EMP: new THREE.MeshStandardMaterial({
        color: 0xb84dff,
        emissive: 0x9933ff,
        emissiveIntensity: 1.8,
        metalness: 0.7,
        roughness: 0.2,
      }),
      MAGNET: new THREE.MeshStandardMaterial({
        color: 0xff5500,
        emissive: 0xff7700,
        emissiveIntensity: 1.6,
        metalness: 0.7,
        roughness: 0.2,
      }),
    };

    for (let i = 0; i < this.poolSize; i++) {
      const group = new THREE.Group();
      const coreMesh = new THREE.Mesh(this.coinGeom, this.materials.COIN);
      coreMesh.position.y = 0.85;
      group.add(coreMesh);

      const ringMesh = new THREE.Mesh(this.ringGeom, this.materials.COIN);
      ringMesh.position.y = 0.2;
      group.add(ringMesh);

      group.visible = false;
      this.scene.add(group);
      this.pool.push({
        mesh: group,
        coreMesh,
        ringMesh,
        type: 'COIN',
        active: false,
        laneIndex: 2,
        bounds: new THREE.Box3(),
      });
    }
  }

  public reset(startZ: number = 0): void {
    this.nextSpawnZ = startZ + 120;
    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      p.active = false;
      p.mesh.visible = false;
    }
    // Pre-populate first few pickups
    for (let i = 0; i < 6; i++) {
      this.spawnNext();
    }
  }

  private choosePickupType(indexSeed: number): PickupType {
    const r = (Math.random() + (indexSeed % 3) * 0.05) % 1;
    if (r < 0.50) return 'COIN';
    if (r < 0.68) return 'NITRO';
    if (r < 0.82) return 'SHIELD';
    if (r < 0.92) return 'EMP';
    return 'MAGNET';
  }

  private configurePickupVisual(p: PooledPickup, type: PickupType): void {
    p.type = type;
    const mat = this.materials[type];
    p.coreMesh.geometry = type === 'COIN' ? this.coinGeom : this.orbGeom;
    p.coreMesh.material = mat;
    p.ringMesh.material = mat;
  }

  private spawnNext(): void {
    let slot: PooledPickup | null = null;
    for (let i = 0; i < this.pool.length; i++) {
      if (!this.pool[i].active) {
        slot = this.pool[i];
        break;
      }
    }
    if (!slot) return;

    const lane = Math.floor(Math.random() * 4);
    const type = this.choosePickupType(lane);
    this.configurePickupVisual(slot, type);

    slot.active = true;
    slot.laneIndex = lane;
    slot.mesh.position.set(RoadManager.LANES[lane], 0, this.nextSpawnZ);
    slot.mesh.visible = true;
    this.scratchCenter.set(slot.mesh.position.x, 0.85, slot.mesh.position.z);
    slot.bounds.setFromCenterAndSize(this.scratchCenter, this.scratchSize);

    // Space coins closer together, power-ups further apart
    this.nextSpawnZ += type === 'COIN' ? 55 + Math.random() * 40 : 85 + Math.random() * 55;
  }

  public update(
    delta: number,
    playerZ: number,
    playerX: number,
    playerBounds: THREE.Box3,
    magnetActive: boolean,
    onCollect: (type: PickupType) => void
  ): void {
    // Ensure upcoming runway has pickups spawned
    while (this.nextSpawnZ < playerZ + 420) {
      let hasFree = false;
      for (let i = 0; i < this.pool.length; i++) {
        if (!this.pool[i].active) {
          hasFree = true;
          break;
        }
      }
      if (!hasFree) break;
      this.spawnNext();
    }

    for (let i = 0; i < this.pool.length; i++) {
      const p = this.pool[i];
      if (!p.active) continue;

      // Spin core & pulse ring
      p.coreMesh.rotation.y += delta * 2.8;
      p.ringMesh.rotation.z += delta * 1.8;

      // Magnet pulls coins toward player car when within 28m
      if (magnetActive && p.type === 'COIN') {
        const dz = p.mesh.position.z - playerZ;
        if (dz > -2 && dz < 30) {
          p.mesh.position.x = THREE.MathUtils.lerp(p.mesh.position.x, playerX, delta * 9);
          p.mesh.position.z = THREE.MathUtils.lerp(p.mesh.position.z, playerZ + 0.5, delta * 6);
        }
      }

      this.scratchCenter.set(p.mesh.position.x, 0.85, p.mesh.position.z);
      p.bounds.setFromCenterAndSize(this.scratchCenter, this.scratchSize);

      if (playerBounds.intersectsBox(p.bounds)) {
        p.active = false;
        p.mesh.visible = false;
        onCollect(p.type);
        continue;
      }

      // Recycle behind player
      if (p.mesh.position.z < playerZ - 18) {
        p.active = false;
        p.mesh.visible = false;
      }
    }
  }

  public dispose(): void {
    for (const p of this.pool) {
      this.scene.remove(p.mesh);
    }
    this.coinGeom.dispose();
    this.orbGeom.dispose();
    this.ringGeom.dispose();
    (Object.keys(this.materials) as PickupType[]).forEach((k) => {
      this.materials[k].dispose();
    });
  }
}

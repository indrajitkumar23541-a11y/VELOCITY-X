// VELOCITY X - Shared Real-3D GLB Vehicle Cache, Material Enhancer & Draw-Call Batcher
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type RealVehicleModelKey =
  | 'sedan'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'cargo_van'
  | 'box_truck'
  | 'semi_truck'
  | 'police_sedan'
  | 'police_suv';

interface ModelSpec {
  path: string;
  rotY: number;
  targetLength: number;
  allowPaintOverride: boolean;
  paintMatPattern?: RegExp;
}

const MODEL_SPECS: Record<RealVehicleModelKey, ModelSpec> = {
  sedan: {
    path: './models/traffic-sedan.glb',
    rotY: -Math.PI / 2,
    targetLength: 4.75,
    allowPaintOverride: true,
    paintMatPattern: /body\s*paint/i,
  },
  suv: {
    path: './models/traffic-suv.glb',
    rotY: Math.PI / 2,
    targetLength: 4.8,
    allowPaintOverride: true,
    paintMatPattern: /^paint$/i,
  },
  pickup: {
    path: './models/traffic-pickup.glb',
    rotY: -Math.PI / 2,
    targetLength: 5.25,
    allowPaintOverride: true,
    paintMatPattern: /body\s*paint/i,
  },
  van: {
    path: './models/traffic-van.glb',
    rotY: -Math.PI / 2,
    targetLength: 5.05,
    allowPaintOverride: true,
    paintMatPattern: /body\s*paint/i,
  },
  cargo_van: {
    path: './models/traffic-cargo-van.glb',
    rotY: -Math.PI / 2,
    targetLength: 5.85,
    allowPaintOverride: true,
    paintMatPattern: /body\s*paint/i,
  },
  box_truck: {
    path: './models/traffic-box-truck.glb',
    rotY: -Math.PI / 2,
    targetLength: 7.4,
    allowPaintOverride: true,
    paintMatPattern: /body\s*paint/i,
  },
  semi_truck: {
    path: './models/traffic-semi-truck.glb',
    rotY: -Math.PI / 2,
    targetLength: 11.4,
    allowPaintOverride: true,
    paintMatPattern: /tractor\s*paint/i,
  },
  police_sedan: {
    path: './models/police-sedan.glb',
    rotY: -Math.PI / 2,
    targetLength: 4.9,
    allowPaintOverride: false,
  },
  police_suv: {
    path: './models/police-suv.glb',
    rotY: -Math.PI / 2,
    targetLength: 5.05,
    allowPaintOverride: false,
  },
};

export interface CachedVehicleTemplate {
  group: THREE.Group;
  size: THREE.Vector3;
  paintMeshes: THREE.Mesh[];
}

// Shared Loader Instances (Reuses Draco WASM decoder)
const sharedDraco = new DRACOLoader();
sharedDraco.setDecoderPath('./draco/');

const sharedGltf = new GLTFLoader();
sharedGltf.setDRACOLoader(sharedDraco);

// Shared Highway Lighting Materials (Zero extra GPU shaders)
const sharedHeadlightMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
const sharedTaillightMat = new THREE.MeshBasicMaterial({ color: 0xff002b });
const sharedAmberMat = new THREE.MeshBasicMaterial({ color: 0xffaa00 });

function normalizeGeomForMerge(srcGeom: THREE.BufferGeometry, worldMatrix: THREE.Matrix4): THREE.BufferGeometry {
  const g = srcGeom.index ? srcGeom.toNonIndexed() : srcGeom.clone();
  g.applyMatrix4(worldMatrix);

  // Strip mismatched optional attributes (tangent, color, uv1, etc.) so mergeGeometries never fails
  for (const attrName of Object.keys(g.attributes)) {
    if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
      g.deleteAttribute(attrName);
    }
  }

  if (!g.attributes.normal) {
    g.computeVertexNormals();
  }
  if (!g.attributes.uv) {
    const count = g.attributes.position.count;
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return g;
}

function classifyMaterial(
  mat: THREE.Material,
  spec: ModelSpec
): { bucketKey: string; resolvedMat: THREE.Material; isPaint: boolean } {
  const name = (mat.name || '').trim();

  // Bright LED Headlights
  if (/head\s*lamp|headlight|clear\s*lens|clear\s*optical\s*lens|projector/i.test(name)) {
    return { bucketKey: '__headlight__', resolvedMat: sharedHeadlightMat, isPaint: false };
  }

  // High-Visibility Red Taillights (keep police red optical lens separate or bright)
  if (/tail\s*lamp|tail\s*and\s*marker|red\s*lens|red\s*optical\s*lens/i.test(name)) {
    return { bucketKey: '__taillight__', resolvedMat: sharedTaillightMat, isPaint: false };
  }

  // Amber Turn & Clearance Markers
  if (/marker\s*lights,\s*amber|turn\s*and\s*marker/i.test(name)) {
    return { bucketKey: '__amber__', resolvedMat: sharedAmberMat, isPaint: false };
  }

  // Exterior Paint (swappable per traffic car instance for colorful highway variety)
  if (spec.allowPaintOverride && spec.paintMatPattern && spec.paintMatPattern.test(name)) {
    return { bucketKey: '__paint__', resolvedMat: mat, isPaint: true };
  }

  // Keep original PBR material (tuning roughness/metalness gently for night visibility)
  if (mat instanceof THREE.MeshStandardMaterial) {
    mat.envMapIntensity = Math.min(mat.envMapIntensity ?? 0.85, 0.85);
  }
  return { bucketKey: `mat_${mat.uuid}`, resolvedMat: mat, isPaint: false };
}

function buildOptimizedTemplate(rawScene: THREE.Group, spec: ModelSpec): CachedVehicleTemplate {
  // 1. Align forward (+Z), normalize scale to real highway meters, ground tires at y=0
  rawScene.rotation.set(0, spec.rotY, 0);
  rawScene.position.set(0, 0, 0);
  rawScene.scale.set(1, 1, 1);
  rawScene.updateMatrixWorld(true);

  const initialBox = new THREE.Box3().setFromObject(rawScene);
  const initialSize = new THREE.Vector3();
  initialBox.getSize(initialSize);

  const rawLen = initialSize.z > 0.1 ? initialSize.z : Math.max(initialSize.x, initialSize.z);
  const scaleFactor = spec.targetLength / rawLen;
  rawScene.scale.setScalar(scaleFactor);
  rawScene.updateMatrixWorld(true);

  const finalBox = new THREE.Box3().setFromObject(rawScene);
  const center = new THREE.Vector3();
  finalBox.getCenter(center);

  rawScene.position.x = -center.x;
  rawScene.position.z = -center.z;
  rawScene.position.y = -finalBox.min.y;
  rawScene.updateMatrixWorld(true);

  // Compute normalized highway bounding size
  const alignedBox = new THREE.Box3().setFromObject(rawScene);
  const size = new THREE.Vector3();
  alignedBox.getSize(size);

  // 2. Group & merge sub-meshes by material bucket (collapses 300+ draw calls -> ~8 draw calls)
  const buckets = new Map<
    string,
    { mat: THREE.Material; isPaint: boolean; geoms: THREE.BufferGeometry[] }
  >();

  const optimizedGroup = new THREE.Group();
  const paintMeshes: THREE.Mesh[] = [];
  const multiMatMeshes: THREE.Mesh[] = [];

  rawScene.traverse((child) => {
    if (!(child instanceof THREE.Mesh) || !child.geometry) return;
    const geom = child.geometry as THREE.BufferGeometry;
    const matList = Array.isArray(child.material) ? child.material : [child.material];

    // If a mesh has multiple material slots, preserve it as-is with world transform baked
    if (Array.isArray(child.material) && matList.length > 1) {
      const clonedGeom = geom.clone();
      clonedGeom.applyMatrix4(child.matrixWorld);
      const mappedMats = matList.map((m) => classifyMaterial(m, spec).resolvedMat);
      const mm = new THREE.Mesh(clonedGeom, mappedMats);
      mm.userData.sharedTemplateGeom = true;
      multiMatMeshes.push(mm);
      return;
    }

    const mat = matList[0];
    if (!mat) return;
    const cls = classifyMaterial(mat, spec);
    let b = buckets.get(cls.bucketKey);
    if (!b) {
      b = { mat: cls.resolvedMat, isPaint: cls.isPaint, geoms: [] };
      buckets.set(cls.bucketKey, b);
    }
    b.geoms.push(normalizeGeomForMerge(geom, child.matrixWorld));
  });

  for (const mm of multiMatMeshes) {
    optimizedGroup.add(mm);
  }

  for (const bucket of buckets.values()) {
    if (bucket.geoms.length === 0) continue;
    const merged =
      bucket.geoms.length === 1 ? bucket.geoms[0] : mergeGeometries(bucket.geoms, false);
    if (merged) {
      if (bucket.geoms.length > 1) {
        for (const g of bucket.geoms) g.dispose();
      }
      const mesh = new THREE.Mesh(merged, bucket.mat);
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.userData.sharedTemplateGeom = true;
      if (bucket.isPaint) {
        mesh.userData.isPaint = true;
        paintMeshes.push(mesh);
      }
      optimizedGroup.add(mesh);
    } else {
      // Fallback: keep individual meshes if attributes were incompatible for merging
      for (const g of bucket.geoms) {
        const mesh = new THREE.Mesh(g, bucket.mat);
        mesh.castShadow = false;
        mesh.receiveShadow = false;
        mesh.userData.sharedTemplateGeom = true;
        if (bucket.isPaint) {
          mesh.userData.isPaint = true;
          paintMeshes.push(mesh);
        }
        optimizedGroup.add(mesh);
      }
    }
  }

  // Dispose original unmerged geometries to free RAM
  rawScene.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      child.geometry.dispose();
    }
  });

  return { group: optimizedGroup, size, paintMeshes };
}

export class VehicleModelCache {
  private static templates = new Map<RealVehicleModelKey, CachedVehicleTemplate>();
  private static loading = new Map<RealVehicleModelKey, Promise<CachedVehicleTemplate>>();
  private static preloadQueueStarted = false;

  public static has(key: RealVehicleModelKey): boolean {
    return this.templates.has(key);
  }

  public static getTemplate(key: RealVehicleModelKey): CachedVehicleTemplate | undefined {
    return this.templates.get(key);
  }

  /**
   * Instantiates a lightweight clone sharing geometries with the cached template.
   * Allows per-instance body paint override without duplicating BufferGeometries.
   */
  public static instantiate(
    key: RealVehicleModelKey,
    paintOverride?: THREE.Material
  ): { group: THREE.Group; size: THREE.Vector3 } | null {
    const tpl = this.templates.get(key);
    if (!tpl) return null;

    const clone = new THREE.Group();
    for (const child of tpl.group.children) {
      if (child instanceof THREE.Mesh) {
        const mat = child.userData.isPaint && paintOverride ? paintOverride : child.material;
        const m = new THREE.Mesh(child.geometry, mat);
        m.userData.isPaint = child.userData.isPaint;
        m.userData.sharedTemplateGeom = true;
        clone.add(m);
      }
    }
    return { group: clone, size: tpl.size.clone() };
  }

  public static load(key: RealVehicleModelKey): Promise<CachedVehicleTemplate> {
    const cached = this.templates.get(key);
    if (cached) return Promise.resolve(cached);

    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const spec = MODEL_SPECS[key];
    const promise = new Promise<CachedVehicleTemplate>((resolve, reject) => {
      sharedGltf.load(
        spec.path,
        (gltf) => {
          try {
            const template = buildOptimizedTemplate(gltf.scene, spec);
            this.templates.set(key, template);
            resolve(template);
          } catch (err) {
            reject(err);
          }
        },
        undefined,
        (err) => {
          this.loading.delete(key);
          reject(err);
        }
      );
    });

    this.loading.set(key, promise);
    return promise;
  }

  /**
   * Preloads the essential highway traffic models (Sedan, Van, Box Truck, SUV)
   * without stalling the main thread.
   */
  public static async preloadCoreTraffic(): Promise<void> {
    const coreKeys: RealVehicleModelKey[] = ['sedan', 'van', 'box_truck', 'suv'];
    await Promise.all(coreKeys.map((k) => this.load(k).catch(() => null)));
  }

  /**
   * Staggered background preload for extended highway variety + Police interceptors.
   * Yields a frame between loads so gameplay never micro-stutters.
   */
  public static preloadExtendedInBackground(): void {
    if (this.preloadQueueStarted) return;
    this.preloadQueueStarted = true;

    const orderedKeys: RealVehicleModelKey[] = [
      'sedan',
      'van',
      'box_truck',
      'suv',
      'pickup',
      'cargo_van',
      'semi_truck',
      'police_sedan',
      'police_suv',
    ];

    const step = async () => {
      for (const key of orderedKeys) {
        if (!this.templates.has(key)) {
          try {
            await this.load(key);
          } catch {
            // Keep procedural fallback if offline asset missing
          }
          // Yield a frame after heavy parse/merge so 60-120 FPS stays locked
          await new Promise<void>((r) => requestAnimationFrame(() => r()));
        }
      }
    };

    step();
  }
}

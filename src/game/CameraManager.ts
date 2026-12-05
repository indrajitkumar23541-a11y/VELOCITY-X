// VELOCITY X - Rock-Solid Cinematic Camera Manager (Chase, Hood/Bumper & Far Angles)
import * as THREE from 'three';
import { CameraMode } from './Storage';

export class CameraManager {
  public camera: THREE.PerspectiveCamera;
  public mode: CameraMode = 'CHASE';
  private currentPos = new THREE.Vector3();
  private lookTarget = new THREE.Vector3();

  // Dynamic FOV range — Realistic high-speed peripheral perception
  private baseFOV = 64;
  private maxFOV = 76;

  // Impact & Near-Miss Camera Shake (Only on events, never continuous jitter)
  private shakeIntensity = 0;
  private shakeDecay = 5.0;

  // Dynamic Police Pursuit Camera Elevation (Prevents cruisers from occluding player)
  private pursuitBlend = 0;

  constructor() {
    this.camera = new THREE.PerspectiveCamera(
      this.baseFOV,
      window.innerWidth / window.innerHeight,
      0.1,
      1000
    );
    this.currentPos.set(0, 3.8, -8);
    this.camera.position.copy(this.currentPos);
  }

  public setMode(mode: CameraMode): void {
    this.mode = mode;
  }

  public cycleMode(): CameraMode {
    const order: CameraMode[] = ['CHASE', 'HOOD', 'FAR'];
    const idx = order.indexOf(this.mode);
    this.mode = order[(idx + 1) % order.length];
    return this.mode;
  }

  public triggerShake(intensity: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  public resize(width: number, height: number): void {
    this.camera.aspect = width / height;
    const isPortrait = width < height;
    this.baseFOV = isPortrait ? 76 : 64;
    this.maxFOV = isPortrait ? 88 : 76;
    this.camera.fov = this.baseFOV;
    this.camera.updateProjectionMatrix();
  }

  public reset(carPos: THREE.Vector3): void {
    this.shakeIntensity = 0;
    this.pursuitBlend = 0;
    const isPortrait = this.camera.aspect < 1.0;
    this.baseFOV = isPortrait ? 76 : 64;
    this.maxFOV = isPortrait ? 88 : 76;
    this.camera.fov = this.baseFOV;
    this.camera.updateProjectionMatrix();
    const back = isPortrait ? 5.4 : 4.4;
    const height = isPortrait ? 1.8 : 1.45;
    this.currentPos.set(carPos.x * 0.72, carPos.y + height, carPos.z - back);
    this.camera.position.copy(this.currentPos);
    this.lookTarget.set(carPos.x * 0.85, carPos.y + 0.85, carPos.z + 10);
    this.camera.lookAt(this.lookTarget);
  }

  public update(
    delta: number,
    carPos: THREE.Vector3,
    speedKmh: number,
    isNitro: boolean,
    isPursuit: boolean = false,
    isSlipstream: boolean = false
  ): void {
    const speedRatio = Math.min(1, speedKmh / 280);
    const isPortrait = this.camera.aspect < 1.0;

    // Impact & Collision Shake
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.01) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - this.shakeDecay * delta);
    }

    if (this.mode === 'HOOD') {
      const targetFOV = Math.min(96, this.baseFOV + 10 + speedRatio * 14 + (isNitro ? 8 : 0) + (isSlipstream ? 3 : 0));
      this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFOV, delta * 5);
      this.camera.updateProjectionMatrix();

      this.currentPos.set(carPos.x, carPos.y + 1.08, carPos.z + 0.55);
      this.camera.position.set(
        this.currentPos.x + shakeX * 0.5,
        this.currentPos.y + shakeY * 0.5,
        this.currentPos.z
      );
      this.lookTarget.set(carPos.x, carPos.y + 0.92, carPos.z + 24);
      this.camera.lookAt(this.lookTarget);
      return;
    }

    // 1. Dynamic Pursuit Camera Blend
    const targetPursuitBlend = isPursuit ? 1.0 : 0.0;
    this.pursuitBlend = THREE.MathUtils.lerp(this.pursuitBlend, targetPursuitBlend, delta * 3.5);

    const farExtraBack = this.mode === 'FAR' ? 2.1 : 0.0;
    const farExtraHeight = this.mode === 'FAR' ? 0.75 : 0.0;

    // 2. Dynamic FOV based on speed, nitro, slipstream & pursuit intensity
    const targetFOV = Math.min(
      this.maxFOV + 6,
      this.baseFOV + speedRatio * 12 + (isNitro ? 6 : 0) + (isSlipstream ? 3 : 0) + this.pursuitBlend * 4
    );
    this.camera.fov = THREE.MathUtils.lerp(this.camera.fov, targetFOV, delta * 4);
    this.camera.updateProjectionMatrix();

    // 3. Camera Chase Distance & Height
    const portraitExtraBack = isPortrait ? 1.0 : 0.0;
    const portraitExtraHeight = isPortrait ? 0.35 : 0.0;

    const normalBackDistance = 4.4 + speedRatio * 0.7 + portraitExtraBack + farExtraBack;
    const pursuitBackDistance = 5.8 + speedRatio * 0.8 + portraitExtraBack + farExtraBack;
    const backDistance = THREE.MathUtils.lerp(normalBackDistance, pursuitBackDistance, this.pursuitBlend);

    const normalHeight = 1.45 + speedRatio * 0.2 + portraitExtraHeight + farExtraHeight;
    const pursuitHeight = 2.35 + speedRatio * 0.25 + portraitExtraHeight + farExtraHeight;
    const height = THREE.MathUtils.lerp(normalHeight, pursuitHeight, this.pursuitBlend);

    this.currentPos.z = carPos.z - backDistance;
    this.currentPos.x = THREE.MathUtils.lerp(this.currentPos.x, carPos.x * 0.72, delta * 10);
    this.currentPos.y = THREE.MathUtils.lerp(this.currentPos.y, carPos.y + height, delta * 8);

    this.camera.position.set(
      this.currentPos.x + shakeX,
      this.currentPos.y + shakeY,
      this.currentPos.z
    );

    // 5. Stable look-ahead target
    this.lookTarget.x = THREE.MathUtils.lerp(this.lookTarget.x, carPos.x * 0.85, delta * 12);
    this.lookTarget.y = THREE.MathUtils.lerp(carPos.y + 0.85, carPos.y + 0.65, this.pursuitBlend);
    this.lookTarget.z = THREE.MathUtils.lerp(carPos.z + 10, carPos.z + 13, this.pursuitBlend);
    this.camera.lookAt(this.lookTarget);
  }
}

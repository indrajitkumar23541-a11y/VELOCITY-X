// VELOCITY X - Core WebGL 2.0 Engine & Game Orchestrator
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { GammaCorrectionShader } from 'three/examples/jsm/shaders/GammaCorrectionShader.js';
import { CameraManager } from './CameraManager';
import { PlayerCar, PlayerControls } from './PlayerCar';
import { RoadManager } from './RoadManager';
import { TrafficManager, TrafficVehicle } from './TrafficManager';
import { PoliceChase } from './PoliceChase';
import { ParticleSystem } from './ParticleSystem';
import { PickupManager, PickupType } from './PickupManager';
import { audioManager } from './AudioManager';
import { HapticsManager } from './HapticsManager';
import { CameraMode, CarConfig, GameMode, GraphicsQuality, StorageManager } from './Storage';
import { tiltManager } from './TiltManager';
import { WeatherManager, WeatherType } from './WeatherManager';

export interface HUDData {
  speedKmh: number;
  gear: number;
  rpm: number;
  nitroPercent: number;
  hp: number;
  maxHp: number;
  shieldActive: boolean;
  magnetActive: boolean;
  empStunActive: boolean;
  heatLevel: number;
  mode: GameMode;
  timeRemaining: number;
  isWrongWay: boolean;
  isSlipstreaming: boolean;
  inTunnel: boolean;
  cameraMode: CameraMode;
  isPaused: boolean;
  bonusCoinsThisRun: number;
  score: number;
  distanceMeters: number;
  combo: number;
  comboTimerProgress: number;
  pursuitActive: boolean;
  pursuitAlertIntensity: number;
  policeDistance: number;
  steerAxis: number;
  tiltAngle: number;
  tiltActive: boolean;
  weather: WeatherType;
  isLightningFlashing: boolean;
  proximityWarning?: { distance: number; lane: 'SAME' | 'LEFT' | 'RIGHT' } | null;
}

export interface GameSummary {
  score: number;
  distanceMeters: number;
  nearMisses: number;
  policeEvaded: number;
  coinsEarned: number;
  topSpeedKmh: number;
  maxHeatLevel: number;
  mode: GameMode;
  carName: string;
  reason: 'CRASHED' | 'BUSTED' | 'TIME_UP';
  completedMissionsCount: number;
  isBusted: boolean;
  isHighScore: boolean;
}

// Mobile performance detection — low-end pe bloom disable
function detectLowEndDevice(): boolean {
  // Agar <= 4 cores ho ya mobile GPU ho toh low-end maano
  const cores = navigator.hardwareConcurrency ?? 4;
  const isMobileUA = /Android|iPhone|iPad/i.test(navigator.userAgent);
  // Rough heuristic: 4 cores ya kam wala mobile = low-end
  return isMobileUA && cores <= 4;
}

export class Engine {
  public renderer: THREE.WebGLRenderer;
  public scene: THREE.Scene;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  public readonly bloomEnabled: boolean;
  public graphicsQuality: GraphicsQuality = 'HIGH';
  public cameraManager: CameraManager;
  public playerCar: PlayerCar;
  public roadManager: RoadManager;
  public trafficManager: TrafficManager;
  public policeChase: PoliceChase;
  public particleSystem: ParticleSystem;
  public pickupManager: PickupManager;
  public weatherManager: WeatherManager;
  public isLightningFlashing = false;
  public trackMode: 'NIGHT' | 'DAY' = 'NIGHT';
  public gameMode: GameMode = 'PURSUIT';
  public isPaused = false;
  public isTurntableMode = false;
  private turntableAngle = 0;

  private dirLight: THREE.DirectionalLight;
  private ambientLight: THREE.AmbientLight;
  private clock = new THREE.Clock();
  private isRunning = false;
  private animFrameId: number | null = null;
  private finishRunTimeoutId: number | null = null;
  private hudUpdateTimer = 0;

  // Game Progression State
  public score = 0;
  public distanceMeters = 0;
  public nearMissCount = 0;
  public policeEvadedCount = 0;
  public comboMultiplier = 1;
  private comboResetTimer = 0;
  private nextPursuitDistance = 650; // first chase after 650m
  private heatCounter = 1;
  private maxHeatReached = 1;
  private timeRemaining = 60;
  private bonusCoinsThisRun = 0;
  private magnetTimer = 0;
  private bulletTimeTimer = 0;
  private bulletTimeScale = 1.0;

  // Daily Mission Run Trackers
  private maxSpeedReached = 0;
  private pickupsCollected = 0;
  private speedTrapsTriggered = 0;
  private rainDistanceMeters = 0;
  private wrongWayMeters = 0;

  // Callbacks for React HUD & UI
  public onHUDUpdate?: (hud: HUDData) => void;
  public onNearMissAlert?: (text: string, combo: number) => void;
  public onGameOver?: (summary: GameSummary) => void;
  public onPursuitEvadedAlert?: (bonusCoins: number) => void;
  public onFounderMilestone?: (milestoneMeters: number) => void;
  public onActionBanner?: (title: string, subtitle: string, color: 'cyan' | 'gold' | 'green' | 'purple' | 'amber') => void;

  // Active Mobile Controls
  public controls: PlayerControls = {
    steerLeft: false,
    steerRight: false,
    throttle: false,
    brake: false,
    nitro: false,
    steerAxis: 0,
  };

  constructor(canvas: HTMLCanvasElement, activeCarConfig: CarConfig) {
    // 1. WebGL 2.0 High-Performance Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
      depth: true,
    });

    // Mobile: DPR 1.0 max for performance; Desktop: 1.75 for crispness
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    this.renderer.setPixelRatio(isMobile
      ? Math.min(window.devicePixelRatio || 1, 1.0)
      : Math.min(window.devicePixelRatio || 1, 1.75)
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    // Photorealistic ACES Filmic Tone Mapping
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = false;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    // Scene: Deep navy night sky (not pure black — more like real night)
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0a0e1a); // Deep navy, not black
    this.scene.fog = new THREE.FogExp2(0x0a0e1a, 0.006); // Exponential fog — depth realistic

    // 3. Procedural Cyberpunk HDR Environment Map for 4K Supercar Reflections
    this.setupCyberpunkEnvironment();

    // Moonlight: warm neutral (not blue-tinted), realistic outdoor night
    this.dirLight = new THREE.DirectionalLight(0xfff5e8, 1.8);
    this.dirLight.position.set(25, 55, 20);
    this.dirLight.castShadow = true;
    this.dirLight.shadow.mapSize.width = 512;
    this.dirLight.shadow.mapSize.height = 512;
    this.dirLight.shadow.camera.near = 0.5;
    this.dirLight.shadow.camera.far = 120;
    this.dirLight.shadow.camera.left = -18;
    this.dirLight.shadow.camera.right = 18;
    this.dirLight.shadow.camera.top = 22;
    this.dirLight.shadow.camera.bottom = -22;
    this.dirLight.shadow.bias = -0.0006;
    this.scene.add(this.dirLight);

    // Ambient: warm neutral fill — banishes blue cast, more realistic outdoor night
    this.ambientLight = new THREE.AmbientLight(0x5a6070, 1.8);
    this.scene.add(this.ambientLight);

    // 4. Subsystems
    this.cameraManager = new CameraManager();
    this.roadManager = new RoadManager(this.scene);
    this.roadManager.onFounderMilestone = (m) => {
      this.onFounderMilestone?.(m);
    };
    this.roadManager.onSpeedTrap = () => {
      if (this.playerCar.speedKmh >= 220 && !this.playerCar.isCrashed) {
        this.speedTrapsTriggered++;
        const bonusCoins = 120 + Math.floor((this.playerCar.speedKmh - 220) * 1.5);
        this.bonusCoinsThisRun += bonusCoins;
        this.score += 600;
        audioManager.playSpeedTrapFlash();
        HapticsManager.nearMiss();
        this.isLightningFlashing = true;
        setTimeout(() => { this.isLightningFlashing = false; }, 110);
        this.onActionBanner?.(
          `📸 SPEED TRAP ${Math.floor(this.playerCar.speedKmh)} KM/H`,
          `+${bonusCoins} BONUS COINS`,
          'amber'
        );
      }
    };
    this.roadManager.onCheckpoint = () => {
      if (this.gameMode === 'TIME_ATTACK' && !this.playerCar.isCrashed) {
        this.timeRemaining = Math.min(99, this.timeRemaining + 12);
        this.bonusCoinsThisRun += 250;
        this.score += 800;
        audioManager.playCheckpoint();
        HapticsManager.nearMiss();
        this.onActionBanner?.('⏱️ CHECKPOINT CLEARED!', '+12s TIME & +250 COINS', 'green');
      }
    };
    this.playerCar = new PlayerCar(this.scene, activeCarConfig);
    this.trafficManager = new TrafficManager(this.scene);
    this.policeChase = new PoliceChase(this.scene);
    this.particleSystem = new ParticleSystem(this.scene);
    this.pickupManager = new PickupManager(this.scene);
    this.weatherManager = new WeatherManager(this.scene, this.dirLight, this.ambientLight, this.roadManager);
    this.weatherManager.onLightningFlash = () => {
      this.isLightningFlashing = true;
      setTimeout(() => { this.isLightningFlashing = false; }, 160);
    };

    // ── Post-Processing Pipeline (Mobile-Adaptive Bloom) ──────────────────
    this.bloomEnabled = !detectLowEndDevice();

    this.composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.cameraManager.camera);
    this.composer.addPass(renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(window.innerWidth, window.innerHeight),
      0.28,
      0.4,
      0.88
    );
    if (this.bloomEnabled) {
      this.composer.addPass(this.bloomPass);
    }

    const gammaPass = new ShaderPass(GammaCorrectionShader);
    this.composer.addPass(gammaPass);

    const savedStats = StorageManager.getStats();
    this.playerCar.autoGasEnabled = savedStats.autoGasEnabled;
    this.cameraManager.setMode(savedStats.cameraMode);
    this.setGameMode(savedStats.selectedMode);
    this.setGraphicsQuality(savedStats.graphicsQuality);
    audioManager.setSynthwaveEnabled(savedStats.synthwaveEnabled);
    audioManager.setVolume(savedStats.audioVolume);
    audioManager.setSfxVolume(savedStats.sfxVolume);

    window.addEventListener('resize', this.onResize);

    // Initial frame render so canvas isn't blank on splash/load
    this.resetRunState();
    this.renderFrame();
  }

  private renderFrame(): void {
    if (this.graphicsQuality === 'HIGH' && this.bloomEnabled && this.bloomPass.enabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.cameraManager.camera);
    }
  }

  public setCarConfig(config: CarConfig): void {
    this.playerCar.setCarConfig(config);
  }

  public setGameMode(mode: GameMode): void {
    this.gameMode = mode;
    this.trafficManager.setTwoWayMode(mode === 'TWO_WAY');
    this.roadManager.setTimeAttackMode(mode === 'TIME_ATTACK');
  }

  public setAutoGas(enabled: boolean): void {
    this.playerCar.autoGasEnabled = enabled;
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraManager.setMode(mode);
  }

  public cycleCameraMode(): CameraMode {
    return this.cameraManager.cycleMode();
  }

  public setGraphicsQuality(quality: GraphicsQuality): void {
    this.graphicsQuality = quality;
    const isMobile = /Android|iPhone|iPad/i.test(navigator.userAgent);
    if (quality === 'LOW') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.85));
      this.renderer.shadowMap.enabled = false;
      this.bloomPass.enabled = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } else if (quality === 'MEDIUM') {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.0 : 1.25));
      this.renderer.shadowMap.enabled = false;
      this.bloomPass.enabled = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    } else {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, isMobile ? 1.15 : 1.5));
      this.renderer.shadowMap.enabled = true;
      this.bloomPass.enabled = this.bloomEnabled;
      this.renderer.toneMapping = this.bloomEnabled ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
    }
    this.onResize();
  }

  public setPaused(paused: boolean): void {
    if (!this.isRunning || this.playerCar.isCrashed) return;
    this.isPaused = paused;
    if (paused) {
      audioManager.stopAllGameSounds();
    } else {
      this.clock.getDelta(); // Flush accumulated frame delta while paused
    }
    this.emitHUD();
  }

  private triggerBulletTime(duration: number, scale: number): void {
    this.bulletTimeTimer = Math.max(this.bulletTimeTimer, duration);
    this.bulletTimeScale = Math.min(this.bulletTimeScale, scale);
  }

  public warmupForRace(): void {
    this.trafficManager.syncRealModels();
    this.resetRunState();
    this.renderer.compile(this.scene, this.cameraManager.camera);
    this.renderFrame();
    this.clock.getDelta();
  }

  public start(): void {
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    this.isRunning = true;
    this.isPaused = false;
    this.resetRunState();
    this.clock.start();
    this.clock.getDelta(); // Flush any initialization delay before first driving frame
    this.tick();
  }

  public stop(): void {
    this.isRunning = false;
    this.isPaused = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
      this.finishRunTimeoutId = null;
    }
    audioManager.stopAllGameSounds();
  }

  public resetRunState(): void {
    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
      this.finishRunTimeoutId = null;
    }
    this.score = 0;
    this.distanceMeters = 0;
    this.nearMissCount = 0;
    this.policeEvadedCount = 0;
    this.comboMultiplier = 1;
    this.comboResetTimer = 0;
    this.nextPursuitDistance = 650;
    this.heatCounter = 1;
    this.maxHeatReached = 1;
    this.timeRemaining = 60;
    this.bonusCoinsThisRun = 0;
    this.magnetTimer = 0;
    this.bulletTimeTimer = 0;
    this.bulletTimeScale = 1.0;
    this.maxSpeedReached = 0;
    this.pickupsCollected = 0;
    this.speedTrapsTriggered = 0;
    this.rainDistanceMeters = 0;
    this.wrongWayMeters = 0;

    this.playerCar.reset(2);
    this.roadManager.reset(this.playerCar.mesh.position.z);
    this.trafficManager.reset(this.playerCar.mesh.position.z);
    this.pickupManager.reset(this.playerCar.mesh.position.z);
    this.policeChase.reset();
    this.weatherManager.reset(this.trackMode);
    this.cameraManager.reset(this.playerCar.mesh.position);

    // Reset controls state to prevent carryover
    this.controls.steerLeft = false;
    this.controls.steerRight = false;
    this.controls.throttle = false;
    this.controls.brake = false;
    this.controls.nitro = false;
    this.controls.steerAxis = 0;
  }

  public toggleWeather(): WeatherType {
    return this.weatherManager.toggleWeather();
  }

  public setTrackEnvironment(mode: 'NIGHT' | 'DAY'): void {
    this.trackMode = mode;
    this.roadManager.setTrackEnvironment(mode);
    this.weatherManager.setTrackMode(mode);
    if (mode === 'NIGHT') {
      this.scene.background = new THREE.Color(0x0a0e1a);
      this.scene.fog = new THREE.FogExp2(0x0a0e1a, 0.006);
      this.dirLight.color.setHex(0xfff5e8);
      this.dirLight.intensity = 1.8;
      this.ambientLight.color.setHex(0x5a6070);
      this.ambientLight.intensity = 1.8;
    } else {
      this.scene.background = new THREE.Color(0x527799);
      this.scene.fog = new THREE.Fog(0x6b8fae, 35, 300);
      this.dirLight.color.setHex(0xfffaea);
      this.dirLight.intensity = 3.6;
      this.ambientLight.color.setHex(0x8da3b8);
      this.ambientLight.intensity = 2.4;
    }
  }

  public setTurntableMode(active: boolean): void {
    this.isTurntableMode = active;
    if (active) {
      this.turntableAngle = 0;
      this.playerCar.mesh.position.set(0, 0, 0);
      this.playerCar.mesh.rotation.set(0, 0, 0);
      this.roadManager.reset(0);
      if (!this.animFrameId) {
        this.clock.start();
        this.tick();
      }
    } else {
      if (!this.isRunning && this.animFrameId) {
        cancelAnimationFrame(this.animFrameId);
        this.animFrameId = null;
      }
    }
  }

  private onResize = (): void => {
    const parent = this.renderer.domElement.parentElement;
    const width = (parent && parent.clientWidth > 0) ? parent.clientWidth : window.innerWidth;
    const height = (parent && parent.clientHeight > 0) ? parent.clientHeight : window.innerHeight;
    this.renderer.setSize(width, height);
    if (this.graphicsQuality === 'HIGH' && this.bloomEnabled) {
      this.composer.setSize(width, height);
      this.bloomPass.resolution.set(Math.floor(width / 2), Math.floor(height / 2));
    }
    this.cameraManager.resize(width, height);
  };

  private handleNearMiss = (basePts: number, clearanceX: number, isOncoming: boolean): void => {
    this.nearMissCount++;
    this.comboMultiplier = Math.min(8, this.comboMultiplier + 1);
    this.comboResetTimer = 3.8; // 3.8 seconds to chain next near-miss

    const wrongWayMult = (this.gameMode === 'TWO_WAY' && this.playerCar.mesh.position.x < 0) ? 2 : 1;
    const awardedScore = basePts * this.comboMultiplier * wrongWayMult;
    this.score += awardedScore;

    // Trigger procedural near-miss whoosh audio & subtle bullet-time on razor-thin shave
    audioManager.playNearMiss();
    HapticsManager.nearMiss();
    this.cameraManager.triggerShake(0.12);
    if (clearanceX < 0.35) {
      this.triggerBulletTime(0.28, 0.52);
    }

    if (this.onNearMissAlert) {
      const label = isOncoming ? `ONCOMING SHAVE! +${awardedScore}` : `NEAR MISS! +${awardedScore}`;
      this.onNearMissAlert(label, this.comboMultiplier);
    }
  };

  private handleTrafficCollision = (vehicle: TrafficVehicle, isSideScrape: boolean): void => {
    if (this.playerCar.isCrashed) return;

    const damageAmount = isSideScrape ? 34 : 100;
    const forceFatal = !isSideScrape && (vehicle.isOncoming || this.playerCar.speedKmh > 250);
    const result = this.playerCar.takeDamage(damageAmount, forceFatal);

    if (result.absorbedByShield) {
      audioManager.playShieldPickup();
      HapticsManager.nearMiss();
      this.cameraManager.triggerShake(0.22);
      this.particleSystem.emitSparks(this.playerCar.mesh.position, 14);
      this.onActionBanner?.('🛡️ SHIELD IMPACT ABSORBED!', 'ARMOR PROTECTED', 'green');
      return;
    }

    if (!result.crashed) {
      // Side scrape: partial HP damage + bounce away cleanly
      audioManager.playScrape();
      HapticsManager.policeImpact();
      this.cameraManager.triggerShake(0.26);
      this.particleSystem.emitSparks(this.playerCar.mesh.position, 16);
      const pushDir = this.playerCar.mesh.position.x >= vehicle.mesh.position.x ? 1 : -1;
      this.playerCar.applyLateralImpulse(pushDir * 0.9);
      this.playerCar.speedKmh = Math.max(70, this.playerCar.speedKmh * 0.78);
      this.onActionBanner?.('⚡ SIDE SCRAPE!', `${Math.round(this.playerCar.currentHp)} HP LEFT`, 'amber');
      return;
    }

    this.handleCrash();
  };

  private handlePickupCollect = (type: PickupType): void => {
    this.pickupsCollected++;
    switch (type) {
      case 'COIN': {
        const amt = this.magnetTimer > 0 ? 100 : 50;
        this.bonusCoinsThisRun += amt;
        this.score += 150;
        audioManager.playCoinPickup();
        HapticsManager.buttonTap();
        break;
      }
      case 'NITRO': {
        this.playerCar.nitroReserve = Math.min(100, this.playerCar.nitroReserve + 45);
        audioManager.playShieldPickup();
        HapticsManager.nearMiss();
        this.onActionBanner?.('⚡ NITRO CANISTER', '+45% NOS REFILL', 'cyan');
        break;
      }
      case 'SHIELD': {
        this.playerCar.heal(Math.round(this.playerCar.maxHp * 0.45));
        this.playerCar.activateShield(5.0);
        audioManager.playShieldPickup();
        HapticsManager.nearMiss();
        this.onActionBanner?.('🛡️ ARMOR SHIELD ACTIVE', '+45% HP & 5s PROTECTION', 'green');
        break;
      }
      case 'EMP': {
        this.score += 400;
        this.policeChase.applyEmpStun(5.5);
        this.triggerBulletTime(0.3, 0.55);
        audioManager.playEmpBlast();
        HapticsManager.policeImpact();
        this.onActionBanner?.('⚡ EMP SHOCKWAVE!', 'INTERCEPTORS DISABLED 5.5s', 'purple');
        break;
      }
      case 'MAGNET': {
        this.magnetTimer = 9.0;
        audioManager.playCoinUnlock();
        HapticsManager.nearMiss();
        this.onActionBanner?.('🧲 2X COIN MAGNET', 'PULLING HIGHWAY COINS (9s)', 'gold');
        break;
      }
    }
  };

  private handleCrash = (): void => {
    if (this.playerCar.isCrashed) return;
    this.playerCar.isCrashed = true;

    // Heavy crash SFX & Haptic crunch
    audioManager.playCrash();
    HapticsManager.crash();

    // Violently shake camera
    this.cameraManager.triggerShake(0.55);

    // Emit collision sparks
    this.particleSystem.emitSparks(this.playerCar.mesh.position, 28);

    // Trigger Game Over after short cinematic delay
    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
    }
    this.finishRunTimeoutId = window.setTimeout(() => {
      this.finishRunTimeoutId = null;
      this.finishRun('CRASHED');
    }, 1400);
  };

  private handleBusted = (): void => {
    if (this.playerCar.isCrashed) return;
    this.playerCar.isCrashed = true;

    HapticsManager.crash();
    this.cameraManager.triggerShake(0.35);

    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
    }
    this.finishRunTimeoutId = window.setTimeout(() => {
      this.finishRunTimeoutId = null;
      this.finishRun('BUSTED');
    }, 1200);
  };

  private handleTimeUp = (): void => {
    if (this.playerCar.isCrashed) return;
    this.playerCar.isCrashed = true;
    audioManager.playCheckpoint();
    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
    }
    this.finishRunTimeoutId = window.setTimeout(() => {
      this.finishRunTimeoutId = null;
      this.finishRun('TIME_UP');
    }, 800);
  };

  private handlePursuitEvaded = (bonusCoins: number): void => {
    this.policeEvadedCount++;
    this.heatCounter = Math.min(5, this.heatCounter + 1);
    this.maxHeatReached = Math.max(this.maxHeatReached, this.heatCounter);
    this.score += 2500;
    this.bonusCoinsThisRun += bonusCoins;
    this.triggerBulletTime(0.32, 0.55);
    audioManager.playCoinPickup();

    if (this.onPursuitEvadedAlert) {
      this.onPursuitEvadedAlert(bonusCoins);
    }

    // Next pursuit triggered further down the highway
    this.nextPursuitDistance = this.distanceMeters + 1100;
  };

  private finishRun(reason: 'CRASHED' | 'BUSTED' | 'TIME_UP'): void {
    this.stop();
    audioManager.stopAllGameSounds();

    // Save stats offline
    const stats = StorageManager.getStats();
    const isHighScore = this.score > stats.highScore;
    const earnedCoins = Math.floor(this.score / 15) + this.bonusCoinsThisRun;
    const bestTop = Math.max(stats.bestTopSpeedKmh || 0, Math.floor(this.maxSpeedReached));

    StorageManager.saveStats({
      highScore: Math.max(stats.highScore, this.score),
      coins: stats.coins + earnedCoins,
      totalNearMisses: stats.totalNearMisses + this.nearMissCount,
      totalPoliceEvaded: stats.totalPoliceEvaded + this.policeEvadedCount,
      bestTopSpeedKmh: bestTop,
    });

    const missionResult = StorageManager.updateDailyMissionsProgress({
      nearMisses: this.nearMissCount,
      distanceMeters: this.distanceMeters,
      policeEvaded: this.policeEvadedCount,
      topSpeedKmh: this.maxSpeedReached,
      pickups: this.pickupsCollected,
      speedTraps: this.speedTrapsTriggered,
      rainDistanceMeters: this.rainDistanceMeters,
      wrongWayMeters: this.wrongWayMeters,
    });

    // Save score to Global Leaderboard
    if (this.score > 200) {
      StorageManager.addLeaderboardScore({
        callsign: stats.playerCallsign || 'VIPER_01',
        score: this.score,
        distanceMeters: Math.floor(this.distanceMeters),
        policeEvaded: this.policeEvadedCount,
        carName: this.playerCar.config.name,
        mode: this.gameMode,
        topSpeedKmh: Math.floor(this.maxSpeedReached),
        date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase(),
      });
    }

    if (this.onGameOver) {
      this.onGameOver({
        score: this.score,
        distanceMeters: Math.floor(this.distanceMeters),
        nearMisses: this.nearMissCount,
        policeEvaded: this.policeEvadedCount,
        coinsEarned: earnedCoins,
        topSpeedKmh: Math.floor(this.maxSpeedReached),
        maxHeatLevel: this.maxHeatReached,
        mode: this.gameMode,
        carName: this.playerCar.config.name,
        reason,
        completedMissionsCount: missionResult.newlyCompletedCount,
        isBusted: reason === 'BUSTED',
        isHighScore,
      });
    }
  }

  private tick = (): void => {
    if (!this.isRunning && !this.isTurntableMode) {
      this.animFrameId = null;
      return;
    }

    this.animFrameId = requestAnimationFrame(this.tick);

    // Delta time clamped to avoid physics glitches on mobile lag
    const rawDelta = Math.min(this.clock.getDelta(), 0.05);

    // Turntable 3D Showroom rotation mode
    if (this.isTurntableMode) {
      this.turntableAngle += rawDelta * 0.55;
      const dist = 5.2;
      this.cameraManager.camera.position.set(
        Math.sin(this.turntableAngle) * dist,
        1.6 + Math.sin(this.turntableAngle * 0.5) * 0.2,
        Math.cos(this.turntableAngle) * dist
      );
      this.cameraManager.camera.lookAt(0, 0.55, 0);
      this.renderFrame();
      return;
    }

    if (this.isPaused) {
      this.renderFrame();
      return;
    }

    if (this.bulletTimeTimer > 0) {
      this.bulletTimeTimer = Math.max(0, this.bulletTimeTimer - rawDelta);
      if (this.bulletTimeTimer <= 0) this.bulletTimeScale = 1.0;
    }
    const delta = rawDelta * this.bulletTimeScale;

    if (this.magnetTimer > 0) {
      this.magnetTimer = Math.max(0, this.magnetTimer - delta);
    }

    // 0. Update Gyro Tilt Steering if enabled
    if (tiltManager.enabled) {
      this.controls.steerAxis = tiltManager.update(delta);
    }

    // 0.5 Check Slipstream behind same-direction traffic
    this.playerCar.isSlipstreaming = !this.playerCar.isCrashed &&
      this.trafficManager.getSlipstreamActive(
        this.playerCar.mesh.position.z,
        this.playerCar.mesh.position.x,
        this.playerCar.speedKmh
      );

    // 1. Update Player Car
    this.playerCar.update(delta, this.controls);
    if (this.playerCar.speedKmh > this.maxSpeedReached) {
      this.maxSpeedReached = this.playerCar.speedKmh;
    }

    // Audio, Tunnel Echo, Synthwave & Haptics updates
    const isDriving = !this.playerCar.isCrashed;
    const effectiveThrottle = (this.controls.throttle || (this.playerCar.autoGasEnabled && !this.controls.brake)) ? 1 : 0;
    const inTunnel = this.roadManager.isInsideTunnel(this.playerCar.mesh.position.z);
    audioManager.setTunnelEcho(inTunnel);
    audioManager.updateEngine(this.playerCar.currentRPM, effectiveThrottle, isDriving);
    audioManager.updateSynthwave(this.playerCar.speedKmh, isDriving);
    audioManager.updateTireSkid(Math.abs(this.playerCar.steeringInertia) * (this.playerCar.speedKmh > 120 ? 0.35 : 0));

    if (this.playerCar.isNitroActive) {
      audioManager.startNitro();
      HapticsManager.nitroPulse();
      this.particleSystem.emitNitroFlame(
        this.playerCar.leftExhaustPos,
        this.playerCar.rightExhaustPos,
        this.playerCar.speedKmh / 3.6
      );
    } else {
      audioManager.stopNitro();
    }

    // 2. Highway Scrolling & Lighting Follow
    const prevZ = this.distanceMeters;
    this.roadManager.update(this.playerCar.mesh.position.z);
    this.dirLight.position.set(
      this.playerCar.mesh.position.x + 20,
      45,
      this.playerCar.mesh.position.z + 15
    );
    this.dirLight.target.position.set(
      this.playerCar.mesh.position.x,
      0,
      this.playerCar.mesh.position.z + 10
    );
    this.dirLight.target.updateMatrixWorld();

    // 3. Update Traffic & Pickups
    this.trafficManager.update(
      delta,
      this.playerCar.mesh.position.z,
      this.playerCar.mesh.position.x,
      this.playerCar.speedKmh,
      this.playerCar.bounds,
      this.handleNearMiss,
      this.handleTrafficCollision
    );

    this.pickupManager.update(
      delta,
      this.playerCar.mesh.position.z,
      this.playerCar.mesh.position.x,
      this.playerCar.bounds,
      this.magnetTimer > 0,
      this.handlePickupCollect
    );

    // 4. Police Chase Progression
    this.distanceMeters = this.playerCar.mesh.position.z;
    const stepMeters = Math.max(0, this.distanceMeters - prevZ);
    if (this.weatherManager.currentWeather === 'RAIN') {
      this.rainDistanceMeters += stepMeters;
    }
    const isWrongWay = this.gameMode === 'TWO_WAY' && this.playerCar.mesh.position.x < 0;
    if (isWrongWay && this.playerCar.speedKmh > 60) {
      this.wrongWayMeters += stepMeters;
    }

    if (this.gameMode !== 'TIME_ATTACK') {
      if (this.policeChase.state === 'IDLE' && this.distanceMeters >= this.nextPursuitDistance) {
        this.policeChase.triggerPursuit(
          this.playerCar.mesh.position.z,
          this.playerCar.mesh.position.x,
          this.heatCounter,
          this.trafficManager.vehicles,
          this.playerCar.speedKmh
        );
      }

      this.policeChase.update(
        delta,
        this.playerCar.mesh.position.z,
        this.playerCar.mesh.position.x,
        this.playerCar.speedKmh,
        this.playerCar.bounds,
        this.trafficManager.vehicles,
        this.handleBusted,
        this.handlePursuitEvaded,
        (forceX) => this.playerCar.applyLateralImpulse(forceX),
        () => {
          const res = this.playerCar.takeDamage(38, false);
          audioManager.playScrape();
          HapticsManager.policeImpact();
          this.cameraManager.triggerShake(0.32);
          this.particleSystem.emitSparks(this.playerCar.mesh.position, 20);
          if (res.crashed) {
            this.handleCrash();
          } else {
            this.onActionBanner?.('🚧 ROADBLOCK IMPACT!', `${Math.round(this.playerCar.currentHp)} HP LEFT`, 'amber');
          }
        },
        (impactPos) => {
          this.particleSystem.emitSparks(impactPos, 10);
          audioManager.playScrape();
        }
      );
      if (this.policeChase.state === 'PURSUIT') {
        this.maxHeatReached = Math.max(this.maxHeatReached, this.policeChase.heatLevel);
      }
    } else if (!this.playerCar.isCrashed) {
      this.timeRemaining = Math.max(0, this.timeRemaining - delta);
      if (this.timeRemaining <= 0) {
        this.handleTimeUp();
      }
    }

    // 5. Update Particle System, Weather & Camera
    this.particleSystem.update(delta);
    this.weatherManager.update(
      delta,
      this.playerCar.mesh.position.z,
      this.playerCar.mesh.position.x,
      this.playerCar.speedKmh
    );
    this.cameraManager.update(
      delta,
      this.playerCar.mesh.position,
      this.playerCar.speedKmh,
      this.playerCar.isNitroActive,
      this.policeChase.state === 'PURSUIT',
      this.playerCar.isSlipstreaming
    );

    // 6. Combo Multiplier Decay Timer
    if (this.comboResetTimer > 0) {
      this.comboResetTimer -= delta;
      if (this.comboResetTimer <= 0) {
        this.comboMultiplier = 1;
      }
    }

    // Distance based score increment (2x bonus in Wrong-Way lanes!)
    if (!this.playerCar.isCrashed && this.playerCar.speedKmh > 50) {
      const modeMult = isWrongWay ? 2 : 1;
      this.score += Math.floor((this.playerCar.speedKmh / 36) * delta * 10 * this.comboMultiplier * modeMult);
    }

    // 7. Render WebGL Scene (Direct ACES render in Low/Med, Bloom Composer in High)
    this.renderFrame();

    // 8. Update React HUD throttled to ~15 Hz to eliminate GC & React reconciliation stutter
    this.hudUpdateTimer += rawDelta;
    if (this.hudUpdateTimer >= 0.064 && this.onHUDUpdate) {
      this.hudUpdateTimer = 0;
      this.emitHUD();
    }
  };

  private emitHUD(): void {
    if (!this.onHUDUpdate) return;
    this.onHUDUpdate({
      speedKmh: Math.floor(this.playerCar.speedKmh),
      gear: this.playerCar.currentGear,
      rpm: Math.floor(this.playerCar.currentRPM),
      nitroPercent: Math.floor(this.playerCar.nitroReserve),
      hp: Math.ceil(this.playerCar.currentHp),
      maxHp: this.playerCar.maxHp,
      shieldActive: this.playerCar.shieldTimer > 0,
      magnetActive: this.magnetTimer > 0,
      empStunActive: this.policeChase.empStunTimer > 0,
      heatLevel: this.policeChase.state === 'PURSUIT' ? this.policeChase.heatLevel : this.heatCounter,
      mode: this.gameMode,
      timeRemaining: Math.ceil(this.timeRemaining),
      isWrongWay: this.gameMode === 'TWO_WAY' && this.playerCar.mesh.position.x < 0,
      isSlipstreaming: this.playerCar.isSlipstreaming,
      inTunnel: this.roadManager.isInsideTunnel(this.playerCar.mesh.position.z),
      cameraMode: this.cameraManager.mode,
      isPaused: this.isPaused,
      bonusCoinsThisRun: this.bonusCoinsThisRun,
      score: this.score,
      distanceMeters: Math.floor(this.distanceMeters),
      combo: this.comboMultiplier,
      comboTimerProgress: Math.max(0, this.comboResetTimer / 3.8),
      pursuitActive: this.policeChase.state === 'PURSUIT',
      pursuitAlertIntensity: this.policeChase.redBlueFlashIntensity,
      policeDistance: Math.floor(this.policeChase.distanceToClosest),
      steerAxis: this.playerCar.steeringInertia,
      tiltAngle: Math.round(tiltManager.calibratedAngle),
      tiltActive: tiltManager.enabled,
      weather: this.weatherManager.currentWeather,
      isLightningFlashing: this.isLightningFlashing,
      proximityWarning: this.trafficManager.getProximityWarning(
        this.playerCar.mesh.position.z,
        this.playerCar.mesh.position.x
      ),
    });
  }

  private setupCyberpunkEnvironment(): void {
    if (typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Sleek Midnight Sky Gradient with Subtle Atmospheric Horizon Glow
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0, '#010308');
    skyGrad.addColorStop(0.38, '#060d1c');
    skyGrad.addColorStop(0.49, '#111e38');
    skyGrad.addColorStop(0.51, '#1b2a4a'); // Elegant subtle metropolitan horizon glow
    skyGrad.addColorStop(0.55, '#0a1222');
    skyGrad.addColorStop(1, '#02040a');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 512, 256);

    // 2. Distant sweeping searchlight beams (Atmospheric Skybeams)
    ctx.save();
    for (let b = 0; b < 4; b++) {
      const bx = 90 + b * 120;
      const grad = ctx.createLinearGradient(bx, 128, bx + (b % 2 === 0 ? 40 : -40), 15);
      grad.addColorStop(0, 'rgba(160, 210, 255, 0.16)');
      grad.addColorStop(0.6, 'rgba(160, 210, 255, 0.04)');
      grad.addColorStop(1, 'rgba(160, 210, 255, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(bx - 6, 128);
      ctx.lineTo(bx + 6, 128);
      ctx.lineTo(bx + (b % 2 === 0 ? 60 : -60), 10);
      ctx.lineTo(bx + (b % 2 === 0 ? 40 : -40), 10);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // 3. Multi-Tier Architectural Skyline Silhouettes
    const warmWindowColors = ['#fef3c7', '#fde68a', '#e2e8f0', '#cbd5e1'];
    for (let i = 0; i < 48; i++) {
      const x = (i / 48) * 512 + (Math.sin(i * 3.5) * 4);
      const w = 6 + (i % 5) * 3;
      const h = 18 + ((i * 19) % 42);
      const y = 128 - h;

      ctx.fillStyle = '#060b18';
      ctx.fillRect(x, y, w, h);

      const winColor = warmWindowColors[i % warmWindowColors.length];
      ctx.fillStyle = winColor;
      for (let wy = y + 3; wy < 125; wy += 5) {
        ctx.fillRect(x + 1, wy, w - 2, 2);
      }

      ctx.fillStyle = '#ef4444';
      ctx.fillRect(x + w / 2 - 1, y - 3, 2, 3);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.mapping = THREE.EquirectangularReflectionMapping;

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    pmremGenerator.compileEquirectangularShader();
    const envMap = pmremGenerator.fromEquirectangular(texture).texture;

    this.scene.environment = envMap;
    pmremGenerator.dispose();
    texture.dispose();
  }

  public destroy(): void {
    this.stop();
    if (this.finishRunTimeoutId !== null) {
      clearTimeout(this.finishRunTimeoutId);
      this.finishRunTimeoutId = null;
    }
    window.removeEventListener('resize', this.onResize);
    this.weatherManager.dispose();
    this.particleSystem.dispose();
    this.pickupManager.dispose();
    this.roadManager.dispose();
    this.trafficManager.dispose();
    this.policeChase.dispose();
    this.playerCar.dispose();
    if (this.scene.environment) {
      this.scene.environment.dispose();
    }
    if (this.bloomPass) {
      this.bloomPass.dispose();
    }
    this.composer.dispose();
    this.renderer.dispose();
  }
}

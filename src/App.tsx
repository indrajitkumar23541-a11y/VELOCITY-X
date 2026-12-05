// VELOCITY X - Complete 4-Step Cinematic Racing Flow & Hardware-Adaptive Engine
import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import type { Engine, HUDData, GameSummary } from './game/Engine';
import {
  StorageManager,
  CarConfig,
  CarUpgrades,
  GameStats,
  GameMode,
  GraphicsQuality,
  CameraMode,
  SpoilerStyle,
  getEffectiveCarStats,
  getUpgradeCost,
} from './game/Storage';
import { PlayerCar, PlayerControls, getModelPathForCarType } from './game/PlayerCar';
import { VehicleModelCache } from './game/VehicleModelCache';
import { audioManager } from './game/AudioManager';
import { HapticsManager } from './game/HapticsManager';
import { tiltManager } from './game/TiltManager';
import { MobileHUD } from './components/MobileHUD';
import { MobileControls } from './components/MobileControls';
import { RearviewMirror } from './components/RearviewMirror';
import { RotatePhonePrompt } from './components/RotatePhonePrompt';
import { InstallPrompt, triggerGlobalAppInstall } from './components/InstallPrompt';
import { RainScreenOverlay } from './components/RainScreenOverlay';
import { UpdateNotification } from './components/UpdateNotification';
import { updateManager } from './game/UpdateManager';

// Lazy load modals to eliminate unused JavaScript on initial render
const GameOverModal = React.lazy(() => import('./components/GameOverModal').then(m => ({ default: m.GameOverModal })));
const LeaderboardModal = React.lazy(() => import('./components/LeaderboardModal').then(m => ({ default: m.LeaderboardModal })));
const PauseModal = React.lazy(() => import('./components/PauseModal').then(m => ({ default: m.PauseModal })));
const MissionsModal = React.lazy(() => import('./components/MissionsModal').then(m => ({ default: m.MissionsModal })));
import {
  Volume2,
  VolumeX,
  Play,
  Trophy,
  Coins,
  Smartphone,
  Moon,
  Download,
  Sun,
  Lock,
  ChevronLeft,
  ChevronRight,
  Zap,
  Shield,
  Gauge,
  Target,
  Wrench,
  Palette,
  ArrowUpCircle
} from 'lucide-react';

export type GameState = 'SPLASH' | 'SELECT_TRACK' | 'SELECT_CAR' | 'COUNTDOWN' | 'RACING' | 'GARAGE' | 'GAME_OVER';

const PAINT_COLORS = [
  { name: 'Guards Red', hex: '#d61a1a' },
  { name: 'Cyber Cyan', hex: '#00f3ff' },
  { name: 'Obsidian Black', hex: '#11141a' },
  { name: 'Modena Blue', hex: '#0055ff' },
  { name: 'Arancio Gold', hex: '#e59500' },
  { name: 'Toxic Lime', hex: '#22ff44' },
  { name: 'Ultraviolet', hex: '#a822ff' },
];

const UNDERGLOW_COLORS = [
  { name: 'Red Pulse', hex: '#ff2200' },
  { name: 'Electric Cyan', hex: '#00f3ff' },
  { name: 'Neon Amber', hex: '#ff8800' },
  { name: 'Cyber Blue', hex: '#00d4ff' },
  { name: 'Toxic Green', hex: '#00ff66' },
  { name: 'Plasma Violet', hex: '#9933ff' },
];

export const App: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<Engine | null>(null);
  const isLaunchingRaceRef = useRef<boolean>(false);

  // Persistence State
  const [stats, setStats] = useState<GameStats>(() => StorageManager.getStats());
  const [cars, setCars] = useState<CarConfig[]>(() => StorageManager.getCars());
  const [activeCarIndex, setActiveCarIndex] = useState(() => {
    const saved = StorageManager.getCars();
    const currentStats = StorageManager.getStats();
    const idx = saved.findIndex(c => c.id === currentStats.selectedCarId);
    return idx >= 0 ? idx : 0;
  });
  const [activeCar, setActiveCar] = useState<CarConfig>(() => {
    const saved = StorageManager.getCars();
    const currentStats = StorageManager.getStats();
    return saved.find(c => c.id === currentStats.selectedCarId) || saved[0];
  });

  // App & Flow States
  const [gameState, setGameState] = useState<GameState>('SPLASH');
  const [selectedTrack, setSelectedTrack] = useState<'NIGHT' | 'DAY'>('NIGHT');
  const [countdown, setCountdown] = useState<number | string | null>(null);
  const [splashTimerDone, setSplashTimerDone] = useState(false);
  const [splashProgress, setSplashProgress] = useState(0);

  const [isMuted, setIsMuted] = useState(false);
  const [showLeaderboard, setShowLeaderboard] = useState(false);
  const [showMissions, setShowMissions] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [selectedMode, setSelectedMode] = useState<GameMode>(() => StorageManager.getStats().selectedMode || 'PURSUIT');
  const [showroomTab, setShowroomTab] = useState<'VISUAL' | 'TUNING'>('VISUAL');
  const [tiltSteeringEnabled, setTiltSteeringEnabled] = useState<boolean>(() => {
    return StorageManager.getStats().tiltSteeringEnabled ?? false;
  });

  // Live In-Game HUD State
  const [hud, setHud] = useState<HUDData>({
    speedKmh: 0,
    gear: 1,
    rpm: 800,
    nitroPercent: 100,
    hp: 100,
    maxHp: 100,
    shieldActive: false,
    magnetActive: false,
    empStunActive: false,
    heatLevel: 1,
    mode: 'PURSUIT',
    timeRemaining: 60,
    isWrongWay: false,
    isSlipstreaming: false,
    inTunnel: false,
    cameraMode: 'CHASE',
    isPaused: false,
    bonusCoinsThisRun: 0,
    score: 0,
    distanceMeters: 0,
    combo: 1,
    comboTimerProgress: 0,
    pursuitActive: false,
    pursuitAlertIntensity: 0,
    policeDistance: 999,
    steerAxis: 0,
    tiltAngle: 0,
    tiltActive: false,
    weather: 'CLEAR',
    isLightningFlashing: false,
  });

  const [nearMissAlert, setNearMissAlert] = useState<{ text: string; combo: number; id: number } | null>(null);
  const [evadedBonus, setEvadedBonus] = useState<number | null>(null);
  const [founderMilestoneAlert, setFounderMilestoneAlert] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<{
    title: string;
    subtitle: string;
    color: 'cyan' | 'gold' | 'green' | 'purple' | 'amber';
    id: number;
  } | null>(null);
  const [summary, setSummary] = useState<GameSummary | null>(null);

  // Asynchronous Engine Initializer (Separates 511KB Three.js chunk from initial Splash paint)
  const initEngineAsync = useCallback(async (carConfig: CarConfig): Promise<Engine | null> => {
    if (engineRef.current) return engineRef.current;
    if (!canvasRef.current) return null;

    try {
      const { Engine: EngineClass } = await import('./game/Engine');
      if (!engineRef.current && canvasRef.current) {
        const engine = new EngineClass(canvasRef.current, carConfig);
        engineRef.current = engine;

        engine.onHUDUpdate = (data) => setHud(data);
        engine.onNearMissAlert = (text, combo) => setNearMissAlert({ text, combo, id: Date.now() });
        engine.onPursuitEvadedAlert = (bonus) => {
          setEvadedBonus(bonus);
          setTimeout(() => setEvadedBonus(null), 3000);
        };
        engine.onFounderMilestone = (milestoneMeters) => {
          audioManager.playCoinUnlock();
          HapticsManager.nearMiss();
          setFounderMilestoneAlert(`👑 ${Math.round(milestoneMeters / 1000)},000M MILESTONE — INDRAJIT KUMAR FOUNDER ZONE`);
          setTimeout(() => setFounderMilestoneAlert(null), 4500);
        };
        engine.onActionBanner = (title, subtitle, color) => {
          setActionBanner({ title, subtitle, color, id: Date.now() });
          setTimeout(() => setActionBanner(prev => (prev && prev.title === title ? null : prev)), 2200);
        };
        engine.onGameOver = (runSummary) => {
          isLaunchingRaceRef.current = false;
          setIsPaused(false);
          tiltManager.stop();
          audioManager.stopAllGameSounds();
          setSummary(runSummary);
          setGameState('GAME_OVER');
          setStats(StorageManager.getStats());
        };
        return engine;
      }
    } catch (err) {
      console.warn('3D Engine load warning:', err);
    }
    return engineRef.current;
  }, []);

  // 1. Preload selected supercar immediately; silently warm up Engine + core traffic GLBs after Splash paints
  useEffect(() => {
    const initialModel = getModelPathForCarType(activeCar.type);
    PlayerCar.preloadModel(initialModel).catch(() => {});

    const warmupTimer = window.setTimeout(() => {
      import('./game/Engine').catch(() => {});
      VehicleModelCache.preloadCoreTraffic().catch(() => {});
    }, 900);

    return () => {
      clearTimeout(warmupTimer);
      tiltManager.stop();
      if (engineRef.current) {
        engineRef.current.destroy();
        engineRef.current = null;
      }
    };
  }, []);

  // Sync active game state with UpdateManager to prevent mid-race reloads
  useEffect(() => {
    updateManager.setGameState(gameState);
  }, [gameState]);

  // 2. Ultra-Fast Hero Splash Screen Intro (< 0.75s or instant tap)
  useEffect(() => {
    if (gameState === 'SPLASH') {
      const triggerIntro = () => {
        audioManager.playCinematicIntroSound();
        setSplashProgress(100);
        setSplashTimerDone(true);
        window.removeEventListener('pointerdown', triggerIntro);
      };
      window.addEventListener('pointerdown', triggerIntro);

      const startTime = Date.now();
      const interval = setInterval(() => {
        const elapsed = (Date.now() - startTime) / 1000;
        const progress = Math.min(100, (elapsed / 0.75) * 100);
        setSplashProgress(progress);
        if (elapsed >= 0.75) {
          clearInterval(interval);
          setSplashTimerDone(true);
        }
      }, 30);

      return () => {
        clearInterval(interval);
        window.removeEventListener('pointerdown', triggerIntro);
      };
    }
  }, [gameState]);

  // 3. Sync Car Configuration and Turntable Showroom Mode
  useEffect(() => {
    if (engineRef.current) {
      engineRef.current.setCarConfig(activeCar);
      if (gameState === 'SELECT_CAR') {
        engineRef.current.setTurntableMode(true);
      } else {
        engineRef.current.setTurntableMode(false);
      }
    }
  }, [activeCar, gameState]);

  // Desktop Keyboard Controls (W/A/S/D / Arrows / Shift / Space) + Blur/Visibility Safety
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      audioManager.unlock();
      if (e.key.toLowerCase() === 'm') {
        if (e.repeat) return;
        const muted = audioManager.toggleMute();
        setIsMuted(muted);
        return;
      }
      if (e.key.toLowerCase() === 'c' && engineRef.current) {
        if (e.repeat) return;
        engineRef.current.toggleWeather();
        return;
      }
      if (e.key.toLowerCase() === 'v' && gameState === 'RACING' && engineRef.current) {
        if (e.repeat) return;
        const nextCam = engineRef.current.cycleCameraMode();
        setStats(StorageManager.saveStats({ cameraMode: nextCam }));
        return;
      }
      if ((e.key === 'Escape' || e.key.toLowerCase() === 'p') && gameState === 'RACING' && engineRef.current) {
        if (e.repeat) return;
        const nextPaused = !engineRef.current.isPaused;
        engineRef.current.setPaused(nextPaused);
        setIsPaused(nextPaused);
        return;
      }
      if (gameState !== 'RACING' || !engineRef.current) return;
      const c = engineRef.current.controls;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') c.steerLeft = true;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') c.steerRight = true;
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') { c.throttle = true; c.brake = false; }
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's' || e.key === ' ') { c.brake = true; c.throttle = false; }
      if (e.key === 'Shift') c.nitro = true;
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (!engineRef.current) return;
      const c = engineRef.current.controls;
      if (e.key === 'ArrowLeft' || e.key.toLowerCase() === 'a') c.steerLeft = false;
      if (e.key === 'ArrowRight' || e.key.toLowerCase() === 'd') c.steerRight = false;
      if (e.key === 'ArrowUp' || e.key.toLowerCase() === 'w') c.throttle = false;
      if (e.key === 'ArrowDown' || e.key.toLowerCase() === 's' || e.key === ' ') c.brake = false;
      if (e.key === 'Shift' || !e.shiftKey) c.nitro = false;
    };

    const resetControls = () => {
      if (engineRef.current) {
        const c = engineRef.current.controls;
        c.steerLeft = false;
        c.steerRight = false;
        c.throttle = false;
        c.brake = false;
        c.nitro = false;
      }
    };

    const handleBlur = () => {
      resetControls();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        resetControls();
        audioManager.stopAllGameSounds();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [gameState]);

  // Step 1 -> Step 2: Play from Splash
  const handlePlayFromSplash = () => {
    HapticsManager.buttonTap();
    audioManager.unlock();
    initEngineAsync(activeCar).catch(() => {});
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }
    setGameState('SELECT_TRACK');
  };

  // Step 2 -> Step 3: Select Track (Night vs Day)
  const handleSelectTrack = async (track: 'NIGHT' | 'DAY') => {
    HapticsManager.buttonTap();
    setSelectedTrack(track);
    setGameState('SELECT_CAR');
    const engine = engineRef.current || await initEngineAsync(activeCar);
    if (engine) {
      engine.setTrackEnvironment(track);
      engine.setTurntableMode(true);
    }
  };

  // Step 3: Browse Cars in Showroom
  const handleNextCar = () => {
    HapticsManager.buttonTap();
    const nextIdx = (activeCarIndex + 1) % cars.length;
    setActiveCarIndex(nextIdx);
    setActiveCar(cars[nextIdx]);
    if (engineRef.current) {
      engineRef.current.setCarConfig(cars[nextIdx]);
    }
    if (cars[nextIdx].unlocked) {
      const updated = StorageManager.saveStats({ selectedCarId: cars[nextIdx].id });
      setStats(updated);
    }
  };

  const handlePrevCar = () => {
    HapticsManager.buttonTap();
    const prevIdx = (activeCarIndex - 1 + cars.length) % cars.length;
    setActiveCarIndex(prevIdx);
    setActiveCar(cars[prevIdx]);
    if (engineRef.current) {
      engineRef.current.setCarConfig(cars[prevIdx]);
    }
    if (cars[prevIdx].unlocked) {
      const updated = StorageManager.saveStats({ selectedCarId: cars[prevIdx].id });
      setStats(updated);
    }
  };

  // Unlock Locked Car with Coins
  const handleUnlockCar = (carId: string) => {
    const success = StorageManager.unlockCar(carId);
    if (success) {
      HapticsManager.buttonTap();
      audioManager.playCoinUnlock();
      const updatedCars = StorageManager.getCars();
      setCars(updatedCars);
      const unlocked = updatedCars.find(c => c.id === carId);
      if (unlocked) {
        setActiveCar(unlocked);
        const idx = updatedCars.findIndex(c => c.id === carId);
        if (idx >= 0) setActiveCarIndex(idx);
        const updatedStats = StorageManager.saveStats({ selectedCarId: carId });
        setStats(updatedStats);
      }
    }
  };

  // Custom Paint & Underglow Selection
  const handlePaintSelect = (hex: string) => {
    HapticsManager.buttonTap();
    StorageManager.updateCarCustomization(activeCar.id, hex, activeCar.underglowColor);
    const updatedCars = StorageManager.getCars();
    setCars(updatedCars);
    const found = updatedCars.find(c => c.id === activeCar.id);
    if (found) {
      setActiveCar(found);
      if (engineRef.current) {
        engineRef.current.setCarConfig(found);
      }
    }
  };

  const handleUnderglowSelect = (hex: string) => {
    HapticsManager.buttonTap();
    StorageManager.updateCarCustomization(activeCar.id, activeCar.color, hex);
    const updatedCars = StorageManager.getCars();
    setCars(updatedCars);
    const found = updatedCars.find(c => c.id === activeCar.id);
    if (found) {
      setActiveCar(found);
      if (engineRef.current) {
        engineRef.current.setCarConfig(found);
      }
    }
  };

  const handleSpoilerSelect = (spoiler: SpoilerStyle) => {
    HapticsManager.buttonTap();
    StorageManager.updateCarCustomization(activeCar.id, activeCar.color, activeCar.underglowColor, spoiler);
    const updatedCars = StorageManager.getCars();
    setCars(updatedCars);
    const found = updatedCars.find(c => c.id === activeCar.id);
    if (found) {
      setActiveCar(found);
      if (engineRef.current) {
        engineRef.current.setCarConfig(found);
      }
    }
  };

  const handleUpgradeStat = (stat: keyof CarUpgrades) => {
    const res = StorageManager.upgradeCarStat(activeCar.id, stat);
    if (res.success) {
      HapticsManager.nearMiss();
      audioManager.playCoinUnlock();
      const updatedCars = StorageManager.getCars();
      setCars(updatedCars);
      setStats(StorageManager.getStats());
      const found = updatedCars.find(c => c.id === activeCar.id);
      if (found) {
        setActiveCar(found);
        if (engineRef.current) {
          engineRef.current.setCarConfig(found);
        }
      }
    }
  };

  const handleSelectMode = (mode: GameMode) => {
    HapticsManager.buttonTap();
    setSelectedMode(mode);
    setStats(StorageManager.saveStats({ selectedMode: mode }));
    if (engineRef.current) {
      engineRef.current.setGameMode(mode);
    }
  };

  const handleTogglePause = useCallback(() => {
    if (!engineRef.current || gameState !== 'RACING') return;
    HapticsManager.buttonTap();
    const next = !engineRef.current.isPaused;
    engineRef.current.setPaused(next);
    setIsPaused(next);
  }, [gameState]);

  const handleCycleCamera = useCallback(() => {
    if (!engineRef.current) return;
    HapticsManager.buttonTap();
    const nextCam = engineRef.current.cycleCameraMode();
    setStats(StorageManager.saveStats({ cameraMode: nextCam }));
  }, []);

  const handleChangeQuality = (q: GraphicsQuality) => {
    setStats(StorageManager.saveStats({ graphicsQuality: q }));
    engineRef.current?.setGraphicsQuality(q);
  };

  const handleChangeCamera = (cam: CameraMode) => {
    setStats(StorageManager.saveStats({ cameraMode: cam }));
    engineRef.current?.setCameraMode(cam);
  };

  const handleToggleAutoGas = () => {
    const next = !stats.autoGasEnabled;
    setStats(StorageManager.saveStats({ autoGasEnabled: next }));
    engineRef.current?.setAutoGas(next);
  };

  const handleToggleSynthwave = () => {
    const next = !stats.synthwaveEnabled;
    setStats(StorageManager.saveStats({ synthwaveEnabled: next }));
    audioManager.setSynthwaveEnabled(next);
  };

  // Shared Zero-Lag Race Launcher: preloads active car + core traffic + compiles WebGL shaders before GO!
  const prepareAndStartRace = useCallback(async (isQuick: boolean) => {
    if (gameState === 'COUNTDOWN' || isLaunchingRaceRef.current) return;
    isLaunchingRaceRef.current = true;
    HapticsManager.buttonTap();
    audioManager.unlock();
    if (isQuick && document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(() => {});
    }

    const carToRace = activeCar.unlocked ? activeCar : (cars.find(c => c.unlocked) || cars[0]);
    if (carToRace.id !== activeCar.id) {
      setActiveCar(carToRace);
      const idx = cars.findIndex(c => c.id === carToRace.id);
      if (idx >= 0) setActiveCarIndex(idx);
    }
    StorageManager.saveStats({ selectedCarId: carToRace.id });

    setIsPaused(false);
    setGameState('COUNTDOWN');
    setCountdown(isQuick ? 1 : 3);
    audioManager.playCountdownBeep(false);

    const launchStart = performance.now();
    const modelPath = getModelPathForCarType(carToRace.type);

    let step2Timer: number | null = null;
    let step1Timer: number | null = null;
    if (!isQuick) {
      step2Timer = window.setTimeout(() => {
        setCountdown(2);
        audioManager.playCountdownBeep(false);
      }, 350);
      step1Timer = window.setTimeout(() => {
        setCountdown(1);
        audioManager.playCountdownBeep(false);
      }, 700);
    }

    let engine: Engine | null = engineRef.current;
    try {
      const [resolvedEngine] = await Promise.all([
        engine ? Promise.resolve(engine) : initEngineAsync(carToRace),
        Promise.race([
          Promise.all([
            PlayerCar.preloadModel(modelPath).catch(() => null),
            VehicleModelCache.preloadCoreTraffic().catch(() => null),
          ]),
          new Promise<void>((resolve) => setTimeout(resolve, 4500)),
        ]),
      ]);
      engine = resolvedEngine;
    } catch (err) {
      console.error('Failed to initialize engine for race:', err);
      if (step2Timer) clearTimeout(step2Timer);
      if (step1Timer) clearTimeout(step1Timer);
      isLaunchingRaceRef.current = false;
      return;
    }

    if (!engine) {
      console.warn('Game engine unavailable for race');
      if (step2Timer) clearTimeout(step2Timer);
      if (step1Timer) clearTimeout(step1Timer);
      isLaunchingRaceRef.current = false;
      return;
    }

    engine.setCarConfig(carToRace);
    engine.setTurntableMode(false);
    engine.setTrackEnvironment(selectedTrack);
    engine.setGameMode(selectedMode);

    // Let any resolved PlayerCar GLB promise attach to carRoot, then pre-compile WebGL shaders
    await new Promise<void>((r) => requestAnimationFrame(() => r()));
    engine.warmupForRace();

    const targetCountdownMs = isQuick ? 400 : 1050;
    const elapsedMs = performance.now() - launchStart;
    const remainingMs = Math.max(0, targetCountdownMs - elapsedMs);

    window.setTimeout(() => {
      if (step2Timer) clearTimeout(step2Timer);
      if (step1Timer) clearTimeout(step1Timer);
      setCountdown('GO!');
      audioManager.playCountdownBeep(true);
      if (engineRef.current) {
        engineRef.current.start();
      }
      if (tiltSteeringEnabled) {
        tiltManager.start();
        tiltManager.calibrate();
      } else {
        tiltManager.stop();
      }
      setGameState('RACING');
      isLaunchingRaceRef.current = false;
      window.setTimeout(() => setCountdown(null), 500);
    }, remainingMs);
  }, [activeCar, cars, selectedTrack, selectedMode, tiltSteeringEnabled, gameState, initEngineAsync]);

  // Instant 1-Tap Quick Race (Zero-Lag Pre-warmed Launch)
  const launchQuickRace = useCallback(() => {
    void prepareAndStartRace(true);
  }, [prepareAndStartRace]);

  // Step 3 -> Step 4: Launch Race with Snappy 3-2-1-GO! Countdown
  const launchCountdownAndRace = useCallback(() => {
    void prepareAndStartRace(false);
  }, [prepareAndStartRace]);

  // Sound Toggle
  const toggleAudio = useCallback(() => {
    HapticsManager.buttonTap();
    audioManager.unlock();
    const muted = audioManager.toggleMute();
    setIsMuted(muted);
  }, []);

  // Gyro Tilt Steering Mode Toggle
  const toggleTiltSteering = useCallback(async () => {
    HapticsManager.buttonTap();
    const nextState = !tiltSteeringEnabled;

    if (nextState) {
      const granted = await tiltManager.requestPermission();
      if (granted) {
        if (gameState === 'RACING') {
          tiltManager.start();
          tiltManager.calibrate();
        }
        setTiltSteeringEnabled(true);
        setStats(StorageManager.saveStats({ tiltSteeringEnabled: true }));
      } else {
        alert('Orientation sensors unavailable. Keeping touch buttons.');
      }
    } else {
      tiltManager.stop();
      if (engineRef.current) {
        engineRef.current.controls.steerAxis = 0;
      }
      setTiltSteeringEnabled(false);
      setStats(StorageManager.saveStats({ tiltSteeringEnabled: false }));
    }
  }, [tiltSteeringEnabled, gameState]);

  // Mobile Touch Controls Dispatcher
  const handleTouchControls = useCallback((changes: Partial<PlayerControls>) => {
    if (engineRef.current) {
      Object.assign(engineRef.current.controls, changes);
    }
  }, []);

  return (
    <div className="game-app-root">
      {/* 3D WebGL Canvas */}
      <canvas ref={canvasRef} className="webgl-canvas" />

      {/* Atmospheric Windshield Water Droplets & Lightning Flash */}
      <RainScreenOverlay
        isRaining={hud.weather === 'RAIN' && gameState === 'RACING'}
        isLightningFlashing={hud.isLightningFlashing}
      />

      {/* Over-The-Air Real-time Cloud Update Banner */}
      <UpdateNotification gameState={gameState} />

      {/* PWA 1-Tap Offline Standalone Game Installer (Hidden during race, countdown, and game over to keep screen clean) */}
      {gameState !== 'RACING' && gameState !== 'GAME_OVER' && gameState !== 'COUNTDOWN' && <InstallPrompt gameState={gameState} />}

      {/* Mobile Landscape Orientation Enforcement Overlay */}
      <RotatePhonePrompt />

      {/* =====================================================================
          STEP 1: 8K HERO SPLASH SCREEN ("Dhan-Dhan" Engine Roar + Quick Start)
          ===================================================================== */}
      {gameState === 'SPLASH' && (
        <div className="splash-screen-overlay">
          <picture className="splash-bg-picture">
            <source media="(max-width: 768px)" srcSet="./images/splash-hero-mobile.webp" type="image/webp" />
            <source srcSet="./images/splash-hero.webp" type="image/webp" />
            <img
              src="./images/splash-hero.webp"
              alt="Cyber Highway Hypercar"
              className="splash-bg-img"
              width="1920"
              height="1080"
              decoding="async"
              // @ts-expect-error fetchpriority supported in modern browsers
              fetchpriority="high"
            />
          </picture>
          <div className="splash-vignette" />

          <div className="splash-content-card">
            <h1 className="splash-title">
              VELOCITY <span className="highlight">X</span>
            </h1>
            <p className="splash-subtitle">NEXT-GEN HIGHWAY PURSUIT</p>

            {!splashTimerDone ? (
              <div className="splash-loading-wrapper">
                <div className="engine-rev-badge">
                  <Zap size={15} className="rev-icon" />
                  <span>STARTING V8 ENGINES...</span>
                </div>
                <div className="splash-progress-track">
                  <div className="splash-progress-fill" style={{ width: `${splashProgress}%` }} />
                </div>
                <span className="splash-hint">TAP ANYWHERE TO JUMP IN</span>
              </div>
            ) : (
              <div className="splash-actions-group">
                <button
                  className="splash-play-btn quick-race-btn"
                  onClick={launchQuickRace}
                  style={{
                    background: 'linear-gradient(135deg, #00f3ff 0%, #0077ff 100%)',
                    boxShadow: '0 0 24px rgba(0, 243, 255, 0.7)',
                    border: '1px solid #7df9ff',
                  }}
                >
                  <Play size={24} fill="currentColor" />
                  <span>⚡ QUICK RACE (INSTANT)</span>
                </button>

                <button
                  className="splash-play-btn"
                  onClick={handlePlayFromSplash}
                  style={{
                    background: 'rgba(15, 23, 42, 0.85)',
                    border: '1px solid rgba(255, 255, 255, 0.25)',
                    fontSize: '13px',
                    padding: '12px 18px',
                  }}
                >
                  <span>GARAGE & TRACKS</span>
                </button>

                <button
                  type="button"
                  className="splash-install-btn"
                  onClick={() => triggerGlobalAppInstall()}
                  title="Install Directly on Phone (Offline Flight Mode)"
                >
                  <Download size={16} />
                  <span>INSTALL APP</span>
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 2: TRACK SELECTION SCREEN (Tokyo Cyber Night vs Golden Daylight)
          ===================================================================== */}
      {gameState === 'SELECT_TRACK' && (
        <div className="track-select-overlay">
          <div className="select-modal-container">
            <span className="track-super-title">STEP 1 OF 2</span>
            <h2 className="select-screen-title">CHOOSE HIGHWAY ATMOSPHERE</h2>
            <p className="select-screen-desc">Select your high-speed expressway environment</p>

            <div className="track-cards-grid">
              {/* Card 1: Tokyo Cyber Night */}
              <div
                className={`track-card night-card ${selectedTrack === 'NIGHT' ? 'active' : ''}`}
                onClick={() => handleSelectTrack('NIGHT')}
              >
                <div className="track-card-badge">RECOMMENDED • AAA VIEW</div>
                <div className="track-icon-wrap night-icon-wrap">
                  <Moon size={36} />
                </div>
                <h3 className="track-name">TOKYO CYBER NIGHT</h3>
                <p className="track-sub">
                  Wet reflective expressway, glowing streetlights, Japanese neon billboards &amp; midnight rain atmosphere.
                </p>
                <div className="track-card-select-btn">
                  <span>SELECT NIGHT EXP-9</span>
                </div>
              </div>

              {/* Card 2: Golden Daylight Highway */}
              <div
                className={`track-card day-card ${selectedTrack === 'DAY' ? 'active' : ''}`}
                onClick={() => handleSelectTrack('DAY')}
              >
                <div className="track-card-badge">GOLDEN HOUR</div>
                <div className="track-icon-wrap day-icon-wrap">
                  <Sun size={36} />
                </div>
                <h3 className="track-name">GOLDEN DAYLIGHT</h3>
                <p className="track-sub">
                  Bright sunlit expressway, crisp long shadows, clear city skyline &amp; high daytime visibility.
                </p>
                <div className="track-card-select-btn">
                  <span>SELECT SUNNY CRUISE</span>
                </div>
              </div>
            </div>

            {/* Game Mode Selector */}
            <div className="mode-selector-strip">
              <span className="mode-strip-label">GAME MODE:</span>
              <div className="mode-pills-row">
                <button
                  type="button"
                  className={`mode-pill-btn ${selectedMode === 'PURSUIT' ? 'active' : ''}`}
                  onClick={() => handleSelectMode('PURSUIT')}
                >
                  🚨 PURSUIT (HEAT 1–5★)
                </button>
                <button
                  type="button"
                  className={`mode-pill-btn ${selectedMode === 'TWO_WAY' ? 'active' : ''}`}
                  onClick={() => handleSelectMode('TWO_WAY')}
                >
                  ↔️ TWO-WAY (2X ONCOMING)
                </button>
                <button
                  type="button"
                  className={`mode-pill-btn ${selectedMode === 'TIME_ATTACK' ? 'active' : ''}`}
                  onClick={() => handleSelectMode('TIME_ATTACK')}
                >
                  ⏱️ TIME ATTACK (60s)
                </button>
              </div>
            </div>

            <button
              className="back-step-btn"
              onClick={() => { HapticsManager.buttonTap(); setGameState('SPLASH'); }}
            >
              <ChevronLeft size={16} />
              <span>BACK TO TITLE</span>
            </button>
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 3: 3D CAR SHOWROOM & GARAGE (1 Free, Others Locked with Coins)
          ===================================================================== */}
      {gameState === 'SELECT_CAR' && (
        <div className="car-showroom-overlay">
          {/* Top Bar: Coin Balance & Back Button */}
          <div className="showroom-top-bar">
            <button
              className="showroom-back-btn"
              onClick={() => { HapticsManager.buttonTap(); setGameState('SELECT_TRACK'); }}
            >
              <ChevronLeft size={16} />
              <span>TRACKS</span>
            </button>

            <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
              <button
                type="button"
                className="showroom-back-btn"
                style={{ padding: '8px 12px' }}
                onClick={toggleAudio}
                title={isMuted ? "Unmute Sound" : "Mute Sound"}
                aria-label={isMuted ? "Unmute Sound" : "Mute Sound"}
              >
                {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
              </button>

              <button
                type="button"
                className="showroom-back-btn"
                style={{ padding: '8px 12px' }}
                onClick={() => setShowMissions(true)}
                title="Daily Missions"
                aria-label="Daily Missions"
              >
                <Target size={16} />
              </button>

              <button
                type="button"
                className="showroom-back-btn"
                style={{ padding: '8px 12px' }}
                onClick={() => setShowLeaderboard(true)}
                title="Leaderboard"
                aria-label="View Leaderboard"
              >
                <Trophy size={16} />
              </button>

              <div className="coin-display-showroom">
                <Coins size={17} className="coin-icon" />
                <span>{stats.coins.toLocaleString()} <small>COINS</small></span>
              </div>
            </div>
          </div>

          {/* Center Carousel Navigation Arrows */}
          <div className="showroom-nav-controls">
            <button className="showroom-arrow-btn prev" onClick={handlePrevCar} aria-label="Previous Hypercar">
              <ChevronLeft size={28} />
            </button>
            <button className="showroom-arrow-btn next" onClick={handleNextCar} aria-label="Next Hypercar">
              <ChevronRight size={28} />
            </button>
          </div>

          {/* Bottom Card: Car Details, Stats, Mode, Steering & VISUAL / TUNING Tabs */}
          <div className="showroom-bottom-dock">
            <div className="showroom-car-meta">
              <div className="car-name-row">
                <span className="car-brand-tag">HYPERCAR SHOWROOM</span>
                <h3 className="showroom-car-name">{activeCar.name}</h3>

                {/* Quick Tab Switcher: VISUAL vs TUNING */}
                <div className="showroom-tabs-bar">
                  <button
                    type="button"
                    className={`showroom-tab-btn ${showroomTab === 'VISUAL' ? 'active' : ''}`}
                    onClick={() => { HapticsManager.buttonTap(); setShowroomTab('VISUAL'); }}
                  >
                    <Palette size={12} /> STYLE &amp; MODE
                  </button>
                  <button
                    type="button"
                    className={`showroom-tab-btn ${showroomTab === 'TUNING' ? 'active' : ''}`}
                    onClick={() => { HapticsManager.buttonTap(); setShowroomTab('TUNING'); }}
                  >
                    <Wrench size={12} /> TUNING UPGRADES
                  </button>
                </div>
              </div>

              {/* Effective Performance Stats */}
              {(() => {
                const eff = getEffectiveCarStats(activeCar);
                return (
                  <div className="showroom-stats-row">
                    <div className="spec-item">
                      <Gauge size={13} />
                      <span>TOP SPEED</span>
                      <strong>{eff.topSpeedKmh} <small>KM/H</small></strong>
                    </div>
                    <div className="spec-item">
                      <Zap size={13} />
                      <span>NOS MAX</span>
                      <strong>{eff.nitroMaxSpeedKmh} <small>KM/H</small></strong>
                    </div>
                    <div className="spec-item">
                      <Shield size={13} />
                      <span>ARMOR HP</span>
                      <strong>{eff.maxHp} <small>HP</small></strong>
                    </div>
                  </div>
                );
              })()}

              {showroomTab === 'VISUAL' ? (
                <>
                  {/* Mode + Steering + Auto-Gas Compact Controls */}
                  <div className="showroom-steering-selector">
                    <div className="steering-toggle-capsule">
                      {(['PURSUIT', 'TWO_WAY', 'TIME_ATTACK'] as GameMode[]).map((m) => (
                        <button
                          key={m}
                          type="button"
                          className={`steer-opt-btn ${selectedMode === m ? 'active' : ''}`}
                          onClick={() => handleSelectMode(m)}
                        >
                          <span>{m === 'PURSUIT' ? '🚨 PURSUIT' : m === 'TWO_WAY' ? '↔️ 2-WAY' : '⏱️ SPRINT'}</span>
                        </button>
                      ))}
                    </div>

                    <div className="steering-toggle-capsule">
                      <button
                        type="button"
                        className={`steer-opt-btn ${!tiltSteeringEnabled ? 'active' : ''}`}
                        onClick={() => {
                          if (tiltSteeringEnabled) toggleTiltSteering();
                        }}
                      >
                        <span>TOUCH</span>
                      </button>
                      <button
                        type="button"
                        className={`steer-opt-btn ${tiltSteeringEnabled ? 'active' : ''}`}
                        onClick={() => {
                          if (!tiltSteeringEnabled) toggleTiltSteering();
                        }}
                      >
                        <Smartphone size={12} />
                        <span>TILT</span>
                      </button>
                      <button
                        type="button"
                        className={`steer-opt-btn ${stats.autoGasEnabled ? 'active' : ''}`}
                        onClick={() => {
                          HapticsManager.buttonTap();
                          handleToggleAutoGas();
                        }}
                      >
                        <span>AUTO-GAS</span>
                      </button>
                    </div>
                  </div>

                  {/* Supercar Paint, Neon Underglow & Aero Spoiler */}
                  <div className="showroom-customizer-row">
                    <div className="customizer-group">
                      <span className="customizer-label">PAINT:</span>
                      <div className="color-swatches">
                        {PAINT_COLORS.map(c => (
                          <button
                            key={c.hex}
                            type="button"
                            className={`color-swatch-btn ${activeCar.color.toLowerCase() === c.hex.toLowerCase() ? 'active' : ''}`}
                            style={{ backgroundColor: c.hex }}
                            onClick={() => handlePaintSelect(c.hex)}
                            title={c.name}
                            aria-label={`Select paint ${c.name}`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="customizer-group">
                      <span className="customizer-label">NEON:</span>
                      <div className="color-swatches">
                        {UNDERGLOW_COLORS.map(u => (
                          <button
                            key={u.hex}
                            type="button"
                            className={`color-swatch-btn ${activeCar.underglowColor.toLowerCase() === u.hex.toLowerCase() ? 'active' : ''}`}
                            style={{ backgroundColor: u.hex, boxShadow: `0 0 8px ${u.hex}` }}
                            onClick={() => handleUnderglowSelect(u.hex)}
                            title={u.name}
                            aria-label={`Select underglow ${u.name}`}
                          />
                        ))}
                      </div>
                    </div>

                    <div className="customizer-group">
                      <span className="customizer-label">WING:</span>
                      <div className="spoiler-pills">
                        {(['none', 'ducktail', 'gt'] as SpoilerStyle[]).map(sp => (
                          <button
                            key={sp}
                            type="button"
                            className={`spoiler-pill-btn ${(activeCar.spoilerStyle || 'none') === sp ? 'active' : ''}`}
                            onClick={() => handleSpoilerSelect(sp)}
                          >
                            {sp.toUpperCase()}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              ) : (
                /* TUNING UPGRADES GRID (Lv 1-5) */
                <div className="tuning-upgrades-grid">
                  {([
                    { key: 'engine', label: 'ENGINE' },
                    { key: 'nitro', label: 'NITRO' },
                    { key: 'handling', label: 'HANDLING' },
                    { key: 'armor', label: 'ARMOR' },
                  ] as const).map((item) => {
                    const lvl = activeCar.upgrades?.[item.key] ?? 1;
                    const cost = getUpgradeCost(lvl);
                    const maxed = lvl >= 5;
                    const canAfford = activeCar.unlocked && !maxed && stats.coins >= cost;
                    return (
                      <div key={item.key} className="tuning-card">
                        <div className="tuning-card-top">
                          <span className="tuning-name">{item.label}</span>
                          <span className="tuning-lvl">LV {lvl}/5</span>
                        </div>
                        <div className="tuning-pips">
                          {[1, 2, 3, 4, 5].map(n => (
                            <span key={n} className={`tuning-pip ${n <= lvl ? 'filled' : ''}`} />
                          ))}
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          className={`tuning-upgrade-btn ${maxed ? 'maxed' : canAfford ? 'ready' : 'locked'}`}
                          onClick={() => handleUpgradeStat(item.key)}
                        >
                          <ArrowUpCircle size={12} />
                          <span>{maxed ? 'MAXED' : `${cost}`}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Action Button: UNLOCK or START RACE */}
            <div className="showroom-actions-col">
              {!activeCar.unlocked ? (
                <button
                  className={`showroom-action-btn unlock-btn ${stats.coins >= activeCar.price ? 'can-afford' : 'disabled'}`}
                  disabled={stats.coins < activeCar.price}
                  onClick={() => handleUnlockCar(activeCar.id)}
                >
                  <Lock size={20} />
                  <span>UNLOCK FOR {activeCar.price.toLocaleString()} COINS</span>
                </button>
              ) : (
                <button className="showroom-action-btn start-race-btn" onClick={launchCountdownAndRace}>
                  <Play size={24} fill="currentColor" />
                  <span>START RACE</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 4: 3-2-1-GO! COUNTDOWN OVERLAY
          ===================================================================== */}
      {gameState === 'COUNTDOWN' && countdown !== null && (
        <div className="countdown-overlay">
          <div className={`countdown-digits ${countdown === 'GO!' ? 'go-text' : ''}`}>
            {countdown}
          </div>
        </div>
      )}

      {/* =====================================================================
          STEP 5: RACING HUD & ERGONOMIC CONTROLS (Zero-Overlap, Head-Hidden)
          ===================================================================== */}
      {gameState === 'RACING' && (
        <>
          {/* Tactical Rearview Mirror (Isolated at Top-Center) */}
          <RearviewMirror
            pursuitActive={hud.pursuitActive}
            policeDistance={hud.policeDistance}
            alertIntensity={hud.pursuitAlertIntensity}
          />

          {/* Symmetrical Left/Right Top Stats & Bottom Corner Speedometer */}
          <MobileHUD
            hud={hud}
            nearMissAlert={nearMissAlert}
            evadedBonus={evadedBonus}
            actionBanner={actionBanner}
            onToggleWeather={() => engineRef.current?.toggleWeather()}
            onToggleAudio={toggleAudio}
            onCycleCamera={handleCycleCamera}
            onPause={handleTogglePause}
            isMuted={isMuted}
          />

          {/* Milestone Founder Gantry Toast (Every 1,000m) */}
          {founderMilestoneAlert && (
            <div className="founder-milestone-banner">
              <div className="founder-milestone-tag">HIGHWAY MILESTONE</div>
              <div className="founder-milestone-title">{founderMilestoneAlert}</div>
              <div className="founder-milestone-sub">OFFICIAL ARCHITECT • INDRAJIT KUMAR</div>
            </div>
          )}

          {/* Smart Device Adaptive Touch Controls */}
          <MobileControls
            onControlsChange={handleTouchControls}
            nitroPercent={hud.nitroPercent}
            isNitroActive={engineRef.current?.playerCar.isNitroActive || false}
            tiltSteeringEnabled={tiltSteeringEnabled}
            autoGasEnabled={stats.autoGasEnabled}
            tiltAngle={hud.tiltAngle}
            steerAxis={hud.steerAxis}
            onCalibrateTilt={() => tiltManager.calibrate()}
            onToggleTiltMode={toggleTiltSteering}
          />
        </>
      )}

      {/* Lazy Loaded Modals */}
      <Suspense fallback={null}>
        {gameState === 'RACING' && isPaused && (
          <PauseModal
            graphicsQuality={stats.graphicsQuality}
            cameraMode={stats.cameraMode}
            autoGasEnabled={stats.autoGasEnabled}
            synthwaveEnabled={stats.synthwaveEnabled}
            audioVolume={stats.audioVolume}
            sfxVolume={stats.sfxVolume}
            onResume={handleTogglePause}
            onRestart={() => {
              setIsPaused(false);
              launchQuickRace();
            }}
            onExitToGarage={() => {
              setIsPaused(false);
              engineRef.current?.stop();
              setGameState('SELECT_CAR');
            }}
            onChangeQuality={handleChangeQuality}
            onChangeCamera={handleChangeCamera}
            onToggleAutoGas={handleToggleAutoGas}
            onToggleSynthwave={handleToggleSynthwave}
            onChangeAudioVolume={(v) => {
              setStats(StorageManager.saveStats({ audioVolume: v }));
              audioManager.setVolume(v);
            }}
            onChangeSfxVolume={(v) => {
              setStats(StorageManager.saveStats({ sfxVolume: v }));
              audioManager.setSfxVolume(v);
            }}
          />
        )}

        {gameState === 'GAME_OVER' && summary && (
          <GameOverModal
            summary={summary}
            onRestart={launchQuickRace}
            onOpenGarage={() => setGameState('SELECT_CAR')}
            onOpenTracks={() => setGameState('SELECT_TRACK')}
            onOpenLeaderboard={() => setShowLeaderboard(true)}
            onOpenMissions={() => setShowMissions(true)}
          />
        )}

        {showMissions && (
          <MissionsModal
            onClose={() => setShowMissions(false)}
            onCoinsUpdated={(newCoins) => setStats(prev => ({ ...prev, coins: newCoins }))}
          />
        )}

        {showLeaderboard && (
          <LeaderboardModal onClose={() => setShowLeaderboard(false)} />
        )}
      </Suspense>
    </div>
  );
};

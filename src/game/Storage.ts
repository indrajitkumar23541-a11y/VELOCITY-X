// VELOCITY X - Offline Local Storage, Save System, Tuning, Daily Missions & Leaderboard
export type GameMode = 'PURSUIT' | 'TWO_WAY' | 'TIME_ATTACK';
export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';
export type CameraMode = 'CHASE' | 'HOOD' | 'FAR';
export type SpoilerStyle = 'none' | 'gt' | 'ducktail';

export interface CarUpgrades {
  engine: number;   // 1..5
  nitro: number;    // 1..5
  handling: number; // 1..5
  armor: number;    // 1..5
}

export interface CarConfig {
  id: string;
  name: string;
  type: 'roadster' | 'gt' | 'muscle' | 'gemera' | 'regera' | 'agera';
  price: number;
  unlocked: boolean;
  topSpeedKmh: number;
  acceleration: number;
  handling: number;
  armor: number;
  color: string;
  underglowColor: string;
  spoilerStyle?: SpoilerStyle;
  upgrades?: CarUpgrades;
}

export interface GameStats {
  highScore: number;
  coins: number;
  totalNearMisses: number;
  totalPoliceEvaded: number;
  selectedCarId: string;
  audioVolume: number;
  sfxVolume: number;
  hapticsEnabled: boolean;
  tiltSteeringEnabled: boolean;
  autoGasEnabled: boolean;
  synthwaveEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  cameraMode: CameraMode;
  selectedMode: GameMode;
  bestTopSpeedKmh: number;
  playerCallsign: string;
}

export interface LeaderboardEntry {
  id: string;
  rank?: number;
  callsign: string;
  score: number;
  distanceMeters: number;
  policeEvaded: number;
  carName: string;
  date: string;
  mode?: GameMode;
  topSpeedKmh?: number;
  isPlayer?: boolean;
}

export type MissionMetric =
  | 'NEAR_MISSES'
  | 'DISTANCE_M'
  | 'POLICE_EVADED'
  | 'TOP_SPEED'
  | 'PICKUPS'
  | 'SPEED_TRAPS'
  | 'RAIN_DISTANCE_M'
  | 'WRONG_WAY_M';

export interface DailyMission {
  id: string;
  title: string;
  description: string;
  metric: MissionMetric;
  target: number;
  progress: number;
  rewardCoins: number;
  claimed: boolean;
}

export interface DailyMissionsState {
  dateKey: string;
  missions: DailyMission[];
}

export interface RunMissionDelta {
  nearMisses: number;
  distanceMeters: number;
  policeEvaded: number;
  topSpeedKmh: number;
  pickups: number;
  speedTraps: number;
  rainDistanceMeters: number;
  wrongWayMeters: number;
}

const DEFAULT_UPGRADES: CarUpgrades = {
  engine: 1,
  nitro: 1,
  handling: 1,
  armor: 1,
};

const DEFAULT_CARS: CarConfig[] = [
  {
    id: 'apex_roadster',
    name: 'Porsche 911 Carrera 4S',
    type: 'roadster',
    price: 0,
    unlocked: true,
    topSpeedKmh: 290,
    acceleration: 9.6,
    handling: 9.7,
    armor: 7.2,
    color: '#d61a1a', // Guards Red
    underglowColor: '#ff2200',
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  },
  {
    id: 'veloce_gt',
    name: 'Lamborghini Aventador LP700',
    type: 'gt',
    price: 3500,
    unlocked: false,
    topSpeedKmh: 335,
    acceleration: 9.9,
    handling: 9.2,
    armor: 7.8,
    color: '#e59500', // Arancio Atlas Hypercar Gold-Amber
    underglowColor: '#ff8800',
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  },
  {
    id: 'titan_v8',
    name: 'Ferrari F8 Tributo',
    type: 'muscle',
    price: 5000,
    unlocked: false,
    topSpeedKmh: 325,
    acceleration: 9.8,
    handling: 9.0,
    armor: 8.5,
    color: '#0055ff', // French Racing Blue / Modena
    underglowColor: '#00d4ff',
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  },
  {
    id: 'koenigsegg_gemera',
    name: 'Koenigsegg Gemera',
    type: 'gemera',
    price: 6500,
    unlocked: false,
    topSpeedKmh: 385,
    acceleration: 9.8,
    handling: 9.4,
    armor: 8.2,
    color: '#222831', // Sleek Liquid Graphite
    underglowColor: '#00f3ff', // Cyan Neon
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  },
  {
    id: 'koenigsegg_regera',
    name: 'Koenigsegg Regera',
    type: 'regera',
    price: 8000,
    unlocked: false,
    topSpeedKmh: 410,
    acceleration: 9.9,
    handling: 9.6,
    armor: 8.6,
    color: '#ff0044', // Crimson Flare
    underglowColor: '#ff0088', // Magenta Neon
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  },
  {
    id: 'koenigsegg_agera',
    name: 'Koenigsegg Agera RS',
    type: 'agera',
    price: 9500,
    unlocked: false,
    topSpeedKmh: 445,
    acceleration: 10.0,
    handling: 9.8,
    armor: 9.0,
    color: '#e6c300', // Liquid Gold
    underglowColor: '#ffaa00', // Solar Amber
    spoilerStyle: 'none',
    upgrades: { ...DEFAULT_UPGRADES },
  }
];

const DEFAULT_STATS: GameStats = {
  highScore: 0,
  coins: 500, // starting bonus
  totalNearMisses: 0,
  totalPoliceEvaded: 0,
  selectedCarId: 'apex_roadster',
  audioVolume: 0.8,
  sfxVolume: 0.9,
  hapticsEnabled: true,
  tiltSteeringEnabled: false,
  autoGasEnabled: false,
  synthwaveEnabled: true,
  graphicsQuality: 'MEDIUM',
  cameraMode: 'CHASE',
  selectedMode: 'PURSUIT',
  bestTopSpeedKmh: 0,
  playerCallsign: 'VIPER_01',
};

const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [
  { id: 'lb_1', callsign: 'CYBER_GHOST', score: 98450, distanceMeters: 12400, policeEvaded: 8, carName: 'Koenigsegg Agera RS', mode: 'PURSUIT', topSpeedKmh: 448, date: 'SEP 20' },
  { id: 'lb_2', callsign: 'NEO_VIPER', score: 84200, distanceMeters: 9850, policeEvaded: 6, carName: 'Koenigsegg Regera', mode: 'TWO_WAY', topSpeedKmh: 415, date: 'SEP 19' },
  { id: 'lb_3', callsign: 'TITAN_WARLORD', score: 71900, distanceMeters: 8200, policeEvaded: 5, carName: 'Ferrari F8 Tributo', mode: 'PURSUIT', topSpeedKmh: 356, date: 'SEP 18' },
  { id: 'lb_4', callsign: 'NIGHT_STALKER', score: 58600, distanceMeters: 6900, policeEvaded: 4, carName: 'Lamborghini Aventador LP700', mode: 'TWO_WAY', topSpeedKmh: 344, date: 'SEP 17' },
  { id: 'lb_5', callsign: 'INDRAJIT_X', score: 48500, distanceMeters: 5600, policeEvaded: 3, carName: 'Porsche 911 Carrera 4S', mode: 'TIME_ATTACK', topSpeedKmh: 318, date: 'SEP 16' },
  { id: 'lb_6', callsign: 'SYNTH_PULSE', score: 38200, distanceMeters: 4400, policeEvaded: 2, carName: 'Koenigsegg Gemera', mode: 'PURSUIT', topSpeedKmh: 392, date: 'SEP 15' },
  { id: 'lb_7', callsign: 'DRIFT_SPECTRE', score: 29400, distanceMeters: 3300, policeEvaded: 2, carName: 'Ferrari F8 Tributo', mode: 'TIME_ATTACK', topSpeedKmh: 332, date: 'SEP 14' },
  { id: 'lb_8', callsign: 'BLADE_RUNNER', score: 21600, distanceMeters: 2500, policeEvaded: 1, carName: 'Porsche 911 Carrera 4S', mode: 'PURSUIT', topSpeedKmh: 298, date: 'SEP 12' },
  { id: 'lb_9', callsign: 'ZERO_COOL', score: 15300, distanceMeters: 1800, policeEvaded: 1, carName: 'Porsche 911 Carrera 4S', mode: 'TWO_WAY', topSpeedKmh: 285, date: 'SEP 10' },
  { id: 'lb_10', callsign: 'HIGHWAY_COP', score: 9200, distanceMeters: 1200, policeEvaded: 0, carName: 'Ferrari F8 Tributo', mode: 'PURSUIT', topSpeedKmh: 274, date: 'SEP 08' },
];

const MISSION_TEMPLATES: Omit<DailyMission, 'progress' | 'claimed'>[] = [
  { id: 'm_nearmiss', title: 'Apex Weaver', description: 'Execute 12 Near-Misses', metric: 'NEAR_MISSES', target: 12, rewardCoins: 450 },
  { id: 'm_distance', title: 'Midnight Sprinter', description: 'Cover 5,000m on highway', metric: 'DISTANCE_M', target: 5000, rewardCoins: 500 },
  { id: 'm_police', title: 'Ghost Protocol', description: 'Evade Police 2 times', metric: 'POLICE_EVADED', target: 2, rewardCoins: 750 },
  { id: 'm_speed', title: 'Mach Velocity', description: 'Hit 320 KM/H in a run', metric: 'TOP_SPEED', target: 320, rewardCoins: 550 },
  { id: 'm_pickups', title: 'Supply Runner', description: 'Collect 8 Highway Pickups', metric: 'PICKUPS', target: 8, rewardCoins: 400 },
  { id: 'm_traps', title: 'Radar Phantom', description: 'Trigger 3 Speed Traps >220 KM/H', metric: 'SPEED_TRAPS', target: 3, rewardCoins: 600 },
  { id: 'm_rain', title: 'Storm Chaser', description: 'Drive 2,000m in Cyber Rain', metric: 'RAIN_DISTANCE_M', target: 2000, rewardCoins: 650 },
  { id: 'm_wrongway', title: 'Daredevil Lane', description: 'Drive 1,200m in Wrong-Way', metric: 'WRONG_WAY_M', target: 1200, rewardCoins: 700 },
];

const STATS_KEY = 'velocity_x_stats';
const CARS_KEY = 'velocity_x_cars';
const LEADERBOARD_KEY = 'velocity_x_leaderboard';
const MISSIONS_KEY = 'velocity_x_daily_missions';

export function getUpgradeCost(currentLevel: number): number {
  return currentLevel * 450;
}

export function getEffectiveCarStats(car: CarConfig): {
  topSpeedKmh: number;
  nitroMaxSpeedKmh: number;
  accelMultiplier: number;
  handlingMultiplier: number;
  maxHp: number;
} {
  const upg = car.upgrades || DEFAULT_UPGRADES;
  const topSpeedKmh = car.topSpeedKmh + (upg.engine - 1) * 14;
  const nitroBoostFactor = 1.22 + (upg.nitro - 1) * 0.035;
  const accelMultiplier = 1 + (upg.engine - 1) * 0.09;
  const handlingMultiplier = 1 + (upg.handling - 1) * 0.08;
  const maxHp = Math.round(70 + car.armor * 6 + (upg.armor - 1) * 20);
  return {
    topSpeedKmh,
    nitroMaxSpeedKmh: Math.round(topSpeedKmh * nitroBoostFactor),
    accelMultiplier,
    handlingMultiplier,
    maxHp,
  };
}

export class StorageManager {
  static getStats(): GameStats {
    try {
      const data = localStorage.getItem(STATS_KEY);
      if (data) {
        return { ...DEFAULT_STATS, ...JSON.parse(data) };
      }
    } catch {
      // ignore
    }
    return { ...DEFAULT_STATS };
  }

  static saveStats(stats: Partial<GameStats>): GameStats {
    const current = this.getStats();
    const updated = { ...current, ...stats };
    if (typeof updated.playerCallsign === 'string') {
      updated.playerCallsign = updated.playerCallsign.trim().replace(/[^A-Za-z0-9_\-\s]/g, '').slice(0, 16) || 'VIPER_01';
    }
    try {
      localStorage.setItem(STATS_KEY, JSON.stringify(updated));
    } catch {
      // ignore
    }
    return updated;
  }

  static getCars(): CarConfig[] {
    try {
      const data = localStorage.getItem(CARS_KEY);
      if (data) {
        const parsed = JSON.parse(data);
        if (Array.isArray(parsed)) {
          return DEFAULT_CARS.map(dc => {
            const found = parsed.find((p: any) => p && typeof p === 'object' && p.id === dc.id);
            if (found) {
              const color = found.color || dc.color;
              const underglowColor = found.underglowColor || dc.underglowColor;
              const upg = found.upgrades && typeof found.upgrades === 'object'
                ? {
                    engine: Math.min(5, Math.max(1, Number(found.upgrades.engine) || 1)),
                    nitro: Math.min(5, Math.max(1, Number(found.upgrades.nitro) || 1)),
                    handling: Math.min(5, Math.max(1, Number(found.upgrades.handling) || 1)),
                    armor: Math.min(5, Math.max(1, Number(found.upgrades.armor) || 1)),
                  }
                : { ...DEFAULT_UPGRADES };
              const spoilerStyle: SpoilerStyle =
                found.spoilerStyle === 'gt' || found.spoilerStyle === 'ducktail' ? found.spoilerStyle : 'none';
              return {
                ...dc,
                unlocked: typeof found.unlocked === 'boolean' ? found.unlocked : dc.unlocked,
                color,
                underglowColor,
                spoilerStyle,
                upgrades: upg,
              };
            }
            return { ...dc, upgrades: { ...DEFAULT_UPGRADES } };
          });
        }
      }
    } catch {
      // ignore
    }
    return DEFAULT_CARS.map(c => ({ ...c, upgrades: { ...DEFAULT_UPGRADES } }));
  }

  static saveCars(cars: CarConfig[]): void {
    try {
      localStorage.setItem(CARS_KEY, JSON.stringify(cars));
    } catch {
      // ignore
    }
  }

  static unlockCar(carId: string): boolean {
    const stats = this.getStats();
    const cars = this.getCars();
    const car = cars.find(c => c.id === carId);

    if (car && !car.unlocked && stats.coins >= car.price) {
      stats.coins -= car.price;
      car.unlocked = true;
      this.saveStats(stats);
      this.saveCars(cars);
      return true;
    }
    return false;
  }

  static upgradeCarStat(carId: string, stat: keyof CarUpgrades): { success: boolean; newLevel: number; remainingCoins: number } {
    const stats = this.getStats();
    const cars = this.getCars();
    const car = cars.find(c => c.id === carId);
    if (!car || !car.unlocked) {
      return { success: false, newLevel: 1, remainingCoins: stats.coins };
    }
    const upgrades = car.upgrades ? { ...car.upgrades } : { ...DEFAULT_UPGRADES };
    const currentLevel = upgrades[stat];
    if (currentLevel >= 5) {
      return { success: false, newLevel: 5, remainingCoins: stats.coins };
    }
    const cost = getUpgradeCost(currentLevel);
    if (stats.coins < cost) {
      return { success: false, newLevel: currentLevel, remainingCoins: stats.coins };
    }
    stats.coins -= cost;
    upgrades[stat] = currentLevel + 1;
    car.upgrades = upgrades;
    this.saveStats({ coins: stats.coins });
    this.saveCars(cars);
    return { success: true, newLevel: upgrades[stat], remainingCoins: stats.coins };
  }

  static updateCarCustomization(
    carId: string,
    color: string,
    underglowColor: string,
    spoilerStyle?: SpoilerStyle
  ): void {
    const cars = this.getCars();
    const car = cars.find(c => c.id === carId);
    if (car) {
      car.color = color;
      car.underglowColor = underglowColor;
      if (spoilerStyle !== undefined) {
        car.spoilerStyle = spoilerStyle;
      }
      this.saveCars(cars);
    }
  }

  // Daily Missions System (3 deterministic daily challenges per calendar date)
  private static generateDailyMissions(dateKey: string): DailyMissionsState {
    let seed = 0;
    for (let i = 0; i < dateKey.length; i++) {
      seed = (seed * 31 + dateKey.charCodeAt(i)) >>> 0;
    }
    const pool = [...MISSION_TEMPLATES];
    const picked: DailyMission[] = [];
    for (let i = 0; i < 3 && pool.length > 0; i++) {
      const idx = (seed + i * 7) % pool.length;
      const tpl = pool.splice(idx, 1)[0];
      picked.push({
        ...tpl,
        progress: 0,
        claimed: false,
      });
    }
    return { dateKey, missions: picked };
  }

  static getDailyMissions(): DailyMissionsState {
    const todayKey = new Date().toISOString().slice(0, 10);
    try {
      const raw = localStorage.getItem(MISSIONS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as DailyMissionsState;
        if (parsed && parsed.dateKey === todayKey && Array.isArray(parsed.missions) && parsed.missions.length === 3) {
          return parsed;
        }
      }
    } catch {
      // ignore
    }
    const fresh = this.generateDailyMissions(todayKey);
    try {
      localStorage.setItem(MISSIONS_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
    return fresh;
  }

  static updateDailyMissionsProgress(delta: RunMissionDelta): { state: DailyMissionsState; newlyCompletedCount: number } {
    const state = this.getDailyMissions();
    let newlyCompletedCount = 0;

    for (const m of state.missions) {
      const wasDone = m.progress >= m.target;
      switch (m.metric) {
        case 'NEAR_MISSES':
          m.progress = Math.min(m.target, m.progress + delta.nearMisses);
          break;
        case 'DISTANCE_M':
          m.progress = Math.min(m.target, m.progress + Math.floor(delta.distanceMeters));
          break;
        case 'POLICE_EVADED':
          m.progress = Math.min(m.target, m.progress + delta.policeEvaded);
          break;
        case 'TOP_SPEED':
          m.progress = Math.min(m.target, Math.max(m.progress, Math.floor(delta.topSpeedKmh)));
          break;
        case 'PICKUPS':
          m.progress = Math.min(m.target, m.progress + delta.pickups);
          break;
        case 'SPEED_TRAPS':
          m.progress = Math.min(m.target, m.progress + delta.speedTraps);
          break;
        case 'RAIN_DISTANCE_M':
          m.progress = Math.min(m.target, m.progress + Math.floor(delta.rainDistanceMeters));
          break;
        case 'WRONG_WAY_M':
          m.progress = Math.min(m.target, m.progress + Math.floor(delta.wrongWayMeters));
          break;
      }
      if (!wasDone && m.progress >= m.target) {
        newlyCompletedCount++;
      }
    }

    try {
      localStorage.setItem(MISSIONS_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }

    return { state, newlyCompletedCount };
  }

  static claimDailyMission(missionId: string): { claimed: boolean; reward: number; coins: number; state: DailyMissionsState } {
    const state = this.getDailyMissions();
    const stats = this.getStats();
    const m = state.missions.find(item => item.id === missionId);
    if (!m || m.claimed || m.progress < m.target) {
      return { claimed: false, reward: 0, coins: stats.coins, state };
    }
    m.claimed = true;
    const updatedStats = this.saveStats({ coins: stats.coins + m.rewardCoins });
    try {
      localStorage.setItem(MISSIONS_KEY, JSON.stringify(state));
    } catch {
      // ignore
    }
    return { claimed: true, reward: m.rewardCoins, coins: updatedStats.coins, state };
  }

  // Leaderboard Persistence + Mode Filtering & Cloud-Ready Sync
  static getLeaderboard(modeFilter?: GameMode | 'ALL'): LeaderboardEntry[] {
    let entries: LeaderboardEntry[] = DEFAULT_LEADERBOARD.map(e => ({ ...e }));
    try {
      const data = localStorage.getItem(LEADERBOARD_KEY);
      if (data) {
        const list = JSON.parse(data);
        if (Array.isArray(list) && list.length > 0) {
          entries = list;
        }
      }
    } catch {
      // ignore
    }
    const filtered = modeFilter && modeFilter !== 'ALL'
      ? entries.filter(e => (e.mode || 'PURSUIT') === modeFilter)
      : entries;
    return filtered.sort((a, b) => b.score - a.score).slice(0, 15);
  }

  static addLeaderboardScore(entry: Omit<LeaderboardEntry, 'id'>): LeaderboardEntry[] {
    const current = this.getLeaderboard('ALL');
    const sanitizedCallsign = (entry.callsign || 'VIPER_01')
      .trim()
      .replace(/[^A-Za-z0-9_\-\s]/g, '')
      .slice(0, 16) || 'VIPER_01';

    const newEntry: LeaderboardEntry = {
      ...entry,
      callsign: sanitizedCallsign,
      id: 'lb_' + Date.now(),
      isPlayer: true,
    };

    const combined = [...current, newEntry];
    const sorted = combined.sort((a, b) => b.score - a.score).slice(0, 25);

    try {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(sorted));
    } catch {
      // ignore
    }

    return sorted;
  }

  static async syncOnlineLeaderboard(): Promise<{ synced: boolean; entries: LeaderboardEntry[] }> {
    const localEntries = this.getLeaderboard('ALL');
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: false, entries: localEntries };
    }
    try {
      // Optional cloud endpoint override (zero external dependency when unconfigured)
      const endpoint = (window as unknown as { __VELOCITY_LEADERBOARD_URL__?: string }).__VELOCITY_LEADERBOARD_URL__;
      if (!endpoint) {
        return { synced: false, entries: localEntries };
      }
      const res = await fetch(endpoint, { method: 'GET', cache: 'no-store' });
      if (!res.ok) return { synced: false, entries: localEntries };
      const remote = (await res.json()) as LeaderboardEntry[];
      if (!Array.isArray(remote)) return { synced: false, entries: localEntries };
      const mergedMap = new Map<string, LeaderboardEntry>();
      for (const e of [...localEntries, ...remote]) {
        if (e && e.id) mergedMap.set(e.id, e);
      }
      const merged = Array.from(mergedMap.values()).sort((a, b) => b.score - a.score).slice(0, 25);
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(merged));
      return { synced: true, entries: merged };
    } catch {
      return { synced: false, entries: localEntries };
    }
  }
}

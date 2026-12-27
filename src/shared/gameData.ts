// Shared types, constants, balance tables, and derived-stat math
// Used by both the authoritative WebSocket server and the client HUD/renderer.

export const MAP_WIDTH = 5000;
export const MAP_HEIGHT = 5000;
export const BASE_X = 1200;
export const BASE_Y = 1200;
export const SAFE_ZONE_RADIUS = 420;
export const PORTAL_X = MAP_WIDTH - BASE_X; // 3800
export const PORTAL_Y = MAP_HEIGHT - BASE_Y; // 3800
export const PORTAL_RADIUS = 230;
export const RADAR_RANGE = 1150;
export const BASE_LASER_RANGE = 390;
export const MISSILE_RANGE_BONUS = 75;
export const BASE_FIRE_RATE_MS = 560;
export const BASE_MISSILE_COOLDOWN_MS = 5200;
export const SKILL_RESET_COST_STARS = 75;
export const MAX_DRONES = 8;

export type DroneType = 'coin' | 'star';

export interface DroneDef {
  type: DroneType;
  name: string;
  desc: string;
  currency: Currency;
  baseCost: number;
  costMult: number;
  bonusDamage: number;
  bonusShield: number;
}

export const DRONE_DEFS: Record<DroneType, DroneDef> = {
  coin: {
    type: 'coin',
    name: 'Drone Órbita',
    desc: 'Drone simples de apoio. Concede um pequeno bônus de dano aos lasers.',
    currency: 'coins',
    baseCost: 100000,
    costMult: 2.0,
    bonusDamage: 18,
    bonusShield: 0,
  },
  star: {
    type: 'star',
    name: 'Drone Estelar',
    desc: 'Drone de elite (somente Stars). Mais dano de laser e escudo extra.',
    currency: 'stars',
    baseCost: 10000,
    costMult: 2.0,
    bonusDamage: 55,
    bonusShield: 3500,
  },
};

export type DroneFormationId = 'circle' | 'triangle' | 'line';

export interface DroneFormationDef {
  id: DroneFormationId;
  name: string;
  role: string;
  bonusLabel: string;
  costStars: number;
  accent: string;
  damageMult: number;
  missileMult: number;
  shieldMult: number;
  damageReductionBonus: number;
  speedMult: number;
}

export const DRONE_FORMATIONS: DroneFormationDef[] = [
  {
    id: 'circle',
    name: 'Círculo',
    role: 'Escudo & Blindagem',
    bonusLabel: '+18% Escudo Máx. · +8% Blindagem',
    costStars: 200000,
    accent: '#38bdf8',
    damageMult: 1,
    missileMult: 1,
    shieldMult: 1.18,
    damageReductionBonus: 0.08,
    speedMult: 1,
  },
  {
    id: 'triangle',
    name: 'Triângulo',
    role: 'Ataque',
    bonusLabel: '+18% Dano Laser · +10% Dano Míssil',
    costStars: 200000,
    accent: '#fb7185',
    damageMult: 1.18,
    missileMult: 1.1,
    shieldMult: 1,
    damageReductionBonus: 0,
    speedMult: 1,
  },
  {
    id: 'line',
    name: 'Linear',
    role: 'Velocidade',
    bonusLabel: '+16% Velocidade de Cruzeiro',
    costStars: 200000,
    accent: '#34d399',
    damageMult: 1,
    missileMult: 1,
    shieldMult: 1,
    damageReductionBonus: 0,
    speedMult: 1.16,
  },
];

export function getDroneFormationDef(id?: string): DroneFormationDef {
  return DRONE_FORMATIONS.find((f) => f.id === id) || DRONE_FORMATIONS[0];
}

export function getDroneCost(type: DroneType, ownedOfType: number): number {
  const def = DRONE_DEFS[type];
  return Math.floor(def.baseCost * Math.pow(def.costMult, Math.max(0, ownedOfType)));
}

export function getDroneSellRefund(type: DroneType, ownedOfType: number): number {
  if (ownedOfType <= 0 || type === 'star') return 0;
  return Math.floor(getDroneCost(type, ownedOfType - 1) * 0.4);
}

export function getCoinDroneSellRefund(ownedCoin: number): number {
  return getDroneSellRefund('coin', ownedCoin);
}

export type SectorId = '1-1' | '1-2';
export type ShipId = 'dart' | 'vega' | 'phantom';
export type AmmoMode = 'x1' | 'x2' | 'x3';
export type Currency = 'coins' | 'stars';
export type UpgradeKey = 'laser' | 'missile' | 'shield' | 'engine' | 'repair';
export type SkillBranch = 'damage' | 'shield' | 'speed';
export type EnemyKind = 'gnat' | 'boss_gnat' | 'vex' | 'boss_vex' | 'reaper';

export type PaintId = 'cyan' | 'crimson' | 'emerald' | 'amber' | 'violet' | 'titanium';

export interface PaintDef {
  id: PaintId;
  name: string;
  accent: string;
  hull: string;
  engine: string;
}

export const PAINT_DEFS: PaintDef[] = [
  { id: 'cyan', name: 'Órbita Ciano', accent: '#38bdf8', hull: '#dbeafe', engine: '#38bdf8' },
  { id: 'crimson', name: 'Fênix Carmesim', accent: '#f43f5e', hull: '#ffe4e6', engine: '#fb7185' },
  { id: 'emerald', name: 'Vanguarda Verde', accent: '#10b981', hull: '#d1fae5', engine: '#34d399' },
  { id: 'amber', name: 'Solar Âmbar', accent: '#f59e0b', hull: '#fef3c7', engine: '#fbbf24' },
  { id: 'violet', name: 'Nebulosa Violeta', accent: '#a855f7', hull: '#ede9fe', engine: '#c084fc' },
  { id: 'titanium', name: 'Titânio Furtivo', accent: '#94a3b8', hull: '#475569', engine: '#60a5fa' },
];

export interface ShipDef {
  id: ShipId;
  name: string;
  tagline: string;
  currency: Currency;
  cost: number;
  baseHp: number;
  baseShield: number;
  baseSpeed: number; // world px/sec
  baseDamage: number;
  scale: number;
  defaultPaint: PaintId;
}

export const SHIP_DEFS: Record<ShipId, ShipDef> = {
  dart: {
    id: 'dart',
    name: 'Dart',
    tagline: 'Interceptadora inicial equilibrada e ágil.',
    currency: 'coins',
    cost: 0,
    baseHp: 45000,
    baseShield: 10000,
    baseSpeed: 270,
    baseDamage: 120,
    scale: 1.0,
    defaultPaint: 'cyan',
  },
  vega: {
    id: 'vega',
    name: 'Vega',
    tagline: 'Caça de assalto com alto escudo e velocidade superior.',
    currency: 'coins',
    cost: 500000,
    baseHp: 110000,
    baseShield: 28000,
    baseSpeed: 325,
    baseDamage: 195,
    scale: 1.15,
    defaultPaint: 'violet',
  },
  phantom: {
    id: 'phantom',
    name: 'Phantom',
    tagline: 'Cruzador pesado de elite para caçar Bosses em 1-2.',
    currency: 'stars',
    cost: 250000,
    baseHp: 185000,
    baseShield: 54000,
    baseSpeed: 365,
    baseDamage: 295,
    scale: 1.32,
    defaultPaint: 'amber',
  },
};

export interface UpgradeDef {
  key: UpgradeKey;
  name: string;
  desc: string;
  maxLevel: number;
  currency: Currency;
  baseCost: number;
  costMult: number;
}

export const UPGRADE_DEFS: UpgradeDef[] = [
  {
    key: 'laser',
    name: 'Canhões Laser',
    desc: '+30 de dano fixo e +4% de bônus de laser por nível.',
    maxLevel: 15,
    currency: 'coins',
    baseCost: 2200,
    costMult: 1.65,
  },
  {
    key: 'missile',
    name: 'Sistema de Mísseis',
    desc: '+130 de dano nos mísseis e -2% recarga por nível.',
    maxLevel: 12,
    currency: 'coins',
    baseCost: 2600,
    costMult: 1.68,
  },
  {
    key: 'shield',
    name: 'Geradores de Escudo',
    desc: '+5.000 de escudo máximo por nível.',
    maxLevel: 15,
    currency: 'coins',
    baseCost: 1900,
    costMult: 1.62,
  },
  {
    key: 'engine',
    name: 'Propulsores',
    desc: '+20 px/s de velocidade de cruzeiro por nível.',
    maxLevel: 10,
    currency: 'coins',
    baseCost: 3000,
    costMult: 1.7,
  },
  {
    key: 'repair',
    name: 'Robô de Reparo',
    desc: '+1.000 HP/s de regeneração fora de combate por nível.',
    maxLevel: 10,
    currency: 'stars',
    baseCost: 45,
    costMult: 1.75,
  },
];

export function getUpgradeCost(def: UpgradeDef, currentLevel: number): number {
  return Math.floor(def.baseCost * Math.pow(def.costMult, Math.max(0, currentLevel - 1)));
}

export interface AmmoPackDef {
  id: 'x2_250' | 'x2_1000' | 'x3_120' | 'mis_30' | 'mis_120';
  name: string;
  desc: string;
  ammoType: 'x2' | 'x3' | 'missiles';
  amount: number;
  currency: Currency;
  cost: number;
  accent: string;
}

export const AMMO_PACKS: AmmoPackDef[] = [
  {
    id: 'x2_250',
    name: 'Laser x2 (250)',
    desc: '2x de dano nos lasers. Ideal para farm acelerado.',
    ammoType: 'x2',
    amount: 250,
    currency: 'coins',
    cost: 3500,
    accent: '#f59e0b',
  },
  {
    id: 'x2_1000',
    name: 'Laser x2 (1.000)',
    desc: 'Lote econômico para longas sessões de auto-caça.',
    ammoType: 'x2',
    amount: 1000,
    currency: 'coins',
    cost: 12000,
    accent: '#f59e0b',
  },
  {
    id: 'x3_120',
    name: 'Laser x3 Overcharge (120)',
    desc: '3x de dano nos lasers. Feito para Bosses e Setor 1-2.',
    ammoType: 'x3',
    amount: 120,
    currency: 'stars',
    cost: 45,
    accent: '#f43f5e',
  },
  {
    id: 'mis_30',
    name: 'Mísseis (30)',
    desc: 'Ogivas teleguiadas com disparo automático.',
    ammoType: 'missiles',
    amount: 30,
    currency: 'coins',
    cost: 2600,
    accent: '#fb923c',
  },
  {
    id: 'mis_120',
    name: 'Mísseis (120)',
    desc: 'Reserva pesada de ogivas com desconto.',
    ammoType: 'missiles',
    amount: 120,
    currency: 'coins',
    cost: 8800,
    accent: '#fb923c',
  },
];

export interface SkillDef {
  id: string;
  branch: SkillBranch;
  tier: 1 | 2 | 3 | 4;
  name: string;
  desc: string;
  maxRank: number;
  requires?: string; // previous skill id needing >= 1 rank
  perRankLabel: string;
}

export const SKILL_DEFS: SkillDef[] = [
  // DANO
  {
    id: 'dmg_core',
    branch: 'damage',
    tier: 1,
    name: 'Poder de Fogo',
    desc: 'Amplia diretamente o dano de todos os disparos laser.',
    maxRank: 5,
    perRankLabel: '+8% dano laser',
  },
  {
    id: 'dmg_crit',
    branch: 'damage',
    tier: 2,
    name: 'Disparo Crítico',
    desc: 'Chance de acertar golpes críticos causando 1.6x de dano.',
    maxRank: 5,
    requires: 'dmg_core',
    perRankLabel: '+5% chance crítica',
  },
  {
    id: 'dmg_missile',
    branch: 'damage',
    tier: 3,
    name: 'Ogivas Pesadas',
    desc: 'Multiplica o impacto explosivo dos mísseis guiados.',
    maxRank: 5,
    requires: 'dmg_crit',
    perRankLabel: '+12% dano míssil',
  },
  {
    id: 'dmg_pierce',
    branch: 'damage',
    tier: 4,
    name: 'Perfuração',
    desc: 'Parte do dano atravessa direto o escudo até o casco inimigo.',
    maxRank: 5,
    requires: 'dmg_missile',
    perRankLabel: '+6% dano direto',
  },

  // ESCUDO
  {
    id: 'shd_cap',
    branch: 'shield',
    tier: 1,
    name: 'Blindagem Energética',
    desc: 'Aumenta a capacidade máxima de escudo da nave.',
    maxRank: 5,
    perRankLabel: '+10% escudo máx.',
  },
  {
    id: 'shd_hull',
    branch: 'shield',
    tier: 2,
    name: 'Casco Reforçado',
    desc: 'Aumenta a integridade máxima (HP) da fuselagem.',
    maxRank: 5,
    requires: 'shd_cap',
    perRankLabel: '+8% HP máx.',
  },
  {
    id: 'shd_regen',
    branch: 'shield',
    tier: 3,
    name: 'Recarga Rápida',
    desc: 'Regenera escudo mais rápido e reduz o tempo fora de combate.',
    maxRank: 4,
    requires: 'shd_hull',
    perRankLabel: '+25% regen escudo',
  },
  {
    id: 'shd_resist',
    branch: 'shield',
    tier: 4,
    name: 'Absorção Reativa',
    desc: 'Reduz o dano recebido de lasers e mísseis inimigos.',
    maxRank: 5,
    requires: 'shd_regen',
    perRankLabel: '-4% dano recebido',
  },

  // VELOCIDADE
  {
    id: 'spd_thrust',
    branch: 'speed',
    tier: 1,
    name: 'Propulsão Iônica',
    desc: 'Aumenta a velocidade final da nave em todos os setores.',
    maxRank: 5,
    perRankLabel: '+6% velocidade',
  },
  {
    id: 'spd_fire',
    branch: 'speed',
    tier: 2,
    name: 'Cadência Tática',
    desc: 'Dispara lasers com maior frequência por segundo.',
    maxRank: 5,
    requires: 'spd_thrust',
    perRankLabel: '+7% cadência',
  },
  {
    id: 'spd_missile',
    branch: 'speed',
    tier: 3,
    name: 'Recarga de Ogivas',
    desc: 'Reduz o intervalo entre cada disparo de míssil.',
    maxRank: 5,
    requires: 'spd_fire',
    perRankLabel: '-7% tempo recarga',
  },
  {
    id: 'spd_bounty',
    branch: 'speed',
    tier: 4,
    name: 'Coleta Eficiente',
    desc: 'Ganha mais Coins/XP por abate e amplia o alcance de laser.',
    maxRank: 5,
    requires: 'spd_missile',
    perRankLabel: '+10% Coins/XP · +18 alcance',
  },
];

export interface SectorDef {
  id: SectorId;
  name: string;
  subtitle: string;
  dangerLabel: string;
  enemyCounts: Partial<Record<EnemyKind, number>>;
  targetSector: SectorId;
}

export const SECTOR_DEFS: Record<SectorId, SectorDef> = {
  '1-1': {
    id: '1-1',
    name: 'Setor 1-1',
    subtitle: 'Órbita Segura',
    dangerLabel: 'Baixo risco',
    enemyCounts: { gnat: 30, boss_gnat: 2 },
    targetSector: '1-2',
  },
  '1-2': {
    id: '1-2',
    name: 'Setor 1-2',
    subtitle: 'Fronteira Vermelha',
    dangerLabel: 'Alto risco · Recompensas 2.5x',
    enemyCounts: { vex: 22, reaper: 6, boss_vex: 2 },
    targetSector: '1-1',
  },
};

export interface EnemyArchetype {
  kind: EnemyKind;
  name: string;
  isBoss: boolean;
  size: number;
  speed: number;
  maxHp: number;
  maxShield: number;
  damage: number;
  missileDamage: number;
  missileCooldownMs: number;
  shieldPierce: number;
  rewardCoins: number;
  rewardStars: number;
  rewardXp: number;
  dropX2: number;
  dropX3: number;
  dropMissiles: number;
}

export const ENEMY_ARCHETYPES: Record<EnemyKind, EnemyArchetype> = {
  gnat: {
    kind: 'gnat',
    name: 'Gnat',
    isBoss: false,
    size: 76,
    speed: 138,
    maxHp: 1350,
    maxShield: 650,
    damage: 85,
    missileDamage: 240,
    missileCooldownMs: 4600,
    shieldPierce: 0.28,
    rewardCoins: 220,
    rewardStars: 1,
    rewardXp: 30,
    dropX2: 5,
    dropX3: 0,
    dropMissiles: 1,
  },
  boss_gnat: {
    kind: 'boss_gnat',
    name: 'Boss Gnat',
    isBoss: true,
    size: 118,
    speed: 150,
    maxHp: 8500,
    maxShield: 4200,
    damage: 320,
    missileDamage: 680,
    missileCooldownMs: 3900,
    shieldPierce: 0.35,
    rewardCoins: 1500,
    rewardStars: 8,
    rewardXp: 180,
    dropX2: 30,
    dropX3: 6,
    dropMissiles: 4,
  },
  vex: {
    kind: 'vex',
    name: 'Vex',
    isBoss: false,
    size: 82,
    speed: 162,
    maxHp: 3800,
    maxShield: 1900,
    damage: 195,
    missileDamage: 460,
    missileCooldownMs: 4000,
    shieldPierce: 0.32,
    rewardCoins: 650,
    rewardStars: 4,
    rewardXp: 75,
    dropX2: 12,
    dropX3: 2,
    dropMissiles: 2,
  },
  reaper: {
    kind: 'reaper',
    name: 'Reaper',
    isBoss: false,
    size: 96,
    speed: 175,
    maxHp: 7200,
    maxShield: 3600,
    damage: 310,
    missileDamage: 720,
    missileCooldownMs: 3500,
    shieldPierce: 0.42,
    rewardCoins: 1250,
    rewardStars: 8,
    rewardXp: 135,
    dropX2: 22,
    dropX3: 5,
    dropMissiles: 3,
  },
  boss_vex: {
    kind: 'boss_vex',
    name: 'Boss Vex',
    isBoss: true,
    size: 134,
    speed: 168,
    maxHp: 24000,
    maxShield: 12000,
    damage: 620,
    missileDamage: 1250,
    missileCooldownMs: 3300,
    shieldPierce: 0.48,
    rewardCoins: 4500,
    rewardStars: 26,
    rewardXp: 480,
    dropX2: 80,
    dropX3: 18,
    dropMissiles: 10,
  },
};

export type MissionMetric =
  | 'kills_gnat'
  | 'kills_boss_gnat'
  | 'kills_any'
  | 'kills_vex'
  | 'kills_reaper'
  | 'kills_boss_vex'
  | 'upgrades_bought'
  | 'visited_1_2'
  | 'coins_earned'
  | 'boxes_collected';

export type MissionCategory = 'campaign' | 'daily' | 'weekly';

export interface MissionDef {
  id: string;
  category: MissionCategory;
  requiredLevel: number;
  title: string;
  desc: string;
  difficulty: 'Fácil' | 'Média' | 'Elite';
  metric: MissionMetric;
  goal: number;
  rewardCoins: number;
  rewardStars: number;
  rewardXp: number;
  rewardSkillPoints: number;
  rewardX2?: number;
  rewardX3?: number;
  rewardMissiles?: number;
}

export interface MissionProgress {
  kills_gnat: number;
  kills_boss_gnat: number;
  kills_any: number;
  kills_vex: number;
  kills_reaper: number;
  kills_boss_vex: number;
  upgrades_bought: number;
  visited_1_2: number;
  coins_earned: number;
  boxes_collected: number;
}

export function createEmptyMissionProgress(): MissionProgress {
  return {
    kills_gnat: 0,
    kills_boss_gnat: 0,
    kills_any: 0,
    kills_vex: 0,
    kills_reaper: 0,
    kills_boss_vex: 0,
    upgrades_bought: 0,
    visited_1_2: 0,
    coins_earned: 0,
    boxes_collected: 0,
  };
}

export const CAMPAIGN_LEVELS = [1, 2, 4, 6, 8, 10] as const;

// Campaign missions unlocked progressively by pilot level.
// Strictly 3 per level (Fácil, Média, Elite) and ONLY the single Elite mission per level grants Skill Points.
export const MISSION_DEFS: MissionDef[] = [
  // NÍVEL 1 — Setor 1-1
  {
    id: 'c_l1_easy',
    category: 'campaign',
    requiredLevel: 1,
    title: 'Patrulha Inicial',
    desc: 'Destrua 35 Gnats no Setor 1-1.',
    difficulty: 'Fácil',
    metric: 'kills_gnat',
    goal: 35,
    rewardCoins: 2200,
    rewardStars: 12,
    rewardXp: 300,
    rewardSkillPoints: 0,
    rewardX2: 60,
  },
  {
    id: 'c_l1_med',
    category: 'campaign',
    requiredLevel: 1,
    title: 'Varredura de Espaço',
    desc: 'Colete 12 Caixas Bônus espalhadas pelos setores.',
    difficulty: 'Média',
    metric: 'boxes_collected',
    goal: 12,
    rewardCoins: 3800,
    rewardStars: 20,
    rewardXp: 480,
    rewardSkillPoints: 0,
    rewardX2: 100,
    rewardMissiles: 12,
  },
  {
    id: 'c_l1_elite',
    category: 'campaign',
    requiredLevel: 1,
    title: 'Extermínio Alfa: Boss Gnat',
    desc: 'Abata 6 Boss Gnat no Setor 1-1.',
    difficulty: 'Elite',
    metric: 'kills_boss_gnat',
    goal: 6,
    rewardCoins: 9500,
    rewardStars: 45,
    rewardXp: 950,
    rewardSkillPoints: 1,
    rewardX2: 200,
    rewardX3: 25,
    rewardMissiles: 20,
  },

  // NÍVEL 2 — Setor 1-1
  {
    id: 'c_l2_easy',
    category: 'campaign',
    requiredLevel: 2,
    title: 'Engenharia de Hangar',
    desc: 'Compre 6 melhorias no Hangar.',
    difficulty: 'Fácil',
    metric: 'upgrades_bought',
    goal: 6,
    rewardCoins: 4500,
    rewardStars: 20,
    rewardXp: 520,
    rewardSkillPoints: 0,
    rewardX2: 90,
  },
  {
    id: 'c_l2_med',
    category: 'campaign',
    requiredLevel: 2,
    title: 'Caça às Recompensas',
    desc: 'Acumule 28.000 Coins derrotando inimigos.',
    difficulty: 'Média',
    metric: 'coins_earned',
    goal: 28000,
    rewardCoins: 6800,
    rewardStars: 30,
    rewardXp: 720,
    rewardSkillPoints: 0,
    rewardX2: 140,
    rewardMissiles: 18,
  },
  {
    id: 'c_l2_elite',
    category: 'campaign',
    requiredLevel: 2,
    title: 'Domínio de Órbita',
    desc: 'Destrua 120 inimigos em qualquer setor.',
    difficulty: 'Elite',
    metric: 'kills_any',
    goal: 120,
    rewardCoins: 14000,
    rewardStars: 65,
    rewardXp: 1350,
    rewardSkillPoints: 1,
    rewardX2: 250,
    rewardX3: 35,
    rewardMissiles: 25,
  },

  // NÍVEL 4 — Fronteira 1-2
  {
    id: 'c_l4_easy',
    category: 'campaign',
    requiredLevel: 4,
    title: 'Reconhecimento Hostil',
    desc: 'Destrua 45 inimigos Vex no Setor 1-2.',
    difficulty: 'Fácil',
    metric: 'kills_vex',
    goal: 45,
    rewardCoins: 12000,
    rewardStars: 45,
    rewardXp: 1100,
    rewardSkillPoints: 0,
    rewardX2: 180,
  },
  {
    id: 'c_l4_med',
    category: 'campaign',
    requiredLevel: 4,
    title: 'Rastreador de Fronteira',
    desc: 'Colete 25 Caixas Bônus nos setores.',
    difficulty: 'Média',
    metric: 'boxes_collected',
    goal: 25,
    rewardCoins: 16000,
    rewardStars: 60,
    rewardXp: 1450,
    rewardSkillPoints: 0,
    rewardX2: 240,
    rewardMissiles: 30,
  },
  {
    id: 'c_l4_elite',
    category: 'campaign',
    requiredLevel: 4,
    title: 'Caçador de Reapers',
    desc: 'Abata 18 Reapers no Setor 1-2.',
    difficulty: 'Elite',
    metric: 'kills_reaper',
    goal: 18,
    rewardCoins: 28000,
    rewardStars: 110,
    rewardXp: 2400,
    rewardSkillPoints: 2,
    rewardX2: 320,
    rewardX3: 60,
    rewardMissiles: 45,
  },

  // NÍVEL 6 — Veterano 1-2
  {
    id: 'c_l6_easy',
    category: 'campaign',
    requiredLevel: 6,
    title: 'Artilharia Pesada',
    desc: 'Compre 14 melhorias no Hangar.',
    difficulty: 'Fácil',
    metric: 'upgrades_bought',
    goal: 14,
    rewardCoins: 22000,
    rewardStars: 75,
    rewardXp: 1800,
    rewardSkillPoints: 0,
    rewardX2: 260,
  },
  {
    id: 'c_l6_med',
    category: 'campaign',
    requiredLevel: 6,
    title: 'Fortuna de Guerra',
    desc: 'Acumule 120.000 Coins derrotando inimigos.',
    difficulty: 'Média',
    metric: 'coins_earned',
    goal: 120000,
    rewardCoins: 30000,
    rewardStars: 105,
    rewardXp: 2600,
    rewardSkillPoints: 0,
    rewardX2: 360,
    rewardMissiles: 55,
  },
  {
    id: 'c_l6_elite',
    category: 'campaign',
    requiredLevel: 6,
    title: 'Terror da Fronteira: Boss Vex',
    desc: 'Elimine 8 Boss Vex no Setor 1-2.',
    difficulty: 'Elite',
    metric: 'kills_boss_vex',
    goal: 8,
    rewardCoins: 58000,
    rewardStars: 220,
    rewardXp: 4800,
    rewardSkillPoints: 2,
    rewardX2: 500,
    rewardX3: 120,
    rewardMissiles: 80,
  },

  // NÍVEL 8 — Comandante
  {
    id: 'c_l8_easy',
    category: 'campaign',
    requiredLevel: 8,
    title: 'Purificação de Setor',
    desc: 'Destrua 140 inimigos Vex no Setor 1-2.',
    difficulty: 'Fácil',
    metric: 'kills_vex',
    goal: 140,
    rewardCoins: 42000,
    rewardStars: 135,
    rewardXp: 3200,
    rewardSkillPoints: 0,
    rewardX2: 400,
  },
  {
    id: 'c_l8_med',
    category: 'campaign',
    requiredLevel: 8,
    title: 'Lenda em Combate',
    desc: 'Derrote 450 inimigos em qualquer setor.',
    difficulty: 'Média',
    metric: 'kills_any',
    goal: 450,
    rewardCoins: 65000,
    rewardStars: 190,
    rewardXp: 4600,
    rewardSkillPoints: 0,
    rewardX2: 600,
    rewardMissiles: 90,
  },
  {
    id: 'c_l8_elite',
    category: 'campaign',
    requiredLevel: 8,
    title: 'Caçador de Sombras',
    desc: 'Abata 60 Reapers no Setor 1-2.',
    difficulty: 'Elite',
    metric: 'kills_reaper',
    goal: 60,
    rewardCoins: 110000,
    rewardStars: 360,
    rewardXp: 7500,
    rewardSkillPoints: 3,
    rewardX2: 850,
    rewardX3: 200,
    rewardMissiles: 140,
  },

  // NÍVEL 10 — Supremo
  {
    id: 'c_l10_easy',
    category: 'campaign',
    requiredLevel: 10,
    title: 'Mestre da Frota',
    desc: 'Acumule 400.000 Coins derrotando inimigos.',
    difficulty: 'Fácil',
    metric: 'coins_earned',
    goal: 400000,
    rewardCoins: 85000,
    rewardStars: 260,
    rewardXp: 5800,
    rewardSkillPoints: 0,
    rewardX2: 700,
  },
  {
    id: 'c_l10_med',
    category: 'campaign',
    requiredLevel: 10,
    title: 'Arsenal Absoluto',
    desc: 'Compre 28 melhorias no Hangar.',
    difficulty: 'Média',
    metric: 'upgrades_bought',
    goal: 28,
    rewardCoins: 115000,
    rewardStars: 340,
    rewardXp: 7200,
    rewardSkillPoints: 0,
    rewardX2: 900,
    rewardMissiles: 150,
  },
  {
    id: 'c_l10_elite',
    category: 'campaign',
    requiredLevel: 10,
    title: 'Soberano do Abismo',
    desc: 'Elimine 25 Boss Vex no Setor 1-2.',
    difficulty: 'Elite',
    metric: 'kills_boss_vex',
    goal: 25,
    rewardCoins: 220000,
    rewardStars: 650,
    rewardXp: 14000,
    rewardSkillPoints: 3,
    rewardX2: 1200,
    rewardX3: 360,
    rewardMissiles: 240,
  },
];

export type MissionTierIndex = 0 | 1 | 2 | 3;

export const MISSION_TIER_LABELS: Record<MissionTierIndex, string> = {
  0: 'Nível 1–2',
  1: 'Nível 3–5',
  2: 'Nível 6–9',
  3: 'Nível 10+',
};

export function getMissionTierForLevel(level: number): MissionTierIndex {
  if (level >= 10) return 3;
  if (level >= 6) return 2;
  if (level >= 3) return 1;
  return 0;
}

export function getDailyPeriodKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function getWeeklyPeriodKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((utc.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function getNextDailyResetMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 0, 0, 0, 0);
  return Math.max(0, next - nowMs);
}

export function getNextWeeklyResetMs(nowMs = Date.now()): number {
  const d = new Date(nowMs);
  const day = d.getUTCDay() || 7; // Mon=1..Sun=7
  const daysToMon = 8 - day;
  const next = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + daysToMon, 0, 0, 0, 0);
  return Math.max(0, next - nowMs);
}

// Daily missions scaled by pilot level tier (no SP — SP is exclusive to 1 Elite mission per level)
export function getDailyMissionsForTier(tier: MissionTierIndex): MissionDef[] {
  const t = tier;
  if (t === 0) {
    return [
      { id: 'd_t0_easy', category: 'daily', requiredLevel: 1, title: 'Patrulha Diária', desc: 'Destrua 20 Gnats no Setor 1-1.', difficulty: 'Fácil', metric: 'kills_gnat', goal: 20, rewardCoins: 1800, rewardStars: 8, rewardXp: 180, rewardSkillPoints: 0, rewardX2: 40 },
      { id: 'd_t0_med', category: 'daily', requiredLevel: 1, title: 'Coleta Diária', desc: 'Colete 6 Caixas Bônus.', difficulty: 'Média', metric: 'boxes_collected', goal: 6, rewardCoins: 2600, rewardStars: 14, rewardXp: 260, rewardSkillPoints: 0, rewardX2: 60, rewardMissiles: 8 },
      { id: 'd_t0_elite', category: 'daily', requiredLevel: 1, title: 'Caça ao Chefe Diária', desc: 'Abata 2 Boss Gnat no Setor 1-1.', difficulty: 'Elite', metric: 'kills_boss_gnat', goal: 2, rewardCoins: 5200, rewardStars: 26, rewardXp: 460, rewardSkillPoints: 0, rewardX2: 110, rewardX3: 12, rewardMissiles: 12 },
    ];
  }
  if (t === 1) {
    return [
      { id: 'd_t1_easy', category: 'daily', requiredLevel: 3, title: 'Ronda de Fronteira', desc: 'Destrua 30 inimigos em qualquer setor.', difficulty: 'Fácil', metric: 'kills_any', goal: 30, rewardCoins: 5500, rewardStars: 20, rewardXp: 480, rewardSkillPoints: 0, rewardX2: 90 },
      { id: 'd_t1_med', category: 'daily', requiredLevel: 3, title: 'Suprimentos de Campo', desc: 'Colete 10 Caixas Bônus.', difficulty: 'Média', metric: 'boxes_collected', goal: 10, rewardCoins: 8500, rewardStars: 32, rewardXp: 680, rewardSkillPoints: 0, rewardX2: 130, rewardMissiles: 16 },
      { id: 'd_t1_elite', category: 'daily', requiredLevel: 3, title: 'Eliminação Tática', desc: 'Destrua 25 Vex no Setor 1-2.', difficulty: 'Elite', metric: 'kills_vex', goal: 25, rewardCoins: 16500, rewardStars: 60, rewardXp: 1200, rewardSkillPoints: 0, rewardX2: 200, rewardX3: 28, rewardMissiles: 22 },
    ];
  }
  if (t === 2) {
    return [
      { id: 'd_t2_easy', category: 'daily', requiredLevel: 6, title: 'Varredura Hostil', desc: 'Destrua 40 Vex no Setor 1-2.', difficulty: 'Fácil', metric: 'kills_vex', goal: 40, rewardCoins: 14000, rewardStars: 48, rewardXp: 1100, rewardSkillPoints: 0, rewardX2: 180 },
      { id: 'd_t2_med', category: 'daily', requiredLevel: 6, title: 'Recompensas de Rota', desc: 'Acumule 45.000 Coins em combate.', difficulty: 'Média', metric: 'coins_earned', goal: 45000, rewardCoins: 22000, rewardStars: 75, rewardXp: 1550, rewardSkillPoints: 0, rewardX2: 240, rewardMissiles: 30 },
      { id: 'd_t2_elite', category: 'daily', requiredLevel: 6, title: 'Abate de Reapers', desc: 'Abata 10 Reapers no Setor 1-2.', difficulty: 'Elite', metric: 'kills_reaper', goal: 10, rewardCoins: 36000, rewardStars: 125, rewardXp: 2600, rewardSkillPoints: 0, rewardX2: 340, rewardX3: 55, rewardMissiles: 42 },
    ];
  }
  return [
    { id: 'd_t3_easy', category: 'daily', requiredLevel: 10, title: 'Supressão Diária', desc: 'Destrua 80 inimigos em qualquer setor.', difficulty: 'Fácil', metric: 'kills_any', goal: 80, rewardCoins: 28000, rewardStars: 95, rewardXp: 2100, rewardSkillPoints: 0, rewardX2: 300 },
    { id: 'd_t3_med', category: 'daily', requiredLevel: 10, title: 'Caça às Sombras', desc: 'Abata 16 Reapers no Setor 1-2.', difficulty: 'Média', metric: 'kills_reaper', goal: 16, rewardCoins: 46000, rewardStars: 150, rewardXp: 3200, rewardSkillPoints: 0, rewardX2: 420, rewardMissiles: 55 },
    { id: 'd_t3_elite', category: 'daily', requiredLevel: 10, title: 'Alvo Supremo Diário', desc: 'Elimine 4 Boss Vex no Setor 1-2.', difficulty: 'Elite', metric: 'kills_boss_vex', goal: 4, rewardCoins: 78000, rewardStars: 260, rewardXp: 5400, rewardSkillPoints: 0, rewardX2: 580, rewardX3: 110, rewardMissiles: 85 },
  ];
}

// Weekly missions scaled by pilot level tier (tougher goals, high rewards, no SP)
export function getWeeklyMissionsForTier(tier: MissionTierIndex): MissionDef[] {
  const t = tier;
  if (t === 0) {
    return [
      { id: 'w_t0_easy', category: 'weekly', requiredLevel: 1, title: 'Campanha Semanal', desc: 'Destrua 120 inimigos em qualquer setor.', difficulty: 'Fácil', metric: 'kills_any', goal: 120, rewardCoins: 10000, rewardStars: 45, rewardXp: 900, rewardSkillPoints: 0, rewardX2: 200 },
      { id: 'w_t0_med', category: 'weekly', requiredLevel: 1, title: 'Explorador Semanal', desc: 'Colete 35 Caixas Bônus.', difficulty: 'Média', metric: 'boxes_collected', goal: 35, rewardCoins: 15000, rewardStars: 70, rewardXp: 1300, rewardSkillPoints: 0, rewardX2: 280, rewardMissiles: 35 },
      { id: 'w_t0_elite', category: 'weekly', requiredLevel: 1, title: 'Flagelo dos Bosses', desc: 'Abata 10 Boss Gnat no Setor 1-1.', difficulty: 'Elite', metric: 'kills_boss_gnat', goal: 10, rewardCoins: 28000, rewardStars: 135, rewardXp: 2400, rewardSkillPoints: 0, rewardX2: 450, rewardX3: 60, rewardMissiles: 55 },
    ];
  }
  if (t === 1) {
    return [
      { id: 'w_t1_easy', category: 'weekly', requiredLevel: 3, title: 'Ofensiva de Fronteira', desc: 'Destrua 140 Vex no Setor 1-2.', difficulty: 'Fácil', metric: 'kills_vex', goal: 140, rewardCoins: 32000, rewardStars: 110, rewardXp: 2400, rewardSkillPoints: 0, rewardX2: 360 },
      { id: 'w_t1_med', category: 'weekly', requiredLevel: 3, title: 'Lucro Semanal', desc: 'Acumule 110.000 Coins em combate.', difficulty: 'Média', metric: 'coins_earned', goal: 110000, rewardCoins: 46000, rewardStars: 160, rewardXp: 3300, rewardSkillPoints: 0, rewardX2: 480, rewardMissiles: 65 },
      { id: 'w_t1_elite', category: 'weekly', requiredLevel: 3, title: 'Execução de Reapers', desc: 'Abata 24 Reapers no Setor 1-2.', difficulty: 'Elite', metric: 'kills_reaper', goal: 24, rewardCoins: 76000, rewardStars: 260, rewardXp: 5600, rewardSkillPoints: 0, rewardX2: 680, rewardX3: 110, rewardMissiles: 95 },
    ];
  }
  if (t === 2) {
    return [
      { id: 'w_t2_easy', category: 'weekly', requiredLevel: 6, title: 'Dominação Semanal', desc: 'Destrua 350 inimigos em qualquer setor.', difficulty: 'Fácil', metric: 'kills_any', goal: 350, rewardCoins: 72000, rewardStars: 240, rewardXp: 5200, rewardSkillPoints: 0, rewardX2: 650 },
      { id: 'w_t2_med', category: 'weekly', requiredLevel: 6, title: 'Cacique das Caixas', desc: 'Colete 60 Caixas Bônus.', difficulty: 'Média', metric: 'boxes_collected', goal: 60, rewardCoins: 98000, rewardStars: 320, rewardXp: 6800, rewardSkillPoints: 0, rewardX2: 850, rewardMissiles: 120 },
      { id: 'w_t2_elite', category: 'weekly', requiredLevel: 6, title: 'Maratona de Boss Vex', desc: 'Elimine 12 Boss Vex no Setor 1-2.', difficulty: 'Elite', metric: 'kills_boss_vex', goal: 12, rewardCoins: 165000, rewardStars: 520, rewardXp: 11500, rewardSkillPoints: 0, rewardX2: 1100, rewardX3: 240, rewardMissiles: 180 },
    ];
  }
  return [
    { id: 'w_t3_easy', category: 'weekly', requiredLevel: 10, title: 'Hegemonia Espacial', desc: 'Destrua 600 inimigos em qualquer setor.', difficulty: 'Fácil', metric: 'kills_any', goal: 600, rewardCoins: 135000, rewardStars: 420, rewardXp: 9500, rewardSkillPoints: 0, rewardX2: 1000 },
    { id: 'w_t3_med', category: 'weekly', requiredLevel: 10, title: 'Império de Guerra', desc: 'Acumule 450.000 Coins em combate.', difficulty: 'Média', metric: 'coins_earned', goal: 450000, rewardCoins: 195000, rewardStars: 600, rewardXp: 13000, rewardSkillPoints: 0, rewardX2: 1400, rewardMissiles: 220 },
    { id: 'w_t3_elite', category: 'weekly', requiredLevel: 10, title: 'Aniquilação Suprema', desc: 'Elimine 22 Boss Vex no Setor 1-2.', difficulty: 'Elite', metric: 'kills_boss_vex', goal: 22, rewardCoins: 320000, rewardStars: 980, rewardXp: 21000, rewardSkillPoints: 0, rewardX2: 1900, rewardX3: 450, rewardMissiles: 340 },
  ];
}

export type PilotRole = 'player' | 'admin';

export interface PilotProfile {
  pilotId: string;
  name: string;
  role?: PilotRole;
  level: number;
  xp: number;
  skillPoints: number;
  coins: number;
  stars: number;
  kills: number;
  ownedShips: ShipId[];
  shipId: ShipId;
  paintId: PaintId;
  upgrades: Record<UpgradeKey, number>;
  skills: Record<string, number>;
  ammo: {
    x2: number;
    x3: number;
    missiles: number;
  };
  ammoMode: AmmoMode;
  drones: {
    coin: number;
    star: number;
  };
  droneFormation?: DroneFormationId;
  ownedFormations?: DroneFormationId[];
  missionStats: MissionProgress;
  claimedMissions: string[];
  dailyKey?: string;
  dailyTier?: MissionTierIndex;
  dailyStats?: MissionProgress;
  claimedDaily?: string[];
  weeklyKey?: string;
  weeklyTier?: MissionTierIndex;
  weeklyStats?: MissionProgress;
  claimedWeekly?: string[];
  redeemedCodes?: string[];
}

export interface PromoCodeInfo {
  code: string;
  label: string;
  active: boolean;
  rewardCoins: number;
  rewardStars: number;
  rewardX2: number;
  rewardX3: number;
  rewardMissiles: number;
  rewardSkillPoints: number;
  maxUses: number; // 0 = unlimited
  usedCount: number;
  expiresAt: number; // 0 = never expires
  createdAt: number;
}

export interface PromoCreateInput {
  code: string;
  label: string;
  rewardCoins: number;
  rewardStars: number;
  rewardX2: number;
  rewardX3: number;
  rewardMissiles: number;
  rewardSkillPoints: number;
  maxUses: number;
  daysValid: number;
}

export interface PromoFeedback {
  ok: boolean;
  message: string;
  ts: number;
}

export interface DerivedStats {
  maxHp: number;
  maxShield: number;
  speed: number;
  laserDamage: number;
  missileDamage: number;
  fireRateMs: number;
  missileCooldownMs: number;
  repairRatePerSec: number;
  shieldRegenPerSec: number;
  shieldRegenDelayMs: number;
  critChance: number;
  shieldPierce: number;
  damageReduction: number;
  bountyMult: number;
  laserRange: number;
}

export function xpForLevel(level: number): number {
  return Math.floor(420 * Math.pow(level, 1.55));
}

export function createDefaultProfile(pilotId: string, name: string): PilotProfile {
  return {
    pilotId,
    name: name.trim().slice(0, 18) || 'Piloto',
    level: 1,
    xp: 0,
    skillPoints: 0, // Skill points are earned strictly through Missions!
    coins: 400,
    stars: 5,
    kills: 0,
    ownedShips: ['dart'],
    shipId: 'dart',
    paintId: 'cyan',
    upgrades: {
      laser: 1,
      missile: 1,
      shield: 1,
      engine: 1,
      repair: 1,
    },
    skills: {},
    ammo: {
      x2: 60,
      x3: 10,
      missiles: 20,
    },
    ammoMode: 'x1',
    drones: {
      coin: 0,
      star: 0,
    },
    ownedFormations: [],
    missionStats: createEmptyMissionProgress(),
    claimedMissions: [],
    dailyKey: getDailyPeriodKey(),
    dailyTier: 0,
    dailyStats: createEmptyMissionProgress(),
    claimedDaily: [],
    weeklyKey: getWeeklyPeriodKey(),
    weeklyTier: 0,
    weeklyStats: createEmptyMissionProgress(),
    claimedWeekly: [],
    redeemedCodes: [],
  };
}

export function computeDerivedStats(profile: PilotProfile): DerivedStats {
  const ship = SHIP_DEFS[profile.shipId] || SHIP_DEFS.dart;
  const u = profile.upgrades;
  const sk = (id: string) => profile.skills[id] || 0;

  const laserLvl = Math.max(1, u.laser) - 1;
  const missileLvl = Math.max(1, u.missile) - 1;
  const shieldLvl = Math.max(1, u.shield) - 1;
  const engineLvl = Math.max(1, u.engine) - 1;
  const repairLvl = Math.max(1, u.repair) - 1;
  const coinDrones = profile.drones?.coin || 0;
  const starDrones = profile.drones?.star || 0;
  const hasAnyDrone = coinDrones + starDrones > 0;
  const ownedForms = profile.ownedFormations || [];
  const activeFormId =
    profile.droneFormation && ownedForms.includes(profile.droneFormation) ? profile.droneFormation : null;
  const formation = hasAnyDrone && activeFormId ? getDroneFormationDef(activeFormId) : null;
  const droneDamage = coinDrones * DRONE_DEFS.coin.bonusDamage + starDrones * DRONE_DEFS.star.bonusDamage;
  const droneShield = coinDrones * DRONE_DEFS.coin.bonusShield + starDrones * DRONE_DEFS.star.bonusShield;

  const maxHp = Math.round(ship.baseHp * (1 + sk('shd_hull') * 0.08));
  const maxShield = Math.round(
    (ship.baseShield + shieldLvl * 5000 + droneShield) *
      (1 + sk('shd_cap') * 0.1) *
      (formation ? formation.shieldMult : 1)
  );
  const speed = Math.round(
    (ship.baseSpeed + engineLvl * 20) *
      (1 + sk('spd_thrust') * 0.06) *
      (formation ? formation.speedMult : 1)
  );
  const laserDamage = Math.round(
    (ship.baseDamage + laserLvl * 30 + droneDamage) *
      (1 + laserLvl * 0.04) *
      (1 + sk('dmg_core') * 0.08) *
      (formation ? formation.damageMult : 1)
  );
  const missileDamage = Math.round(
    (340 + missileLvl * 130) *
      (1 + sk('dmg_missile') * 0.12) *
      (formation ? formation.missileMult : 1)
  );
  const fireRateMs = Math.max(250, Math.round(BASE_FIRE_RATE_MS / (1 + sk('spd_fire') * 0.07)));
  const missileCooldownMs = Math.max(
    1800,
    Math.round(BASE_MISSILE_COOLDOWN_MS * Math.pow(0.98, missileLvl) * Math.pow(0.93, sk('spd_missile')))
  );
  const repairRatePerSec = Math.round(1300 + repairLvl * 1000);
  const shieldRegenPerSec = Math.round(maxShield * 0.045 * (1 + sk('shd_regen') * 0.25));
  const shieldRegenDelayMs = Math.max(1800, 4000 - sk('shd_regen') * 350);
  const critChance = sk('dmg_crit') * 0.05;
  const shieldPierce = sk('dmg_pierce') * 0.06;
  const damageReduction = Math.min(
    0.45,
    sk('shd_resist') * 0.04 + (formation ? formation.damageReductionBonus : 0)
  );
  const bountyMult = 1 + sk('spd_bounty') * 0.1;
  const laserRange = BASE_LASER_RANGE + sk('spd_bounty') * 18;

  return {
    maxHp,
    maxShield,
    speed,
    laserDamage,
    missileDamage,
    fireRateMs,
    missileCooldownMs,
    repairRatePerSec,
    shieldRegenPerSec,
    shieldRegenDelayMs,
    critChance,
    shieldPierce,
    damageReduction,
    bountyMult,
    laserRange,
  };
}

// Network snapshot shapes
export interface NetPlayer {
  id: string;
  name: string;
  sector: SectorId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angle: number;
  shipId: ShipId;
  paintId: PaintId;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  isMoving: boolean;
  isAttacking: boolean;
  isRepairing: boolean;
  isMissileActive: boolean;
  isAutoHunt: boolean;
  isInSafeZone: boolean;
  isNearPortal: boolean;
  isDead: boolean;
  radPct: number;
  lockedEnemyId: string | null;
  missileCdLeftMs: number;
  repairCdLeftMs: number;
  respawnLeftSec: number;
  level: number;
  role?: PilotRole;
  dronesCoin: number;
  dronesStar: number;
  droneFormation?: DroneFormationId;
}

export interface NetEnemy {
  id: string;
  kind: EnemyKind;
  name: string;
  isBoss: boolean;
  x: number;
  y: number;
  angle: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  size: number;
  provoked: boolean;
}

export interface NetBonusBox {
  id: string;
  x: number;
  y: number;
}

export type BonusBoxRewardKind = 'x2' | 'missiles' | 'coins' | 'x3' | 'stars';

export interface BonusBoxDropDef {
  kind: BonusBoxRewardKind;
  label: string;
  chancePct: number;
  color: string;
  isRare?: boolean;
  range11: [number, number];
  range12: [number, number];
}

export const BONUS_BOX_COLLECT_RADIUS = 56;
export const BONUS_BOX_RESPAWN_MIN_MS = 4500;
export const BONUS_BOX_RESPAWN_MAX_MS = 9500;
export const BONUS_BOX_COUNTS: Record<SectorId, number> = {
  '1-1': 24,
  '1-2': 28,
};

// Percentages sum to 100%: Stars are the rarest drop (6%) compared to ammo & missiles (74% total)
export const BONUS_BOX_TABLE: BonusBoxDropDef[] = [
  {
    kind: 'x2',
    label: 'Munição Laser x2',
    chancePct: 34,
    color: '#fbbf24',
    range11: [15, 35],
    range12: [28, 55],
  },
  {
    kind: 'missiles',
    label: 'Mísseis',
    chancePct: 28,
    color: '#fb923c',
    range11: [4, 10],
    range12: [8, 16],
  },
  {
    kind: 'coins',
    label: 'Coins',
    chancePct: 20,
    color: '#38bdf8',
    range11: [150, 400],
    range12: [350, 850],
  },
  {
    kind: 'x3',
    label: 'Munição Laser x3',
    chancePct: 12,
    color: '#fb7185',
    range11: [4, 10],
    range12: [8, 18],
  },
  {
    kind: 'stars',
    label: 'Stars',
    chancePct: 6,
    color: '#c084fc',
    isRare: true,
    range11: [2, 5],
    range12: [4, 9],
  },
];

export interface NetProjectileEvent {
  type: 'laser' | 'missile' | 'hit' | 'explosion' | 'reward' | 'levelup' | 'portal' | 'boxPickup';
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  angle?: number;
  color?: string;
  amount?: number;
  isCrit?: boolean;
  isBoss?: boolean;
  targetId?: string;
  sourceId?: string;
  label?: string;
  missileSpeed?: number;
  missileId?: string;
}

export interface NetMissile {
  id: string;
  x: number;
  y: number;
  angle: number;
  isEnemy: boolean;
  targetId: string;
}

export interface ChatMessage {
  id: string;
  sender: string;
  sector: SectorId;
  text: string;
  ts: number;
  isSystem?: boolean;
}

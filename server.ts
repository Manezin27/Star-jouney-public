import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  AMMO_PACKS,
  BASE_X,
  BASE_Y,
  BONUS_BOX_COLLECT_RADIUS,
  BONUS_BOX_COUNTS,
  BONUS_BOX_RESPAWN_MAX_MS,
  BONUS_BOX_RESPAWN_MIN_MS,
  BONUS_BOX_TABLE,
  ENEMY_ARCHETYPES,
  MAP_HEIGHT,
  MAP_WIDTH,
  MISSILE_RANGE_BONUS,
  DRONE_DEFS,
  MAX_DRONES,
  MISSION_DEFS,
  PAINT_DEFS,
  PORTAL_RADIUS,
  PORTAL_X,
  PORTAL_Y,
  SAFE_ZONE_RADIUS,
  SECTOR_DEFS,
  SHIP_DEFS,
  SKILL_DEFS,
  SKILL_RESET_COST_STARS,
  UPGRADE_DEFS,
  AmmoMode,
  BonusBoxDropDef,
  ChatMessage,
  DroneFormationId,
  DroneType,
  EnemyKind,
  MissionDef,
  MissionMetric,
  MissionTierIndex,
  NetBonusBox,
  NetEnemy,
  NetMissile,
  NetPlayer,
  NetProjectileEvent,
  PaintId,
  PilotProfile,
  PilotRole,
  PromoCodeInfo,
  SectorId,
  ShipId,
  UpgradeKey,
  computeDerivedStats,
  createDefaultProfile,
  createEmptyMissionProgress,
  getDailyMissionsForTier,
  getDailyPeriodKey,
  getDroneCost,
  getDroneFormationDef,
  getDroneSellRefund,
  getMissionTierForLevel,
  getUpgradeCost,
  getWeeklyMissionsForTier,
  getWeeklyPeriodKey,
  xpForLevel,
} from './src/shared/gameData.ts';

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const PILOTS_FILE = path.resolve(DATA_DIR, 'pilots.json');
const ACCOUNTS_FILE = path.resolve(DATA_DIR, 'accounts.json');
const SESSIONS_FILE = path.resolve(DATA_DIR, 'sessions.json');
const PROMOS_FILE = path.resolve(DATA_DIR, 'promos.json');
const SPRITES_DIR = path.resolve(DATA_DIR, 'sprites');
const SPRITES_META_FILE = path.resolve(SPRITES_DIR, 'meta.json');
const TICK_MS = 33; // ~30 Hz authoritative simulation for smooth combat

const ALLOWED_SPRITE_KEYS = new Set([
  'dart',
  'vega',
  'phantom',
  'gnat',
  'boss_gnat',
  'vex',
  'boss_vex',
  'reaper',
  'drone_coin',
  'drone_star',
]);
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_SPRITE_BYTES = 4 * 1024 * 1024;

const ENV_ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'ezequiel2014.silva@gmail.com').trim().toLowerCase();
const ENV_ADMIN_PASSCODE = (process.env.ADMIN_PASSCODE || '').trim();
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const REMEMBER_SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const REMEMBER_COOKIE_NAME = 'sp_session';

interface AccountRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: PilotRole;
  createdAt: number;
}

interface SessionRecord {
  accountId: string;
  expiresAt: number;
}

function assertDataPath(filePath: string) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data path');
  }
  return resolved;
}

function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

function verifyPassword(password: string, stored: string): Promise<boolean> {
  return new Promise((resolve) => {
    const parts = stored.split(':');
    if (parts.length !== 2) return resolve(false);
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return resolve(false);
    const expected = Buffer.from(keyHex, 'hex');
    crypto.scrypt(password, salt, expected.length, (err, derivedKey) => {
      if (err || derivedKey.length !== expected.length) return resolve(false);
      resolve(crypto.timingSafeEqual(derivedKey, expected));
    });
  });
}

function safeEqualStrings(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'utf-8');
  const bb = Buffer.from(b, 'utf-8');
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function createAdminProfile(pilotId: string, name: string): PilotProfile {
  const base = createDefaultProfile(pilotId, name || 'Admin');
  return {
    ...base,
    role: 'admin',
    coins: 999_999_999,
    stars: 999_999,
    skillPoints: 50,
    ammo: {
      x2: 99_999,
      x3: 99_999,
      missiles: 99_999,
    },
  };
}

// ------------------ Persistence ------------------
const savedProfiles = new Map<string, PilotProfile>();
const accountsByEmail = new Map<string, AccountRecord>();
const accountsById = new Map<string, AccountRecord>();
const promoCodes = new Map<string, PromoCodeInfo>();
const sessions = new Map<string, SessionRecord>();
const rememberedSessions = new Map<string, SessionRecord>();
const authAttempts = new Map<string, { count: number; resetAt: number }>();
let saveTimer: NodeJS.Timeout | null = null;
let saveAccountsTimer: NodeJS.Timeout | null = null;

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadProfiles() {
  try {
    ensureDataDir();
    const safeFile = assertDataPath(PILOTS_FILE);
    if (fs.existsSync(safeFile)) {
      const raw = fs.readFileSync(safeFile, 'utf-8');
      const parsed = JSON.parse(raw) as Record<string, PilotProfile>;
      for (const [k, v] of Object.entries(parsed)) {
        const def = createDefaultProfile(k, v.name || 'Piloto');
        savedProfiles.set(k, {
          ...def,
          ...v,
          role: v.role === 'admin' ? 'admin' : 'player',
          upgrades: { ...def.upgrades, ...(v.upgrades || {}) },
          skills: { ...(v.skills || {}) },
          ammo: { ...def.ammo, ...(v.ammo || {}) },
          drones: { coin: v.drones?.coin || 0, star: v.drones?.star || 0 },
          ownedFormations: Array.isArray(v.ownedFormations)
            ? v.ownedFormations.filter((x) => x === 'circle' || x === 'triangle' || x === 'line')
            : [],
          droneFormation:
            v.droneFormation === 'triangle' || v.droneFormation === 'line' || v.droneFormation === 'circle'
              ? v.droneFormation
              : undefined,
          missionStats: { ...def.missionStats, ...(v.missionStats || {}) },
          dailyKey: typeof v.dailyKey === 'string' ? v.dailyKey : getDailyPeriodKey(),
          dailyTier:
            v.dailyTier === 0 || v.dailyTier === 1 || v.dailyTier === 2 || v.dailyTier === 3
              ? v.dailyTier
              : getMissionTierForLevel(v.level || 1),
          dailyStats: { ...createEmptyMissionProgress(), ...(v.dailyStats || {}) },
          claimedDaily: Array.isArray(v.claimedDaily) ? v.claimedDaily : [],
          weeklyKey: typeof v.weeklyKey === 'string' ? v.weeklyKey : getWeeklyPeriodKey(),
          weeklyTier:
            v.weeklyTier === 0 || v.weeklyTier === 1 || v.weeklyTier === 2 || v.weeklyTier === 3
              ? v.weeklyTier
              : getMissionTierForLevel(v.level || 1),
          weeklyStats: { ...createEmptyMissionProgress(), ...(v.weeklyStats || {}) },
          claimedWeekly: Array.isArray(v.claimedWeekly) ? v.claimedWeekly : [],
          ownedShips: Array.isArray(v.ownedShips) && v.ownedShips.length ? v.ownedShips : ['dart'],
          claimedMissions: Array.isArray(v.claimedMissions) ? v.claimedMissions : [],
          redeemedCodes: Array.isArray(v.redeemedCodes) ? v.redeemedCodes : [],
        });
      }
      console.log(`[Star Projeto] Carregados ${savedProfiles.size} perfis de pilotos.`);
    }
  } catch (err) {
    console.warn('[Star Projeto] Falha ao carregar perfis salvos, iniciando limpo:', err);
  }
}

function loadAccounts() {
  try {
    ensureDataDir();
    const safeFile = assertDataPath(ACCOUNTS_FILE);
    if (fs.existsSync(safeFile)) {
      const raw = fs.readFileSync(safeFile, 'utf-8');
      const list = JSON.parse(raw) as AccountRecord[];
      if (Array.isArray(list)) {
        for (const acc of list) {
          if (acc && typeof acc.email === 'string' && typeof acc.id === 'string' && typeof acc.passwordHash === 'string') {
            const norm: AccountRecord = {
              id: acc.id,
              email: acc.email.trim().toLowerCase(),
              name: String(acc.name || 'Piloto').slice(0, 18),
              passwordHash: acc.passwordHash,
              role: acc.role === 'admin' ? 'admin' : 'player',
              createdAt: Number(acc.createdAt || Date.now()),
            };
            accountsByEmail.set(norm.email, norm);
            accountsById.set(norm.id, norm);
          }
        }
      }
      console.log(`[Star Projeto] Carregadas ${accountsById.size} contas registradas.`);
    }
  } catch (err) {
    console.warn('[Star Projeto] Falha ao carregar contas:', err);
  }
}

function flushAccountsNow() {
  ensureDataDir();
  const safeFile = assertDataPath(ACCOUNTS_FILE);
  const list = Array.from(accountsById.values());
  fs.writeFileSync(safeFile, JSON.stringify(list, null, 2), 'utf-8');
}

function scheduleSaveAccounts() {
  if (saveAccountsTimer) return;
  saveAccountsTimer = setTimeout(() => {
    saveAccountsTimer = null;
    try {
      flushAccountsNow();
    } catch (err) {
      console.warn('[Star Projeto] Erro ao salvar contas:', err);
    }
  }, 500);
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      ensureDataDir();
      const safeFile = assertDataPath(PILOTS_FILE);
      const obj: Record<string, PilotProfile> = {};
      for (const [k, v] of savedProfiles.entries()) {
        obj[k] = v;
      }
      fs.writeFileSync(safeFile, JSON.stringify(obj, null, 2), 'utf-8');
    } catch (err) {
      console.warn('[Star Projeto] Erro ao salvar perfis:', err);
    }
  }, 1500);
}

function hasClaimedAdmin(): boolean {
  for (const acc of accountsById.values()) {
    if (acc.role === 'admin' && acc.passwordHash.length > 0) return true;
  }
  return false;
}

function adminNeedsSetup(): boolean {
  return !ENV_ADMIN_PASSCODE && !hasClaimedAdmin();
}

function hashSessionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function flushRememberedSessionsNow() {
  try {
    ensureDataDir();
    const safeFile = assertDataPath(SESSIONS_FILE);
    const now = Date.now();
    const obj: Record<string, SessionRecord> = {};
    for (const [hash, rec] of rememberedSessions.entries()) {
      if (rec.expiresAt > now && accountsById.has(rec.accountId)) {
        obj[hash] = rec;
      } else {
        rememberedSessions.delete(hash);
      }
    }
    fs.writeFileSync(safeFile, JSON.stringify(obj, null, 2), 'utf-8');
  } catch (err) {
    console.warn('[Star Projeto] Falha ao salvar sessões persistentes:', err);
  }
}

function loadRememberedSessions() {
  try {
    ensureDataDir();
    const safeFile = assertDataPath(SESSIONS_FILE);
    if (!fs.existsSync(safeFile)) return;
    const raw = JSON.parse(fs.readFileSync(safeFile, 'utf-8')) as Record<string, SessionRecord>;
    const now = Date.now();
    for (const [hash, rec] of Object.entries(raw)) {
      if (rec && typeof rec.accountId === 'string' && Number(rec.expiresAt) > now && accountsById.has(rec.accountId)) {
        rememberedSessions.set(hash, { accountId: rec.accountId, expiresAt: Number(rec.expiresAt) });
      }
    }
  } catch {
    // ignore corrupt session store
  }
}

function createRememberCookie(accountId: string): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const hash = hashSessionToken(rawToken);
  rememberedSessions.set(hash, { accountId, expiresAt: Date.now() + REMEMBER_SESSION_TTL_MS });
  flushRememberedSessionsNow();
  return rawToken;
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function setRememberCookieHeader(res: express.Response, rawToken: string) {
  const maxAge = Math.floor(REMEMBER_SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${REMEMBER_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function clearRememberCookieHeader(res: express.Response) {
  res.setHeader(
    'Set-Cookie',
    `${REMEMBER_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function getAccountFromRememberCookie(req: express.Request): { account: AccountRecord; hash: string } | null {
  const cookies = parseCookies(req.headers.cookie);
  const raw = cookies[REMEMBER_COOKIE_NAME];
  if (!raw || raw.length < 32) return null;
  const hash = hashSessionToken(raw);
  const rec = rememberedSessions.get(hash);
  if (!rec) return null;
  if (Date.now() > rec.expiresAt) {
    rememberedSessions.delete(hash);
    flushRememberedSessionsNow();
    return null;
  }
  const acc = accountsById.get(rec.accountId);
  if (!acc) return null;
  return { account: acc, hash };
}

function verifyRequestOriginOrHeader(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'StarProjeto') return true;
  const origin = req.headers.origin;
  if (typeof origin !== 'string') return false;
  try {
    const originHost = new URL(origin).host.toLowerCase();
    const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().toLowerCase();
    return Boolean(expectedHost && originHost === expectedHost);
  } catch {
    return false;
  }
}

function createSession(accountId: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, { accountId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

function getAccountFromToken(token: unknown): AccountRecord | null {
  if (typeof token !== 'string' || token.length < 16) return null;
  const sess = sessions.get(token);
  if (!sess) return null;
  if (Date.now() > sess.expiresAt) {
    sessions.delete(token);
    return null;
  }
  return accountsById.get(sess.accountId) || null;
}

function extractBearerToken(req: express.Request): string | null {
  const h = req.headers.authorization;
  if (typeof h !== 'string' || !h.startsWith('Bearer ')) return null;
  return h.slice(7).trim();
}

function isValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function checkAuthRateLimit(ip: string): boolean {
  const now = Date.now();
  const rec = authAttempts.get(ip);
  if (!rec || now > rec.resetAt) {
    authAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (rec.count >= 25) return false;
  rec.count += 1;
  return true;
}

function sanitizePublicUser(acc: AccountRecord) {
  return {
    id: acc.id,
    email: acc.email,
    name: acc.name,
    role: acc.role,
  };
}

function flushPromosNow() {
  ensureDataDir();
  const safeFile = assertDataPath(PROMOS_FILE);
  fs.writeFileSync(safeFile, JSON.stringify(Array.from(promoCodes.values()), null, 2), 'utf-8');
}

function loadPromos() {
  try {
    ensureDataDir();
    const safeFile = assertDataPath(PROMOS_FILE);
    if (fs.existsSync(safeFile)) {
      const raw = fs.readFileSync(safeFile, 'utf-8');
      const list = JSON.parse(raw) as PromoCodeInfo[];
      if (Array.isArray(list)) {
        for (const p of list) {
          if (p && typeof p.code === 'string') {
            const code = p.code.trim().toUpperCase();
            promoCodes.set(code, {
              code,
              label: String(p.label || 'Evento').slice(0, 60),
              active: Boolean(p.active),
              rewardCoins: Math.max(0, Math.floor(Number(p.rewardCoins) || 0)),
              rewardStars: Math.max(0, Math.floor(Number(p.rewardStars) || 0)),
              rewardX2: Math.max(0, Math.floor(Number(p.rewardX2) || 0)),
              rewardX3: Math.max(0, Math.floor(Number(p.rewardX3) || 0)),
              rewardMissiles: Math.max(0, Math.floor(Number(p.rewardMissiles) || 0)),
              rewardSkillPoints: Math.max(0, Math.floor(Number(p.rewardSkillPoints) || 0)),
              maxUses: Math.max(0, Math.floor(Number(p.maxUses) || 0)),
              usedCount: Math.max(0, Math.floor(Number(p.usedCount) || 0)),
              expiresAt: Math.max(0, Math.floor(Number(p.expiresAt) || 0)),
              createdAt: Number(p.createdAt || Date.now()),
            });
          }
        }
      }
      console.log(`[Star Projeto] Carregados ${promoCodes.size} códigos promocionais.`);
    } else {
      const now = Date.now();
      const starters: PromoCodeInfo[] = [
        {
          code: 'BEMVINDO',
          label: 'Pacote Inicial de Boas-Vindas',
          active: true,
          rewardCoins: 3000,
          rewardStars: 25,
          rewardX2: 120,
          rewardX3: 10,
          rewardMissiles: 20,
          rewardSkillPoints: 0,
          maxUses: 0,
          usedCount: 0,
          expiresAt: 0,
          createdAt: now,
        },
        {
          code: 'FESTIVAL',
          label: 'Evento Festivo de Lançamento',
          active: true,
          rewardCoins: 6000,
          rewardStars: 50,
          rewardX2: 150,
          rewardX3: 25,
          rewardMissiles: 30,
          rewardSkillPoints: 1,
          maxUses: 500,
          usedCount: 0,
          expiresAt: 0,
          createdAt: now,
        },
      ];
      for (const s of starters) promoCodes.set(s.code, s);
      flushPromosNow();
      console.log(`[Star Projeto] Criados ${promoCodes.size} códigos promocionais iniciais.`);
    }
  } catch (err) {
    console.warn('[Star Projeto] Falha ao carregar códigos promocionais:', err);
  }
}

function normalizePromoCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().toUpperCase();
}

function isValidPromoCode(code: string): boolean {
  return /^[A-Z0-9_-]{3,24}$/.test(code);
}

function clampPromoInt(val: unknown, max: number): number {
  const n = Math.floor(Number(val));
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(max, n);
}

function formatPromoRewardSummary(promo: PromoCodeInfo): string {
  const parts: string[] = [];
  if (promo.rewardCoins > 0) parts.push(`+${promo.rewardCoins.toLocaleString('pt-BR')} Coins`);
  if (promo.rewardStars > 0) parts.push(`+${promo.rewardStars.toLocaleString('pt-BR')} Stars`);
  if (promo.rewardX2 > 0) parts.push(`+${promo.rewardX2.toLocaleString('pt-BR')} x2`);
  if (promo.rewardX3 > 0) parts.push(`+${promo.rewardX3.toLocaleString('pt-BR')} x3`);
  if (promo.rewardMissiles > 0) parts.push(`+${promo.rewardMissiles.toLocaleString('pt-BR')} Mísseis`);
  if (promo.rewardSkillPoints > 0) parts.push(`+${promo.rewardSkillPoints} Hab.`);
  return parts.join(' · ');
}

function sendPromoListTo(ws: WebSocket) {
  const list = Array.from(promoCodes.values()).sort((a, b) => b.createdAt - a.createdAt);
  safeSend(ws, { type: 'promoList', promos: list });
}

interface SpriteMeta {
  version: number;
  rotations: Record<string, number>;
}

let spriteMeta: SpriteMeta = { version: Date.now(), rotations: {} };

function ensureSpritesDir() {
  ensureDataDir();
  if (!fs.existsSync(SPRITES_DIR)) {
    fs.mkdirSync(SPRITES_DIR, { recursive: true });
  }
}

function assertSpritePath(filePath: string) {
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(SPRITES_DIR + path.sep)) {
    throw new Error('Invalid sprite path');
  }
  return resolved;
}

function loadSpriteMeta() {
  try {
    ensureSpritesDir();
    const safeMeta = assertSpritePath(SPRITES_META_FILE);
    if (fs.existsSync(safeMeta)) {
      const parsed = JSON.parse(fs.readFileSync(safeMeta, 'utf-8')) as Partial<SpriteMeta>;
      const rotations: Record<string, number> = {};
      if (parsed.rotations && typeof parsed.rotations === 'object') {
        for (const [k, v] of Object.entries(parsed.rotations)) {
          if (ALLOWED_SPRITE_KEYS.has(k) && (v === 0 || v === 90 || v === -90 || v === 180)) {
            rotations[k] = v;
          }
        }
      }
      spriteMeta = {
        version: Number(parsed.version) || Date.now(),
        rotations,
      };
    }
  } catch {
    spriteMeta = { version: Date.now(), rotations: {} };
  }
}

function saveSpriteMeta() {
  ensureSpritesDir();
  spriteMeta.version = Date.now();
  fs.writeFileSync(assertSpritePath(SPRITES_META_FILE), JSON.stringify(spriteMeta, null, 2), 'utf-8');
}

function getSpriteManifest() {
  ensureSpritesDir();
  const keys: string[] = [];
  for (const key of ALLOWED_SPRITE_KEYS) {
    const filePath = assertSpritePath(path.join(SPRITES_DIR, `${key}.png`));
    if (fs.existsSync(filePath)) keys.push(key);
  }
  return {
    keys,
    rotations: spriteMeta.rotations,
    version: spriteMeta.version,
  };
}

function broadcastSpritesUpdated() {
  const manifest = getSpriteManifest();
  const payload = JSON.stringify({ type: 'spritesUpdated', manifest });
  for (const p of players.values()) {
    if (p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(payload);
    }
  }
}

loadProfiles();
loadAccounts();
loadRememberedSessions();
loadPromos();
loadSpriteMeta();

// ------------------ Server Simulation State ------------------
interface RuntimePlayer {
  id: string;
  role: PilotRole;
  ws: WebSocket;
  profile: PilotProfile;
  sector: SectorId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angle: number;
  hp: number;
  shield: number;
  isMoving: boolean;
  isAttacking: boolean;
  isMissileActive: boolean;
  isRepairing: boolean;
  isAutoHunt: boolean;
  isInSafeZone: boolean;
  isNearPortal: boolean;
  isDead: boolean;
  lockedEnemyId: string | null;
  lastShotMs: number;
  lastMissileShotMs: number;
  lastCombatMs: number;
  lastRadTickMs: number;
  radStack: number;
  radPct: number;
  respawnAtMs: number;
  autoRetreating: boolean;
  lastChatMs: number;
  damageDealtByEnemy: Map<string, number>;
}

interface RuntimeEnemy {
  id: string;
  sector: SectorId;
  kind: EnemyKind;
  name: string;
  isBoss: boolean;
  size: number;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  angle: number;
  speed: number;
  hp: number;
  maxHp: number;
  shield: number;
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
  provokedBy: string | null;
  lastShotMs: number;
  lastMissileShotMs: number;
  attackers: Map<string, number>; // playerId -> damage dealt
}

interface RuntimeMissile {
  id: string;
  sector: SectorId;
  x: number;
  y: number;
  angle: number;
  speed: number;
  damage: number;
  pierceRatio: number;
  isEnemy: boolean;
  ownerId: string;
  targetId: string;
  targetIsPlayer: boolean;
  bornAtMs: number;
}

interface RuntimeBonusBox {
  id: string;
  sector: SectorId;
  x: number;
  y: number;
}

const players = new Map<string, RuntimePlayer>();
const enemiesBySector: Record<SectorId, Map<string, RuntimeEnemy>> = {
  '1-1': new Map(),
  '1-2': new Map(),
};
const bonusBoxesBySector: Record<SectorId, Map<string, RuntimeBonusBox>> = {
  '1-1': new Map(),
  '1-2': new Map(),
};
const pendingBoxSpawns: Record<SectorId, number[]> = {
  '1-1': [],
  '1-2': [],
};
const missilesBySector: Record<SectorId, RuntimeMissile[]> = {
  '1-1': [],
  '1-2': [],
};
const pendingEvents: Record<SectorId, NetProjectileEvent[]> = {
  '1-1': [],
  '1-2': [],
};
const chatHistory: Record<SectorId, ChatMessage[]> = {
  '1-1': [],
  '1-2': [],
};

let seqId = 1;
function nextId(prefix: string): string {
  seqId += 1;
  return `${prefix}_${seqId}`;
}

function pushEvent(sector: SectorId, ev: NetProjectileEvent) {
  pendingEvents[sector].push(ev);
}

function pushChat(sector: SectorId, msg: ChatMessage) {
  chatHistory[sector].push(msg);
  if (chatHistory[sector].length > 40) {
    chatHistory[sector].shift();
  }
  broadcastToSector(sector, { type: 'chat', message: msg });
}

function spawnEnemy(sector: SectorId, kind: EnemyKind) {
  const arch = ENEMY_ARCHETYPES[kind];
  let ex = 0;
  let ey = 0;
  let tries = 0;
  do {
    ex = Math.random() * (MAP_WIDTH - 600) + 300;
    ey = Math.random() * (MAP_HEIGHT - 600) + 300;
    tries++;
  } while (
    tries < 50 &&
    (Math.hypot(ex - BASE_X, ey - BASE_Y) < SAFE_ZONE_RADIUS + 260 ||
      Math.hypot(ex - PORTAL_X, ey - PORTAL_Y) < PORTAL_RADIUS + 200)
  );

  const id = nextId(kind);
  enemiesBySector[sector].set(id, {
    id,
    sector,
    kind,
    name: arch.name,
    isBoss: arch.isBoss,
    size: arch.size,
    x: ex,
    y: ey,
    targetX: ex,
    targetY: ey,
    angle: Math.random() * Math.PI * 2,
    speed: arch.speed,
    hp: arch.maxHp,
    maxHp: arch.maxHp,
    shield: arch.maxShield,
    maxShield: arch.maxShield,
    damage: arch.damage,
    missileDamage: arch.missileDamage,
    missileCooldownMs: arch.missileCooldownMs,
    shieldPierce: arch.shieldPierce,
    rewardCoins: arch.rewardCoins,
    rewardStars: arch.rewardStars,
    rewardXp: arch.rewardXp,
    dropX2: arch.dropX2,
    dropX3: arch.dropX3,
    dropMissiles: arch.dropMissiles,
    provokedBy: null,
    lastShotMs: 0,
    lastMissileShotMs: 0,
    attackers: new Map(),
  });
}

function spawnBonusBox(sector: SectorId) {
  let bx = 0;
  let by = 0;
  let tries = 0;
  do {
    bx = Math.random() * (MAP_WIDTH - 480) + 240;
    by = Math.random() * (MAP_HEIGHT - 480) + 240;
    tries++;
  } while (
    tries < 40 &&
    (Math.hypot(bx - BASE_X, by - BASE_Y) < 260 ||
      Math.hypot(bx - PORTAL_X, by - PORTAL_Y) < 200)
  );
  const id = nextId('box');
  bonusBoxesBySector[sector].set(id, { id, sector, x: bx, y: by });
}

function rollBonusBoxReward(sector: SectorId): { def: BonusBoxDropDef; amount: number; label: string } {
  const roll = Math.random() * 100;
  let acc = 0;
  let chosen = BONUS_BOX_TABLE[0];
  for (const entry of BONUS_BOX_TABLE) {
    acc += entry.chancePct;
    if (roll < acc) {
      chosen = entry;
      break;
    }
  }
  const [min, max] = sector === '1-2' ? chosen.range12 : chosen.range11;
  const amount = Math.floor(Math.random() * (max - min + 1)) + min;
  const label =
    chosen.kind === 'stars'
      ? `Caixa Bônus: +${amount} Stars ★`
      : chosen.kind === 'coins'
        ? `Caixa Bônus: +${amount} Coins`
        : chosen.kind === 'x2'
          ? `Caixa Bônus: +${amount} Laser x2`
          : chosen.kind === 'x3'
            ? `Caixa Bônus: +${amount} Laser x3`
            : `Caixa Bônus: +${amount} Mísseis`;
  return { def: chosen, amount, label };
}

function populateSectors() {
  (['1-1', '1-2'] as SectorId[]).forEach((sec) => {
    const def = SECTOR_DEFS[sec];
    for (const [kind, count] of Object.entries(def.enemyCounts)) {
      for (let i = 0; i < (count || 0); i++) {
        spawnEnemy(sec, kind as EnemyKind);
      }
    }
    const boxCount = BONUS_BOX_COUNTS[sec] || 20;
    for (let i = 0; i < boxCount; i++) {
      spawnBonusBox(sec);
    }
  });
}

populateSectors();

function safeSend(ws: WebSocket, payload: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function broadcastToSector(sector: SectorId, payload: unknown) {
  const data = JSON.stringify(payload);
  for (const p of players.values()) {
    if (p.sector === sector && p.ws.readyState === WebSocket.OPEN) {
      p.ws.send(data);
    }
  }
}

function syncProfile(p: RuntimePlayer) {
  scheduleSave();
  safeSend(p.ws, {
    type: 'profile',
    profile: p.profile,
    stats: computeDerivedStats(p.profile),
  });
}

function clampHpShieldOnStatChange(p: RuntimePlayer, fullRestore = false) {
  const st = computeDerivedStats(p.profile);
  if (fullRestore) {
    p.hp = st.maxHp;
    p.shield = st.maxShield;
  } else {
    p.hp = Math.min(st.maxHp, p.hp);
    p.shield = Math.min(st.maxShield, p.shield);
  }
}

function applyDamageToTarget(
  target: { hp: number; shield: number },
  amount: number,
  pierceRatio: number,
  reduction = 0
): number {
  const effective = Math.max(1, amount * (1 - reduction));
  if (target.shield > 0) {
    const directHp = effective * pierceRatio;
    const shieldDmg = effective - directHp;
    if (target.shield >= shieldDmg) {
      target.shield -= shieldDmg;
      target.hp = Math.max(0, target.hp - directHp);
    } else {
      const overflow = shieldDmg - target.shield;
      target.shield = 0;
      target.hp = Math.max(0, target.hp - directHp - overflow);
    }
  } else {
    target.hp = Math.max(0, target.hp - effective);
  }
  return Math.round(effective);
}

function grantXp(p: RuntimePlayer, xpAmount: number) {
  p.profile.xp += xpAmount;
  let leveled = false;
  let need = xpForLevel(p.profile.level);
  while (p.profile.xp >= need) {
    p.profile.xp -= need;
    p.profile.level += 1;
    leveled = true;
    const st = computeDerivedStats(p.profile);
    p.hp = Math.min(st.maxHp, p.hp + Math.round(st.maxHp * 0.25));
    p.shield = st.maxShield;
    pushEvent(p.sector, {
      type: 'levelup',
      x: p.x,
      y: p.y,
      targetId: p.id,
      amount: p.profile.level,
      label: `Nível ${p.profile.level}!`,
    });
    need = xpForLevel(p.profile.level);
  }
  return leveled;
}

function ensureMissionPeriods(profile: PilotProfile): boolean {
  let changed = false;
  const dk = getDailyPeriodKey();
  if (profile.dailyKey !== dk || !profile.dailyStats || !Array.isArray(profile.claimedDaily)) {
    profile.dailyKey = dk;
    profile.dailyTier = getMissionTierForLevel(profile.level);
    profile.dailyStats = createEmptyMissionProgress();
    profile.claimedDaily = [];
    changed = true;
  } else if (profile.dailyTier === undefined) {
    profile.dailyTier = getMissionTierForLevel(profile.level);
    changed = true;
  }

  const wk = getWeeklyPeriodKey();
  if (profile.weeklyKey !== wk || !profile.weeklyStats || !Array.isArray(profile.claimedWeekly)) {
    profile.weeklyKey = wk;
    profile.weeklyTier = getMissionTierForLevel(profile.level);
    profile.weeklyStats = createEmptyMissionProgress();
    profile.claimedWeekly = [];
    changed = true;
  } else if (profile.weeklyTier === undefined) {
    profile.weeklyTier = getMissionTierForLevel(profile.level);
    changed = true;
  }
  return changed;
}

function recordMissionMetric(profile: PilotProfile, metric: MissionMetric, delta: number) {
  if (delta <= 0) return;
  ensureMissionPeriods(profile);
  profile.missionStats[metric] = (profile.missionStats[metric] || 0) + delta;
  if (profile.dailyStats) {
    profile.dailyStats[metric] = (profile.dailyStats[metric] || 0) + delta;
  }
  if (profile.weeklyStats) {
    profile.weeklyStats[metric] = (profile.weeklyStats[metric] || 0) + delta;
  }
}

function rewardEnemyKill(enemy: RuntimeEnemy, killer: RuntimePlayer | null) {
  const sector = enemy.sector;
  pushEvent(sector, {
    type: 'explosion',
    x: enemy.x,
    y: enemy.y,
    isBoss: enemy.isBoss,
    color: enemy.isBoss ? '#f59e0b' : '#fb7185',
  });

  // Reward every connected player in this sector who damaged the enemy (killer gets 100%, assists get proportional >= 35%)
  const maxDmg = Math.max(1, ...Array.from(enemy.attackers.values()), 1);
  for (const [pid, dmg] of enemy.attackers.entries()) {
    const p = players.get(pid);
    if (!p) continue;
    if (p.lockedEnemyId === enemy.id) {
      p.lockedEnemyId = null;
      if (!p.isAutoHunt) p.isAttacking = false;
    }
    p.damageDealtByEnemy.delete(enemy.id);

    const isKiller = killer && killer.id === pid;
    const share = isKiller ? 1 : Math.min(0.85, Math.max(0.35, dmg / maxDmg));
    const st = computeDerivedStats(p.profile);

    const coins = Math.round(enemy.rewardCoins * share * st.bountyMult);
    const stars = Math.max(1, Math.round(enemy.rewardStars * share));
    const xp = Math.round(enemy.rewardXp * share * st.bountyMult);

    p.profile.coins += coins;
    p.profile.stars += stars;
    p.profile.kills += 1;
    recordMissionMetric(p.profile, 'kills_any', 1);
    recordMissionMetric(p.profile, 'coins_earned', coins);

    if (enemy.kind === 'gnat') recordMissionMetric(p.profile, 'kills_gnat', 1);
    if (enemy.kind === 'boss_gnat') recordMissionMetric(p.profile, 'kills_boss_gnat', 1);
    if (enemy.kind === 'vex') recordMissionMetric(p.profile, 'kills_vex', 1);
    if (enemy.kind === 'reaper') recordMissionMetric(p.profile, 'kills_reaper', 1);
    if (enemy.kind === 'boss_vex') recordMissionMetric(p.profile, 'kills_boss_vex', 1);

    // Ammo & missile drops — keeps farming exciting!
    const gotX2 = Math.round(enemy.dropX2 * share);
    const gotX3 = Math.round(enemy.dropX3 * share);
    const gotMis = Math.round(enemy.dropMissiles * share);
    p.profile.ammo.x2 += gotX2;
    p.profile.ammo.x3 += gotX3;
    p.profile.ammo.missiles += gotMis;

    grantXp(p, xp);

    pushEvent(sector, {
      type: 'reward',
      x: enemy.x,
      y: enemy.y,
      targetId: p.id,
      amount: coins,
      label: `+${coins} Coins · +${stars} Stars${gotX3 > 0 ? ` · +${gotX3} x3` : ''}`,
    });

    syncProfile(p);
  }

  enemiesBySector[sector].delete(enemy.id);
  spawnEnemy(sector, enemy.kind);
}

function killPlayer(p: RuntimePlayer, now: number) {
  p.isDead = true;
  p.isAttacking = false;
  p.isRepairing = false;
  p.isAutoHunt = false;
  p.autoRetreating = false;
  p.radStack = 0;
  p.radPct = 0;
  p.lockedEnemyId = null;
  p.respawnAtMs = now + 3500;

  for (const e of enemiesBySector[p.sector].values()) {
    if (e.provokedBy === p.id) e.provokedBy = null;
  }

  pushEvent(p.sector, {
    type: 'explosion',
    x: p.x,
    y: p.y,
    isBoss: true,
    color: '#38bdf8',
  });
}

function respawnPlayer(p: RuntimePlayer) {
  const st = computeDerivedStats(p.profile);
  p.isDead = false;
  p.sector = '1-1';
  p.x = BASE_X;
  p.y = BASE_Y;
  p.targetX = BASE_X;
  p.targetY = BASE_Y;
  p.hp = st.maxHp;
  p.shield = st.maxShield;
  p.radStack = 0;
  p.radPct = 0;
  p.autoRetreating = false;
  p.lockedEnemyId = null;
  p.isAttacking = false;
  p.isRepairing = false;
  safeSend(p.ws, {
    type: 'sectorChanged',
    sector: p.sector,
    chat: chatHistory[p.sector],
  });
}

function findClosestEnemy(sector: SectorId, x: number, y: number): RuntimeEnemy | null {
  let closest: RuntimeEnemy | null = null;
  let minD = Infinity;
  for (const en of enemiesBySector[sector].values()) {
    const d = Math.hypot(en.x - x, en.y - y);
    if (d < minD) {
      minD = d;
      closest = en;
    }
  }
  return closest;
}

function consumeLaserAmmo(p: RuntimePlayer): { mode: AmmoMode; mult: number; color: string } {
  if (p.profile.ammoMode === 'x3') {
    if (p.profile.ammo.x3 > 0) {
      p.profile.ammo.x3 -= 1;
      if (p.profile.ammo.x3 === 0) {
        p.profile.ammoMode = p.profile.ammo.x2 > 0 ? 'x2' : 'x1';
      }
      return { mode: 'x3', mult: 3.0, color: '#f43f5e' };
    }
    p.profile.ammoMode = p.profile.ammo.x2 > 0 ? 'x2' : 'x1';
  }
  if (p.profile.ammoMode === 'x2') {
    if (p.profile.ammo.x2 > 0) {
      p.profile.ammo.x2 -= 1;
      if (p.profile.ammo.x2 === 0) {
        p.profile.ammoMode = 'x1';
      }
      return { mode: 'x2', mult: 2.0, color: '#f59e0b' };
    }
    p.profile.ammoMode = 'x1';
  }
  return { mode: 'x1', mult: 1.0, color: '#38bdf8' };
}

function fireDualLaser(p: RuntimePlayer, target: RuntimeEnemy, now: number) {
  const st = computeDerivedStats(p.profile);
  const { mult, color } = consumeLaserAmmo(p);
  const isCrit = Math.random() < st.critChance;
  const rawDmg = st.laserDamage * mult * (isCrit ? 1.6 : 1.0);
  const variance = 0.94 + Math.random() * 0.12;
  const finalDmg = Math.round(rawDmg * variance);

  p.lastShotMs = now;
  p.lastCombatMs = now;

  // Emit visual dual beam
  pushEvent(p.sector, {
    type: 'laser',
    sourceId: p.id,
    targetId: target.id,
    x: p.x,
    y: p.y,
    tx: target.x,
    ty: target.y,
    angle: p.angle,
    color: isCrit ? '#fde047' : color,
  });

  const dealt = applyDamageToTarget(target, finalDmg, st.shieldPierce);
  target.provokedBy = p.id;
  target.attackers.set(p.id, (target.attackers.get(p.id) || 0) + dealt);

  pushEvent(p.sector, {
    type: 'hit',
    x: target.x,
    y: target.y,
    amount: dealt,
    isCrit,
    targetId: target.id,
    color: isCrit ? '#fde047' : target.shield > 0 ? '#38bdf8' : '#fb923c',
  });

  if (target.hp <= 0) {
    rewardEnemyKill(target, p);
  } else if (p.profile.ammoMode !== 'x1') {
    // Keep ammo readout fresh while firing limited ammo
    safeSend(p.ws, {
      type: 'ammoTick',
      ammo: p.profile.ammo,
      ammoMode: p.profile.ammoMode,
    });
  }
}

function toNetPlayer(p: RuntimePlayer, now: number): NetPlayer {
  const st = computeDerivedStats(p.profile);
  return {
    id: p.id,
    name: p.profile.name,
    sector: p.sector,
    x: Number(p.x.toFixed(1)),
    y: Number(p.y.toFixed(1)),
    targetX: Number(p.targetX.toFixed(1)),
    targetY: Number(p.targetY.toFixed(1)),
    angle: Number(p.angle.toFixed(3)),
    shipId: p.profile.shipId,
    paintId: p.profile.paintId,
    hp: Math.round(p.hp),
    maxHp: st.maxHp,
    shield: Math.round(p.shield),
    maxShield: st.maxShield,
    isMoving: p.isMoving,
    isAttacking: p.isAttacking,
    isRepairing: p.isRepairing,
    isMissileActive: p.isMissileActive,
    isAutoHunt: p.isAutoHunt,
    isInSafeZone: p.isInSafeZone,
    isNearPortal: p.isNearPortal,
    isDead: p.isDead,
    radPct: p.radPct,
    lockedEnemyId: p.lockedEnemyId,
    missileCdLeftMs: Math.max(0, st.missileCooldownMs - (now - p.lastMissileShotMs)),
    repairCdLeftMs: Math.max(0, 3000 - (now - p.lastCombatMs)),
    respawnLeftSec: p.isDead ? Math.max(0, Math.ceil((p.respawnAtMs - now) / 1000)) : 0,
    level: p.profile.level,
    role: p.role,
    dronesCoin: p.profile.drones?.coin || 0,
    dronesStar: p.profile.drones?.star || 0,
    droneFormation: p.profile.droneFormation || 'circle',
  };
}

function toNetEnemy(e: RuntimeEnemy): NetEnemy {
  return {
    id: e.id,
    kind: e.kind,
    name: e.name,
    isBoss: e.isBoss,
    x: Number(e.x.toFixed(1)),
    y: Number(e.y.toFixed(1)),
    angle: Number(e.angle.toFixed(3)),
    hp: Math.round(e.hp),
    maxHp: e.maxHp,
    shield: Math.round(e.shield),
    maxShield: e.maxShield,
    size: e.size,
    provoked: e.provokedBy !== null,
  };
}

// ------------------ Authoritative Loop ------------------
let lastTickMs = Date.now();

setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.1, (now - lastTickMs) / 1000);
  lastTickMs = now;

  // 1. Update players
  for (const p of players.values()) {
    const st = computeDerivedStats(p.profile);
    if (p.isDead) {
      if (now >= p.respawnAtMs) {
        respawnPlayer(p);
      }
      continue;
    }

    const sectorEnemies = enemiesBySector[p.sector];

    // Clear invalid lock
    if (p.lockedEnemyId && !sectorEnemies.has(p.lockedEnemyId)) {
      p.lockedEnemyId = null;
      if (!p.isAutoHunt) p.isAttacking = false;
    }

    // Idle Auto-Hunt AI
    if (p.isAutoHunt) {
      const hpPct = p.hp / st.maxHp;
      if (!p.autoRetreating && hpPct < 0.3) {
        p.autoRetreating = true;
        p.isAttacking = false;
      } else if (p.autoRetreating && hpPct >= 0.85) {
        p.autoRetreating = false;
      }

      if (p.autoRetreating) {
        // Head toward safe base in 1-1 or kite away to repair in 1-2
        p.targetX = BASE_X;
        p.targetY = BASE_Y;
        if (now - p.lastCombatMs >= 3000 && p.hp < st.maxHp) {
          p.isRepairing = true;
        }
      } else {
        let tgt = p.lockedEnemyId ? sectorEnemies.get(p.lockedEnemyId) || null : null;
        if (!tgt) {
          tgt = findClosestEnemy(p.sector, p.x, p.y);
          p.lockedEnemyId = tgt ? tgt.id : null;
        }
        if (tgt) {
          const dist = Math.hypot(tgt.x - p.x, tgt.y - p.y);
          const orbitDist = Math.max(185, st.laserRange * 0.65);
          if (dist > orbitDist + 24) {
            p.targetX = tgt.x;
            p.targetY = tgt.y;
          } else {
            // Smooth circle strafe without backing straight in reverse
            const around = Math.atan2(p.y - tgt.y, p.x - tgt.x) + 0.45;
            p.targetX = Math.max(200, Math.min(MAP_WIDTH - 200, tgt.x + Math.cos(around) * orbitDist));
            p.targetY = Math.max(200, Math.min(MAP_HEIGHT - 200, tgt.y + Math.sin(around) * orbitDist));
          }
          p.isRepairing = false;
          p.isAttacking = true;
        }
      }
    }

    // Move player
    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const dist = Math.hypot(dx, dy);
    const locked = p.lockedEnemyId ? sectorEnemies.get(p.lockedEnemyId) || null : null;
    const inFireRange = Boolean(locked && Math.hypot(locked.x - p.x, locked.y - p.y) <= st.laserRange + 40);

    if (dist > 6) {
      p.isMoving = true;
      const moveAngle = Math.atan2(dy, dx);
      const step = Math.min(dist, st.speed * dt);
      p.x += Math.cos(moveAngle) * step;
      p.y += Math.sin(moveAngle) * step;
      if (!p.isAttacking || !inFireRange) {
        p.angle = moveAngle;
      }
    } else {
      p.isMoving = false;
    }

    // Face locked target only while actively firing in range
    if (p.isAttacking && locked && inFireRange) {
      p.angle = Math.atan2(locked.y - p.y, locked.x - p.x);
    }

    // Safe zone & portal checks
    const distBase = Math.hypot(p.x - BASE_X, p.y - BASE_Y);
    p.isInSafeZone = p.sector === '1-1' && distBase <= SAFE_ZONE_RADIUS;
    const gateX = p.sector === '1-1' ? PORTAL_X : BASE_X;
    const gateY = p.sector === '1-1' ? PORTAL_Y : BASE_Y;
    const distPortal = Math.hypot(p.x - gateX, p.y - gateY);
    p.isNearPortal = distPortal <= PORTAL_RADIUS;

    if (p.isInSafeZone) {
      p.isAttacking = false;
      p.hp = Math.min(st.maxHp, p.hp + st.maxHp * 0.08 * dt);
      p.shield = Math.min(st.maxShield, p.shield + st.maxShield * 0.14 * dt);
    }

    // Radiation zone outside map bounds
    const outX = p.x < 0 ? -p.x : p.x > MAP_WIDTH ? p.x - MAP_WIDTH : 0;
    const outY = p.y < 0 ? -p.y : p.y > MAP_HEIGHT ? p.y - MAP_HEIGHT : 0;
    const radDist = Math.hypot(outX, outY);
    if (radDist > 0) {
      p.lastCombatMs = now;
      p.isRepairing = false;
      const pct = Math.min(45, 2 + p.radStack * 2 + Math.floor(radDist / 160));
      p.radPct = pct;
      if (now - p.lastRadTickMs >= 1000) {
        p.lastRadTickMs = now;
        p.radStack += 1;
        const dmg = Math.round(st.maxHp * (pct / 100));
        p.hp = Math.max(0, p.hp - dmg);
        pushEvent(p.sector, {
          type: 'hit',
          x: p.x,
          y: p.y,
          amount: dmg,
          targetId: p.id,
          color: '#c084fc',
        });
      }
    } else {
      p.radStack = 0;
      p.radPct = 0;
    }

    // Repair robot
    if (p.isRepairing) {
      if (p.hp >= st.maxHp || now - p.lastCombatMs < 3000) {
        p.isRepairing = false;
      } else {
        p.hp = Math.min(st.maxHp, p.hp + st.repairRatePerSec * dt);
      }
    }

    // Passive shield regen outside combat
    if (!p.isInSafeZone && now - p.lastCombatMs >= st.shieldRegenDelayMs && p.shield < st.maxShield) {
      p.shield = Math.min(st.maxShield, p.shield + st.shieldRegenPerSec * dt);
    }

    // Player laser fire
    if (
      !p.isInSafeZone &&
      p.isAttacking &&
      locked &&
      !p.isRepairing &&
      Math.hypot(locked.x - p.x, locked.y - p.y) <= st.laserRange &&
      now - p.lastShotMs >= st.fireRateMs
    ) {
      fireDualLaser(p, locked, now);
    }

    // Player missile fire (consumes limited missile stock!)
    if (
      !p.isInSafeZone &&
      p.isMissileActive &&
      p.isAttacking &&
      locked &&
      !p.isRepairing &&
      p.profile.ammo.missiles > 0 &&
      Math.hypot(locked.x - p.x, locked.y - p.y) <= st.laserRange + MISSILE_RANGE_BONUS &&
      now - p.lastMissileShotMs >= st.missileCooldownMs
    ) {
      p.lastMissileShotMs = now;
      p.lastCombatMs = now;
      p.profile.ammo.missiles -= 1;
      const mId = nextId('pm');
      missilesBySector[p.sector].push({
        id: mId,
        sector: p.sector,
        x: p.x,
        y: p.y,
        angle: p.angle,
        speed: 450,
        damage: st.missileDamage,
        pierceRatio: st.shieldPierce,
        isEnemy: false,
        ownerId: p.id,
        targetId: locked.id,
        targetIsPlayer: false,
        bornAtMs: now,
      });
      safeSend(p.ws, {
        type: 'ammoTick',
        ammo: p.profile.ammo,
        ammoMode: p.profile.ammoMode,
      });
      pushEvent(p.sector, {
        type: 'missile',
        missileId: mId,
        x: p.x,
        y: p.y,
        angle: p.angle,
        sourceId: p.id,
      });
    }

    // Bonus Box pickup check (authoritative server roll)
    const sectorBoxes = bonusBoxesBySector[p.sector];
    for (const box of Array.from(sectorBoxes.values())) {
      if (Math.hypot(box.x - p.x, box.y - p.y) <= BONUS_BOX_COLLECT_RADIUS) {
        sectorBoxes.delete(box.id);
        const respawnDelay =
          BONUS_BOX_RESPAWN_MIN_MS +
          Math.random() * (BONUS_BOX_RESPAWN_MAX_MS - BONUS_BOX_RESPAWN_MIN_MS);
        pendingBoxSpawns[p.sector].push(now + respawnDelay);

        const { def, amount, label } = rollBonusBoxReward(p.sector);
        if (def.kind === 'coins') p.profile.coins += amount;
        else if (def.kind === 'stars') p.profile.stars += amount;
        else if (def.kind === 'x2') p.profile.ammo.x2 += amount;
        else if (def.kind === 'x3') p.profile.ammo.x3 += amount;
        else if (def.kind === 'missiles') p.profile.ammo.missiles += amount;
        recordMissionMetric(p.profile, 'boxes_collected', 1);

        pushEvent(p.sector, {
          type: 'boxPickup',
          x: box.x,
          y: box.y,
          targetId: p.id,
          amount,
          color: def.color,
          isCrit: Boolean(def.isRare),
          label,
        });
        syncProfile(p);
      }
    }

    if (p.hp <= 0 && !p.isDead) {
      killPlayer(p, now);
    }
  }

  // 2. Update sectors (bonus box respawns + enemies + missiles + broadcast snapshot)
  (['1-1', '1-2'] as SectorId[]).forEach((sector) => {
    const queue = pendingBoxSpawns[sector];
    for (let i = queue.length - 1; i >= 0; i--) {
      if (now >= queue[i]) {
        queue.splice(i, 1);
        spawnBonusBox(sector);
      }
    }

    const sectorEnemies = enemiesBySector[sector];
    const sectorPlayers = Array.from(players.values()).filter((pl) => pl.sector === sector);
    if (sectorPlayers.length === 0) {
      // Still clear pending events when sector is empty
      pendingEvents[sector] = [];
      return;
    }

    // Update missiles
    const mList = missilesBySector[sector];
    for (let i = mList.length - 1; i >= 0; i--) {
      const m = mList[i];
      if (now - m.bornAtMs > 5000) {
        mList.splice(i, 1);
        continue;
      }

      if (m.targetIsPlayer) {
        const tp = players.get(m.targetId);
        if (!tp || tp.isDead || tp.isInSafeZone || tp.sector !== sector) {
          mList.splice(i, 1);
          continue;
        }
        const ddx = tp.x - m.x;
        const ddy = tp.y - m.y;
        const d = Math.hypot(ddx, ddy);
        m.angle = Math.atan2(ddy, ddx);
        if (d < 28) {
          const st = computeDerivedStats(tp.profile);
          const dealt = applyDamageToTarget(tp, m.damage, m.pierceRatio, st.damageReduction);
          tp.lastCombatMs = now;
          pushEvent(sector, {
            type: 'hit',
            x: tp.x,
            y: tp.y,
            amount: dealt,
            targetId: tp.id,
            color: '#e879f9',
          });
          pushEvent(sector, { type: 'explosion', x: tp.x, y: tp.y, isBoss: false, color: '#e879f9' });
          if (tp.hp <= 0 && !tp.isDead) killPlayer(tp, now);
          mList.splice(i, 1);
        } else {
          m.x += Math.cos(m.angle) * m.speed * dt;
          m.y += Math.sin(m.angle) * m.speed * dt;
        }
      } else {
        const te = sectorEnemies.get(m.targetId);
        if (!te) {
          mList.splice(i, 1);
          continue;
        }
        const ddx = te.x - m.x;
        const ddy = te.y - m.y;
        const d = Math.hypot(ddx, ddy);
        m.angle = Math.atan2(ddy, ddx);
        if (d < te.size * 0.48) {
          const dealt = applyDamageToTarget(te, m.damage, m.pierceRatio);
          const owner = players.get(m.ownerId) || null;
          te.provokedBy = m.ownerId;
          te.attackers.set(m.ownerId, (te.attackers.get(m.ownerId) || 0) + dealt);
          pushEvent(sector, {
            type: 'hit',
            x: te.x,
            y: te.y,
            amount: dealt,
            targetId: te.id,
            color: '#fb923c',
          });
          pushEvent(sector, { type: 'explosion', x: te.x, y: te.y, isBoss: false, color: '#f59e0b' });
          if (te.hp <= 0) rewardEnemyKill(te, owner);
          mList.splice(i, 1);
        } else {
          m.x += Math.cos(m.angle) * m.speed * dt;
          m.y += Math.sin(m.angle) * m.speed * dt;
        }
      }
    }

    // Update enemies
    for (const en of Array.from(sectorEnemies.values())) {
      // Keep enemies out of Sector 1-1 base safe zone
      if (sector === '1-1') {
        const dBase = Math.hypot(en.x - BASE_X, en.y - BASE_Y);
        if (dBase < SAFE_ZONE_RADIUS + 60) {
          const pushAng = Math.atan2(en.y - BASE_Y, en.x - BASE_X);
          en.x = BASE_X + Math.cos(pushAng) * (SAFE_ZONE_RADIUS + 60);
          en.y = BASE_Y + Math.sin(pushAng) * (SAFE_ZONE_RADIUS + 60);
          en.targetX = en.x + Math.cos(pushAng) * 320;
          en.targetY = en.y + Math.sin(pushAng) * 320;
        }
      }

      // Check provoked player
      let aggro = en.provokedBy ? players.get(en.provokedBy) || null : null;
      if (aggro && (aggro.isDead || aggro.isInSafeZone || aggro.sector !== sector)) {
        en.provokedBy = null;
        aggro = null;
      }

      // In Sector 1-2, Reapers & Boss Vex are lightly aggressive when pilots fly close!
      if (!aggro && sector === '1-2' && (en.kind === 'reaper' || en.isBoss)) {
        for (const sp of sectorPlayers) {
          if (!sp.isDead && !sp.isInSafeZone && Math.hypot(sp.x - en.x, sp.y - en.y) < 380) {
            en.provokedBy = sp.id;
            aggro = sp;
            break;
          }
        }
      }

      if (aggro) {
        const dP = Math.hypot(aggro.x - en.x, aggro.y - en.y);
        if (dP > 760) {
          en.provokedBy = null;
        } else {
          en.angle = Math.atan2(aggro.y - en.y, aggro.x - en.x);
          if (dP > 190) {
            en.x += Math.cos(en.angle) * en.speed * dt;
            en.y += Math.sin(en.angle) * en.speed * dt;
          }
          if (dP <= 420 && now - en.lastShotMs >= 1150) {
            en.lastShotMs = now;
            aggro.lastCombatMs = now;
            const st = computeDerivedStats(aggro.profile);
            const dealt = applyDamageToTarget(aggro, en.damage, en.shieldPierce, st.damageReduction);
            pushEvent(sector, {
              type: 'laser',
              sourceId: en.id,
              targetId: aggro.id,
              x: en.x,
              y: en.y,
              tx: aggro.x,
              ty: aggro.y,
              angle: en.angle,
              color: en.isBoss ? '#f59e0b' : '#fb7185',
            });
            pushEvent(sector, {
              type: 'hit',
              x: aggro.x,
              y: aggro.y,
              amount: dealt,
              targetId: aggro.id,
              color: '#f43f5e',
            });
            if (aggro.hp <= 0 && !aggro.isDead) killPlayer(aggro, now);
          }
          if (dP <= 480 && now - en.lastMissileShotMs >= en.missileCooldownMs) {
            en.lastMissileShotMs = now;
            aggro.lastCombatMs = now;
            const mId = nextId('em');
            missilesBySector[sector].push({
              id: mId,
              sector,
              x: en.x,
              y: en.y,
              angle: en.angle,
              speed: 380,
              damage: en.missileDamage,
              pierceRatio: en.shieldPierce,
              isEnemy: true,
              ownerId: en.id,
              targetId: aggro.id,
              targetIsPlayer: true,
              bornAtMs: now,
            });
          }
        }
      } else {
        // Gentle patrol
        const pdx = en.targetX - en.x;
        const pdy = en.targetY - en.y;
        if (Math.hypot(pdx, pdy) < 28) {
          en.targetX = Math.random() * (MAP_WIDTH - 500) + 250;
          en.targetY = Math.random() * (MAP_HEIGHT - 500) + 250;
        } else {
          en.angle = Math.atan2(pdy, pdx);
          en.x += Math.cos(en.angle) * en.speed * 0.55 * dt;
          en.y += Math.sin(en.angle) * en.speed * 0.55 * dt;
        }
        // Slow shield recovery while out of combat
        if (en.shield < en.maxShield) {
          en.shield = Math.min(en.maxShield, en.shield + en.maxShield * 0.015 * dt);
        }
      }
    }

    // Broadcast authoritative snapshot to everyone in this sector
    const snapshot = {
      type: 'snapshot',
      sector,
      serverTime: now,
      onlineTotal: players.size,
      players: sectorPlayers.map((pl) => toNetPlayer(pl, now)),
      enemies: Array.from(sectorEnemies.values()).map(toNetEnemy),
      boxes: Array.from(bonusBoxesBySector[sector].values()).map(
        (b): NetBonusBox => ({
          id: b.id,
          x: Math.round(b.x),
          y: Math.round(b.y),
        })
      ),
      missiles: mList.map(
        (m): NetMissile => ({
          id: m.id,
          x: Number(m.x.toFixed(1)),
          y: Number(m.y.toFixed(1)),
          angle: Number(m.angle.toFixed(3)),
          isEnemy: m.isEnemy,
          targetId: m.targetId,
        })
      ),
      events: pendingEvents[sector],
    };
    pendingEvents[sector] = [];
    const raw = JSON.stringify(snapshot);
    for (const pl of sectorPlayers) {
      if (pl.ws.readyState === WebSocket.OPEN) {
        pl.ws.send(raw);
      }
    }
  });
}, TICK_MS);

// ------------------ HTTP & WebSocket Server ------------------
async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '6mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, online: players.size });
  });

  app.get('/api/sprites/manifest', (_req, res) => {
    res.json(getSpriteManifest());
  });

  app.get('/api/sprites/:key.png', (req, res) => {
    const key = String(req.params.key || '');
    if (!ALLOWED_SPRITE_KEYS.has(key)) {
      res.status(404).end();
      return;
    }
    const filePath = assertSpritePath(path.join(SPRITES_DIR, `${key}.png`));
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(filePath);
  });

  app.post('/api/sprites/:key', (req, res) => {
    const acc = getAccountFromToken(extractBearerToken(req));
    if (!acc || acc.role !== 'admin') {
      res.status(403).json({ error: 'Apenas a conta Administradora pode salvar os PNGs do servidor.' });
      return;
    }
    const key = String(req.params.key || '');
    if (!ALLOWED_SPRITE_KEYS.has(key)) {
      res.status(400).json({ error: 'Sprite inválido.' });
      return;
    }
    const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
    if (!dataUrl.startsWith('data:image/png;base64,')) {
      res.status(400).json({ error: 'Envie uma imagem no formato PNG válido.' });
      return;
    }
    const b64 = dataUrl.slice('data:image/png;base64,'.length);
    const buf = Buffer.from(b64, 'base64');
    if (buf.length < 24 || buf.length > MAX_SPRITE_BYTES) {
      res.status(400).json({ error: 'O PNG precisa ter no máximo 4 MB.' });
      return;
    }
    if (!buf.subarray(0, 8).equals(PNG_MAGIC)) {
      res.status(400).json({ error: 'Arquivo não é um PNG válido.' });
      return;
    }

    ensureSpritesDir();
    const filePath = assertSpritePath(path.join(SPRITES_DIR, `${key}.png`));
    fs.writeFileSync(filePath, buf);

    const rot = Number(req.body?.rotation);
    if (rot === 0 || rot === 90 || rot === -90 || rot === 180) {
      spriteMeta.rotations[key] = rot;
    }
    saveSpriteMeta();
    broadcastSpritesUpdated();
    res.json({ ok: true, manifest: getSpriteManifest() });
  });

  app.post('/api/sprites/:key/rotation', (req, res) => {
    const acc = getAccountFromToken(extractBearerToken(req));
    if (!acc || acc.role !== 'admin') {
      res.status(403).json({ error: 'Apenas o Admin pode alterar a rotação padrão.' });
      return;
    }
    const key = String(req.params.key || '');
    if (!ALLOWED_SPRITE_KEYS.has(key)) {
      res.status(400).json({ error: 'Sprite inválido.' });
      return;
    }
    const rot = Number(req.body?.rotation);
    if (rot !== 0 && rot !== 90 && rot !== -90 && rot !== 180) {
      res.status(400).json({ error: 'Ângulo inválido.' });
      return;
    }
    spriteMeta.rotations[key] = rot;
    saveSpriteMeta();
    broadcastSpritesUpdated();
    res.json({ ok: true, manifest: getSpriteManifest() });
  });

  app.delete('/api/sprites/:key', (req, res) => {
    const acc = getAccountFromToken(extractBearerToken(req));
    if (!acc || acc.role !== 'admin') {
      res.status(403).json({ error: 'Apenas a conta Administradora pode remover PNGs do servidor.' });
      return;
    }
    const key = String(req.params.key || '');
    if (!ALLOWED_SPRITE_KEYS.has(key)) {
      res.status(400).json({ error: 'Sprite inválido.' });
      return;
    }
    ensureSpritesDir();
    const filePath = assertSpritePath(path.join(SPRITES_DIR, `${key}.png`));
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
    delete spriteMeta.rotations[key];
    saveSpriteMeta();
    broadcastSpritesUpdated();
    res.json({ ok: true, manifest: getSpriteManifest() });
  });

  app.get('/api/auth/status', (_req, res) => {
    res.json({ adminNeedsSetup: adminNeedsSetup() });
  });

  app.post('/api/auth/register', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde um minuto.' });
      return;
    }

    const name = typeof req.body?.name === 'string' ? req.body.name.trim().slice(0, 18) : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (name.length < 2) {
      res.status(400).json({ error: 'Escolha um nome de piloto com pelo menos 2 caracteres.' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido.' });
      return;
    }
    if (password.length < 6 || password.length > 128) {
      res.status(400).json({ error: 'A senha deve ter entre 6 e 128 caracteres.' });
      return;
    }
    if (email === ENV_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Este e-mail é reservado para a conta Administradora.' });
      return;
    }
    if (accountsByEmail.has(email)) {
      res.status(409).json({ error: 'Já existe uma conta cadastrada com este e-mail.' });
      return;
    }

    try {
      const passwordHash = await hashPassword(password);
      const id = 'acc_' + crypto.randomUUID();
      const account: AccountRecord = {
        id,
        email,
        name,
        passwordHash,
        role: 'player',
        createdAt: Date.now(),
      };
      accountsByEmail.set(email, account);
      accountsById.set(id, account);
      flushAccountsNow();

      const profile = createDefaultProfile(id, name);
      profile.role = 'player';
      savedProfiles.set(id, profile);
      scheduleSave();

      const token = createSession(id);
      res.status(201).json({ token, user: sanitizePublicUser(account) });
    } catch {
      res.status(500).json({ error: 'Não foi possível criar a conta agora.' });
    }
  });

  app.post('/api/auth/admin-setup', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde um minuto.' });
      return;
    }
    if (!adminNeedsSetup()) {
      res.status(403).json({ error: 'A conta Administradora já está configurada.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const name = typeof req.body?.name === 'string' && req.body.name.trim()
      ? req.body.name.trim().slice(0, 18)
      : 'Admin';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'Informe um e-mail válido para a conta Admin.' });
      return;
    }
    if (email !== ENV_ADMIN_EMAIL) {
      res.status(403).json({ error: 'Use o e-mail autorizado do proprietário para configurar o Admin.' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ error: 'A senha de administrador precisa ter entre 8 e 128 caracteres.' });
      return;
    }

    try {
      // Atomic re-check right before writing
      if (!adminNeedsSetup()) {
        res.status(403).json({ error: 'A conta Administradora já está configurada.' });
        return;
      }
      const passwordHash = await hashPassword(password);
      const id = 'adm_' + crypto.randomUUID();
      const account: AccountRecord = {
        id,
        email,
        name,
        passwordHash,
        role: 'admin',
        createdAt: Date.now(),
      };
      accountsByEmail.set(email, account);
      accountsById.set(id, account);
      flushAccountsNow();

      const profile = createAdminProfile(id, name);
      savedProfiles.set(id, profile);
      scheduleSave();

      const token = createSession(id);
      res.status(201).json({ token, user: sanitizePublicUser(account) });
    } catch {
      res.status(500).json({ error: 'Erro ao configurar a conta Administradora.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    const ip = req.ip || 'local';
    if (!checkAuthRateLimit(ip)) {
      res.status(429).json({ error: 'Muitas tentativas. Aguarde um minuto.' });
      return;
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const remember = Boolean(req.body?.remember);

    if (!isValidEmail(email) || !password || password.length > 128) {
      res.status(400).json({ error: 'E-mail ou senha inválidos.' });
      return;
    }

    // Env ADMIN_PASSCODE always takes priority for the owner's admin account
    if (ENV_ADMIN_PASSCODE && email === ENV_ADMIN_EMAIL) {
      if (!safeEqualStrings(password, ENV_ADMIN_PASSCODE)) {
        res.status(401).json({ error: 'E-mail ou senha incorretos.' });
        return;
      }
      let adminAcc = accountsByEmail.get(ENV_ADMIN_EMAIL);
      if (!adminAcc) {
        const id = 'adm_env_owner';
        adminAcc = {
          id,
          email: ENV_ADMIN_EMAIL,
          name: 'Admin',
          passwordHash: '',
          role: 'admin',
          createdAt: Date.now(),
        };
        accountsByEmail.set(ENV_ADMIN_EMAIL, adminAcc);
        accountsById.set(id, adminAcc);
        scheduleSaveAccounts();
      } else {
        adminAcc.role = 'admin';
      }
      if (!savedProfiles.has(adminAcc.id)) {
        savedProfiles.set(adminAcc.id, createAdminProfile(adminAcc.id, adminAcc.name));
        scheduleSave();
      }
      const token = createSession(adminAcc.id);
      if (remember) {
        const rawCookie = createRememberCookie(adminAcc.id);
        setRememberCookieHeader(res, rawCookie);
      } else {
        clearRememberCookieHeader(res);
      }
      res.json({ token, user: sanitizePublicUser(adminAcc) });
      return;
    }

    const account = accountsByEmail.get(email);
    if (!account || !account.passwordHash) {
      res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      return;
    }

    const valid = await verifyPassword(password, account.passwordHash);
    if (!valid) {
      res.status(401).json({ error: 'E-mail ou senha incorretos.' });
      return;
    }

    if (!savedProfiles.has(account.id)) {
      const p = account.role === 'admin'
        ? createAdminProfile(account.id, account.name)
        : createDefaultProfile(account.id, account.name);
      savedProfiles.set(account.id, p);
      scheduleSave();
    }

    const token = createSession(account.id);
    if (remember) {
      const rawCookie = createRememberCookie(account.id);
      setRememberCookieHeader(res, rawCookie);
    } else {
      clearRememberCookieHeader(res);
    }
    res.json({ token, user: sanitizePublicUser(account) });
  });

  app.get('/api/auth/session', (req, res) => {
    if (!verifyRequestOriginOrHeader(req)) {
      res.status(403).json({ ok: false });
      return;
    }
    const found = getAccountFromRememberCookie(req);
    if (!found) {
      res.status(401).json({ ok: false });
      return;
    }
    if (!savedProfiles.has(found.account.id)) {
      const p = found.account.role === 'admin'
        ? createAdminProfile(found.account.id, found.account.name)
        : createDefaultProfile(found.account.id, found.account.name);
      savedProfiles.set(found.account.id, p);
      scheduleSave();
    }
    // Issue a fresh in-memory WS/Bearer token while keeping the cookie strictly HttpOnly
    const token = createSession(found.account.id);
    res.json({ ok: true, token, user: sanitizePublicUser(found.account) });
  });

  app.get('/api/auth/me', (req, res) => {
    const token = extractBearerToken(req);
    const acc = getAccountFromToken(token);
    if (!acc) {
      res.status(401).json({ error: 'Sessão inválida ou expirada.' });
      return;
    }
    res.json({ user: sanitizePublicUser(acc) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearerToken(req);
    const cookieFound = getAccountFromRememberCookie(req);
    // Enforce Origin/custom header check whenever cookie auth is present
    if (!token && cookieFound && !verifyRequestOriginOrHeader(req)) {
      res.status(403).json({ error: 'Origem da requisição inválida.' });
      return;
    }
    if (cookieFound) {
      rememberedSessions.delete(cookieFound.hash);
      flushRememberedSessionsNow();
    }
    clearRememberCookieHeader(res);
    if (token) {
      const acc = getAccountFromToken(token);
      sessions.delete(token);
      if (acc) {
        const live = players.get(acc.id);
        if (live) {
          try {
            live.ws.close();
          } catch {
            // ignore
          }
          players.delete(acc.id);
        }
      }
    }
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let currentPlayer: RuntimePlayer | null = null;

    ws.on('message', (buf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(buf));
      } catch {
        return;
      }

      const type = String(msg.type || '');

      if (type === 'auth') {
        const account = getAccountFromToken(msg.token);
        if (!account) {
          safeSend(ws, { type: 'authError', error: 'Sessão inválida ou expirada. Faça login novamente.' });
          return;
        }

        const pid = account.id;
        // Disconnect previous socket for same account to avoid duplicates
        const existing = players.get(pid);
        if (existing) {
          try {
            existing.ws.close();
          } catch {
            // ignore
          }
          players.delete(pid);
        }

        let profile = savedProfiles.get(pid);
        if (!profile) {
          profile = account.role === 'admin'
            ? createAdminProfile(pid, account.name)
            : createDefaultProfile(pid, account.name);
          savedProfiles.set(pid, profile);
          scheduleSave();
        }
        profile.name = account.name;
        profile.role = account.role;
        ensureMissionPeriods(profile);

        const st = computeDerivedStats(profile);
        currentPlayer = {
          id: pid,
          role: account.role,
          ws,
          profile,
          sector: '1-1',
          x: BASE_X + (Math.random() - 0.5) * 120,
          y: BASE_Y + (Math.random() - 0.5) * 120,
          targetX: BASE_X,
          targetY: BASE_Y,
          angle: 0,
          hp: st.maxHp,
          shield: st.maxShield,
          isMoving: false,
          isAttacking: false,
          isMissileActive: true,
          isRepairing: false,
          isAutoHunt: false,
          isInSafeZone: true,
          isNearPortal: false,
          isDead: false,
          lockedEnemyId: null,
          lastShotMs: 0,
          lastMissileShotMs: 0,
          lastCombatMs: 0,
          lastRadTickMs: 0,
          radStack: 0,
          radPct: 0,
          respawnAtMs: 0,
          autoRetreating: false,
          lastChatMs: 0,
          damageDealtByEnemy: new Map(),
        };
        currentPlayer.targetX = currentPlayer.x;
        currentPlayer.targetY = currentPlayer.y;
        players.set(pid, currentPlayer);

        safeSend(ws, {
          type: 'welcome',
          selfId: pid,
          sector: currentPlayer.sector,
          profile,
          stats: st,
          chat: chatHistory[currentPlayer.sector],
        });

        pushChat(currentPlayer.sector, {
          id: nextId('sys'),
          sender: 'Estação',
          sector: currentPlayer.sector,
          text: `${profile.name} entrou no Setor 1-1.`,
          ts: Date.now(),
          isSystem: true,
        });
        return;
      }

      if (!currentPlayer) return;
      const p = currentPlayer;
      const now = Date.now();

      switch (type) {
        case 'move': {
          if (p.isDead) return;
          const tx = Number(msg.x);
          const ty = Number(msg.y);
          if (!Number.isFinite(tx) || !Number.isFinite(ty)) return;
          p.targetX = Math.max(-900, Math.min(MAP_WIDTH + 900, tx));
          p.targetY = Math.max(-900, Math.min(MAP_HEIGHT + 900, ty));
          // Manual movement cancels auto-hunt navigation gracefully
          if (p.isAutoHunt) {
            p.isAutoHunt = false;
            p.autoRetreating = false;
          }
          break;
        }
        case 'lockTarget': {
          if (p.isDead) return;
          const eid = typeof msg.enemyId === 'string' ? msg.enemyId : null;
          if (eid && enemiesBySector[p.sector].has(eid)) {
            p.lockedEnemyId = eid;
          }
          break;
        }
        case 'toggleAttack': {
          if (p.isDead || p.isInSafeZone) return;
          if (!p.lockedEnemyId || !enemiesBySector[p.sector].has(p.lockedEnemyId)) {
            const c = findClosestEnemy(p.sector, p.x, p.y);
            if (c) {
              p.lockedEnemyId = c.id;
              p.isAttacking = true;
              p.isRepairing = false;
            }
          } else {
            p.isAttacking = !p.isAttacking;
            if (p.isAttacking) p.isRepairing = false;
          }
          break;
        }
        case 'toggleMissile': {
          if (p.isDead) return;
          p.isMissileActive = !p.isMissileActive;
          if (p.isMissileActive && !p.lockedEnemyId) {
            const c = findClosestEnemy(p.sector, p.x, p.y);
            if (c) p.lockedEnemyId = c.id;
          }
          break;
        }
        case 'toggleRepair': {
          if (p.isDead || now - p.lastCombatMs < 3000) return;
          p.isRepairing = !p.isRepairing;
          if (p.isRepairing) {
            p.isAttacking = false;
            p.isAutoHunt = false;
          }
          break;
        }
        case 'toggleAutoHunt': {
          if (p.isDead) return;
          p.isAutoHunt = !p.isAutoHunt;
          p.autoRetreating = false;
          if (p.isAutoHunt) {
            p.isRepairing = false;
            p.isMissileActive = true;
          } else {
            p.isAttacking = false;
          }
          break;
        }
        case 'setAmmoMode': {
          const mode = msg.mode as AmmoMode;
          if (mode === 'x1' || mode === 'x2' || mode === 'x3') {
            if (mode === 'x1' || p.profile.ammo[mode] > 0) {
              p.profile.ammoMode = mode;
              syncProfile(p);
            }
          }
          break;
        }
        case 'jumpPortal': {
          if (p.isDead || !p.isNearPortal) return;
          const nextSec: SectorId = SECTOR_DEFS[p.sector].targetSector;
          pushEvent(p.sector, { type: 'portal', x: p.x, y: p.y, sourceId: p.id });
          p.sector = nextSec;
          p.x = nextSec === '1-2' ? BASE_X : PORTAL_X;
          p.y = nextSec === '1-2' ? BASE_Y : PORTAL_Y;
          p.targetX = p.x;
          p.targetY = p.y;
          p.lockedEnemyId = null;
          p.isAttacking = false;
          if (nextSec === '1-2') {
            p.profile.missionStats.visited_1_2 = Math.max(1, p.profile.missionStats.visited_1_2 || 0);
            syncProfile(p);
          }
          pushEvent(nextSec, { type: 'portal', x: p.x, y: p.y, sourceId: p.id });
          safeSend(p.ws, {
            type: 'sectorChanged',
            sector: p.sector,
            chat: chatHistory[p.sector],
          });
          break;
        }
        case 'buyUpgrade': {
          const key = msg.key as UpgradeKey;
          const def = UPGRADE_DEFS.find((u) => u.key === key);
          if (!def) return;
          const curLvl = p.profile.upgrades[key] || 1;
          if (curLvl >= def.maxLevel) return;
          const cost = getUpgradeCost(def, curLvl);
          if (p.profile[def.currency] < cost) return;
          p.profile[def.currency] -= cost;
          p.profile.upgrades[key] = curLvl + 1;
          recordMissionMetric(p.profile, 'upgrades_bought', 1);
          if (key === 'shield') {
            const st = computeDerivedStats(p.profile);
            p.shield = Math.min(st.maxShield, p.shield + 5000);
          }
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'buyAmmo': {
          const packId = String(msg.packId || '');
          const pack = AMMO_PACKS.find((a) => a.id === packId);
          if (!pack) return;
          if (p.profile[pack.currency] < pack.cost) return;
          p.profile[pack.currency] -= pack.cost;
          p.profile.ammo[pack.ammoType] += pack.amount;
          syncProfile(p);
          break;
        }
        case 'buyDrone': {
          const dType = msg.droneType as DroneType;
          if (dType !== 'coin' && dType !== 'star') return;
          const drones = p.profile.drones || (p.profile.drones = { coin: 0, star: 0 });
          const total = drones.coin + drones.star;
          if (total >= MAX_DRONES) return;
          const def = DRONE_DEFS[dType];
          const ownedOfType = drones[dType];
          const cost = getDroneCost(dType, ownedOfType);
          if (p.profile[def.currency] < cost) return;
          p.profile[def.currency] -= cost;
          drones[dType] = ownedOfType + 1;
          if (def.bonusShield > 0) {
            const st = computeDerivedStats(p.profile);
            p.shield = Math.min(st.maxShield, p.shield + def.bonusShield);
          }
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'sellCoinDrone':
        case 'sellDrone': {
          const dType: DroneType = type === 'sellCoinDrone' ? 'coin' : (msg.droneType as DroneType);
          if (dType !== 'coin' && dType !== 'star') return;
          const drones = p.profile.drones || (p.profile.drones = { coin: 0, star: 0 });
          const owned = drones[dType];
          if (owned <= 0) return;
          const def = DRONE_DEFS[dType];
          const refund = getDroneSellRefund(dType, owned);
          drones[dType] = owned - 1;
          p.profile[def.currency] += refund;
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'setDroneFormation': {
          const fid = String(msg.formation || '') as DroneFormationId;
          if (fid !== 'circle' && fid !== 'triangle' && fid !== 'line') return;
          const owned = p.profile.ownedFormations || (p.profile.ownedFormations = []);
          if (!owned.includes(fid)) {
            const def = getDroneFormationDef(fid);
            if (p.profile.stars < def.costStars) return;
            p.profile.stars -= def.costStars;
            owned.push(fid);
          }
          p.profile.droneFormation = fid;
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'selectShip': {
          const sid = msg.shipId as ShipId;
          const def = SHIP_DEFS[sid];
          if (!def) return;
          if (!p.profile.ownedShips.includes(sid)) {
            if (p.profile[def.currency] < def.cost) return;
            p.profile[def.currency] -= def.cost;
            p.profile.ownedShips.push(sid);
          }
          p.profile.shipId = sid;
          p.profile.paintId = def.defaultPaint;
          clampHpShieldOnStatChange(p, true);
          syncProfile(p);
          break;
        }
        case 'setPaint': {
          const pid = msg.paintId as PaintId;
          if (!PAINT_DEFS.some((pt) => pt.id === pid)) return;
          p.profile.paintId = pid;
          syncProfile(p);
          break;
        }
        case 'unlockSkill': {
          const skillId = String(msg.skillId || '');
          const def = SKILL_DEFS.find((s) => s.id === skillId);
          if (!def) return;
          if (p.profile.skillPoints <= 0) return;
          const cur = p.profile.skills[skillId] || 0;
          if (cur >= def.maxRank) return;
          if (def.requires && (p.profile.skills[def.requires] || 0) < 1) return;
          p.profile.skillPoints -= 1;
          p.profile.skills[skillId] = cur + 1;
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'resetSkills': {
          let spent = 0;
          for (const v of Object.values(p.profile.skills)) spent += v;
          if (spent <= 0 || p.profile.stars < SKILL_RESET_COST_STARS) return;
          p.profile.stars -= SKILL_RESET_COST_STARS;
          p.profile.skills = {};
          p.profile.skillPoints += spent;
          clampHpShieldOnStatChange(p);
          syncProfile(p);
          break;
        }
        case 'claimMission': {
          const mid = String(msg.missionId || '');
          ensureMissionPeriods(p.profile);

          const dailyTier: MissionTierIndex = p.profile.dailyTier ?? getMissionTierForLevel(p.profile.level);
          const weeklyTier: MissionTierIndex = p.profile.weeklyTier ?? getMissionTierForLevel(p.profile.level);

          let def: MissionDef | undefined = MISSION_DEFS.find((m) => m.id === mid);
          let claimedList = p.profile.claimedMissions;
          let statsSource = p.profile.missionStats;

          if (!def) {
            def = getDailyMissionsForTier(dailyTier).find((m) => m.id === mid);
            if (def) {
              claimedList = p.profile.claimedDaily || (p.profile.claimedDaily = []);
              statsSource = p.profile.dailyStats || (p.profile.dailyStats = createEmptyMissionProgress());
            }
          }
          if (!def) {
            def = getWeeklyMissionsForTier(weeklyTier).find((m) => m.id === mid);
            if (def) {
              claimedList = p.profile.claimedWeekly || (p.profile.claimedWeekly = []);
              statsSource = p.profile.weeklyStats || (p.profile.weeklyStats = createEmptyMissionProgress());
            }
          }

          if (!def) return;
          if (def.category === 'campaign' && p.profile.level < def.requiredLevel) return;
          if (claimedList.includes(mid)) return;
          const val = statsSource[def.metric] || 0;
          if (val < def.goal) return;

          claimedList.push(mid);
          p.profile.coins += def.rewardCoins;
          p.profile.stars += def.rewardStars;
          if (def.rewardSkillPoints > 0) {
            p.profile.skillPoints += def.rewardSkillPoints;
          }
          if (def.rewardX2) p.profile.ammo.x2 += def.rewardX2;
          if (def.rewardX3) p.profile.ammo.x3 += def.rewardX3;
          if (def.rewardMissiles) p.profile.ammo.missiles += def.rewardMissiles;
          grantXp(p, def.rewardXp);
          syncProfile(p);
          break;
        }
        case 'respawn': {
          if (p.isDead) respawnPlayer(p);
          break;
        }
        case 'resetProfile': {
          const fresh = createDefaultProfile(p.id, p.profile.name);
          fresh.role = p.role;
          p.profile = fresh;
          savedProfiles.set(p.id, fresh);
          respawnPlayer(p);
          syncProfile(p);
          break;
        }
        case 'adminAction': {
          if (p.role !== 'admin') return;
          const action = String(msg.action || '');
          if (action === 'refill') {
            p.profile.coins = Math.min(999_999_999_999, p.profile.coins + 100_000_000);
            p.profile.stars = Math.min(999_999_999, p.profile.stars + 100_000);
            p.profile.skillPoints = Math.min(500, p.profile.skillPoints + 15);
            p.profile.ammo.x2 = Math.min(999_999, p.profile.ammo.x2 + 10_000);
            p.profile.ammo.x3 = Math.min(999_999, p.profile.ammo.x3 + 10_000);
            p.profile.ammo.missiles = Math.min(999_999, p.profile.ammo.missiles + 5_000);
            syncProfile(p);
          } else if (action === 'heal') {
            const st = computeDerivedStats(p.profile);
            p.isDead = false;
            p.hp = st.maxHp;
            p.shield = st.maxShield;
          } else if (action === 'jumpSector') {
            const nextSec: SectorId = p.sector === '1-1' ? '1-2' : '1-1';
            p.sector = nextSec;
            p.x = BASE_X;
            p.y = BASE_Y;
            p.targetX = BASE_X;
            p.targetY = BASE_Y;
            p.lockedEnemyId = null;
            p.isAttacking = false;
            safeSend(p.ws, {
              type: 'sectorChanged',
              sector: p.sector,
              chat: chatHistory[p.sector],
            });
          } else if (action === 'spawnBoss') {
            const kind: EnemyKind = p.sector === '1-1' ? 'boss_gnat' : 'boss_vex';
            spawnEnemy(p.sector, kind);
            const list = Array.from(enemiesBySector[p.sector].values());
            const spawned = list[list.length - 1];
            if (spawned) {
              spawned.x = Math.max(300, Math.min(MAP_WIDTH - 300, p.x + 260));
              spawned.y = Math.max(300, Math.min(MAP_HEIGHT - 300, p.y));
              spawned.targetX = spawned.x;
              spawned.targetY = spawned.y;
            }
          }
          break;
        }
        case 'redeemPromo': {
          const code = normalizePromoCode(msg.code);
          if (!isValidPromoCode(code)) {
            safeSend(p.ws, {
              type: 'promoResult',
              ok: false,
              message: 'Formato de código inválido. Use letras, números, "-" ou "_".',
            });
            return;
          }
          const promo = promoCodes.get(code);
          if (!promo) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `Código "${code}" não encontrado.` });
            return;
          }
          if (!promo.active) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `O código "${code}" está desativado no momento.` });
            return;
          }
          if (promo.expiresAt > 0 && Date.now() > promo.expiresAt) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `O código "${code}" já expirou.` });
            return;
          }
          if (promo.maxUses > 0 && promo.usedCount >= promo.maxUses) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `O código "${code}" atingiu o limite de usos.` });
            return;
          }
          const redeemed = p.profile.redeemedCodes || (p.profile.redeemedCodes = []);
          if (redeemed.includes(code)) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `Você já resgatou o código "${code}".` });
            return;
          }

          redeemed.push(code);
          promo.usedCount += 1;
          p.profile.coins += promo.rewardCoins;
          p.profile.stars += promo.rewardStars;
          p.profile.ammo.x2 += promo.rewardX2;
          p.profile.ammo.x3 += promo.rewardX3;
          p.profile.ammo.missiles += promo.rewardMissiles;
          p.profile.skillPoints += promo.rewardSkillPoints;

          flushPromosNow();
          syncProfile(p);
          const summary = formatPromoRewardSummary(promo);
          safeSend(p.ws, {
            type: 'promoResult',
            ok: true,
            message: summary
              ? `Código "${code}" resgatado! ${summary}`
              : `Código "${code}" resgatado com sucesso!`,
          });
          if (p.role === 'admin') sendPromoListTo(p.ws);
          break;
        }
        case 'listPromos': {
          if (p.role !== 'admin') return;
          sendPromoListTo(p.ws);
          break;
        }
        case 'createPromo': {
          if (p.role !== 'admin') return;
          const code = normalizePromoCode(msg.code);
          if (!isValidPromoCode(code)) {
            safeSend(p.ws, {
              type: 'promoResult',
              ok: false,
              message: 'Use de 3 a 24 caracteres (A-Z, 0-9, "-" ou "_") no código.',
            });
            return;
          }
          if (promoCodes.has(code)) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: `O código "${code}" já existe.` });
            return;
          }
          const label = typeof msg.label === 'string' && msg.label.trim()
            ? msg.label.trim().slice(0, 60)
            : 'Evento Especial';
          const rewardCoins = clampPromoInt(msg.rewardCoins, 50_000_000);
          const rewardStars = clampPromoInt(msg.rewardStars, 500_000);
          const rewardX2 = clampPromoInt(msg.rewardX2, 50_000);
          const rewardX3 = clampPromoInt(msg.rewardX3, 50_000);
          const rewardMissiles = clampPromoInt(msg.rewardMissiles, 20_000);
          const rewardSkillPoints = clampPromoInt(msg.rewardSkillPoints, 25);
          if (rewardCoins + rewardStars + rewardX2 + rewardX3 + rewardMissiles + rewardSkillPoints <= 0) {
            safeSend(p.ws, { type: 'promoResult', ok: false, message: 'Defina pelo menos uma recompensa maior que zero.' });
            return;
          }
          const maxUses = clampPromoInt(msg.maxUses, 1_000_000);
          const daysValid = clampPromoInt(msg.daysValid, 365);
          const nowTs = Date.now();
          const newPromo: PromoCodeInfo = {
            code,
            label,
            active: true,
            rewardCoins,
            rewardStars,
            rewardX2,
            rewardX3,
            rewardMissiles,
            rewardSkillPoints,
            maxUses,
            usedCount: 0,
            expiresAt: daysValid > 0 ? nowTs + daysValid * 24 * 60 * 60 * 1000 : 0,
            createdAt: nowTs,
          };
          promoCodes.set(code, newPromo);
          flushPromosNow();
          sendPromoListTo(p.ws);
          safeSend(p.ws, { type: 'promoResult', ok: true, message: `Código "${code}" criado e ativado!` });
          break;
        }
        case 'togglePromo': {
          if (p.role !== 'admin') return;
          const code = normalizePromoCode(msg.code);
          const promo = promoCodes.get(code);
          if (!promo) return;
          promo.active = !promo.active;
          flushPromosNow();
          sendPromoListTo(p.ws);
          break;
        }
        case 'deletePromo': {
          if (p.role !== 'admin') return;
          const code = normalizePromoCode(msg.code);
          if (!promoCodes.has(code)) return;
          promoCodes.delete(code);
          flushPromosNow();
          sendPromoListTo(p.ws);
          safeSend(p.ws, { type: 'promoResult', ok: true, message: `Código "${code}" removido.` });
          break;
        }
        case 'chat': {
          const text = typeof msg.text === 'string' ? msg.text.trim().slice(0, 140) : '';
          if (!text || now - p.lastChatMs < 600) return;
          p.lastChatMs = now;
          pushChat(p.sector, {
            id: nextId('msg'),
            sender: p.profile.name,
            sector: p.sector,
            text,
            ts: now,
          });
          break;
        }
      }
    });

    ws.on('close', () => {
      if (currentPlayer && players.get(currentPlayer.id)?.ws === ws) {
        players.delete(currentPlayer.id);
        scheduleSave();
      }
    });
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Star Projeto] Servidor rodando em http://0.0.0.0:${PORT}`);
  });
}

startServer();

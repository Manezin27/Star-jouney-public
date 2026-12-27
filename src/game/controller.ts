import {
  BASE_X,
  BASE_Y,
  MAP_HEIGHT,
  MAP_WIDTH,
  AmmoMode,
  ChatMessage,
  DerivedStats,
  DroneFormationId,
  NetBonusBox,
  NetEnemy,
  NetMissile,
  NetPlayer,
  NetProjectileEvent,
  PaintId,
  PilotProfile,
  PromoCodeInfo,
  PromoCreateInput,
  PromoFeedback,
  SectorId,
  ShipId,
  UpgradeKey,
} from '../shared/gameData.ts';
import { ActiveLaser, FloatingText, GameRenderer, Particle, getMinimapRect } from './renderer.ts';
import { sound } from './sound.ts';
import { SpriteManifest, spriteManager } from './sprites.ts';

export interface HudSnapshot {
  connected: boolean;
  sector: SectorId;
  onlineTotal: number;
  self: NetPlayer | null;
  profile: PilotProfile | null;
  stats: DerivedStats | null;
  lockedEnemy: NetEnemy | null;
  chat: ChatMessage[];
  muted: boolean;
  promoFeedback: PromoFeedback | null;
  adminPromos: PromoCodeInfo[];
}

export class GameController {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new GameRenderer();
  private ws: WebSocket | null = null;
  private rafId = 0;
  private lastFrameMs = 0;
  private timeSec = 0;
  private width = window.innerWidth;
  private height = window.innerHeight;

  private isPlaying = false;
  private sessionToken: string | null = null;
  private reconnectTimer: number | null = null;
  private destroyed = false;

  // Authoritative state mirrors
  private selfId: string | null = null;
  private sector: SectorId = '1-1';
  private onlineTotal = 1;
  private players: NetPlayer[] = [];
  private enemies: NetEnemy[] = [];
  private boxes: NetBonusBox[] = [];
  private missiles: NetMissile[] = [];
  private profile: PilotProfile | null = null;
  private stats: DerivedStats | null = null;
  private chat: ChatMessage[] = [];
  private promoFeedback: PromoFeedback | null = null;
  private adminPromos: PromoCodeInfo[] = [];

  // Visual interpolation & effects
  private visualPlayers = new Map<string, { x: number; y: number; angle: number }>();
  private visualEnemies = new Map<string, { x: number; y: number; angle: number }>();
  private visualMissiles = new Map<string, { x: number; y: number; angle: number }>();
  private localTargetX: number | null = null;
  private localTargetY: number | null = null;
  private lasers: ActiveLaser[] = [];
  private particles: Particle[] = [];
  private floatingTexts: FloatingText[] = [];
  private flashMap = new Map<string, number>();
  private camX = BASE_X;
  private camY = BASE_Y;
  private shakeMag = 0;
  private hitstopTimer = 0;

  // Pointer input
  private isMouseDown = false;
  private isMinimapDragging = false;
  private mouseX = 0;
  private mouseY = 0;
  private lastMoveSendMs = 0;

  // React subscription (throttled!)
  private onHudUpdate: (snap: HudSnapshot) => void;
  private lastHudPushMs = 0;

  // External hotkey callback (open Hangar/Skills/Missions/Promos)
  private onPanelHotkey: (panel: 'hangar' | 'skills' | 'missions' | 'promos' | 'escape') => void;
  private onAuthInvalid: (message: string) => void;
  private isModalOpen = false;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onPanelHotkey: (panel: 'hangar' | 'skills' | 'missions' | 'promos' | 'escape') => void,
    onAuthInvalid: (message: string) => void
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D não suportado');
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;
    this.onPanelHotkey = onPanelHotkey;
    this.onAuthInvalid = onAuthInvalid;

    this.handleResize();
    this.attachListeners();
    this.connect();
    this.lastFrameMs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public setModalOpen(open: boolean) {
    this.isModalOpen = open;
    if (open) {
      this.isMouseDown = false;
      this.isMinimapDragging = false;
    }
  }

  public startSession(token: string) {
    sound.unlock();
    sound.playChime('ui');
    this.sessionToken = token;
    spriteManager.setAuthToken(token);
    this.isPlaying = true;
    this.send({ type: 'auth', token });
    this.pushHud(true);
  }

  public async logout() {
    const tok = this.sessionToken;
    this.sessionToken = null;
    spriteManager.setAuthToken(null);
    this.isPlaying = false;
    this.selfId = null;
    this.profile = null;
    this.stats = null;
    this.players = [];
    this.enemies = [];
    this.boxes = [];
    this.missiles = [];
    this.lasers = [];
    this.particles = [];
    this.floatingTexts = [];
    this.visualPlayers.clear();
    this.visualEnemies.clear();
    this.visualMissiles.clear();
    this.localTargetX = null;
    this.localTargetY = null;
    this.chat = [];
    this.promoFeedback = null;
    this.adminPromos = [];
    this.pushHud(true);

    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'X-Requested-With': 'StarProjeto',
          ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
        },
      });
    } catch {
      // ignore network error on logout
    }
    if (this.ws) {
      this.ws.close();
    }
  }

  public toggleMute() {
    sound.toggleMute();
    this.pushHud(true);
  }

  // Commands sent to server
  public toggleAttack() { this.send({ type: 'toggleAttack' }); }
  public toggleMissile() { this.send({ type: 'toggleMissile' }); }
  public toggleRepair() { this.send({ type: 'toggleRepair' }); }
  public toggleAutoHunt() { sound.playChime('ui'); this.send({ type: 'toggleAutoHunt' }); }
  public setAmmoMode(mode: AmmoMode) { sound.playChime('ui'); this.send({ type: 'setAmmoMode', mode }); }
  public jumpPortal() { sound.playChime('portal'); this.send({ type: 'jumpPortal' }); }
  public buyUpgrade(key: UpgradeKey) { sound.playChime('ui'); this.send({ type: 'buyUpgrade', key }); }
  public buyAmmo(packId: string) { sound.playChime('ui'); this.send({ type: 'buyAmmo', packId }); }
  public buyDrone(droneType: 'coin' | 'star') { sound.playChime('claim'); this.send({ type: 'buyDrone', droneType }); }
  public sellDrone(droneType: 'coin' | 'star') { sound.playChime('ui'); this.send({ type: 'sellDrone', droneType }); }
  public setDroneFormation(formation: DroneFormationId) { sound.playChime('ui'); this.send({ type: 'setDroneFormation', formation }); }
  public selectShip(shipId: ShipId) { sound.playChime('claim'); this.send({ type: 'selectShip', shipId }); }
  public setPaint(paintId: PaintId) { sound.playChime('ui'); this.send({ type: 'setPaint', paintId }); }
  public unlockSkill(skillId: string) { sound.playChime('ui'); this.send({ type: 'unlockSkill', skillId }); }
  public resetSkills() { sound.playChime('ui'); this.send({ type: 'resetSkills' }); }
  public claimMission(missionId: string) { sound.playChime('claim'); this.send({ type: 'claimMission', missionId }); }
  public respawn() { this.send({ type: 'respawn' }); }
  public resetProfile() { sound.playChime('ui'); this.send({ type: 'resetProfile' }); }
  public adminAction(action: 'refill' | 'heal' | 'jumpSector' | 'spawnBoss') {
    sound.playChime('claim');
    this.send({ type: 'adminAction', action });
  }
  public redeemPromo(code: string) {
    this.send({ type: 'redeemPromo', code });
  }
  public clearPromoFeedback() {
    this.promoFeedback = null;
    this.pushHud(true);
  }
  public requestPromoList() {
    this.send({ type: 'listPromos' });
  }
  public createPromo(payload: PromoCreateInput) {
    this.send({ type: 'createPromo', ...payload });
  }
  public togglePromo(code: string) {
    sound.playChime('ui');
    this.send({ type: 'togglePromo', code });
  }
  public deletePromo(code: string) {
    sound.playChime('ui');
    this.send({ type: 'deletePromo', code });
  }
  public sendChat(text: string) { this.send({ type: 'chat', text }); }

  private send(payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    }
  }

  private connect() {
    if (this.destroyed) return;
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      if (this.isPlaying && this.sessionToken) {
        this.send({ type: 'auth', token: this.sessionToken });
      }
      this.pushHud(true);
    };

    ws.onmessage = (ev) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(ev.data));
      } catch {
        return;
      }

      const type = String(msg.type || '');
      if (type === 'authError') {
        const errText = String(msg.error || 'Sessão expirada. Faça login novamente.');
        this.sessionToken = null;
        spriteManager.setAuthToken(null);
        this.isPlaying = false;
        this.selfId = null;
        this.profile = null;
        this.stats = null;
        this.pushHud(true);
        this.onAuthInvalid(errText);
      } else if (type === 'welcome') {
        this.selfId = String(msg.selfId);
        this.sector = msg.sector as SectorId;
        this.profile = msg.profile as PilotProfile;
        this.stats = msg.stats as DerivedStats;
        this.chat = (msg.chat as ChatMessage[]) || [];
        this.pushHud(true);
      } else if (type === 'profile') {
        this.profile = msg.profile as PilotProfile;
        this.stats = msg.stats as DerivedStats;
        this.pushHud(true);
      } else if (type === 'ammoTick') {
        if (this.profile) {
          this.profile = {
            ...this.profile,
            ammo: msg.ammo as PilotProfile['ammo'],
            ammoMode: msg.ammoMode as AmmoMode,
          };
          this.pushHud(false);
        }
      } else if (type === 'sectorChanged') {
        this.sector = msg.sector as SectorId;
        this.chat = (msg.chat as ChatMessage[]) || [];
        this.boxes = [];
        this.lasers = [];
        this.particles = [];
        this.visualPlayers.clear();
        this.visualEnemies.clear();
        this.visualMissiles.clear();
        this.localTargetX = null;
        this.localTargetY = null;
        this.pushHud(true);
      } else if (type === 'promoResult') {
        const ok = Boolean(msg.ok);
        this.promoFeedback = {
          ok,
          message: String(msg.message || ''),
          ts: Date.now(),
        };
        if (ok) sound.playChime('claim');
        this.pushHud(true);
      } else if (type === 'promoList') {
        this.adminPromos = Array.isArray(msg.promos) ? (msg.promos as PromoCodeInfo[]) : [];
        this.pushHud(true);
      } else if (type === 'spritesUpdated' && msg.manifest) {
        spriteManager.applyManifest(msg.manifest as SpriteManifest);
      } else if (type === 'chat') {
        const cm = msg.message as ChatMessage;
        this.chat = [...this.chat.slice(-39), cm];
        this.pushHud(true);
      } else if (type === 'snapshot') {
        this.onlineTotal = Number(msg.onlineTotal || 1);
        this.players = (msg.players as NetPlayer[]) || [];
        this.enemies = (msg.enemies as NetEnemy[]) || [];
        this.boxes = (msg.boxes as NetBonusBox[]) || [];
        this.missiles = (msg.missiles as NetMissile[]) || [];
        this.pruneVisualMaps();
        const events = (msg.events as NetProjectileEvent[]) || [];
        this.processEvents(events);
        this.pushHud(false);
      }
    };

    ws.onclose = () => {
      this.ws = null;
      this.pushHud(true);
      if (!this.destroyed) {
        this.reconnectTimer = window.setTimeout(() => this.connect(), 2000);
      }
    };
  }

  private processEvents(events: NetProjectileEvent[]) {
    for (const ev of events) {
      if (ev.type === 'laser') {
        const isSelfSrc = ev.sourceId === this.selfId;
        this.lasers.push({
          startX: ev.x,
          startY: ev.y,
          endX: ev.tx ?? ev.x,
          endY: ev.ty ?? ev.y,
          color: ev.color || '#38bdf8',
          life: 0.14,
          maxLife: 0.14,
          isDual: Boolean(ev.sourceId && !ev.sourceId.includes('gnat') && !ev.sourceId.includes('vex') && !ev.sourceId.includes('reaper')),
          angle: ev.angle || 0,
        });
        if (isSelfSrc) {
          sound.playLaser(this.profile?.ammoMode || 'x1');
        } else if (ev.targetId === this.selfId) {
          sound.playLaser('enemy');
        }
      } else if (ev.type === 'missile') {
        if (ev.sourceId === this.selfId) sound.playMissile();
      } else if (ev.type === 'hit') {
        if (ev.targetId) {
          this.flashMap.set(ev.targetId, 0.09);
        }
        if (typeof ev.amount === 'number' && ev.amount > 0) {
          const isNear = Math.hypot(ev.x - this.camX, ev.y - this.camY) < 900;
          if (isNear) {
            this.floatingTexts.push({
              x: ev.x + (Math.random() - 0.5) * 18,
              y: ev.y - 46,
              vy: -52,
              text: ev.isCrit ? `CRIT -${ev.amount}` : `-${ev.amount}`,
              color: ev.color || '#fb7185',
              life: 0.85,
              scale: ev.isCrit ? 1.2 : 1,
            });
            this.spawnParticles(ev.x, ev.y, ev.color || '#38bdf8', ev.isCrit ? 8 : 4, 140);
          }
        }
        if (ev.targetId === this.selfId) {
          this.shakeMag = Math.max(this.shakeMag, 4.5);
        }
      } else if (ev.type === 'explosion') {
        const isNear = Math.hypot(ev.x - this.camX, ev.y - this.camY) < 1100;
        if (isNear) {
          this.spawnParticles(ev.x, ev.y, ev.color || '#f59e0b', ev.isBoss ? 44 : 22, ev.isBoss ? 260 : 185);
          sound.playExplosion(Boolean(ev.isBoss));
          if (ev.isBoss) {
            this.shakeMag = Math.max(this.shakeMag, 10);
            this.hitstopTimer = 0.045;
          } else {
            this.shakeMag = Math.max(this.shakeMag, 3.5);
          }
        }
      } else if (ev.type === 'reward' && ev.targetId === this.selfId && ev.label) {
        this.floatingTexts.push({
          x: ev.x,
          y: ev.y - 72,
          vy: -34,
          text: ev.label,
          color: '#fde047',
          life: 1.45,
          scale: 0.92,
        });
      } else if (ev.type === 'levelup' && ev.targetId === this.selfId && ev.label) {
        sound.playChime('level');
        this.floatingTexts.push({
          x: ev.x,
          y: ev.y - 95,
          vy: -28,
          text: ev.label,
          color: '#34d399',
          life: 2.0,
          scale: 1.35,
        });
      } else if (ev.type === 'boxPickup') {
        const isNear = Math.hypot(ev.x - this.camX, ev.y - this.camY) < 950;
        if (isNear) {
          this.spawnParticles(ev.x, ev.y, ev.color || '#fbbf24', ev.isCrit ? 24 : 14, ev.isCrit ? 190 : 145);
        }
        if (ev.targetId === this.selfId) {
          sound.playChime(ev.isCrit ? 'claim' : 'ui');
          if (ev.label) {
            this.floatingTexts.push({
              x: ev.x,
              y: ev.y - 36,
              vy: -42,
              text: ev.label,
              color: ev.color || '#fde047',
              life: ev.isCrit ? 1.9 : 1.45,
              scale: ev.isCrit ? 1.18 : 0.96,
            });
          }
        }
      } else if (ev.type === 'portal') {
        this.spawnParticles(ev.x, ev.y, '#38bdf8', 26, 220);
      }
    }
  }

  private spawnParticles(x: number, y: number, color: string, count: number, maxSpeed: number) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 30 + Math.random() * maxSpeed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0.55 + Math.random() * 0.45,
        decay: 0.8 + Math.random() * 0.65,
        size: 1.6 + Math.random() * 3.2,
        color,
      });
    }
  }

  private pushHud(force: boolean) {
    const now = performance.now();
    if (!force && now - this.lastHudPushMs < 110) return;
    this.lastHudPushMs = now;
    const self = this.players.find((p) => p.id === this.selfId) || null;
    const lockedEnemy = self?.lockedEnemyId
      ? this.enemies.find((e) => e.id === self.lockedEnemyId) || null
      : null;

    this.onHudUpdate({
      connected: this.ws?.readyState === WebSocket.OPEN,
      sector: this.sector,
      onlineTotal: this.onlineTotal,
      self,
      profile: this.profile,
      stats: this.stats,
      lockedEnemy,
      chat: this.chat,
      muted: sound.isMuted(),
      promoFeedback: this.promoFeedback,
      adminPromos: this.adminPromos,
    });
  }

  private loop = (nowMs: number) => {
    if (this.destroyed) return;
    const rawDt = (nowMs - this.lastFrameMs) / 1000;
    this.lastFrameMs = nowMs;
    const dt = Math.min(rawDt, 0.05);
    this.timeSec += dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
    } else {
      // Decay effects
      for (let i = this.lasers.length - 1; i >= 0; i--) {
        this.lasers[i].life -= dt;
        if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
      }
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= p.decay * dt;
        if (p.life <= 0) this.particles.splice(i, 1);
      }
      for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
        const ft = this.floatingTexts[i];
        ft.y += ft.vy * dt;
        ft.life -= dt;
        if (ft.life <= 0) this.floatingTexts.splice(i, 1);
      }
      for (const [k, v] of this.flashMap.entries()) {
        if (v - dt <= 0) this.flashMap.delete(k);
        else this.flashMap.set(k, v - dt);
      }
    }

    // Smooth 60/144fps interpolation & dead-reckoning prediction
    const lerpAngle = (cur: number, tgt: number, alpha: number) => {
      let diff = tgt - cur;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * alpha;
    };
    const posAlpha = 1 - Math.exp(-16 * dt);
    const angAlpha = 1 - Math.exp(-18 * dt);
    const selfSpeed = this.stats?.speed || 270;

    const renderedPlayers: NetPlayer[] = this.players.map((pl) => {
      let vis = this.visualPlayers.get(pl.id);
      if (!vis || Math.hypot(pl.x - vis.x, pl.y - vis.y) > 360) {
        vis = { x: pl.x, y: pl.y, angle: pl.angle };
        this.visualPlayers.set(pl.id, vis);
      } else if (pl.id === this.selfId && !pl.isDead) {
        // Predictive smooth movement toward current waypoint + gentle server reconciliation
        const destX = this.localTargetX !== null && !pl.isAutoHunt ? this.localTargetX : pl.targetX;
        const destY = this.localTargetY !== null && !pl.isAutoHunt ? this.localTargetY : pl.targetY;
        const dx = destX - vis.x;
        const dy = destY - vis.y;
        const d = Math.hypot(dx, dy);
        if (d > 6) {
          const step = Math.min(d, selfSpeed * dt);
          vis.x += (dx / d) * step;
          vis.y += (dy / d) * step;
        }
        // Softly snap drift back toward authoritative server position
        const errX = pl.x - vis.x;
        const errY = pl.y - vis.y;
        const errDist = Math.hypot(errX, errY);
        if (errDist > 120) {
          vis.x = pl.x;
          vis.y = pl.y;
        } else {
          const recon = 1 - Math.exp(-9 * dt);
          vis.x += errX * recon;
          vis.y += errY * recon;
        }
        vis.angle = lerpAngle(vis.angle, pl.angle, angAlpha);
      } else {
        vis.x += (pl.x - vis.x) * posAlpha;
        vis.y += (pl.y - vis.y) * posAlpha;
        vis.angle = lerpAngle(vis.angle, pl.angle, angAlpha);
      }
      return { ...pl, x: vis.x, y: vis.y, angle: vis.angle };
    });

    const renderedEnemies: NetEnemy[] = this.enemies.map((en) => {
      let vis = this.visualEnemies.get(en.id);
      if (!vis || Math.hypot(en.x - vis.x, en.y - vis.y) > 360) {
        vis = { x: en.x, y: en.y, angle: en.angle };
        this.visualEnemies.set(en.id, vis);
      } else {
        vis.x += (en.x - vis.x) * posAlpha;
        vis.y += (en.y - vis.y) * posAlpha;
        vis.angle = lerpAngle(vis.angle, en.angle, angAlpha);
      }
      return { ...en, x: vis.x, y: vis.y, angle: vis.angle };
    });

    const renderedMissiles: NetMissile[] = this.missiles.map((m) => {
      let vis = this.visualMissiles.get(m.id);
      if (!vis || Math.hypot(m.x - vis.x, m.y - vis.y) > 220) {
        vis = { x: m.x, y: m.y, angle: m.angle };
        this.visualMissiles.set(m.id, vis);
      } else {
        const mSpd = m.isEnemy ? 380 : 450;
        vis.x += Math.cos(m.angle) * mSpd * dt;
        vis.y += Math.sin(m.angle) * mSpd * dt;
        const blend = 1 - Math.exp(-14 * dt);
        vis.x += (m.x - vis.x) * blend;
        vis.y += (m.y - vis.y) * blend;
        vis.angle = lerpAngle(vis.angle, m.angle, angAlpha);
      }
      return { ...m, x: vis.x, y: vis.y, angle: vis.angle };
    });

    // Camera locked tightly to smoothed self coordinate (no double-lag stutter!)
    const selfVis = renderedPlayers.find((p) => p.id === this.selfId);
    if (this.isPlaying && selfVis) {
      const camAlpha = 1 - Math.exp(-14 * dt);
      this.camX += (selfVis.x - this.camX) * camAlpha;
      this.camY += (selfVis.y - this.camY) * camAlpha;
    } else {
      // Atmospheric Title Screen pan around orbital station
      this.camX = BASE_X + Math.sin(this.timeSec * 0.14) * 260;
      this.camY = BASE_Y + Math.cos(this.timeSec * 0.11) * 190;
    }

    // Continuous drag movement
    if (this.isPlaying && !this.isModalOpen && this.isMouseDown && !this.isMinimapDragging && nowMs - this.lastMoveSendMs > 55) {
      this.lastMoveSendMs = nowMs;
      const wx = this.mouseX + (this.camX - this.width / 2);
      const wy = this.mouseY + (this.camY - this.height / 2);
      this.localTargetX = wx;
      this.localTargetY = wy;
      this.send({ type: 'move', x: wx, y: wy });
    }

    // Camera shake decay
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);
    const shakeX = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const shakeY = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

    this.renderer.render(this.ctx, this.width, this.height, {
      sector: this.sector,
      selfId: this.selfId,
      players: renderedPlayers,
      enemies: renderedEnemies,
      boxes: this.boxes,
      missiles: renderedMissiles,
      lasers: this.lasers,
      particles: this.particles,
      floatingTexts: this.floatingTexts,
      camX: this.camX,
      camY: this.camY,
      shakeX,
      shakeY,
      flashMap: this.flashMap,
      isTitleMode: !this.isPlaying,
      timeSec: this.timeSec,
      selfLaserRange: this.stats?.laserRange || 390,
    });

    this.rafId = requestAnimationFrame(this.loop);
  };

  private pruneVisualMaps() {
    const pIds = new Set(this.players.map((p) => p.id));
    for (const k of this.visualPlayers.keys()) {
      if (!pIds.has(k)) this.visualPlayers.delete(k);
    }
    const eIds = new Set(this.enemies.map((e) => e.id));
    for (const k of this.visualEnemies.keys()) {
      if (!eIds.has(k)) this.visualEnemies.delete(k);
    }
    const mIds = new Set(this.missiles.map((m) => m.id));
    for (const k of this.visualMissiles.keys()) {
      if (!mIds.has(k)) this.visualMissiles.delete(k);
    }
  }

  private isInsideMinimap(sx: number, sy: number): boolean {
    const { mSize, mX, mY } = getMinimapRect(this.width, this.height);
    return sx >= mX && sx <= mX + mSize && sy >= mY && sy <= mY + mSize;
  }

  private moveFromMinimap(sx: number, sy: number) {
    const { mSize, mX, mY } = getMinimapRect(this.width, this.height);
    const rx = Math.max(0, Math.min(1, (sx - mX) / mSize));
    const ry = Math.max(0, Math.min(1, (sy - mY) / mSize));
    const tx = rx * MAP_WIDTH;
    const ty = ry * MAP_HEIGHT;
    this.localTargetX = tx;
    this.localTargetY = ty;
    this.send({ type: 'move', x: tx, y: ty });
  }

  private handleResize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (!this.isPlaying || this.isModalOpen) return;
    sound.unlock();
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;

    if (this.isInsideMinimap(e.clientX, e.clientY)) {
      this.isMinimapDragging = true;
      this.moveFromMinimap(e.clientX, e.clientY);
      return;
    }

    const wx = e.clientX + (this.camX - this.width / 2);
    const wy = e.clientY + (this.camY - this.height / 2);

    const hitEnemy = this.enemies.find((en) => Math.hypot(wx - en.x, wy - en.y) < en.size * 0.65);
    if (hitEnemy) {
      this.send({ type: 'lockTarget', enemyId: hitEnemy.id });
    } else {
      this.isMouseDown = true;
      this.lastMoveSendMs = performance.now();
      this.localTargetX = wx;
      this.localTargetY = wy;
      this.send({ type: 'move', x: wx, y: wy });
    }
  };

  private handleMouseMove = (e: MouseEvent) => {
    this.mouseX = e.clientX;
    this.mouseY = e.clientY;
    if (this.isMinimapDragging && performance.now() - this.lastMoveSendMs > 70) {
      this.lastMoveSendMs = performance.now();
      this.moveFromMinimap(e.clientX, e.clientY);
    }
  };

  private handleMouseUp = () => {
    this.isMouseDown = false;
    this.isMinimapDragging = false;
  };

  private handleBlur = () => {
    this.isMouseDown = false;
    this.isMinimapDragging = false;
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    // Ignore typing inside chat/name inputs
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (!this.isPlaying) return;
    if (e.code === 'Space' || e.key === 'Control') e.preventDefault();
    if (e.repeat) return;

    const k = e.key.toLowerCase();
    if (k === 'escape') { this.onPanelHotkey('escape'); return; }
    if (k === 'l' || k === 'h') { this.onPanelHotkey('hangar'); return; }
    if (k === 't') { this.onPanelHotkey('skills'); return; }
    if (k === 'm') { this.onPanelHotkey('missions'); return; }
    if (k === 'c') { this.onPanelHotkey('promos'); return; }

    if (this.isModalOpen) return;

    if (e.code === 'Space' || e.key === 'Control' || k === '1') this.toggleAttack();
    else if (k === '2') this.toggleRepair();
    else if (k === '3') this.toggleMissile();
    else if (k === '4' || k === 'a') this.toggleAutoHunt();
    else if (k === 'e') this.jumpPortal();
    else if (k === 'q' && this.profile) {
      const order: AmmoMode[] = ['x1', 'x2', 'x3'];
      const curIdx = order.indexOf(this.profile.ammoMode);
      for (let step = 1; step <= 3; step++) {
        const next = order[(curIdx + step) % 3];
        if (next === 'x1' || this.profile.ammo[next] > 0) {
          this.setAmmoMode(next);
          break;
        }
      }
    }
  };

  private attachListeners() {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('mouseup', this.handleMouseUp);
    window.addEventListener('blur', this.handleBlur);
    window.addEventListener('keydown', this.handleKeyDown);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
  }

  public destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.rafId);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('mouseup', this.handleMouseUp);
    window.removeEventListener('blur', this.handleBlur);
    window.removeEventListener('keydown', this.handleKeyDown);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    if (this.ws) this.ws.close();
  }
}

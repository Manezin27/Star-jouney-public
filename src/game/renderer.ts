import {
  BASE_X,
  BASE_Y,
  MAP_HEIGHT,
  MAP_WIDTH,
  PAINT_DEFS,
  PORTAL_RADIUS,
  PORTAL_X,
  PORTAL_Y,
  RADAR_RANGE,
  SAFE_ZONE_RADIUS,
  SHIP_DEFS,
  DroneFormationId,
  NetBonusBox,
  NetEnemy,
  NetMissile,
  NetPlayer,
  PaintId,
  SectorId,
  ShipId,
} from '../shared/gameData.ts';
import { SpriteKey, spriteManager } from './sprites.ts';

export interface ActiveLaser {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  color: string;
  life: number;
  maxLife: number;
  isDual: boolean;
  angle: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  decay: number;
  size: number;
  color: string;
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  scale: number;
}

export interface RenderState {
  sector: SectorId;
  selfId: string | null;
  players: NetPlayer[];
  enemies: NetEnemy[];
  boxes: NetBonusBox[];
  missiles: NetMissile[];
  lasers: ActiveLaser[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  camX: number;
  camY: number;
  shakeX: number;
  shakeY: number;
  flashMap: Map<string, number>;
  isTitleMode: boolean;
  timeSec: number;
  selfLaserRange: number;
}

interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
  parallax: number;
}

export function getMinimapRect(width: number, height: number) {
  const mSize = Math.min(168, Math.max(126, Math.floor(Math.min(width, height) * 0.24)));
  return { mSize, mX: width - mSize - 16, mY: height - mSize - 16 };
}

export class GameRenderer {
  private bg1 = new Image();
  private bg2 = new Image();
  private station = new Image();
  private portal = new Image();
  private loaded = { bg1: false, bg2: false, station: false, portal: false };
  private stars: Star[] = [];

  constructor() {
    this.bg1.onload = () => { this.loaded.bg1 = true; };
    this.bg1.src = '/src/assets/images/sector_1_bg_1798385105854.jpg';

    this.bg2.onload = () => { this.loaded.bg2 = true; };
    this.bg2.src = '/src/assets/images/sector_2_bg_1798385105817.jpg';

    this.station.onload = () => { this.loaded.station = true; };
    this.station.src = '/src/assets/images/orbital_station_1798385107222.jpg';

    this.portal.onload = () => { this.loaded.portal = true; };
    this.portal.src = '/src/assets/images/jump_portal_1798385107136.jpg';

    // Crisp parallax starfield covering arbitrary DPR sizes
    for (let i = 0; i < 240; i++) {
      this.stars.push({
        x: Math.random() * 2400,
        y: Math.random() * 1400,
        size: Math.random() * 1.9 + 0.5,
        alpha: 0.28 + Math.random() * 0.65,
        parallax: Math.random() > 0.72 ? 0.35 : 0.7,
      });
    }
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number, state: RenderState) {
    ctx.clearRect(0, 0, width, height);

    const viewCamX = state.camX - width / 2 + state.shakeX;
    const viewCamY = state.camY - height / 2 + state.shakeY;

    // 1. Background nebula texture
    ctx.fillStyle = state.sector === '1-2' ? '#07050a' : '#03060d';
    ctx.fillRect(0, 0, width, height);

    const bgImg = state.sector === '1-2' ? this.bg2 : this.bg1;
    const bgOk = state.sector === '1-2' ? this.loaded.bg2 : this.loaded.bg1;
    if (bgOk) {
      // Cover-fit with subtle parallax drift
      const scale = Math.max(width / bgImg.width, height / bgImg.height) * 1.08;
      const dw = bgImg.width * scale;
      const dh = bgImg.height * scale;
      const ox = ((viewCamX * 0.03) % (dw - width + 1)) * -0.4;
      const oy = ((viewCamY * 0.03) % (dh - height + 1)) * -0.4;
      ctx.globalAlpha = 0.92;
      ctx.drawImage(bgImg, (width - dw) / 2 + ox, (height - dh) / 2 + oy, dw, dh);
      ctx.globalAlpha = 1;
    }

    // 2. Parallax stars
    for (let i = 0; i < this.stars.length; i++) {
      const s = this.stars[i];
      const sx = (((s.x - viewCamX * s.parallax) % width) + width) % width;
      const sy = (((s.y - viewCamY * s.parallax) % height) + height) % height;
      const twinkle = 0.8 + Math.sin(state.timeSec * 1.6 + i) * 0.2;
      ctx.fillStyle = `rgba(226,238,255,${s.alpha * twinkle})`;
      ctx.fillRect(sx, sy, s.size, s.size);
    }

    ctx.save();
    ctx.translate(-viewCamX, -viewCamY);

    // 3. Subtle orbital sector grid
    ctx.strokeStyle = state.sector === '1-2' ? 'rgba(245,158,11,0.055)' : 'rgba(56,189,248,0.055)';
    ctx.lineWidth = 1;
    const startX = Math.max(0, Math.floor(viewCamX / 300) * 300);
    const endX = Math.min(MAP_WIDTH, viewCamX + width + 300);
    const startY = Math.max(0, Math.floor(viewCamY / 300) * 300);
    const endY = Math.min(MAP_HEIGHT, viewCamY + height + 300);

    ctx.beginPath();
    for (let x = startX; x <= endX; x += 300) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
    for (let y = startY; y <= endY; y += 300) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
    ctx.stroke();

    // Radiation map boundary
    ctx.strokeStyle = 'rgba(192,132,252,0.5)';
    ctx.lineWidth = 3;
    ctx.strokeRect(0, 0, MAP_WIDTH, MAP_HEIGHT);

    // 4. Base station (Sector 1-1 safe zone)
    if (state.sector === '1-1') {
      // Subtle protective ring
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(BASE_X, BASE_Y, SAFE_ZONE_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      if (this.loaded.station) {
        ctx.save();
        ctx.translate(BASE_X, BASE_Y);
        ctx.rotate(state.timeSec * 0.025);
        ctx.globalCompositeOperation = 'screen';
        ctx.drawImage(this.station, -270, -270, 540, 540);
        ctx.restore();
      } else {
        this.drawStationFallback(ctx, BASE_X, BASE_Y, state.timeSec);
      }
    }

    // 5. Jump Portal (3800, 3800 in 1-1, and arrival/return gate at 1200,1200 in 1-2 or mirrored)
    const gateX = state.sector === '1-1' ? PORTAL_X : BASE_X;
    const gateY = state.sector === '1-1' ? PORTAL_Y : BASE_Y;
    ctx.save();
    ctx.translate(gateX, gateY);
    ctx.rotate(state.timeSec * 0.38);
    if (this.loaded.portal) {
      ctx.globalCompositeOperation = 'screen';
      ctx.drawImage(this.portal, -185, -185, 370, 370);
    } else {
      const pg = ctx.createRadialGradient(0, 0, 12, 0, 0, 150);
      pg.addColorStop(0, 'rgba(56,189,248,0.85)');
      pg.addColorStop(0.55, 'rgba(14,165,233,0.35)');
      pg.addColorStop(1, 'transparent');
      ctx.fillStyle = pg;
      ctx.beginPath();
      ctx.arc(0, 0, 150, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 110, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Subtle gate label
    ctx.save();
    ctx.font = '600 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(186, 230, 253, 0.85)';
    ctx.fillText(
      state.sector === '1-1' ? 'PORTAL → SETOR 1-2' : 'PORTAL → SETOR 1-1',
      gateX,
      gateY + 165
    );
    ctx.restore();

    const self = state.players.find((p) => p.id === state.selfId) || null;

    // 6. Autopilot target ring & faint laser range ring while attacking
    if (!state.isTitleMode && self && !self.isDead) {
      const dt = Math.hypot(self.targetX - self.x, self.targetY - self.y);
      if (dt > 14 && !self.isAutoHunt) {
        const pulse = 10 + Math.sin(state.timeSec * 6) * 2.5;
        ctx.strokeStyle = 'rgba(56,189,248,0.65)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(self.targetX, self.targetY, pulse, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (self.isAttacking) {
        ctx.strokeStyle = 'rgba(244,63,94,0.12)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(self.x, self.y, state.selfLaserRange, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 6.5 Bonus Boxes (glowing space crates scattered around the sector)
    for (const bx of state.boxes) {
      if (bx.x < viewCamX - 60 || bx.x > viewCamX + width + 60 || bx.y < viewCamY - 60 || bx.y > viewCamY + height + 60) {
        continue;
      }
      this.drawBonusBox(ctx, bx.x, bx.y, state.timeSec);
    }

    // 7. Enemies
    for (const en of state.enemies) {
      if (en.x < viewCamX - 160 || en.x > viewCamX + width + 160 || en.y < viewCamY - 160 || en.y > viewCamY + height + 160) {
        continue;
      }

      const isLocked = self?.lockedEnemyId === en.id;
      if (isLocked) {
        const ringR = en.size * 0.62 + Math.sin(state.timeSec * 8) * 2;
        ctx.strokeStyle = self?.isAttacking ? '#f43f5e' : '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(en.x, en.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
        // Crosshair ticks
        for (let k = 0; k < 4; k++) {
          const a = k * (Math.PI / 2);
          ctx.beginPath();
          ctx.moveTo(en.x + Math.cos(a) * (ringR - 5), en.y + Math.sin(a) * (ringR - 5));
          ctx.lineTo(en.x + Math.cos(a) * (ringR + 7), en.y + Math.sin(a) * (ringR + 7));
          ctx.stroke();
        }
      }

      const flash = state.flashMap.get(en.id) || 0;
      this.drawEnemyShip(ctx, en, state.timeSec, flash);
      this.drawEntityBars(
        ctx,
        en.x,
        en.y,
        en.hp,
        en.maxHp,
        en.shield,
        en.maxShield,
        en.name,
        en.isBoss ? '#fbbf24' : '#fca5a5',
        en.size * 0.56 + 18,
        en.isBoss ? 86 : 64
      );
    }

    // 8. Players (self + real remote pilots)
    for (const pl of state.players) {
      if (pl.isDead) continue;
      const isSelf = pl.id === state.selfId;
      const flash = state.flashMap.get(pl.id) || 0;
      this.drawOrbitingDrones(
        ctx,
        pl.x,
        pl.y,
        pl.angle,
        pl.dronesCoin || 0,
        pl.dronesStar || 0,
        pl.shipId,
        pl.droneFormation || 'circle',
        state.timeSec
      );
      this.drawPlayerShip(ctx, pl.x, pl.y, pl.angle, pl.shipId, pl.paintId, pl.isMoving, state.timeSec, flash);

      if (pl.isRepairing) {
        const repR = 40 + Math.sin(state.timeSec * 10) * 4;
        ctx.strokeStyle = 'rgba(16, 185, 129, 0.7)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pl.x, pl.y, repR, 0, Math.PI * 2);
        ctx.stroke();
      }

      this.drawEntityBars(
        ctx,
        pl.x,
        pl.y,
        pl.hp,
        pl.maxHp,
        pl.shield,
        pl.maxShield,
        `${pl.name} · Nv ${pl.level}`,
        isSelf ? '#e0f2fe' : '#a7f3d0',
        56,
        74
      );
    }

    // 9. Laser beams
    for (const l of state.lasers) {
      const alpha = Math.max(0, l.life / l.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = l.color;
      ctx.lineCap = 'round';
      if (l.isDual) {
        const perp = l.angle + Math.PI / 2;
        const off = 13;
        ctx.lineWidth = 5;
        ctx.globalAlpha = alpha * 0.35;
        ctx.beginPath();
        ctx.moveTo(l.startX + Math.cos(perp) * off, l.startY + Math.sin(perp) * off);
        ctx.lineTo(l.endX + Math.cos(perp) * 4, l.endY + Math.sin(perp) * 4);
        ctx.moveTo(l.startX - Math.cos(perp) * off, l.startY - Math.sin(perp) * off);
        ctx.lineTo(l.endX - Math.cos(perp) * 4, l.endY - Math.sin(perp) * 4);
        ctx.stroke();

        ctx.globalAlpha = alpha;
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      } else {
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(l.startX, l.startY);
        ctx.lineTo(l.endX, l.endY);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 10. Homing missiles
    for (const m of state.missiles) {
      ctx.save();
      ctx.translate(m.x, m.y);
      ctx.rotate(m.angle);
      ctx.fillStyle = m.isEnemy ? '#e879f9' : '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(-10, -2);
      ctx.lineTo(-18, 0);
      ctx.lineTo(-10, 2);
      ctx.fill();
      ctx.fillStyle = m.isEnemy ? '#f5d0fe' : '#f8fafc';
      ctx.fillRect(-7, -2.5, 13, 5);
      ctx.fillStyle = m.isEnemy ? '#d946ef' : '#f43f5e';
      ctx.beginPath();
      ctx.moveTo(10, 0);
      ctx.lineTo(4, 3.6);
      ctx.lineTo(4, -3.6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 11. Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 12. Floating combat / reward text
    for (const ft of state.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, ft.life * 1.4));
      ctx.font = `700 ${Math.round(14 * ft.scale)}px "JetBrains Mono", monospace`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(3, 6, 13, 0.9)';
      ctx.strokeText(ft.text, ft.x, ft.y);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    // 13. Interactive Minimap (bottom-right, hidden during Title Screen)
    if (!state.isTitleMode) {
      this.drawMinimap(ctx, width, height, state, self);
    }
  }

  private drawStationFallback(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 0.08);
    ctx.strokeStyle = '#38bdf8';
    ctx.fillStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 140, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-16, -220, 32, 100);
      ctx.strokeRect(-16, -220, 32, 100);
    }
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(0, 0, 42, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawBonusBox(ctx: CanvasRenderingContext2D, x: number, y: number, t: number) {
    const phase = (x * 0.013 + y * 0.017) % (Math.PI * 2);
    const pulse = 0.5 + 0.5 * Math.sin(t * 4.2 + phase);
    const bob = Math.sin(t * 2.6 + phase) * 2.5;

    ctx.save();
    ctx.translate(x, y + bob);

    // Outer luminous beacon ring
    const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, 24 + pulse * 6);
    grad.addColorStop(0, 'rgba(251, 191, 36, 0.55)');
    grad.addColorStop(0.55, 'rgba(56, 189, 248, 0.22)');
    grad.addColorStop(1, 'transparent');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 24 + pulse * 6, 0, Math.PI * 2);
    ctx.fill();

    // Rotating subtle energy diamond frame
    ctx.save();
    ctx.rotate(t * 0.8 + phase);
    ctx.strokeStyle = `rgba(251, 191, 36, ${0.5 + pulse * 0.4})`;
    ctx.lineWidth = 1.4;
    ctx.strokeRect(-10.5, -10.5, 21, 21);
    ctx.restore();

    // Armored crate body
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-8, -8, 16, 16, 3);
    ctx.fill();
    ctx.stroke();

    // Glowing reward core cross/star
    ctx.fillStyle = pulse > 0.5 ? '#fde047' : '#fbbf24';
    ctx.beginPath();
    ctx.arc(0, 0, 3.2 + pulse * 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawOrbitingDrones(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    shipAngle: number,
    coinCount: number,
    starCount: number,
    shipId: ShipId,
    formation: DroneFormationId,
    t: number
  ) {
    const total = Math.min(8, coinCount + starCount);
    if (total <= 0) return;

    // Give generous hull clearance matching each ship's sprite bounds (Dart 46, Vega 54, Phantom 62)
    const orbitRadius = shipId === 'phantom' ? 82 : shipId === 'vega' ? 68 : 58;
    const baseSpin = t * 0.9;
    const cosA = Math.cos(shipAngle);
    const sinA = Math.sin(shipAngle);
    const toWorld = (lx: number, ly: number) => ({
      dx: x + lx * cosA - ly * sinA,
      dy: y + lx * sinA + ly * cosA,
    });

    // Distribute Star and Coin drones cleanly (interleaved in circle, tip/center-out in triangle/line)
    const list: ('star' | 'coin')[] = [];
    if (formation === 'circle') {
      let acc = 0;
      for (let i = 0; i < total; i++) {
        acc += starCount;
        if (acc >= total) {
          acc -= total;
          list.push('star');
        } else {
          list.push('coin');
        }
      }
    } else {
      for (let i = 0; i < starCount; i++) list.push('star');
      for (let i = 0; i < coinCount; i++) list.push('coin');
    }

    // Center-outward slot order for line formation so Star drones sit symmetrically in the middle
    const lineSlots =
      formation === 'line'
        ? Array.from({ length: total }, (_, idx) => idx).sort(
            (a, b) => Math.abs(a - (total - 1) / 2) - Math.abs(b - (total - 1) / 2) || a - b
          )
        : [];

    for (let i = 0; i < total; i++) {
      const kind = list[i];
      let dx = x;
      let dy = y;

      if (formation === 'triangle') {
        // Strictly symmetric forward V / spearhead aligned with ship heading (4 vs 4 on 8 drones)
        const step = shipId === 'phantom' ? 28 : shipId === 'vega' ? 26 : 24;
        if (total % 2 === 0) {
          const pairIdx = Math.floor(i / 2);
          const side = i % 2 === 0 ? -1 : 1;
          const bob = Math.sin(t * 3 + pairIdx * 0.85) * 2.0;
          const lx = orbitRadius - pairIdx * step + bob;
          const ly = side * (orbitRadius * 0.36 + pairIdx * step);
          const p = toWorld(lx, ly);
          dx = p.dx;
          dy = p.dy;
        } else if (i === 0) {
          const bob = Math.sin(t * 3) * 2.0;
          const p = toWorld(orbitRadius + 4 + bob, 0);
          dx = p.dx;
          dy = p.dy;
        } else {
          const pairIdx = Math.floor((i - 1) / 2);
          const side = i % 2 === 1 ? -1 : 1;
          const bob = Math.sin(t * 3 + (pairIdx + 1) * 0.85) * 2.0;
          const lx = orbitRadius + 4 - (pairIdx + 1) * step + bob;
          const ly = side * (orbitRadius * 0.56 + pairIdx * step);
          const p = toWorld(lx, ly);
          dx = p.dx;
          dy = p.dy;
        }
      } else if (formation === 'line') {
        // Clean trailing wing bar perpendicular to heading, clearing the ship's engines symmetrically
        const spacing = shipId === 'phantom' ? 26 : shipId === 'vega' ? 24 : 22;
        const slotIdx = lineSlots[i];
        const offsetIdx = slotIdx - (total - 1) / 2;
        const ly = offsetIdx * spacing;
        const lx = -orbitRadius * 0.92 + Math.sin(t * 3.2 + Math.abs(offsetIdx) * 0.65) * 2.2;
        const p = toWorld(lx, ly);
        dx = p.dx;
        dy = p.dy;
      } else {
        // Classic defensive ring orbit
        const ang = baseSpin + (i / total) * Math.PI * 2;
        dx = x + Math.cos(ang) * orbitRadius;
        dy = y + Math.sin(ang) * orbitRadius;
      }

      ctx.save();
      ctx.translate(dx, dy);
      ctx.rotate(shipAngle);

      const droneKey: SpriteKey = kind === 'star' ? 'drone_star' : 'drone_coin';
      const customDroneImg = spriteManager.getReadyImage(droneKey);
      if (customDroneImg) {
        const sz = kind === 'star' ? 28 : 24;
        ctx.rotate(spriteManager.getAngleOffsetRad(droneKey));
        ctx.drawImage(customDroneImg, -sz / 2, -sz / 2, sz, sz);
        ctx.restore();
        continue;
      }

      if (kind === 'star') {
        // Elite Star drone: armored violet/gold delta with bright shield core
        ctx.fillStyle = '#1e1b4b';
        ctx.strokeStyle = '#c084fc';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-4, 7.5);
        ctx.lineTo(-8, 0);
        ctx.lineTo(-4, -7.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.arc(0.5, 0, 2.3, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Simple Coins drone: sleek cyan-slate micro fighter
        ctx.fillStyle = '#0f172a';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(7, 0);
        ctx.lineTo(-5, 5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-5, -5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#7dd3fc';
        ctx.beginPath();
        ctx.arc(0, 0, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawPlayerShip(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    angle: number,
    shipId: ShipId,
    paintId: PaintId,
    isMoving: boolean,
    t: number,
    flash: number
  ) {
    const def = SHIP_DEFS[shipId] || SHIP_DEFS.dart;
    const paint = PAINT_DEFS.find((pt) => pt.id === paintId) || PAINT_DEFS[0];
    const scale = def.scale;

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Subtle thruster flame underneath PNG or vector ship
    const flicker = isMoving ? 18 + Math.sin(t * 36) * 5 : 7 + Math.sin(t * 14) * 2;
    const customImg = spriteManager.getReadyImage(shipId as SpriteKey);
    if (customImg) {
      const sz = shipId === 'phantom' ? 124 : shipId === 'vega' ? 108 : 92;
      ctx.rotate(spriteManager.getAngleOffsetRad(shipId as SpriteKey));
      ctx.drawImage(customImg, -sz / 2, -sz / 2, sz, sz);
      if (flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(customImg, -sz / 2, -sz / 2, sz, sz);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      return;
    }

    ctx.scale(scale, scale);

    // Engine flame flicker
    ctx.fillStyle = paint.engine;
    ctx.globalAlpha = isMoving ? 0.92 : 0.55;
    ctx.beginPath();
    if (shipId === 'phantom') {
      ctx.moveTo(-22, -13); ctx.lineTo(-22 - flicker * 1.15, -10); ctx.lineTo(-22, -7);
      ctx.moveTo(-22, 13); ctx.lineTo(-22 - flicker * 1.15, 10); ctx.lineTo(-22, 7);
      ctx.moveTo(-24, -3); ctx.lineTo(-24 - flicker * 1.35, 0); ctx.lineTo(-24, 3);
    } else {
      ctx.moveTo(-18, -9); ctx.lineTo(-18 - flicker, -6.5); ctx.lineTo(-18, -4);
      ctx.moveTo(-18, 9); ctx.lineTo(-18 - flicker, 6.5); ctx.lineTo(-18, 4);
    }
    ctx.fill();
    ctx.globalAlpha = 1;

    const hullColor = flash > 0 ? '#ffffff' : paint.hull;
    const darkArmor = flash > 0 ? '#f8fafc' : '#162235';

    // Ship silhouette tailored per class
    if (shipId === 'phantom') {
      // Heavy twin-wing battlecruiser
      ctx.fillStyle = darkArmor;
      ctx.strokeStyle = paint.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(22, 0);
      ctx.lineTo(6, 26);
      ctx.lineTo(-20, 22);
      ctx.lineTo(-26, 10);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-26, -10);
      ctx.lineTo(-20, -22);
      ctx.lineTo(6, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = hullColor;
      ctx.beginPath();
      ctx.moveTo(32, 0);
      ctx.lineTo(6, 11);
      ctx.lineTo(-18, 9);
      ctx.lineTo(-18, -9);
      ctx.lineTo(6, -11);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = paint.accent;
      ctx.beginPath();
      ctx.ellipse(9, 0, 8, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (shipId === 'vega') {
      // Sleek swept-wing strike fighter
      ctx.fillStyle = darkArmor;
      ctx.strokeStyle = paint.accent;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(16, 0);
      ctx.lineTo(-4, 26);
      ctx.lineTo(-18, 22);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-18, -22);
      ctx.lineTo(-4, -26);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = hullColor;
      ctx.beginPath();
      ctx.moveTo(30, 0);
      ctx.lineTo(4, 9);
      ctx.lineTo(-20, 6);
      ctx.lineTo(-16, 0);
      ctx.lineTo(-20, -6);
      ctx.lineTo(4, -9);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = paint.accent;
      ctx.beginPath();
      ctx.ellipse(8, 0, 7.5, 3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Dart interceptor (silver-blue with orange stripes matching user's art)
      ctx.fillStyle = flash > 0 ? '#ffffff' : '#cbd5e1';
      ctx.strokeStyle = flash > 0 ? '#ffffff' : '#3b82f6';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(6, 10);
      ctx.lineTo(-8, 22);
      ctx.lineTo(-17, 16);
      ctx.lineTo(-15, 0);
      ctx.lineTo(-17, -16);
      ctx.lineTo(-8, -22);
      ctx.lineTo(6, -10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = darkArmor;
      ctx.beginPath();
      ctx.moveTo(26, 0);
      ctx.lineTo(8, 7.5);
      ctx.lineTo(-14, 7.5);
      ctx.lineTo(-14, -7.5);
      ctx.lineTo(8, -7.5);
      ctx.closePath();
      ctx.fill();

      // Orange wing accent stripes
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(-8, -16); ctx.lineTo(3, -10);
      ctx.moveTo(-8, 16); ctx.lineTo(3, 10);
      ctx.stroke();

      ctx.fillStyle = paint.accent;
      ctx.beginPath();
      ctx.ellipse(7, 0, 7, 3.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawEnemyShip(ctx: CanvasRenderingContext2D, en: NetEnemy, t: number, flash: number) {
    ctx.save();
    ctx.translate(en.x, en.y);
    ctx.rotate(en.angle);

    // Check custom PNG sprite (falls back to gnat sprite for boss_gnat if only gnat is uploaded)
    const enemyImgKey: SpriteKey =
      spriteManager.getReadyImage(en.kind as SpriteKey)
        ? (en.kind as SpriteKey)
        : 'gnat';
    const enemyImg =
      spriteManager.getReadyImage(en.kind as SpriteKey) ||
      (en.kind === 'boss_gnat' ? spriteManager.getReadyImage('gnat') : null);
    if (enemyImg) {
      if (en.isBoss) {
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.42)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(0, 0, en.size * 0.56 + Math.sin(t * 5) * 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.rotate(spriteManager.getAngleOffsetRad(enemyImgKey));
      ctx.drawImage(enemyImg, -en.size / 2, -en.size / 2, en.size, en.size);
      if (flash > 0) {
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = 0.65;
        ctx.drawImage(enemyImg, -en.size / 2, -en.size / 2, en.size, en.size);
        ctx.globalAlpha = 1;
      }
      ctx.restore();
      return;
    }

    const scale = en.size / 44;
    ctx.scale(scale, scale);

    if (en.isBoss) {
      // Subtle menacing outer aura
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 23 + Math.sin(t * 5) * 1.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    const baseFill = flash > 0
      ? '#ffffff'
      : en.kind === 'boss_vex'
        ? '#4c0519'
        : en.kind === 'reaper'
          ? '#3b0764'
          : en.kind === 'vex'
            ? '#7c2d12'
            : en.isBoss
              ? '#7f1d1d'
              : '#450a0a';

    const trim = en.isBoss ? '#fbbf24' : en.kind === 'reaper' ? '#c084fc' : en.kind === 'vex' ? '#fb923c' : '#f43f5e';

    ctx.fillStyle = baseFill;
    ctx.strokeStyle = trim;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    if (en.kind === 'reaper') {
      ctx.moveTo(21, 0);
      ctx.lineTo(0, 20);
      ctx.lineTo(-18, 12);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-18, -12);
      ctx.lineTo(0, -20);
    } else if (en.kind === 'vex' || en.kind === 'boss_vex') {
      ctx.moveTo(22, -6);
      ctx.lineTo(6, -21);
      ctx.lineTo(-18, -14);
      ctx.lineTo(-12, 0);
      ctx.lineTo(-18, 14);
      ctx.lineTo(6, 21);
      ctx.lineTo(22, 6);
      ctx.lineTo(9, 0);
    } else {
      ctx.moveTo(20, -10);
      ctx.quadraticCurveTo(0, -21, -16, -12);
      ctx.lineTo(-10, 0);
      ctx.lineTo(-16, 12);
      ctx.quadraticCurveTo(0, 21, 20, 10);
      ctx.lineTo(8, 0);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing alien core
    ctx.fillStyle = en.provoked ? '#fde047' : trim;
    ctx.beginPath();
    ctx.arc(3, 0, en.isBoss ? 4.2 : 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawEntityBars(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    hp: number,
    maxHp: number,
    sh: number,
    maxSh: number,
    name: string,
    nameColor: string,
    offsetY: number,
    barW: number
  ) {
    ctx.save();
    ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(3, 6, 13, 0.78)';
    ctx.fillText(name, x + 1, y - offsetY + 1);
    ctx.fillStyle = nameColor;
    ctx.fillText(name, x, y - offsetY);

    const hpRatio = maxHp > 0 ? Math.max(0, Math.min(1, hp / maxHp)) : 0;
    const shRatio = maxSh > 0 ? Math.max(0, Math.min(1, sh / maxSh)) : 0;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(x - barW / 2, y - offsetY + 6, barW, 4);
    ctx.fillStyle = hpRatio > 0.35 ? '#10b981' : '#f43f5e';
    ctx.fillRect(x - barW / 2, y - offsetY + 6, barW * hpRatio, 4);

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    ctx.fillRect(x - barW / 2, y - offsetY + 11, barW, 4);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(x - barW / 2, y - offsetY + 11, barW * shRatio, 4);
    ctx.restore();
  }

  private drawMinimap(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RenderState,
    self: NetPlayer | null
  ) {
    const { mSize, mX, mY } = getMinimapRect(width, height);

    ctx.save();
    ctx.fillStyle = 'rgba(6, 12, 24, 0.92)';
    ctx.strokeStyle = state.sector === '1-2' ? '#d97706' : '#1d4ed8';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(mX, mY, mSize, mSize, 8);
    ctx.fill();
    ctx.stroke();

    // Sector header strip inside minimap
    ctx.font = '700 10px "Barlow Condensed", sans-serif';
    ctx.fillStyle = state.sector === '1-2' ? '#fbbf24' : '#7dd3fc';
    ctx.textAlign = 'left';
    ctx.fillText(state.sector === '1-2' ? 'SETOR 1-2 · ALTA AMEAÇA' : 'SETOR 1-1 · ÓRBITA', mX + 8, mY + 13);

    // Base icon
    if (state.sector === '1-1') {
      const bx = mX + (BASE_X / MAP_WIDTH) * mSize;
      const by = mY + (BASE_Y / MAP_HEIGHT) * mSize;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.beginPath();
      ctx.arc(bx, by, (SAFE_ZONE_RADIUS / MAP_WIDTH) * mSize, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(bx - 3, by - 3, 6, 6);
    }

    // Portal icon
    const gx = mX + ((state.sector === '1-1' ? PORTAL_X : BASE_X) / MAP_WIDTH) * mSize;
    const gy = mY + ((state.sector === '1-1' ? PORTAL_Y : BASE_Y) / MAP_HEIGHT) * mSize;
    ctx.strokeStyle = '#c084fc';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(gx, gy, 4, 0, Math.PI * 2);
    ctx.stroke();

    if (self && !self.isDead) {
      const px = mX + (Math.max(0, Math.min(MAP_WIDTH, self.x)) / MAP_WIDTH) * mSize;
      const py = mY + (Math.max(0, Math.min(MAP_HEIGHT, self.y)) / MAP_HEIGHT) * mSize;

      // Subtle radar circle
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(px, py, (RADAR_RANGE / MAP_WIDTH) * mSize, 0, Math.PI * 2);
      ctx.stroke();

      // Autopilot dashed line
      if (Math.hypot(self.targetX - self.x, self.targetY - self.y) > 16) {
        const tx = mX + (Math.max(0, Math.min(MAP_WIDTH, self.targetX)) / MAP_WIDTH) * mSize;
        const ty = mY + (Math.max(0, Math.min(MAP_HEIGHT, self.targetY)) / MAP_HEIGHT) * mSize;
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = self.isAutoHunt ? 'rgba(16, 185, 129, 0.8)' : 'rgba(56, 189, 248, 0.8)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.restore();
      }

      // Enemies within radar
      for (const en of state.enemies) {
        if (Math.hypot(en.x - self.x, en.y - self.y) <= RADAR_RANGE || en.isBoss) {
          const ex = mX + (en.x / MAP_WIDTH) * mSize;
          const ey = mY + (en.y / MAP_HEIGHT) * mSize;
          ctx.fillStyle = en.isBoss ? '#fbbf24' : '#f43f5e';
          const sz = en.isBoss ? 5 : 3;
          ctx.fillRect(ex - sz / 2, ey - sz / 2, sz, sz);
        }
      }

      // Other real players
      for (const pl of state.players) {
        if (pl.id === self.id || pl.isDead) continue;
        const ox = mX + (Math.max(0, Math.min(MAP_WIDTH, pl.x)) / MAP_WIDTH) * mSize;
        const oy = mY + (Math.max(0, Math.min(MAP_HEIGHT, pl.y)) / MAP_HEIGHT) * mSize;
        ctx.fillStyle = '#34d399';
        ctx.beginPath();
        ctx.arc(ox, oy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Self marker
      ctx.fillStyle = self.radPct > 0 ? '#f43f5e' : '#ffffff';
      ctx.fillRect(px - 2.5, py - 2.5, 5, 5);
    }

    ctx.restore();
  }
}

export { PORTAL_RADIUS };

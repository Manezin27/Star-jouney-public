// Manages custom PNG sprites for ships and enemies.
// Sprites uploaded by the Admin are resized (max 384px), white-bg stripped if needed,
// and saved permanently on the server (/api/sprites/:key.png) so every player sees them forever.

export type SpriteKey =
  | 'dart'
  | 'vega'
  | 'phantom'
  | 'gnat'
  | 'boss_gnat'
  | 'vex'
  | 'boss_vex'
  | 'reaper'
  | 'drone_coin'
  | 'drone_star';

export const CUSTOMIZABLE_SPRITES: { key: SpriteKey; label: string; group: 'ships' | 'enemies' | 'drones' }[] = [
  { key: 'dart', label: 'Dart', group: 'ships' },
  { key: 'vega', label: 'Vega', group: 'ships' },
  { key: 'phantom', label: 'Phantom', group: 'ships' },
  { key: 'gnat', label: 'Gnat', group: 'enemies' },
  { key: 'boss_gnat', label: 'Boss Gnat', group: 'enemies' },
  { key: 'vex', label: 'Vex', group: 'enemies' },
  { key: 'reaper', label: 'Reaper', group: 'enemies' },
  { key: 'boss_vex', label: 'Boss Vex', group: 'enemies' },
  { key: 'drone_coin', label: 'Drone Órbita', group: 'drones' },
  { key: 'drone_star', label: 'Drone Estelar', group: 'drones' },
];

export interface SpriteManifest {
  keys: string[];
  rotations: Record<string, number>;
  version: number;
}

export interface SpriteEntry {
  img: HTMLImageElement | null;
  loaded: boolean;
  previewUrl: string | null;
  isServer: boolean;
}

const MAX_UPLOAD_DIM = 384;

function normalizeAndStripWhiteBg(img: HTMLImageElement): string {
  const natW = img.naturalWidth;
  const natH = img.naturalHeight;
  const scale = Math.min(1, MAX_UPLOAD_DIM / Math.max(natW, natH, 1));
  const w = Math.max(1, Math.round(natW * scale));
  const h = Math.max(1, Math.round(natH * scale));

  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return '';

  ctx.drawImage(img, 0, 0, w, h);

  if (w >= 8 && h >= 8) {
    try {
      const id = ctx.getImageData(0, 0, w, h);
      const d = id.data;
      const isWhite = (idx: number) =>
        d[idx + 3] > 235 && d[idx] > 238 && d[idx + 1] > 238 && d[idx + 2] > 238;

      const corners = [0, (w - 1) * 4, (h - 1) * w * 4, ((h - 1) * w + (w - 1)) * 4];
      const whiteCorners = corners.filter(isWhite).length;
      if (whiteCorners >= 3) {
        const visited = new Uint8Array(w * h);
        const stack: number[] = [];
        for (let x = 0; x < w; x++) {
          stack.push(x, (h - 1) * w + x);
        }
        for (let y = 0; y < h; y++) {
          stack.push(y * w, y * w + (w - 1));
        }

        while (stack.length > 0) {
          const pos = stack.pop()!;
          if (visited[pos]) continue;
          visited[pos] = 1;
          const p = pos * 4;
          const r = d[p];
          const g = d[p + 1];
          const b = d[p + 2];
          if (d[p + 3] < 10) continue;
          if (r > 230 && g > 230 && b > 230) {
            d[p + 3] = 0;
            const x = pos % w;
            const y = (pos - x) / w;
            if (x > 0) stack.push(pos - 1);
            if (x < w - 1) stack.push(pos + 1);
            if (y > 0) stack.push(pos - w);
            if (y < h - 1) stack.push(pos + w);
          } else if (r > 205 && g > 205 && b > 205) {
            d[p + 3] = Math.round(d[p + 3] * 0.35);
          }
        }
        ctx.putImageData(id, 0, 0);
      }
    } catch {
      // keep drawn canvas if pixel reading fails
    }
  }

  return c.toDataURL('image/png');
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

class SpriteManager {
  private entries = new Map<SpriteKey, SpriteEntry>();
  private angleOffsetDeg = 0;
  private perSpriteOffset = new Map<SpriteKey, number>();
  private authToken: string | null = null;
  private listeners = new Set<() => void>();

  constructor() {
    void this.refreshFromServer();
  }

  public setAuthToken(token: string | null) {
    this.authToken = token;
  }

  public subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => {
      this.listeners.delete(fn);
    };
  }

  private emitChange() {
    for (const fn of this.listeners) fn();
  }

  public async refreshFromServer() {
    try {
      const res = await fetch('/api/sprites/manifest', { cache: 'no-store' });
      if (!res.ok) return;
      const manifest = (await res.json()) as SpriteManifest;
      this.applyManifest(manifest);
    } catch {
      // offline/startup retry ignored
    }
  }

  public applyManifest(manifest: SpriteManifest) {
    const version = manifest.version || Date.now();
    const serverSet = new Set(manifest.keys || []);

    if (manifest.rotations && typeof manifest.rotations === 'object') {
      this.perSpriteOffset.clear();
      for (const [k, v] of Object.entries(manifest.rotations)) {
        if (v === 0 || v === 90 || v === -90 || v === 180) {
          this.perSpriteOffset.set(k as SpriteKey, v);
        }
      }
    }

    const allKeys: SpriteKey[] = [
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
    ];
    for (const key of allKeys) {
      if (serverSet.has(key)) {
        this.loadIntoEntry(key, `/api/sprites/${key}.png?v=${version}`, true);
      } else {
        this.entries.delete(key);
      }
    }
    this.emitChange();
  }

  private loadIntoEntry(key: SpriteKey, src: string, isServer: boolean) {
    const img = new Image();
    const entry: SpriteEntry = { img, loaded: false, previewUrl: src, isServer };
    this.entries.set(key, entry);
    img.onload = () => {
      entry.loaded = true;
      this.emitChange();
    };
    img.onerror = () => {
      entry.loaded = false;
      entry.previewUrl = null;
      this.emitChange();
    };
    img.src = src;
  }

  public getReadyImage(key: SpriteKey): HTMLImageElement | null {
    const e = this.entries.get(key);
    return e && e.loaded && e.img ? e.img : null;
  }

  public getCustomDataUrl(key: SpriteKey): string | null {
    return this.entries.get(key)?.previewUrl || null;
  }

  public getAngleOffsetDeg(key?: SpriteKey): number {
    if (key && this.perSpriteOffset.has(key)) {
      return this.perSpriteOffset.get(key)!;
    }
    return this.angleOffsetDeg;
  }

  public getAngleOffsetRad(key?: SpriteKey): number {
    return (this.getAngleOffsetDeg(key) * Math.PI) / 180;
  }

  public async setAngleOffsetDeg(deg: number) {
    this.angleOffsetDeg = deg;
    this.perSpriteOffset.clear();
    this.emitChange();
    if (!this.authToken) return;
    for (const s of CUSTOMIZABLE_SPRITES) {
      if (this.entries.get(s.key)?.isServer) {
        await fetch(`/api/sprites/${s.key}/rotation`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.authToken}`,
          },
          body: JSON.stringify({ rotation: deg }),
        }).catch(() => {});
      }
    }
  }

  public async rotateSprite90(key: SpriteKey): Promise<number> {
    const next = ((this.getAngleOffsetDeg(key) + 90 + 180) % 360) - 180;
    const normalized = next === -180 ? 180 : next;
    this.perSpriteOffset.set(key, normalized);
    this.emitChange();

    if (this.authToken && this.entries.get(key)?.isServer) {
      await fetch(`/api/sprites/${key}/rotation`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authToken}`,
        },
        body: JSON.stringify({ rotation: normalized }),
      }).catch(() => {});
    }
    return normalized;
  }

  public async uploadAndSaveSprite(
    key: SpriteKey,
    rawDataUrl: string
  ): Promise<{ ok: boolean; message: string }> {
    try {
      const loaded = await loadImageElement(rawDataUrl);
      const processedPng = normalizeAndStripWhiteBg(loaded);
      if (!processedPng || !processedPng.startsWith('data:image/png;base64,')) {
        return { ok: false, message: 'Não foi possível processar esta imagem.' };
      }

      if (!this.authToken) {
        return { ok: false, message: 'Faça login como Admin para salvar no servidor.' };
      }

      const rot = this.getAngleOffsetDeg(key);
      const res = await fetch(`/api/sprites/${key}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${this.authToken}`,
        },
        body: JSON.stringify({ dataUrl: processedPng, rotation: rot }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.error || 'Falha ao salvar imagem no servidor.' };
      }
      if (data.manifest) {
        this.applyManifest(data.manifest as SpriteManifest);
      } else {
        await this.refreshFromServer();
      }
      return { ok: true, message: `${key} salvo permanentemente para todos os jogadores!` };
    } catch {
      return { ok: false, message: 'Erro ao enviar imagem para o servidor.' };
    }
  }

  public async clearCustomSprite(key: SpriteKey): Promise<{ ok: boolean; message: string }> {
    if (!this.authToken) {
      return { ok: false, message: 'Apenas o Admin pode remover imagens do servidor.' };
    }
    try {
      const res = await fetch(`/api/sprites/${key}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${this.authToken}` },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.error || 'Erro ao remover imagem.' };
      }
      if (data.manifest) {
        this.applyManifest(data.manifest as SpriteManifest);
      } else {
        this.entries.delete(key);
        this.emitChange();
      }
      return { ok: true, message: `${key} voltou para o visual padrão.` };
    } catch {
      return { ok: false, message: 'Erro ao remover imagem do servidor.' };
    }
  }
}

export const spriteManager = new SpriteManager();

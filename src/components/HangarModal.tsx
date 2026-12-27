import { useEffect, useState, useRef } from 'react';
import { X, Upload, Trash2, RotateCcw } from 'lucide-react';
import {
  AMMO_PACKS,
  DRONE_DEFS,
  DRONE_FORMATIONS,
  MAX_DRONES,
  PAINT_DEFS,
  SHIP_DEFS,
  UPGRADE_DEFS,
  DerivedStats,
  DroneFormationId,
  DroneType,
  PaintId,
  PilotProfile,
  ShipId,
  UpgradeKey,
  getDroneCost,
  getDroneFormationDef,
  getDroneSellRefund,
  getUpgradeCost,
} from '../shared/gameData.ts';
import { CUSTOMIZABLE_SPRITES, SpriteKey, spriteManager } from '../game/sprites.ts';

interface HangarModalProps {
  profile: PilotProfile;
  stats: DerivedStats;
  onClose: () => void;
  onBuyUpgrade: (key: UpgradeKey) => void;
  onBuyAmmo: (packId: string) => void;
  onBuyDrone: (droneType: DroneType) => void;
  onSellDrone: (droneType: DroneType) => void;
  onSetDroneFormation: (formation: DroneFormationId) => void;
  onSelectShip: (shipId: ShipId) => void;
  onResetProfile: () => void;
}

type HangarTab = 'ships' | 'upgrades' | 'ammo' | 'drones';

function ShipSvgPreview({ shipId, paintId, spriteVersion }: { shipId: ShipId; paintId: PaintId; spriteVersion: number }) {
  void spriteVersion;
  const customUrl = spriteManager.getCustomDataUrl(shipId as SpriteKey);
  if (customUrl) {
    return (
      <img
        src={customUrl}
        alt={shipId}
        className="w-24 h-16 object-contain shrink-0"
      />
    );
  }
  const paint = PAINT_DEFS.find((p) => p.id === paintId) || PAINT_DEFS[0];
  return (
    <svg viewBox="-40 -34 84 68" className="w-24 h-16 shrink-0" aria-hidden="true">
      {shipId === 'phantom' ? (
        <g>
          <polygon points="22,0 6,24 -20,20 -26,9 -15,0 -26,-9 -20,-20 6,-24" fill="#162235" stroke={paint.accent} strokeWidth="1.6" />
          <polygon points="32,0 6,10 -18,8 -18,-8 6,-10" fill={paint.hull} />
          <ellipse cx="9" cy="0" rx="8" ry="3.6" fill={paint.accent} />
        </g>
      ) : shipId === 'vega' ? (
        <g>
          <polygon points="16,0 -4,24 -18,20 -12,0 -18,-20 -4,-24" fill="#162235" stroke={paint.accent} strokeWidth="1.6" />
          <polygon points="30,0 4,8 -20,6 -16,0 -20,-6 4,-8" fill={paint.hull} />
          <ellipse cx="8" cy="0" rx="7" ry="3" fill={paint.accent} />
        </g>
      ) : (
        <g>
          <polygon points="26,0 4,10 -10,22 -18,16 -16,0 -18,-16 -10,-22 4,-10" fill="#cbd5e1" stroke="#3b82f6" strokeWidth="1.4" />
          <polygon points="26,0 8,7 -14,7 -14,-7 8,-7" fill="#1e3a5f" />
          <line x1="-8" y1="-16" x2="2" y2="-11" stroke="#f59e0b" strokeWidth="2.4" />
          <line x1="-8" y1="16" x2="2" y2="11" stroke="#f59e0b" strokeWidth="2.4" />
          <ellipse cx="8" cy="0" rx="7" ry="3" fill="#38bdf8" />
        </g>
      )}
    </svg>
  );
}

export function HangarModal({
  profile,
  stats,
  onClose,
  onBuyUpgrade,
  onBuyAmmo,
  onBuyDrone,
  onSellDrone,
  onSetDroneFormation,
  onSelectShip,
  onResetProfile,
}: HangarModalProps) {
  const [tab, setTab] = useState<HangarTab>('ships');
  const [spriteVersion, setSpriteVersion] = useState(0);
  const [angleOffset, setAngleOffset] = useState(() => spriteManager.getAngleOffsetDeg());
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmSellStar, setConfirmSellStar] = useState(false);
  const [spriteStatus, setSpriteStatus] = useState<{ ok: boolean; message: string } | null>(null);
  const fileInputs = useRef<Record<string, HTMLInputElement | null>>({});

  useEffect(() => {
    return spriteManager.subscribe(() => {
      setSpriteVersion((v) => v + 1);
    });
  }, []);

  const handleUploadSprite = (key: SpriteKey, file: File | undefined) => {
    if (!file) return;
    setSpriteStatus({ ok: true, message: `Enviando e otimizando ${key}...` });
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const res = await spriteManager.uploadAndSaveSprite(key, reader.result);
        setSpriteStatus(res);
        setSpriteVersion((v) => v + 1);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleClearSprite = async (key: SpriteKey) => {
    const res = await spriteManager.clearCustomSprite(key);
    setSpriteStatus(res);
    setSpriteVersion((v) => v + 1);
  };

  const handleAngleChange = async (deg: number) => {
    await spriteManager.setAngleOffsetDeg(deg);
    setAngleOffset(deg);
  };

  const handleResetClick = () => {
    if (!confirmReset) {
      setConfirmReset(true);
      setTimeout(() => setConfirmReset(false), 4500);
      return;
    }
    setConfirmReset(false);
    onResetProfile();
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040710]/70">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl bg-[#081020] border border-[#244068] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1b2f4f]">
          <div>
            <h2 className="font-display font-bold text-2xl tracking-wide text-slate-100 leading-none">
              Hangar & Upgrades
            </h2>
            <div className="flex items-center gap-4 text-xs text-slate-400 mt-1.5 font-mono-num">
              <span>Coins: <strong className="text-amber-300">{profile.coins.toLocaleString()}</strong></span>
              <span>Stars: <strong className="text-purple-300">{profile.stars.toLocaleString()}</strong></span>
              <span className="hidden sm:inline">Dano Laser: <strong className="text-sky-300">{stats.laserDamage.toLocaleString()}</strong></span>
              <span className="hidden sm:inline">Velocidade: <strong className="text-emerald-300">{stats.speed}</strong></span>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleResetClick}
              title="Reiniciar progresso para testar a nova economia"
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border text-[11px] font-medium cursor-pointer transition-colors ${
                confirmReset
                  ? 'bg-rose-600 border-rose-400 text-white'
                  : 'border-[#253c60] text-slate-400 hover:text-rose-300 hover:border-rose-500/60'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{confirmReset ? 'Confirmar Reset' : 'Resetar Conta'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Hangar"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Segmented Tabs */}
        <div className="flex flex-wrap items-center gap-1 px-5 py-2.5 border-b border-[#1b2f4f] bg-[#060c18]">
          {([
            ['ships', 'Naves'],
            ['upgrades', 'Upgrades'],
            ['ammo', 'Munições'],
            ['drones', `Drones (${(profile.drones?.coin || 0) + (profile.drones?.star || 0)}/${MAX_DRONES})`],
          ] as [HangarTab, string][]).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-3.5 py-1.5 rounded-md text-xs font-semibold cursor-pointer transition-colors ${
                tab === id
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-400/60'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto star-scroll p-5">
          {tab === 'upgrades' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {UPGRADE_DEFS.map((u) => {
                const lvl = profile.upgrades[u.key] || 1;
                const isMax = lvl >= u.maxLevel;
                const cost = getUpgradeCost(u, lvl);
                const canAfford = !isMax && profile[u.currency] >= cost;
                const curLabel = u.currency === 'coins' ? 'Coins' : 'Stars';

                return (
                  <div
                    key={u.key}
                    className="rounded-lg bg-[#0d182b] border border-[#1e3352] p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <h3 className="text-sm font-semibold text-slate-100">{u.name}</h3>
                        <span className="text-[11px] font-mono-num text-sky-300">Nv {lvl}/{u.maxLevel}</span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">{u.desc}</p>
                    </div>
                    <button
                      type="button"
                      disabled={!canAfford}
                      onClick={() => onBuyUpgrade(u.key)}
                      className={`w-full py-2 px-3 rounded-md text-xs font-semibold transition-colors cursor-pointer disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed ${
                        u.currency === 'stars'
                          ? 'bg-purple-600 hover:bg-purple-500 text-white'
                          : 'bg-sky-600 hover:bg-sky-500 text-white'
                      }`}
                    >
                      {isMax ? 'Nível Máximo' : `Melhorar · ${cost.toLocaleString()} ${curLabel}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'drones' && (() => {
            const coinOwned = profile.drones?.coin || 0;
            const starOwned = profile.drones?.star || 0;
            const totalOwned = coinOwned + starOwned;
            const isFull = totalOwned >= MAX_DRONES;
            const totalDmgBonus =
              coinOwned * DRONE_DEFS.coin.bonusDamage + starOwned * DRONE_DEFS.star.bonusDamage;
            const totalShieldBonus =
              starOwned * DRONE_DEFS.star.bonusShield;
            const coinCost = getDroneCost('coin', coinOwned);
            const starCost = getDroneCost('star', starOwned);
            const coinSellRefund = getDroneSellRefund('coin', coinOwned);
            const canBuyCoin = !isFull && profile.coins >= coinCost;
            const canBuyStar = !isFull && profile.stars >= starCost;
            const ownedFormations = profile.ownedFormations || [];
            const activeFormId =
              profile.droneFormation && ownedFormations.includes(profile.droneFormation)
                ? profile.droneFormation
                : null;
            const activeFormation = activeFormId ? getDroneFormationDef(activeFormId) : null;

            return (
              <div className="space-y-4">
                {/* Formation strip */}
                <div className="rounded-lg bg-[#060c18] border border-[#1a2c48] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="text-xs font-semibold text-slate-200 mb-1">
                      Formação em Órbita · <span className="font-mono-num text-sky-300">{totalOwned}/{MAX_DRONES}</span>
                      <span className="mx-2 text-slate-600">|</span>
                      {activeFormation ? (
                        <span style={{ color: activeFormation.accent }}>{activeFormation.name}</span>
                      ) : (
                        <span className="text-slate-400">Nenhuma formação equipada</span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-slate-400">
                      <span>Bônus Dano: <strong className="text-rose-300">+{totalDmgBonus}</strong></span>
                      <span>Bônus Escudo: <strong className="text-sky-300">+{totalShieldBonus.toLocaleString()}</strong></span>
                      <span className={activeFormation && totalOwned > 0 ? 'text-emerald-300' : 'text-amber-300/80'}>
                        {!activeFormation
                          ? 'Compre uma formação por 200.000 Stars para ganhar passiva'
                          : totalOwned > 0
                            ? `Passiva ativa: ${activeFormation.bonusLabel}`
                            : 'Compre 1 drone para ativar a passiva'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: MAX_DRONES }).map((_, idx) => {
                      const kind = idx < starOwned ? 'star' : idx < totalOwned ? 'coin' : 'empty';
                      return (
                        <div
                          key={idx}
                          title={
                            kind === 'star'
                              ? 'Drone Estelar'
                              : kind === 'coin'
                                ? 'Drone Órbita'
                                : 'Espaço livre'
                          }
                          className={`w-7 h-7 rounded-md border flex items-center justify-center ${
                            kind === 'star'
                              ? 'bg-purple-950/80 border-purple-400'
                              : kind === 'coin'
                                ? 'bg-sky-950/80 border-sky-400'
                                : 'bg-slate-900/60 border-slate-700/70'
                          }`}
                        >
                          {kind === 'star' && <span className="w-2.5 h-2.5 rotate-45 bg-amber-400 block" />}
                          {kind === 'coin' && <span className="w-2.5 h-2.5 rounded-full bg-sky-400 block" />}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Formations Selector */}
                <div>
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
                    Formações de Drones · 200.000 Stars cada
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    {DRONE_FORMATIONS.map((f) => {
                      const isOwned = ownedFormations.includes(f.id);
                      const isActive = activeFormId === f.id;
                      const canBuy = profile.stars >= f.costStars;
                      return (
                        <div
                          key={f.id}
                          className={`text-left rounded-lg border p-3 flex flex-col justify-between gap-2.5 ${
                            isActive
                              ? 'bg-[#0e1b33] border-sky-400'
                              : 'bg-[#091223] border-[#1c3152]'
                          }`}
                          style={isActive ? { borderColor: f.accent } : undefined}
                        >
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              <svg viewBox="-16 -14 32 28" className="w-8 h-7 shrink-0" aria-hidden="true">
                                <polygon points="4,0 -3,2.5 -2,0 -3,-2.5" fill="#e2e8f0" />
                                {f.id === 'circle' && (
                                  <>
                                    <circle cx="0" cy="0" r="10.5" fill="none" stroke={f.accent} strokeOpacity="0.35" strokeDasharray="2 2" />
                                    {[0, 1, 2, 3, 4, 5].map((n) => {
                                      const a = (n / 6) * Math.PI * 2;
                                      return <circle key={n} cx={Math.cos(a) * 10.5} cy={Math.sin(a) * 10.5} r="1.9" fill={f.accent} />;
                                    })}
                                  </>
                                )}
                                {f.id === 'triangle' && (
                                  <>
                                    <polygon points="11,0 -9,9.5 -9,-9.5" fill="none" stroke={f.accent} strokeOpacity="0.35" />
                                    <circle cx="11" cy="0" r="2" fill={f.accent} />
                                    <circle cx="2" cy="-5" r="1.9" fill={f.accent} />
                                    <circle cx="2" cy="5" r="1.9" fill={f.accent} />
                                    <circle cx="-7" cy="-9" r="1.9" fill={f.accent} />
                                    <circle cx="-7" cy="9" r="1.9" fill={f.accent} />
                                  </>
                                )}
                                {f.id === 'line' && (
                                  <>
                                    <line x1="-2" y1="-11" x2="-2" y2="11" stroke={f.accent} strokeOpacity="0.35" />
                                    {[-10, -5, 5, 10].map((ly) => (
                                      <circle key={ly} cx="-2" cy={ly} r="1.9" fill={f.accent} />
                                    ))}
                                  </>
                                )}
                              </svg>
                              <div>
                                <div className="text-xs font-bold text-slate-100 leading-tight">{f.name}</div>
                                <div className="text-[10px] font-medium" style={{ color: f.accent }}>{f.role}</div>
                              </div>
                            </div>
                            <div className="text-[11px] font-mono-num text-slate-300 leading-snug">
                              {f.bonusLabel}
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={isActive || (!isOwned && !canBuy)}
                            onClick={() => onSetDroneFormation(f.id)}
                            className={`w-full py-1.5 px-2.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed ${
                              isActive
                                ? 'bg-slate-800 text-sky-300'
                                : isOwned
                                  ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                                  : 'bg-purple-600 hover:bg-purple-500 text-white'
                            }`}
                          >
                            {isActive
                              ? 'Ativa'
                              : isOwned
                                ? 'Equipar'
                                : `Comprar · ${f.costStars.toLocaleString()} Stars`}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Two Drone Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* Coin Drone */}
                  <div className="rounded-lg bg-[#0d182b] border border-[#1e3352] p-4 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {spriteManager.getCustomDataUrl('drone_coin') && (
                            <div className="w-10 h-10 rounded-md bg-[#070f1d] border border-[#1a2c48] p-1 flex items-center justify-center shrink-0">
                              <img
                                src={spriteManager.getCustomDataUrl('drone_coin')!}
                                alt={DRONE_DEFS.coin.name}
                                className="max-w-full max-h-full object-contain"
                                style={{ transform: `rotate(${spriteManager.getAngleOffsetDeg('drone_coin')}deg)` }}
                              />
                            </div>
                          )}
                          <h3 className="font-display font-bold text-xl text-sky-300 tracking-wide truncate">
                            {DRONE_DEFS.coin.name}
                          </h3>
                        </div>
                        <span className="text-xs font-mono-num text-slate-300 shrink-0">Possui: {coinOwned}</span>
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed mb-3">{DRONE_DEFS.coin.desc}</p>
                      <div className="space-y-1 text-xs font-mono-num text-slate-300">
                        <div>Dano Laser: <strong className="text-rose-300">+{DRONE_DEFS.coin.bonusDamage}</strong> por drone</div>
                        <div>Escudo: <strong className="text-slate-500">+0</strong></div>
                        <div className="text-[11px] text-slate-400 pt-1">Preço inicial: 100.000 Coins (dobra a cada unidade)</div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={!canBuyCoin}
                        onClick={() => onBuyDrone('coin')}
                        className="w-full py-2.5 px-3 rounded-md text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer transition-colors disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        {isFull ? 'Limite de 8 Drones atingido' : `Comprar · ${coinCost.toLocaleString()} Coins`}
                      </button>
                      <button
                        type="button"
                        disabled={coinOwned <= 0}
                        onClick={() => onSellDrone('coin')}
                        className="w-full py-2 px-3 rounded-md text-xs font-semibold border border-rose-500/45 text-rose-200 hover:bg-rose-950/60 hover:border-rose-400 cursor-pointer transition-colors disabled:border-[#1e2f4a] disabled:text-slate-500 disabled:hover:bg-transparent disabled:cursor-not-allowed"
                      >
                        {coinOwned > 0
                          ? `Vender 1 Drone Órbita (+${coinSellRefund.toLocaleString()} Coins)`
                          : 'Vender Drone Órbita (nenhum possuído)'}
                      </button>
                    </div>
                  </div>

                  {/* Star Drone */}
                  <div className="rounded-lg bg-[#11152c] border border-purple-500/45 p-4 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {spriteManager.getCustomDataUrl('drone_star') && (
                            <div className="w-10 h-10 rounded-md bg-[#090d1f] border border-purple-500/35 p-1 flex items-center justify-center shrink-0">
                              <img
                                src={spriteManager.getCustomDataUrl('drone_star')!}
                                alt={DRONE_DEFS.star.name}
                                className="max-w-full max-h-full object-contain"
                                style={{ transform: `rotate(${spriteManager.getAngleOffsetDeg('drone_star')}deg)` }}
                              />
                            </div>
                          )}
                          <h3 className="font-display font-bold text-xl text-purple-300 tracking-wide truncate">
                            {DRONE_DEFS.star.name}
                          </h3>
                        </div>
                        <span className="text-xs font-mono-num text-purple-200 shrink-0">Possui: {starOwned}</span>
                      </div>
                      <p className="text-xs text-slate-300/85 leading-relaxed mb-3">{DRONE_DEFS.star.desc}</p>
                      <div className="space-y-1 text-xs font-mono-num text-slate-200">
                        <div>Dano Laser: <strong className="text-rose-300">+{DRONE_DEFS.star.bonusDamage}</strong> por drone</div>
                        <div>Escudo Máx.: <strong className="text-sky-300">+{DRONE_DEFS.star.bonusShield.toLocaleString()}</strong> por drone</div>
                        <div className="text-[11px] text-purple-200/70 pt-1">Preço inicial: 10.000 Stars (dobra a cada unidade)</div>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={!canBuyStar}
                        onClick={() => onBuyDrone('star')}
                        className="w-full py-2.5 px-3 rounded-md text-xs font-semibold bg-purple-600 hover:bg-purple-500 text-white cursor-pointer transition-colors disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed"
                      >
                        {isFull ? 'Limite de 8 Drones atingido' : `Comprar · ${starCost.toLocaleString()} Stars`}
                      </button>
                      <button
                        type="button"
                        disabled={starOwned <= 0}
                        onClick={() => {
                          if (!confirmSellStar) {
                            setConfirmSellStar(true);
                            setTimeout(() => setConfirmSellStar(false), 4000);
                            return;
                          }
                          setConfirmSellStar(false);
                          onSellDrone('star');
                        }}
                        className={`w-full py-2 px-3 rounded-md text-xs font-semibold border cursor-pointer transition-colors disabled:border-[#2a274a] disabled:text-slate-500 disabled:hover:bg-transparent disabled:cursor-not-allowed ${
                          confirmSellStar && starOwned > 0
                            ? 'bg-rose-600 border-rose-400 text-white'
                            : 'border-rose-500/45 text-rose-200 hover:bg-rose-950/60 hover:border-rose-400'
                        }`}
                      >
                        {starOwned > 0
                          ? confirmSellStar
                            ? 'Confirmar remoção (0 Stars)'
                            : 'Vender 1 Drone Estelar (sem reembolso)'
                          : 'Vender Drone Estelar (nenhum possuído)'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {tab === 'ammo' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300 pb-3 border-b border-[#1b2f4f]">
                <span>Estoque atual:</span>
                <span className="font-mono-num text-sky-300">x1: ∞</span>
                <span className="font-mono-num text-amber-300">x2: {profile.ammo.x2.toLocaleString()}</span>
                <span className="font-mono-num text-rose-300">x3: {profile.ammo.x3.toLocaleString()}</span>
                <span className="font-mono-num text-orange-300">Mísseis: {profile.ammo.missiles.toLocaleString()}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {AMMO_PACKS.map((pack) => {
                  const ok = profile[pack.currency] >= pack.cost;
                  const curLabel = pack.currency === 'coins' ? 'Coins' : 'Stars';
                  return (
                    <div
                      key={pack.id}
                      className="rounded-lg bg-[#0d182b] border border-[#1e3352] p-4 flex flex-col justify-between gap-3"
                    >
                      <div>
                        <h3 className="text-sm font-semibold mb-1" style={{ color: pack.accent }}>
                          {pack.name}
                        </h3>
                        <p className="text-xs text-slate-400 leading-relaxed">{pack.desc}</p>
                      </div>
                      <button
                        type="button"
                        disabled={!ok}
                        onClick={() => onBuyAmmo(pack.id)}
                        className={`w-full py-2 px-3 rounded-md text-xs font-semibold cursor-pointer transition-colors disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed ${
                          pack.currency === 'stars'
                            ? 'bg-purple-600 hover:bg-purple-500 text-white'
                            : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        }`}
                      >
                        Comprar · {pack.cost.toLocaleString()} {curLabel}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'ships' && (
            <div className="space-y-5">
              {/* Ships */}
              <div className="grid grid-cols-1 gap-3">
                {(Object.keys(SHIP_DEFS) as ShipId[]).map((sid) => {
                  const s = SHIP_DEFS[sid];
                  const owned = profile.ownedShips.includes(sid);
                  const equipped = profile.shipId === sid;
                  const ok = owned || profile[s.currency] >= s.cost;
                  const curLabel = s.currency === 'coins' ? 'Coins' : 'Stars';

                  return (
                    <div
                      key={sid}
                      className={`rounded-lg bg-[#0d182b] border p-4 flex flex-col sm:flex-row sm:items-center gap-4 ${
                        equipped ? 'border-sky-400' : 'border-[#1e3352]'
                      }`}
                    >
                      <div className="flex items-center gap-3 flex-1 min-w-0">
                        <div className="rounded-lg bg-[#070f1d] border border-[#1a2c48] p-2 flex items-center justify-center">
                          <ShipSvgPreview
                            shipId={sid}
                            paintId={s.defaultPaint}
                            spriteVersion={spriteVersion}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <h3 className="font-display font-bold text-lg text-slate-100">{s.name}</h3>
                            {equipped && <span className="text-[11px] text-sky-300">Em uso</span>}
                          </div>
                          <p className="text-xs text-slate-400 mb-1.5">{s.tagline}</p>
                          <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-slate-300">
                            <span>HP {s.baseHp.toLocaleString()}</span>
                            <span>Escudo {s.baseShield.toLocaleString()}</span>
                            <span>Dano {s.baseDamage}</span>
                            <span>Vel. {s.baseSpeed}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={equipped || !ok}
                        onClick={() => onSelectShip(sid)}
                        className={`px-5 py-2.5 rounded-md text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors disabled:bg-slate-800 disabled:text-slate-500 disabled:cursor-not-allowed ${
                          equipped
                            ? 'bg-slate-800 text-sky-300'
                            : owned
                              ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              : s.currency === 'coins'
                                ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                                : 'bg-purple-600 hover:bg-purple-500 text-white'
                        }`}
                      >
                        {equipped
                          ? 'Equipada'
                          : owned
                            ? 'Equipar'
                            : s.cost === 0
                              ? 'Grátis'
                              : `Comprar · ${s.cost.toLocaleString()} ${curLabel}`}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Custom PNG Sprites Uploader (Admin saves permanently for everyone) */}
              {profile.role === 'admin' && (
              <div className="pt-3 border-t border-[#1b2f4f]">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div>
                    <h3 className="text-xs font-semibold text-amber-300 uppercase tracking-wider">
                      PNGs do Servidor (Admin · Salvo Permanente)
                    </h3>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      Envie uma única vez — as imagens são otimizadas, ficam salvas no servidor e aparecem automaticamente para todos os jogadores.
                    </p>
                  </div>
                  <div className="flex items-center gap-1 text-[11px]">
                    <span className="text-slate-400 mr-1">Rotação:</span>
                    {[0, 90, -90, 180].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => handleAngleChange(deg)}
                        className={`px-2 py-1 rounded border font-mono-num cursor-pointer ${
                          angleOffset === deg
                            ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                            : 'bg-[#0d182b] border-[#1e3352] text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>

                {spriteStatus && (
                  <div
                    className={`mb-2.5 rounded-md border px-3 py-1.5 text-xs ${
                      spriteStatus.ok
                        ? 'bg-emerald-950/60 border-emerald-500/50 text-emerald-200'
                        : 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                    }`}
                  >
                    {spriteStatus.message}
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
                  {CUSTOMIZABLE_SPRITES.map((sp) => {
                    const url = spriteManager.getCustomDataUrl(sp.key);
                    const rot = spriteManager.getAngleOffsetDeg(sp.key);
                    return (
                      <div
                        key={`${sp.key}-${spriteVersion}`}
                        className="rounded-lg bg-[#0d182b] border border-[#1e3352] p-2.5 flex flex-col items-center gap-2"
                      >
                        <div className="relative w-full h-14 rounded bg-[#070f1d] flex items-center justify-center overflow-hidden">
                          {url ? (
                            <img
                              src={url}
                              alt={sp.label}
                              className="max-w-full max-h-full object-contain transition-transform"
                              style={{ transform: `rotate(${rot}deg)` }}
                            />
                          ) : (
                            <span className="text-[10px] text-slate-500">Padrão</span>
                          )}
                          {url && (
                            <span className="absolute right-1 top-1/2 -translate-y-1/2 text-[9px] text-sky-400/80 font-mono-num" title="Frente">
                              →
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] font-semibold text-slate-200">{sp.label}</span>
                        <input
                          ref={(el) => { fileInputs.current[sp.key] = el; }}
                          type="file"
                          accept="image/png,image/webp,image/jpeg"
                          className="hidden"
                          onChange={(e) => handleUploadSprite(sp.key, e.target.files?.[0])}
                        />
                        <div className="flex items-center gap-1 w-full">
                          <button
                            type="button"
                            onClick={() => fileInputs.current[sp.key]?.click()}
                            className="flex-1 flex items-center justify-center gap-1 py-1 rounded bg-sky-600/85 hover:bg-sky-500 text-white text-[10px] font-semibold cursor-pointer"
                          >
                            <Upload className="w-3 h-3" />
                            <span>PNG</span>
                          </button>
                          {url && (
                            <>
                              <button
                                type="button"
                                title={`Girar ${sp.label} (${rot}°)`}
                                onClick={() => {
                                  spriteManager.rotateSprite90(sp.key);
                                  setSpriteVersion((v) => v + 1);
                                }}
                                className="px-1.5 py-1 rounded bg-slate-800 hover:bg-sky-700 text-sky-300 text-[10px] font-mono-num cursor-pointer"
                              >
                                ↻
                              </button>
                              <button
                                type="button"
                                aria-label={`Remover sprite ${sp.label}`}
                                onClick={() => handleClearSprite(sp.key)}
                                className="p-1 rounded bg-slate-800 hover:bg-rose-700 text-slate-300 hover:text-white cursor-pointer"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

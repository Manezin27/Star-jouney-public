import { useState, useRef, useEffect } from 'react';
import {
  Crosshair,
  Wrench,
  Rocket,
  Bot,
  ShoppingBag,
  GitBranch,
  Target,
  Volume2,
  VolumeX,
  MessageSquare,
  Send,
  Users,
  AlertTriangle,
  ShieldCheck,
  Orbit,
  LogOut,
  Shield,
  PlusCircle,
  Heart,
  Skull,
  Gift,
  Package,
} from 'lucide-react';
import {
  BONUS_BOX_TABLE,
  MISSION_DEFS,
  SECTOR_DEFS,
  SHIP_DEFS,
  xpForLevel,
  AmmoMode,
  getDailyMissionsForTier,
  getMissionTierForLevel,
  getWeeklyMissionsForTier,
} from '../shared/gameData.ts';
import type { HudSnapshot } from '../game/controller.ts';

interface HudOverlayProps {
  hud: HudSnapshot;
  activePanel: 'none' | 'hangar' | 'skills' | 'missions' | 'promos';
  onOpenPanel: (panel: 'hangar' | 'skills' | 'missions' | 'promos') => void;
  onToggleMute: () => void;
  onToggleAttack: () => void;
  onToggleRepair: () => void;
  onToggleMissile: () => void;
  onToggleAutoHunt: () => void;
  onSetAmmoMode: (mode: AmmoMode) => void;
  onJumpPortal: () => void;
  onRespawn: () => void;
  onSendChat: (text: string) => void;
  onLogout: () => void;
  onAdminAction: (action: 'refill' | 'heal' | 'jumpSector' | 'spawnBoss') => void;
}

export function HudOverlay({
  hud,
  activePanel,
  onOpenPanel,
  onToggleMute,
  onToggleAttack,
  onToggleRepair,
  onToggleMissile,
  onToggleAutoHunt,
  onSetAmmoMode,
  onJumpPortal,
  onRespawn,
  onSendChat,
  onLogout,
  onAdminAction,
}: HudOverlayProps) {
  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const [boxesOpen, setBoxesOpen] = useState(false);
  const [adminOpen, setAdminOpen] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (chatOpen) {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [hud.chat, chatOpen]);

  const { self, profile, sector, onlineTotal } = hud;
  const shipName = profile ? SHIP_DEFS[profile.shipId]?.name || 'Dart' : 'Dart';
  const hpPct = self && self.maxHp > 0 ? Math.max(0, Math.min(100, (self.hp / self.maxHp) * 100)) : 100;
  const shPct = self && self.maxShield > 0 ? Math.max(0, Math.min(100, (self.shield / self.maxShield) * 100)) : 100;
  const xpNeed = profile ? xpForLevel(profile.level) : 200;
  const xpPct = profile ? Math.min(100, (profile.xp / xpNeed) * 100) : 0;

  const claimableMissions = profile
    ? MISSION_DEFS.filter(
        (m) =>
          profile.level >= m.requiredLevel &&
          !profile.claimedMissions.includes(m.id) &&
          (profile.missionStats[m.metric] || 0) >= m.goal
      ).length +
      getDailyMissionsForTier(profile.dailyTier ?? getMissionTierForLevel(profile.level)).filter(
        (m) =>
          !(profile.claimedDaily || []).includes(m.id) &&
          ((profile.dailyStats || {})[m.metric] || 0) >= m.goal
      ).length +
      getWeeklyMissionsForTier(profile.weeklyTier ?? getMissionTierForLevel(profile.level)).filter(
        (m) =>
          !(profile.claimedWeekly || []).includes(m.id) &&
          ((profile.weeklyStats || {})[m.metric] || 0) >= m.goal
      ).length
    : 0;

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    onSendChat(trimmed);
    setChatInput('');
  };

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-3">
        {/* Top-Left: Pilot Status Cluster */}
        {profile && self && (
          <div className="pointer-events-auto w-64 sm:w-72 rounded-lg bg-[#081020]/90 border border-[#1d3354] p-3">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div className="min-w-0">
                <div className="font-display font-bold text-base tracking-wide text-slate-100 leading-none truncate flex items-center gap-1.5">
                  <span className="truncate">{profile.name}</span>
                  {profile.role === 'admin' && (
                    <span className="px-1.5 py-0.5 rounded bg-amber-500/20 border border-amber-400/60 text-amber-300 text-[9px] font-sans font-bold tracking-wider uppercase shrink-0">
                      ADM
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                  <span>{shipName}</span>
                  <span>·</span>
                  <span className="font-mono-num text-sky-300">Nv {profile.level}</span>
                  <span>·</span>
                  <span>{SECTOR_DEFS[sector].name}</span>
                </div>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-slate-300 shrink-0 font-mono-num" title="Pilotos online">
                <Users className="w-3.5 h-3.5 text-emerald-400" />
                <span>{onlineTotal}</span>
              </div>
            </div>

            {/* HP Bar */}
            <div className="mb-1.5">
              <div className="flex justify-between text-[10px] mb-0.5 text-slate-300">
                <span>Casco (HP)</span>
                <span className="font-mono-num">{self.hp.toLocaleString()} / {self.maxHp.toLocaleString()}</span>
              </div>
              <div className="h-2 rounded-sm bg-slate-900 overflow-hidden">
                <div
                  className={`h-full transition-[width] duration-150 ${hpPct > 35 ? 'bg-emerald-500' : 'bg-rose-500'}`}
                  style={{ width: `${hpPct}%` }}
                />
              </div>
            </div>

            {/* Shield Bar */}
            <div className="mb-1.5">
              <div className="flex justify-between text-[10px] mb-0.5 text-slate-300">
                <span>Escudo</span>
                <span className="font-mono-num">{self.shield.toLocaleString()} / {self.maxShield.toLocaleString()}</span>
              </div>
              <div className="h-2 rounded-sm bg-slate-900 overflow-hidden">
                <div
                  className="h-full bg-sky-400 transition-[width] duration-150"
                  style={{ width: `${shPct}%` }}
                />
              </div>
            </div>

            {/* XP Bar */}
            <div className="flex items-center gap-2 pt-0.5">
              <span className="text-[10px] text-slate-400">XP</span>
              <div className="flex-1 h-1.5 rounded-sm bg-slate-900 overflow-hidden">
                <div className="h-full bg-amber-400 transition-[width] duration-200" style={{ width: `${xpPct}%` }} />
              </div>
              <span className="text-[10px] font-mono-num text-slate-400">{Math.floor(xpPct)}%</span>
            </div>
          </div>
        )}

        {/* Top-Center: Contextual Zone Banner */}
        <div className="flex flex-col items-center gap-2 pt-1 max-w-[44vw]">
          {self && !self.isDead && self.radPct > 0 && (
            <div className="rad-warning-pulse flex items-center gap-2 px-4 py-1.5 rounded-md bg-rose-950/95 border border-rose-500 text-rose-100 text-xs font-semibold tracking-wide">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
              <span className="font-mono-num">ZONA DE RADIAÇÃO (-{self.radPct}% HP/s)</span>
            </div>
          )}

          {self && !self.isDead && self.isInSafeZone && self.radPct === 0 && (
            <div className="flex items-center gap-2 px-3.5 py-1.5 rounded-md bg-[#07182b]/92 border border-sky-500/60 text-sky-200 text-xs font-medium">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Zona Segura · Regenerando na Base</span>
            </div>
          )}

          {self && !self.isDead && self.isNearPortal && (
            <button
              type="button"
              onClick={onJumpPortal}
              className="pointer-events-auto flex items-center gap-2 px-4 py-2 rounded-md bg-[#16102d]/95 hover:bg-[#221747] border border-purple-400/80 text-purple-100 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Orbit className="w-4 h-4 text-purple-300" />
              <span>
                Saltar para {SECTOR_DEFS[sector].targetSector === '1-2' ? 'Setor 1-2 (Difícil)' : 'Setor 1-1 (Base)'} (E)
              </span>
            </button>
          )}
        </div>

        {/* Top-Right: Currencies & Panel Buttons */}
        {profile && (
          <div className="pointer-events-auto flex flex-col items-end gap-2">
            {/* Coins & Stars strip */}
            <div className="flex items-center gap-3 px-3 py-1.5 rounded-lg bg-[#081020]/90 border border-[#1d3354] text-xs">
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-400 inline-block" />
                <span className="text-slate-400">Coins</span>
                <span className="font-mono-num font-bold text-amber-300">{profile.coins.toLocaleString()}</span>
              </div>
              <span className="text-slate-600">|</span>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rotate-45 bg-purple-400 inline-block" />
                <span className="text-slate-400">Stars</span>
                <span className="font-mono-num font-bold text-purple-300">{profile.stars.toLocaleString()}</span>
              </div>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={hud.muted ? 'Ativar áudio' : 'Silenciar áudio'}
                className="ml-1 p-1 rounded hover:bg-slate-800 text-slate-300 cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-slate-500" /> : <Volume2 className="w-4 h-4 text-sky-400" />}
              </button>
              <button
                type="button"
                onClick={onLogout}
                title="Sair da conta"
                aria-label="Sair da conta"
                className="p-1 rounded hover:bg-rose-950/70 text-slate-400 hover:text-rose-300 cursor-pointer transition-colors"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>

            {/* Panel action buttons */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onOpenPanel('hangar')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  activePanel === 'hangar'
                    ? 'bg-sky-500/25 border-sky-400 text-sky-200'
                    : 'bg-[#081020]/90 border-[#1d3354] text-slate-200 hover:border-sky-400/70'
                }`}
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Hangar</span>
              </button>

              <button
                type="button"
                onClick={() => onOpenPanel('skills')}
                className={`relative flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  activePanel === 'skills'
                    ? 'bg-purple-500/25 border-purple-400 text-purple-200'
                    : 'bg-[#081020]/90 border-[#1d3354] text-slate-200 hover:border-purple-400/70'
                }`}
              >
                <GitBranch className="w-3.5 h-3.5" />
                <span>Habilidades</span>
                {profile.skillPoints > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded bg-purple-500 text-white text-[10px] font-mono-num font-bold">
                    {profile.skillPoints}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenPanel('missions')}
                className={`relative flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  activePanel === 'missions'
                    ? 'bg-emerald-500/25 border-emerald-400 text-emerald-200'
                    : 'bg-[#081020]/90 border-[#1d3354] text-slate-200 hover:border-emerald-400/70'
                }`}
              >
                <Target className="w-3.5 h-3.5" />
                <span>Missões</span>
                {claimableMissions > 0 && (
                  <span className="ml-0.5 px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 text-[10px] font-mono-num font-bold">
                    {claimableMissions}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => onOpenPanel('promos')}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                  activePanel === 'promos'
                    ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                    : 'bg-[#081020]/90 border-[#1d3354] text-slate-200 hover:border-amber-400/70'
                }`}
              >
                <Gift className="w-3.5 h-3.5 text-amber-300" />
                <span>Códigos</span>
              </button>

              {profile.role === 'admin' && (
                <button
                  type="button"
                  onClick={() => setAdminOpen((prev) => !prev)}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors whitespace-nowrap ${
                    adminOpen
                      ? 'bg-amber-500/25 border-amber-400 text-amber-200'
                      : 'bg-[#1a1408]/90 border-amber-500/60 text-amber-300 hover:border-amber-400'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Admin</span>
                </button>
              )}
            </div>

            {profile.role === 'admin' && adminOpen && (
              <div className="w-60 rounded-lg bg-[#0d111d]/95 border border-amber-500/60 p-2.5 space-y-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.5)]">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-amber-300 px-1 pb-1 border-b border-amber-500/25">
                  Ferramentas de Teste
                </div>
                <button
                  type="button"
                  onClick={() => onAdminAction('refill')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded bg-amber-500/15 hover:bg-amber-500/25 text-amber-100 text-xs cursor-pointer transition-colors text-left"
                >
                  <PlusCircle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>+100M Coins / +100K Stars</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdminAction('heal')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-100 text-xs cursor-pointer transition-colors text-left"
                >
                  <Heart className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>Curar 100% HP & Escudo</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdminAction('jumpSector')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded bg-purple-500/15 hover:bg-purple-500/25 text-purple-100 text-xs cursor-pointer transition-colors text-left"
                >
                  <Orbit className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                  <span>Ir para {sector === '1-1' ? 'Setor 1-2' : 'Setor 1-1'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onAdminAction('spawnBoss')}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-100 text-xs cursor-pointer transition-colors text-left"
                >
                  <Skull className="w-3.5 h-3.5 text-rose-400 shrink-0" />
                  <span>Invocar Boss perto</span>
                </button>
              </div>
            )}

            {!hud.connected && (
              <div className="text-[11px] text-amber-300 bg-[#081020]/95 border border-amber-500/60 px-2.5 py-1 rounded">
                Reconectando ao setor...
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM ROW */}
      <div className="flex items-end justify-between gap-3">
        {/* Bottom-Left: Collapsible real WebSocket Sector Chat + Bonus Box Odds */}
        <div className="pointer-events-auto flex flex-col items-start gap-2">
          {boxesOpen && (
            <div className="w-64 sm:w-72 rounded-lg bg-[#081020]/94 border border-amber-500/50 p-2.5 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
              <div className="flex items-center justify-between pb-1.5 mb-2 border-b border-amber-500/25">
                <span className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  Caixas Bônus · {SECTOR_DEFS[sector].name}
                </span>
                <button
                  type="button"
                  onClick={() => setBoxesOpen(false)}
                  className="text-[10px] text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  Fechar
                </button>
              </div>
              <div className="space-y-1.5 text-[11px]">
                {BONUS_BOX_TABLE.map((entry) => {
                  const [min, max] = sector === '1-2' ? entry.range12 : entry.range11;
                  return (
                    <div key={entry.kind} className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-2 h-2 rounded-full shrink-0"
                          style={{ backgroundColor: entry.color }}
                        />
                        <span className="text-slate-200 truncate">
                          {entry.label}
                          {entry.isRare && (
                            <span className="ml-1 text-[9px] font-bold uppercase text-purple-300">Raro</span>
                          )}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 font-mono-num">
                        <span className="text-slate-400">{min}–{max}</span>
                        <span className="font-bold w-8 text-right" style={{ color: entry.color }}>
                          {entry.chancePct}%
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {chatOpen ? (
            <div className="w-64 sm:w-72 rounded-lg bg-[#081020]/92 border border-[#1d3354] flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-2.5 py-1.5 border-b border-[#1d3354]">
                <span className="text-[11px] font-semibold text-slate-300">Chat · {SECTOR_DEFS[sector].name}</span>
                <button
                  type="button"
                  onClick={() => setChatOpen(false)}
                  className="text-[11px] text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  Minimizar
                </button>
              </div>
              <div className="h-32 overflow-y-auto star-scroll p-2 space-y-1 text-[11px]">
                {hud.chat.length === 0 && (
                  <div className="text-slate-500">Nenhuma mensagem neste setor ainda.</div>
                )}
                {hud.chat.map((m) => (
                  <div key={m.id} className={m.isSystem ? 'text-sky-300/80 italic' : 'text-slate-200'}>
                    {!m.isSystem && <span className="font-semibold text-amber-300">{m.sender}: </span>}
                    <span>{m.text}</span>
                  </div>
                ))}
                <div ref={chatEndRef} />
              </div>
              <form onSubmit={handleChatSubmit} className="flex border-t border-[#1d3354]">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  maxLength={140}
                  placeholder="Enviar mensagem..."
                  className="flex-1 px-2.5 py-1.5 text-xs bg-transparent text-slate-100 placeholder-slate-500 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Enviar mensagem"
                  className="px-2.5 py-1.5 text-sky-400 hover:bg-slate-800 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setChatOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#081020]/90 border border-[#1d3354] hover:border-sky-400/70 text-xs text-slate-200 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5 text-sky-400" />
                <span>Chat</span>
              </button>
              <button
                type="button"
                onClick={() => setBoxesOpen((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs cursor-pointer transition-colors ${
                  boxesOpen
                    ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                    : 'bg-[#081020]/90 border-[#1d3354] hover:border-amber-400/70 text-slate-200'
                }`}
              >
                <Package className="w-3.5 h-3.5 text-amber-400" />
                <span>Caixas</span>
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Center: Tactical Combat Hotbar + Ammo Selector */}
        {profile && self && (
          <div className="pointer-events-auto flex flex-col items-center gap-1.5">
            {/* Ammo switcher bar */}
            <div className="flex items-center gap-1 p-1 rounded-md bg-[#081020]/92 border border-[#1d3354]">
              {(['x1', 'x2', 'x3'] as AmmoMode[]).map((mode) => {
                const count = mode === 'x1' ? '∞' : profile.ammo[mode].toLocaleString();
                const isSelected = profile.ammoMode === mode;
                const empty = mode !== 'x1' && profile.ammo[mode] <= 0;
                const colorClass =
                  mode === 'x3' ? 'text-rose-400' : mode === 'x2' ? 'text-amber-400' : 'text-sky-300';
                return (
                  <button
                    key={mode}
                    type="button"
                    disabled={empty}
                    onClick={() => onSetAmmoMode(mode)}
                    className={`px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                      isSelected ? 'bg-slate-800 ring-1 ring-sky-400' : 'hover:bg-slate-800/70'
                    }`}
                  >
                    <span className={colorClass}>{mode.toUpperCase()}</span>
                    <span className="font-mono-num text-slate-300">{count}</span>
                  </button>
                );
              })}
            </div>

            {/* Action slots */}
            <div className="flex items-center gap-2 p-2 rounded-lg bg-[#081020]/92 border border-[#1d3354]">
              <button
                type="button"
                onClick={onToggleAttack}
                className={`relative w-16 h-16 rounded-md border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  self.isAttacking
                    ? 'bg-rose-950/80 border-rose-400 text-rose-200'
                    : 'bg-[#0e1a2e] border-[#264169] text-slate-200 hover:border-sky-400'
                }`}
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono-num text-slate-400">1</span>
                <Crosshair className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Laser</span>
                <span className="text-[9px] font-mono-num text-slate-400">Nv {profile.upgrades.laser}</span>
              </button>

              <button
                type="button"
                onClick={onToggleRepair}
                className={`relative w-16 h-16 rounded-md border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  self.isRepairing
                    ? 'bg-emerald-950/80 border-emerald-400 text-emerald-200'
                    : 'bg-[#0e1a2e] border-[#264169] text-slate-200 hover:border-emerald-400'
                }`}
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono-num text-slate-400">2</span>
                <Wrench className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Reparo</span>
                <span className="text-[9px] font-mono-num text-slate-400">
                  {self.repairCdLeftMs > 0 ? `${(self.repairCdLeftMs / 1000).toFixed(1)}s` : `Nv ${profile.upgrades.repair}`}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleMissile}
                className={`relative w-16 h-16 rounded-md border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  self.isMissileActive
                    ? 'bg-amber-950/75 border-amber-400 text-amber-200'
                    : 'bg-[#0e1a2e] border-[#264169] text-slate-200 hover:border-amber-400'
                }`}
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono-num text-slate-400">3</span>
                <Rocket className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Míssil</span>
                <span className="text-[9px] font-mono-num text-amber-300">
                  {profile.ammo.missiles <= 0
                    ? 'SEM'
                    : !self.isMissileActive
                      ? 'OFF'
                      : self.missileCdLeftMs > 0
                        ? `${(self.missileCdLeftMs / 1000).toFixed(1)}s`
                        : `${profile.ammo.missiles}`}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleAutoHunt}
                className={`relative w-16 h-16 rounded-md border flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                  self.isAutoHunt
                    ? 'bg-emerald-950/85 border-emerald-400 text-emerald-200'
                    : 'bg-[#0e1a2e] border-[#264169] text-slate-200 hover:border-emerald-400'
                }`}
              >
                <span className="absolute top-1 left-1.5 text-[9px] font-mono-num text-slate-400">A</span>
                <Bot className="w-5 h-5" />
                <span className="text-[10px] font-semibold">Auto</span>
                <span className="text-[9px] font-mono-num text-slate-300">{self.isAutoHunt ? 'ON' : 'OFF'}</span>
              </button>
            </div>
          </div>
        )}

        {/* Right spacer so center hotbar stays balanced opposite the minimap */}
        <div className="w-[168px] hidden sm:block" />
      </div>

      {/* Death / Respawn Modal */}
      {self && self.isDead && (
        <div className="fixed inset-0 z-40 bg-[#040710]/85 flex items-center justify-center pointer-events-auto">
          <div className="text-center max-w-sm px-8 py-7 rounded-xl bg-[#081020] border border-rose-500/70">
            <h2 className="font-display font-bold text-4xl tracking-wider text-rose-400 mb-2">NAVE DESTRUÍDA</h2>
            <p className="text-sm text-slate-300 mb-5">
              Reconstruindo na base do Setor 1-1 em <span className="font-mono-num text-white font-bold">{self.respawnLeftSec}s</span>...
            </p>
            <button
              type="button"
              onClick={onRespawn}
              className="px-6 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-semibold text-sm cursor-pointer transition-colors"
            >
              Renascer Agora
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

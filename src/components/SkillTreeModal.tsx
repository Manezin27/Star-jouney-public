import { X, RotateCcw, Crosshair, Shield, Gauge, Lock } from 'lucide-react';
import {
  SKILL_DEFS,
  SKILL_RESET_COST_STARS,
  PilotProfile,
  SkillBranch,
} from '../shared/gameData.ts';

interface SkillTreeModalProps {
  profile: PilotProfile;
  onClose: () => void;
  onUnlockSkill: (skillId: string) => void;
  onResetSkills: () => void;
}

const BRANCH_META: Record<SkillBranch, { title: string; subtitle: string; accent: string; border: string; activeBg: string; icon: typeof Crosshair }> = {
  damage: {
    title: 'DANO',
    subtitle: 'Poder ofensivo e perfuração',
    accent: 'text-rose-400',
    border: 'border-rose-500/45',
    activeBg: 'bg-rose-500/15',
    icon: Crosshair,
  },
  shield: {
    title: 'ESCUDO',
    subtitle: 'Sobrevivência e resistência',
    accent: 'text-sky-400',
    border: 'border-sky-500/45',
    activeBg: 'bg-sky-500/15',
    icon: Shield,
  },
  speed: {
    title: 'VELOCIDADE',
    subtitle: 'Mobilidade, cadência e farm',
    accent: 'text-emerald-400',
    border: 'border-emerald-500/45',
    activeBg: 'bg-emerald-500/15',
    icon: Gauge,
  },
};

export function SkillTreeModal({
  profile,
  onClose,
  onUnlockSkill,
  onResetSkills,
}: SkillTreeModalProps) {
  const spentPoints = Object.values(profile.skills).reduce((acc, v) => acc + v, 0);
  const canReset = spentPoints > 0 && profile.stars >= SKILL_RESET_COST_STARS;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040710]/70">
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col rounded-xl bg-[#081020] border border-[#244068] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1b2f4f]">
          <div>
            <h2 className="font-display font-bold text-2xl tracking-wide text-slate-100 leading-none">
              Árvore de Habilidades
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Pontos disponíveis:{' '}
              <strong className="font-mono-num text-purple-300 text-sm">{profile.skillPoints}</strong>
              {' '}· Pontos são ganhos apenas completando Missões.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canReset}
              onClick={onResetSkills}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-[#2a4369] text-xs font-medium text-slate-300 hover:text-white hover:border-purple-400 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Resetar ({SKILL_RESET_COST_STARS} Stars)</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar Habilidades"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 3-Branch Grid */}
        <div className="flex-1 overflow-y-auto star-scroll p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {(['damage', 'shield', 'speed'] as SkillBranch[]).map((branch) => {
              const meta = BRANCH_META[branch];
              const Icon = meta.icon;
              const skills = SKILL_DEFS.filter((s) => s.branch === branch).sort((a, b) => a.tier - b.tier);

              return (
                <div key={branch} className="rounded-lg bg-[#060c18] border border-[#1a2c48] p-4 flex flex-col">
                  <div className="flex items-center gap-2 pb-3 mb-3 border-b border-[#1a2c48]">
                    <Icon className={`w-4.5 h-4.5 ${meta.accent}`} />
                    <div>
                      <h3 className={`font-display font-bold text-lg leading-none tracking-wider ${meta.accent}`}>
                        {meta.title}
                      </h3>
                      <p className="text-[11px] text-slate-400 mt-0.5">{meta.subtitle}</p>
                    </div>
                  </div>

                  <div className="flex flex-col">
                    {skills.map((sk, idx) => {
                      const rank = profile.skills[sk.id] || 0;
                      const isMax = rank >= sk.maxRank;
                      const reqMet = !sk.requires || (profile.skills[sk.requires] || 0) >= 1;
                      const canBuy = !isMax && reqMet && profile.skillPoints > 0;

                      return (
                        <div key={sk.id} className="flex flex-col items-center">
                          {idx > 0 && (
                            <div
                              className={`w-px h-4 ${
                                reqMet ? 'bg-slate-500/80' : 'bg-slate-800'
                              }`}
                            />
                          )}
                          <button
                            type="button"
                            disabled={!canBuy}
                            onClick={() => onUnlockSkill(sk.id)}
                            className={`w-full text-left rounded-lg border p-3 transition-colors ${
                              rank > 0
                                ? `${meta.activeBg} ${meta.border}`
                                : reqMet
                                  ? 'bg-[#0d182b] border-[#22395b] hover:border-slate-400'
                                  : 'bg-[#0a1220]/70 border-[#182740] opacity-65'
                            } ${canBuy ? 'cursor-pointer' : 'cursor-default'}`}
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="text-xs font-semibold text-slate-100 flex items-center gap-1.5">
                                {!reqMet && <Lock className="w-3 h-3 text-slate-500" />}
                                <span>{sk.name}</span>
                              </span>
                              <span className="font-mono-num text-[11px] text-slate-300">
                                {rank}/{sk.maxRank}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-400 leading-snug mb-1.5">{sk.desc}</p>
                            <div className="flex items-center justify-between">
                              <span className={`text-[10px] font-semibold ${meta.accent}`}>{sk.perRankLabel}</span>
                              {/* Rank pips */}
                              <div className="flex gap-1">
                                {Array.from({ length: sk.maxRank }).map((_, pi) => (
                                  <span
                                    key={pi}
                                    className={`w-2 h-1.5 rounded-[1px] ${
                                      pi < rank ? 'bg-current ' + meta.accent : 'bg-slate-800'
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

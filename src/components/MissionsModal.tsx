import { useState } from 'react';
import { X, CheckCircle2, Lock, Clock, CalendarDays, CalendarRange, Layers } from 'lucide-react';
import {
  CAMPAIGN_LEVELS,
  MISSION_DEFS,
  MISSION_TIER_LABELS,
  MissionDef,
  MissionProgress,
  MissionTierIndex,
  PilotProfile,
  createEmptyMissionProgress,
  getDailyMissionsForTier,
  getMissionTierForLevel,
  getNextDailyResetMs,
  getNextWeeklyResetMs,
  getWeeklyMissionsForTier,
} from '../shared/gameData.ts';

interface MissionsModalProps {
  profile: PilotProfile;
  onClose: () => void;
  onClaimMission: (missionId: string) => void;
}

type MissionTab = 'campaign' | 'daily' | 'weekly';

const DIFF_COLOR: Record<string, string> = {
  'Fácil': 'text-emerald-400',
  'Média': 'text-sky-400',
  'Elite': 'text-rose-400',
};

function formatCountdown(ms: number): string {
  const totalMin = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  return `${hours}h ${mins}m`;
}

export function MissionsModal({ profile, onClose, onClaimMission }: MissionsModalProps) {
  const [tab, setTab] = useState<MissionTab>('campaign');

  const dailyTier: MissionTierIndex = profile.dailyTier ?? getMissionTierForLevel(profile.level);
  const weeklyTier: MissionTierIndex = profile.weeklyTier ?? getMissionTierForLevel(profile.level);

  const dailyMissions = getDailyMissionsForTier(dailyTier);
  const weeklyMissions = getWeeklyMissionsForTier(weeklyTier);

  const campaignStats = profile.missionStats || createEmptyMissionProgress();
  const dailyStats = profile.dailyStats || createEmptyMissionProgress();
  const weeklyStats = profile.weeklyStats || createEmptyMissionProgress();

  const claimedCampaign = profile.claimedMissions || [];
  const claimedDaily = profile.claimedDaily || [];
  const claimedWeekly = profile.claimedWeekly || [];

  const countReady = (list: MissionDef[], stats: MissionProgress, claimed: string[], checkLevel: boolean) =>
    list.filter((m) => {
      if (checkLevel && profile.level < m.requiredLevel) return false;
      if (claimed.includes(m.id)) return false;
      return (stats[m.metric] || 0) >= m.goal;
    }).length;

  const readyCampaign = countReady(MISSION_DEFS, campaignStats, claimedCampaign, true);
  const readyDaily = countReady(dailyMissions, dailyStats, claimedDaily, false);
  const readyWeekly = countReady(weeklyMissions, weeklyStats, claimedWeekly, false);

  const totalCampaignClaimed = MISSION_DEFS.filter((m) => claimedCampaign.includes(m.id)).length;

  const renderMissionCard = (
    m: MissionDef,
    stats: MissionProgress,
    claimedList: string[],
    locked: boolean
  ) => {
    const current = Math.min(m.goal, stats[m.metric] || 0);
    const pct = Math.min(100, (current / m.goal) * 100);
    const claimed = claimedList.includes(m.id);
    const ready = !locked && !claimed && current >= m.goal;

    return (
      <div
        key={m.id}
        className={`rounded-lg border p-3.5 flex flex-col sm:flex-row sm:items-center gap-3.5 ${
          locked
            ? 'bg-[#070d18] border-[#16253b] opacity-60'
            : claimed
              ? 'bg-[#070d18] border-[#17263d] opacity-65'
              : ready
                ? 'bg-[#0a1d2a] border-emerald-400/70'
                : 'bg-[#0d182b] border-[#1e3352]'
        }`}
      >
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5 flex-wrap">
            <h3 className="text-sm font-semibold text-slate-100">{m.title}</h3>
            <span className="text-[11px] text-slate-500">·</span>
            <span className={`text-[11px] font-semibold ${DIFF_COLOR[m.difficulty] || 'text-slate-300'}`}>
              {m.difficulty}
            </span>
            {m.rewardSkillPoints > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-[10px] font-semibold">
                +{m.rewardSkillPoints} Hab.
              </span>
            )}
          </div>
          <p className="text-xs text-slate-400 mb-2">{m.desc}</p>

          {/* Progress bar */}
          <div className="flex items-center gap-2 mb-2">
            <div className="flex-1 h-2 rounded-sm bg-slate-900 overflow-hidden">
              <div
                className={`h-full transition-[width] duration-200 ${
                  locked ? 'bg-slate-700' : ready || claimed ? 'bg-emerald-400' : 'bg-sky-500'
                }`}
                style={{ width: `${locked ? 0 : pct}%` }}
              />
            </div>
            <span className="text-[11px] font-mono-num text-slate-300 whitespace-nowrap">
              {locked ? `Nv ${m.requiredLevel}` : `${current.toLocaleString()} / ${m.goal.toLocaleString()}`}
            </span>
          </div>

          {/* Rewards */}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono-num text-slate-300">
            <span className="text-amber-300">+{m.rewardCoins.toLocaleString()} Coins</span>
            <span className="text-purple-300">+{m.rewardStars.toLocaleString()} Stars</span>
            <span className="text-sky-300">+{m.rewardXp.toLocaleString()} XP</span>
            {m.rewardSkillPoints > 0 && (
              <span className="text-emerald-300 font-semibold">+{m.rewardSkillPoints} Hab.</span>
            )}
            {m.rewardX2 && <span className="text-amber-200">+{m.rewardX2.toLocaleString()} x2</span>}
            {m.rewardX3 && <span className="text-rose-300">+{m.rewardX3.toLocaleString()} x3</span>}
            {m.rewardMissiles && <span className="text-orange-300">+{m.rewardMissiles.toLocaleString()} Mísseis</span>}
          </div>
        </div>

        <div className="shrink-0">
          {locked ? (
            <div className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-400">
              <Lock className="w-3.5 h-3.5" />
              <span>Nv {m.requiredLevel}</span>
            </div>
          ) : claimed ? (
            <div className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-400">
              <CheckCircle2 className="w-4 h-4" />
              <span>Resgatada</span>
            </div>
          ) : (
            <button
              type="button"
              disabled={!ready}
              onClick={() => onClaimMission(m.id)}
              className={`px-4 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                ready
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 cursor-pointer'
                  : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              {ready ? 'Resgatar' : 'Em andamento'}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040710]/70">
      <div className="w-full max-w-3xl max-h-[86vh] flex flex-col rounded-xl bg-[#081020] border border-[#244068] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1b2f4f]">
          <div>
            <h2 className="font-display font-bold text-2xl tracking-wide text-slate-100 leading-none">
              Missões & Contratos
            </h2>
            <p className="text-xs text-slate-400 mt-1 font-mono-num">
              Piloto Nv {profile.level} · Campanha: {totalCampaignClaimed}/{MISSION_DEFS.length} · Pontos de Habilidade apenas na Elite de cada nível.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Missões"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Category Tabs */}
        <div className="flex border-b border-[#1b2f4f] bg-[#060c18]">
          {[
            { id: 'campaign' as MissionTab, label: 'Por Nível', icon: Layers, badge: readyCampaign },
            { id: 'daily' as MissionTab, label: 'Diárias', icon: CalendarDays, badge: readyDaily },
            { id: 'weekly' as MissionTab, label: 'Semanais', icon: CalendarRange, badge: readyWeekly },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'text-emerald-300 border-b-2 border-emerald-400 bg-emerald-500/10'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
                {item.badge > 0 && (
                  <span className="px-1.5 py-0.2 rounded bg-emerald-500 text-slate-950 text-[10px] font-mono-num font-bold">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto star-scroll p-5 space-y-5">
          {tab === 'campaign' && (
            <>
              {CAMPAIGN_LEVELS.map((lvl) => {
                const tierMissions = MISSION_DEFS.filter((m) => m.requiredLevel === lvl);
                const locked = profile.level < lvl;
                const doneCount = tierMissions.filter((m) => claimedCampaign.includes(m.id)).length;
                return (
                  <div key={lvl} className="space-y-2.5">
                    <div className="flex items-center justify-between pb-1.5 border-b border-[#1b2f4f]">
                      <div className="flex items-center gap-2">
                        {locked ? (
                          <Lock className="w-3.5 h-3.5 text-slate-500" />
                        ) : (
                          <span className="w-2 h-2 rounded-full bg-emerald-400" />
                        )}
                        <h3
                          className={`text-xs font-bold uppercase tracking-wider ${
                            locked ? 'text-slate-500' : 'text-sky-300'
                          }`}
                        >
                          Nível {lvl} {locked ? `· Bloqueado (Alcance Nv ${lvl})` : '· Liberado'}
                        </h3>
                      </div>
                      <span className="text-[11px] font-mono-num text-slate-400">
                        {doneCount}/{tierMissions.length} concluídas
                      </span>
                    </div>
                    <div className="space-y-2">
                      {tierMissions.map((m) => renderMissionCard(m, campaignStats, claimedCampaign, locked))}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {tab === 'daily' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1b2f4f] text-xs">
                <div className="text-sky-300 font-semibold">
                  Faixa Diária: {MISSION_TIER_LABELS[dailyTier]}
                </div>
                <div className="flex items-center gap-1.5 text-slate-400 font-mono-num">
                  <Clock className="w-3.5 h-3.5 text-amber-400" />
                  <span>Renova em {formatCountdown(getNextDailyResetMs())}</span>
                </div>
              </div>
              <div className="space-y-2.5">
                {dailyMissions.map((m) => renderMissionCard(m, dailyStats, claimedDaily, false))}
              </div>
              <p className="text-[11px] text-slate-500 pt-1">
                As missões diárias são ajustadas automaticamente para a sua faixa de nível no início de cada dia.
              </p>
            </div>
          )}

          {tab === 'weekly' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1b2f4f] text-xs">
                <div className="text-purple-300 font-semibold">
                  Faixa Semanal: {MISSION_TIER_LABELS[weeklyTier]}
                </div>
                <div className="flex items-center gap-1.5 text-slate-400 font-mono-num">
                  <Clock className="w-3.5 h-3.5 text-purple-400" />
                  <span>Renova em {formatCountdown(getNextWeeklyResetMs())}</span>
                </div>
              </div>
              <div className="space-y-2.5">
                {weeklyMissions.map((m) => renderMissionCard(m, weeklyStats, claimedWeekly, false))}
              </div>
              <p className="text-[11px] text-slate-500 pt-1">
                Missões semanais oferecem maiores volumes de Coins, Stars e munições de acordo com sua faixa de nível.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

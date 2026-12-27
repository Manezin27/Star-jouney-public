import { useEffect, useState } from 'react';
import { CheckCircle2, Gift, PauseCircle, PlayCircle, Plus, Trash2, X } from 'lucide-react';
import { PilotProfile, PromoCodeInfo, PromoCreateInput, PromoFeedback } from '../shared/gameData.ts';

interface PromoModalProps {
  profile: PilotProfile;
  feedback: PromoFeedback | null;
  adminPromos: PromoCodeInfo[];
  onClose: () => void;
  onRedeem: (code: string) => void;
  onClearFeedback: () => void;
  onRequestPromoList: () => void;
  onCreatePromo: (payload: PromoCreateInput) => void;
  onTogglePromo: (code: string) => void;
  onDeletePromo: (code: string) => void;
}

export function PromoModal({
  profile,
  feedback,
  adminPromos,
  onClose,
  onRedeem,
  onClearFeedback,
  onRequestPromoList,
  onCreatePromo,
  onTogglePromo,
  onDeletePromo,
}: PromoModalProps) {
  const isAdmin = profile.role === 'admin';
  const [codeInput, setCodeInput] = useState('');

  // Admin creator form
  const [newCode, setNewCode] = useState('');
  const [newLabel, setNewLabel] = useState('');
  const [rewardCoins, setRewardCoins] = useState('5000');
  const [rewardStars, setRewardStars] = useState('50');
  const [rewardX2, setRewardX2] = useState('100');
  const [rewardX3, setRewardX3] = useState('15');
  const [rewardMissiles, setRewardMissiles] = useState('25');
  const [rewardSkillPoints, setRewardSkillPoints] = useState('0');
  const [maxUses, setMaxUses] = useState('0');
  const [daysValid, setDaysValid] = useState('7');

  const redeemedCodes = profile.redeemedCodes || [];

  useEffect(() => {
    if (isAdmin) {
      onRequestPromoList();
    }
    return () => {
      onClearFeedback();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin]);

  const handleRedeem = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = codeInput.trim().toUpperCase();
    if (!clean) return;
    onRedeem(clean);
    setCodeInput('');
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCode.trim().toUpperCase();
    if (!clean) return;
    onCreatePromo({
      code: clean,
      label: newLabel.trim() || 'Evento Festivo',
      rewardCoins: Math.max(0, Number(rewardCoins) || 0),
      rewardStars: Math.max(0, Number(rewardStars) || 0),
      rewardX2: Math.max(0, Number(rewardX2) || 0),
      rewardX3: Math.max(0, Number(rewardX3) || 0),
      rewardMissiles: Math.max(0, Number(rewardMissiles) || 0),
      rewardSkillPoints: Math.max(0, Number(rewardSkillPoints) || 0),
      maxUses: Math.max(0, Number(maxUses) || 0),
      daysValid: Math.max(0, Number(daysValid) || 0),
    });
    setNewCode('');
    setNewLabel('');
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#040710]/70">
      <div className="w-full max-w-3xl max-h-[85vh] flex flex-col rounded-xl bg-[#081020] border border-[#244068] overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1b2f4f]">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-amber-500/15 border border-amber-400/40 flex items-center justify-center text-amber-300">
              <Gift className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display font-bold text-2xl tracking-wide text-slate-100 leading-none">
                Códigos Promocionais
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Resgate códigos de eventos festivos para ganhar Coins, Stars, munição e pontos de habilidade.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar Códigos Promocionais"
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto star-scroll p-5 space-y-5">
          {/* Player Redeem Card */}
          <div className="rounded-lg bg-[#0d182b] border border-[#213a5e] p-4">
            <form onSubmit={handleRedeem} className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="text"
                value={codeInput}
                onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                maxLength={24}
                placeholder="Digite o código (ex: BEMVINDO)"
                aria-label="Código promocional"
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#071020] border border-[#274670] text-slate-100 placeholder-slate-500 text-sm font-mono-num uppercase tracking-wider focus:outline-none focus:border-amber-400 transition-colors"
              />
              <button
                type="submit"
                disabled={!codeInput.trim()}
                className="px-6 py-2.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold text-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
              >
                Resgatar Código
              </button>
            </form>

            {feedback && (
              <div
                className={`mt-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                  feedback.ok
                    ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-200'
                    : 'bg-rose-950/60 border-rose-500/60 text-rose-200'
                }`}
              >
                {feedback.message}
              </div>
            )}

            {/* Redeemed history */}
            <div className="mt-4 pt-3 border-t border-[#1b2f4f]">
              <div className="text-[11px] font-medium text-slate-400 mb-2">
                Seus códigos resgatados ({redeemedCodes.length})
              </div>
              {redeemedCodes.length === 0 ? (
                <div className="text-xs text-slate-500">
                  Você ainda não resgatou nenhum código. Fique atento aos códigos de eventos festivos!
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {redeemedCodes.map((c) => (
                    <span
                      key={c}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-emerald-500/10 border border-emerald-500/35 text-emerald-200 text-xs font-mono-num"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Admin-only Event Code Manager */}
          {isAdmin && (
            <div className="rounded-lg bg-[#12100a] border border-amber-500/40 p-4 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-amber-300">
                  Gerenciar Códigos de Eventos (Admin)
                </h3>
                <p className="text-[11px] text-amber-100/70 mt-0.5">
                  Crie, pause ou exclua códigos para distribuir em festas e atualizações. Somente você vê esta seção.
                </p>
              </div>

              <form onSubmit={handleCreate} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Código</label>
                    <input
                      type="text"
                      value={newCode}
                      onChange={(e) => setNewCode(e.target.value.toUpperCase())}
                      maxLength={24}
                      required
                      placeholder="Ex: NATAL2026"
                      className="w-full px-3 py-1.5 rounded bg-[#0a0f1c] border border-[#2d3e5a] text-xs font-mono-num text-slate-100 uppercase focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] text-slate-400 mb-1">Descrição do evento</label>
                    <input
                      type="text"
                      value={newLabel}
                      onChange={(e) => setNewLabel(e.target.value)}
                      maxLength={60}
                      placeholder="Ex: Especial de Natal"
                      className="w-full px-3 py-1.5 rounded bg-[#0a0f1c] border border-[#2d3e5a] text-xs text-slate-100 focus:outline-none focus:border-amber-400"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <NumField label="Coins" value={rewardCoins} onChange={setRewardCoins} />
                  <NumField label="Stars" value={rewardStars} onChange={setRewardStars} />
                  <NumField label="Laser x2" value={rewardX2} onChange={setRewardX2} />
                  <NumField label="Laser x3" value={rewardX3} onChange={setRewardX3} />
                  <NumField label="Mísseis" value={rewardMissiles} onChange={setRewardMissiles} />
                  <NumField label="Pontos Hab." value={rewardSkillPoints} onChange={setRewardSkillPoints} />
                  <NumField label="Limite usos (0=∞)" value={maxUses} onChange={setMaxUses} />
                  <NumField label="Validade dias (0=∞)" value={daysValid} onChange={setDaysValid} />
                </div>

                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Criar Código</span>
                </button>
              </form>

              <div className="space-y-2 pt-2 border-t border-amber-500/20">
                {adminPromos.length === 0 ? (
                  <div className="text-xs text-slate-500">Nenhum código cadastrado ainda.</div>
                ) : (
                  adminPromos.map((pr) => {
                    const expired = pr.expiresAt > 0 && Date.now() > pr.expiresAt;
                    const maxed = pr.maxUses > 0 && pr.usedCount >= pr.maxUses;
                    return (
                      <div
                        key={pr.code}
                        className="rounded-md bg-[#0a0f1c] border border-[#22324c] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono-num text-sm font-bold text-amber-300">{pr.code}</span>
                            <span className="text-xs text-slate-300">{pr.label}</span>
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                !pr.active || expired || maxed
                                  ? 'bg-slate-800 text-slate-400'
                                  : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {expired ? 'Expirado' : maxed ? 'Esgotado' : pr.active ? 'Ativo' : 'Pausado'}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono-num text-slate-400 mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5">
                            {pr.rewardCoins > 0 && <span className="text-amber-300">+{pr.rewardCoins.toLocaleString()} Coins</span>}
                            {pr.rewardStars > 0 && <span className="text-purple-300">+{pr.rewardStars.toLocaleString()} Stars</span>}
                            {pr.rewardX2 > 0 && <span>+{pr.rewardX2} x2</span>}
                            {pr.rewardX3 > 0 && <span className="text-rose-300">+{pr.rewardX3} x3</span>}
                            {pr.rewardMissiles > 0 && <span className="text-orange-300">+{pr.rewardMissiles} Mísseis</span>}
                            {pr.rewardSkillPoints > 0 && <span className="text-emerald-300">+{pr.rewardSkillPoints} Hab.</span>}
                            <span className="text-slate-500">
                              · Usos: {pr.usedCount}/{pr.maxUses === 0 ? '∞' : pr.maxUses}
                            </span>
                            {pr.expiresAt > 0 && (
                              <span className="text-slate-500">
                                · Até {new Date(pr.expiresAt).toLocaleDateString('pt-BR')}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => onTogglePromo(pr.code)}
                            title={pr.active ? 'Pausar código' : 'Ativar código'}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
                          >
                            {pr.active ? (
                              <>
                                <PauseCircle className="w-3.5 h-3.5 text-amber-300" />
                                <span>Pausar</span>
                              </>
                            ) : (
                              <>
                                <PlayCircle className="w-3.5 h-3.5 text-emerald-400" />
                                <span>Ativar</span>
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePromo(pr.code)}
                            title="Excluir código"
                            aria-label={`Excluir código ${pr.code}`}
                            className="p-1.5 rounded bg-rose-950/60 hover:bg-rose-900/70 text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function NumField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (val: string) => void;
}) {
  return (
    <div>
      <label className="block text-[10px] text-slate-400 mb-1">{label}</label>
      <input
        type="number"
        min={0}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-2.5 py-1.5 rounded bg-[#0a0f1c] border border-[#2d3e5a] text-xs font-mono-num text-slate-100 focus:outline-none focus:border-amber-400"
      />
    </div>
  );
}

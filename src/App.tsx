import { useEffect, useRef, useState } from 'react';
import { GameController, HudSnapshot } from './game/controller.ts';
import { TitleScreen } from './components/TitleScreen.tsx';
import { HudOverlay } from './components/HudOverlay.tsx';
import { HangarModal } from './components/HangarModal.tsx';
import { SkillTreeModal } from './components/SkillTreeModal.tsx';
import { MissionsModal } from './components/MissionsModal.tsx';
import { PromoModal } from './components/PromoModal.tsx';

type ActivePanel = 'none' | 'hangar' | 'skills' | 'missions' | 'promos';

const INITIAL_HUD: HudSnapshot = {
  connected: false,
  sector: '1-1',
  onlineTotal: 1,
  self: null,
  profile: null,
  stats: null,
  lockedEnemy: null,
  chat: [],
  muted: false,
  promoFeedback: null,
  adminPromos: [],
};

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const controllerRef = useRef<GameController | null>(null);

  const [started, setStarted] = useState(false);
  const [checkingSession, setCheckingSession] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [panel, setPanel] = useState<ActivePanel>('none');

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const controller = new GameController(
      canvas,
      (snap) => setHud(snap),
      (action) => {
        if (action === 'escape') {
          setPanel('none');
        } else {
          setPanel((prev) => (prev === action ? 'none' : action));
        }
      },
      (errMessage) => {
        setStarted(false);
        setPanel('none');
        setAuthError(errMessage);
      }
    );
    controllerRef.current = controller;

    let cancelled = false;
    fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      headers: { 'X-Requested-With': 'StarProjeto' },
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        return typeof data?.token === 'string' && data.token.length >= 16 ? data.token : null;
      })
      .catch(() => null)
      .then((token) => {
        if (cancelled) return;
        if (token) {
          setAuthError(null);
          setStarted(true);
          controller.startSession(token);
        }
        setCheckingSession(false);
      });

    return () => {
      cancelled = true;
      controller.destroy();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setModalOpen(panel !== 'none');
  }, [panel]);

  const handleAuthenticated = (token: string) => {
    setAuthError(null);
    setStarted(true);
    controllerRef.current?.startSession(token);
  };

  const handleLogout = () => {
    setPanel('none');
    setStarted(false);
    setAuthError(null);
    void controllerRef.current?.logout();
  };

  const togglePanel = (target: Exclude<ActivePanel, 'none'>) => {
    setPanel((prev) => (prev === target ? 'none' : target));
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#040710]">
      {/* Isolated full-viewport game canvas */}
      <canvas ref={canvasRef} className="block w-full h-full cursor-crosshair" />

      {!started && !checkingSession && (
        <TitleScreen externalError={authError} onAuthenticated={handleAuthenticated} />
      )}

      {started && (
        <HudOverlay
          hud={hud}
          activePanel={panel}
          onOpenPanel={togglePanel}
          onToggleMute={() => controllerRef.current?.toggleMute()}
          onToggleAttack={() => controllerRef.current?.toggleAttack()}
          onToggleRepair={() => controllerRef.current?.toggleRepair()}
          onToggleMissile={() => controllerRef.current?.toggleMissile()}
          onToggleAutoHunt={() => controllerRef.current?.toggleAutoHunt()}
          onSetAmmoMode={(mode) => controllerRef.current?.setAmmoMode(mode)}
          onJumpPortal={() => controllerRef.current?.jumpPortal()}
          onRespawn={() => controllerRef.current?.respawn()}
          onSendChat={(text) => controllerRef.current?.sendChat(text)}
          onLogout={handleLogout}
          onAdminAction={(action) => controllerRef.current?.adminAction(action)}
        />
      )}

      {started && panel === 'hangar' && hud.profile && hud.stats && (
        <HangarModal
          profile={hud.profile}
          stats={hud.stats}
          onClose={() => setPanel('none')}
          onBuyUpgrade={(key) => controllerRef.current?.buyUpgrade(key)}
          onBuyAmmo={(id) => controllerRef.current?.buyAmmo(id)}
          onBuyDrone={(dt) => controllerRef.current?.buyDrone(dt)}
          onSellDrone={(dt) => controllerRef.current?.sellDrone(dt)}
          onSetDroneFormation={(fid) => controllerRef.current?.setDroneFormation(fid)}
          onSelectShip={(sid) => controllerRef.current?.selectShip(sid)}
          onResetProfile={() => controllerRef.current?.resetProfile()}
        />
      )}

      {started && panel === 'skills' && hud.profile && (
        <SkillTreeModal
          profile={hud.profile}
          onClose={() => setPanel('none')}
          onUnlockSkill={(id) => controllerRef.current?.unlockSkill(id)}
          onResetSkills={() => controllerRef.current?.resetSkills()}
        />
      )}

      {started && panel === 'missions' && hud.profile && (
        <MissionsModal
          profile={hud.profile}
          onClose={() => setPanel('none')}
          onClaimMission={(id) => controllerRef.current?.claimMission(id)}
        />
      )}

      {started && panel === 'promos' && hud.profile && (
        <PromoModal
          profile={hud.profile}
          feedback={hud.promoFeedback}
          adminPromos={hud.adminPromos}
          onClose={() => setPanel('none')}
          onRedeem={(code) => controllerRef.current?.redeemPromo(code)}
          onClearFeedback={() => controllerRef.current?.clearPromoFeedback()}
          onRequestPromoList={() => controllerRef.current?.requestPromoList()}
          onCreatePromo={(payload) => controllerRef.current?.createPromo(payload)}
          onTogglePromo={(code) => controllerRef.current?.togglePromo(code)}
          onDeletePromo={(code) => controllerRef.current?.deletePromo(code)}
        />
      )}
    </div>
  );
}

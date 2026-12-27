import { useEffect, useState } from 'react';
import { Eye, EyeOff, Lock, Mail, User } from 'lucide-react';

type AuthMode = 'login' | 'register';

interface TitleScreenProps {
  externalError?: string | null;
  onAuthenticated: (token: string) => void;
}

const SAVED_EMAIL_KEY = 'sp_saved_email';

export function TitleScreen({ externalError, onAuthenticated }: TitleScreenProps) {
  const [mode, setMode] = useState<AuthMode>('login');

  const [name, setName] = useState('');
  const [email, setEmail] = useState(() => {
    try {
      return localStorage.getItem(SAVED_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(externalError || null);

  useEffect(() => {
    if (externalError) setError(externalError);
  }, [externalError]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError(null);
    setPassword('');
    setConfirmPassword('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = name.trim();

    if (mode === 'register') {
      if (cleanName.length < 2) {
        setError('Informe um nome de piloto com pelo menos 2 caracteres.');
        return;
      }
      if (password.length < 6) {
        setError('A senha precisa ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== confirmPassword) {
        setError('As senhas não coincidem.');
        return;
      }
    }

    const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
    const payload =
      mode === 'login'
        ? { email: cleanEmail, password, remember }
        : { name: cleanName, email: cleanEmail, password };

    setSubmitting(true);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'StarProjeto',
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(typeof data.error === 'string' ? data.error : 'Não foi possível concluir a operação.');
        setSubmitting(false);
        return;
      }
      if (typeof data.token === 'string' && data.token.length >= 16) {
        try {
          if (mode === 'login' && remember) {
            localStorage.setItem(SAVED_EMAIL_KEY, cleanEmail);
          } else if (mode === 'login' && !remember) {
            localStorage.removeItem(SAVED_EMAIL_KEY);
          }
        } catch {
          // ignore storage restrictions
        }
        onAuthenticated(data.token);
      } else {
        setError('Resposta inválida do servidor.');
      }
    } catch {
      setError('Falha ao conectar com o servidor. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col items-center justify-center px-4 py-6 overflow-y-auto pointer-events-none">
      {/* Subtle dark vignette scrim over live canvas */}
      <div className="fixed inset-0 bg-[radial-gradient(circle_at_center,rgba(4,7,16,0.48)_0%,rgba(4,7,16,0.84)_100%)]" />

      <div className="relative z-10 flex flex-col items-center text-center w-full max-w-[420px] pointer-events-auto">
        {/* Bespoke inline SVG title lockup */}
        <svg
          viewBox="0 0 360 96"
          className="w-72 sm:w-[320px] h-auto mb-1 drop-shadow-[0_4px_24px_rgba(56,189,248,0.3)]"
          aria-label="Star Projeto"
        >
          <defs>
            <linearGradient id="spTitleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="50%" stopColor="#7dd3fc" />
              <stop offset="100%" stopColor="#f8fafc" />
            </linearGradient>
          </defs>
          <g transform="translate(180,22)">
            <ellipse
              cx="0"
              cy="0"
              rx="46"
              ry="10"
              fill="none"
              stroke="#38bdf8"
              strokeOpacity="0.65"
              strokeWidth="1.4"
              transform="rotate(-11)"
            />
            <path d="M0 -13 L3.5 -3.5 L14 0 L3.5 3.5 L0 13 L-3.5 3.5 L-14 0 L-3.5 -3.5 Z" fill="#38bdf8" />
            <circle cx="0" cy="0" r="2.6" fill="#f8fafc" />
          </g>
          <text
            x="180"
            y="78"
            textAnchor="middle"
            fill="url(#spTitleGrad)"
            style={{
              fontFamily: '"Barlow Condensed", sans-serif',
              fontSize: '50px',
              fontWeight: 700,
              letterSpacing: '0.14em',
            }}
          >
            STAR PROJETO
          </text>
        </svg>

        <p className="text-xs sm:text-sm text-slate-300/90 max-w-sm mb-4">
          Entre na sua conta ou crie um piloto para salvar naves, upgrades, drones e habilidades.
        </p>

        {/* Auth Card */}
        <div className="w-full rounded-xl bg-[#070f1f]/95 border border-[#1d3354] shadow-[0_18px_50px_rgba(0,0,0,0.55)] overflow-hidden text-left">
          {/* Tabs */}
          <div className="flex border-b border-[#1d3354] bg-[#050b18]/80">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`flex-1 py-2.5 text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'text-sky-300 border-b-2 border-sky-400 bg-sky-500/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`flex-1 py-2.5 text-xs font-semibold tracking-wide transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'text-sky-300 border-b-2 border-sky-400 bg-sky-500/10'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Criar Conta
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
            {mode === 'register' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Nome do Piloto
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={18}
                    required
                    placeholder="Ex: ComandanteNova"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0c172b] border border-[#243d63] text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                E-mail
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                  required
                  placeholder="voce@exemplo.com"
                  className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0c172b] border border-[#243d63] text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Senha
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                  required
                  minLength={6}
                  placeholder="Mínimo 6 caracteres"
                  className="w-full pl-9 pr-10 py-2.5 rounded-lg bg-[#0c172b] border border-[#243d63] text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'register' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-300 mb-1">
                  Confirmar Senha
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    placeholder="Repita a senha"
                    className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0c172b] border border-[#243d63] text-slate-100 placeholder-slate-500 text-sm focus:outline-none focus:border-sky-400 transition-colors"
                  />
                </div>
              </div>
            )}

            {mode === 'login' && (
              <label className="flex items-center gap-2.5 pt-0.5 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={(e) => setRemember(e.target.checked)}
                  className="w-4 h-4 rounded border-[#243d63] bg-[#0c172b] accent-sky-500 cursor-pointer"
                />
                <span>Salvar login neste dispositivo</span>
              </label>
            )}

            {error && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-500/60 px-3 py-2 text-xs text-rose-200">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-display font-bold text-lg tracking-wider uppercase transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {submitting ? 'Conectando...' : mode === 'login' ? 'Entrar no Setor' : 'Cadastrar e Jogar'}
            </button>
          </form>
        </div>

        <div className="mt-4 text-[11px] text-slate-400 tracking-wide">
          Clique Mover · Espaço Laser · 3 Míssil · A Auto-Caça · H Hangar · T Habilidades · M Missões · C Códigos
        </div>
      </div>
    </div>
  );
}

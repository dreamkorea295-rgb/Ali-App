import {useState} from 'react';
import {KeyRound, LogOut, Shield, UserCheck, UserPlus} from 'lucide-react';
import type {BootstrapStatus, Language, UserProfile} from '../types.ts';
import {TRANSLATIONS} from '../i18n/translations.ts';
import {apiRequest} from '../lib/api.ts';

interface AccountPanelProps {
  lang: Language;
  user: UserProfile | null;
  bootstrapStatus: BootstrapStatus;
  onAuthenticated: (token: string, user: UserProfile) => void;
  onSignOut: () => void;
  onRefreshBootstrap: () => Promise<void>;
  onGoHome: () => void;
}

export function AccountPanel({
  lang,
  user,
  bootstrapStatus,
  onAuthenticated,
  onSignOut,
  onRefreshBootstrap,
  onGoHome,
}: AccountPanelProps) {
  const t = TRANSLATIONS[lang];
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [showAdminSetup, setShowAdminSetup] = useState(false);
  const [setupPasscode, setSetupPasscode] = useState('');
  const [seatForms, setSeatForms] = useState<
    Record<string, {username: string; password: string}>
  >({
    seat_1: {username: 'admin1', password: ''},
    seat_2: {username: 'admin2', password: ''},
    seat_3: {username: 'admin3', password: ''},
  });

  const unclaimedSeats = bootstrapStatus.seats.filter((s) => !s.claimed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'register') {
      if (!fullName.trim()) {
        setError(t.nameRequiredError);
        return;
      }
      if (password.length < 8) {
        setError(t.passwordMinLengthError);
        return;
      }
      if (password !== confirmPassword) {
        setError(t.passwordMismatchError);
        return;
      }
    }

    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login'
          ? {username, password}
          : {username, password, fullName: fullName.trim()};
      const res = await apiRequest<{token: string; user: UserProfile}>(endpoint, {
        method: 'POST',
        body,
      });
      setPassword('');
      setConfirmPassword('');
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleActivateSeats = async (seatKeys: string[]) => {
    setError(null);
    setLoading(true);
    try {
      const seats = seatKeys.map((key) => ({
        seatKey: key,
        username: seatForms[key]?.username,
        password: seatForms[key]?.password,
      }));
      const res = await apiRequest<{token: string; user: UserProfile}>(
        '/api/admin/bootstrap-claim',
        {
          method: 'POST',
          body: {setupPasscode, seats},
        },
      );
      await onRefreshBootstrap();
      onAuthenticated(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not activate admin accounts');
    } finally {
      setLoading(false);
    }
  };

  if (user) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-5">
        <div className="space-y-1 border-b border-[#e7eee9] pb-4">
          <p className="text-xs font-semibold text-[#1f5945]">
            {user.role === 'admin' ? t.adminRoleLabel : t.memberRoleLabel}
          </p>
          <h2 className="text-xl font-bold text-[#183329]">
            {t.signedInAs} {user.fullName}
          </h2>
          <p className="text-sm text-[#64756b] font-mono-tabular">@{user.username}</p>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onGoHome}
            className="flex-1 min-h-[48px] rounded-xl bg-[#1f5945] px-5 py-3 text-base font-bold text-white hover:bg-[#153d30] transition-colors"
          >
            {t.backHome}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] rounded-xl bg-[#e7eee9] px-5 py-3 text-base font-bold text-[#153d30] hover:bg-[#dce5de] transition-colors"
          >
            <LogOut className="h-5 w-5" />
            <span>{t.navSignOut}</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-5">
      <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-5">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold text-[#183329]">
            {mode === 'login' ? t.loginHeading : t.registerHeading}
          </h2>
          <p className="text-sm text-[#64756b]">{t.loginSubheading}</p>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#f3f6f3] p-1 border border-[#dce5de]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${
              mode === 'login'
                ? 'bg-[#1f5945] text-white shadow-sm'
                : 'text-[#153d30] hover:bg-[#e7eee9]'
            }`}
          >
            <KeyRound className="h-4 w-4" />
            <span>{t.tabSignIn}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-sm font-bold transition-colors ${
              mode === 'register'
                ? 'bg-[#1f5945] text-white shadow-sm'
                : 'text-[#153d30] hover:bg-[#e7eee9]'
            }`}
          >
            <UserPlus className="h-4 w-4" />
            <span>{t.tabRegister}</span>
          </button>
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === 'register' && (
            <div>
              <label className="block text-sm font-semibold text-[#183329] mb-1.5">
                {t.fullNameLabel}
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t.fullNamePlaceholder}
                className="w-full min-h-[48px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="block text-sm font-semibold text-[#183329] mb-1.5">
              {t.usernameLabel}
            </label>
            <input
              type="text"
              required
              minLength={3}
              maxLength={32}
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={t.usernamePlaceholder}
              className="w-full min-h-[48px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold text-[#183329] mb-1.5">
              {t.passwordLabel}
            </label>
            <input
              type="password"
              required
              minLength={mode === 'register' ? 8 : 6}
              maxLength={128}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'register' ? t.passwordPlaceholder : 'Password'}
              className="w-full min-h-[48px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div>
              <label className="block text-sm font-semibold text-[#183329] mb-1.5">
                {t.confirmPasswordLabel}
              </label>
              <input
                type="password"
                required
                minLength={8}
                maxLength={128}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={t.confirmPasswordPlaceholder}
                className="w-full min-h-[48px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[52px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f5945] px-5 py-3 text-base font-bold text-white hover:bg-[#153d30] disabled:opacity-60 transition-colors"
          >
            <UserCheck className="h-5 w-5" />
            <span>{mode === 'login' ? t.signInBtn : t.registerBtn}</span>
          </button>
        </form>

        {unclaimedSeats.length > 0 && (
          <div className="border-t border-[#e7eee9] pt-4 text-center">
            <button
              type="button"
              onClick={() => setShowAdminSetup((v) => !v)}
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#1f5945] hover:text-[#153d30] underline"
            >
              <Shield className="h-4 w-4" />
              <span>{t.adminSetupLink}</span>
            </button>
          </div>
        )}
      </div>

      {showAdminSetup && unclaimedSeats.length > 0 && (
        <div className="rounded-2xl border border-[#f0d56b] bg-[#fff7d6] p-6 space-y-4">
          <div className="space-y-1">
            <h3 className="text-lg font-bold text-[#183329]">{t.adminSetupHeading}</h3>
            <p className="text-sm text-[#183329]/85">{t.adminSetupSubheading}</p>
          </div>

          {bootstrapStatus.requiresSetupPasscode && (
            <div>
              <label className="block text-sm font-semibold text-[#183329] mb-1">
                {t.setupPasscodeLabel}
              </label>
              <input
                type="password"
                value={setupPasscode}
                onChange={(e) => setSetupPasscode(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-[#cbd5ce] bg-white px-3.5 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
              />
            </div>
          )}

          <div className="space-y-3">
            {bootstrapStatus.seats.map((seat) => (
              <div
                key={seat.seatKey}
                className="rounded-xl border border-[#dce5de] bg-white p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-[#183329]">
                    {lang === 'si' ? seat.titleSi : seat.titleEn}
                  </span>
                  {seat.claimed && (
                    <span className="text-xs font-semibold text-[#1f5945]">
                      @{seat.username}
                    </span>
                  )}
                </div>

                {!seat.claimed && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={seatForms[seat.seatKey]?.username || ''}
                      onChange={(e) =>
                        setSeatForms((prev) => ({
                          ...prev,
                          [seat.seatKey]: {...prev[seat.seatKey], username: e.target.value},
                        }))
                      }
                      placeholder={t.usernameLabel}
                      className="min-h-[44px] rounded-lg border border-[#cbd5ce] px-3 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
                    />
                    <input
                      type="password"
                      value={seatForms[seat.seatKey]?.password || ''}
                      onChange={(e) =>
                        setSeatForms((prev) => ({
                          ...prev,
                          [seat.seatKey]: {...prev[seat.seatKey], password: e.target.value},
                        }))
                      }
                      placeholder={t.passwordPlaceholder}
                      className="min-h-[44px] rounded-lg border border-[#cbd5ce] px-3 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
                    />
                  </div>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={() => handleActivateSeats(unclaimedSeats.map((s) => s.seatKey))}
            className="w-full min-h-[48px] rounded-xl bg-[#1f5945] px-5 py-3 text-base font-bold text-white hover:bg-[#153d30] disabled:opacity-60 transition-colors"
          >
            {unclaimedSeats.length > 1 ? t.activateAllAdminsBtn : t.activateAdminBtn}
          </button>
        </div>
      )}
    </div>
  );
}

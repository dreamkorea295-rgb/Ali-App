import {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  Clock,
  Languages,
  MapPin,
  PhoneCall,
  ShieldCheck,
} from 'lucide-react';
import type {
  BootstrapStatus,
  Language,
  UserProfile,
  VerifiedAlert,
} from './types.ts';
import {TRANSLATIONS} from './i18n/translations.ts';
import {apiRequest} from './lib/api.ts';
import {ReportForm} from './components/ReportForm.tsx';
import {AccountPanel} from './components/AccountPanel.tsx';
import {AdminConsole} from './components/AdminConsole.tsx';

type ActiveView = 'home' | 'report' | 'alerts' | 'contacts' | 'account' | 'admin';

export default function App() {
  const [lang, setLang] = useState<Language>('si');
  const [view, setView] = useState<ActiveView>('home');
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);

  const [alerts, setAlerts] = useState<VerifiedAlert[]>([]);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus>({
    requiresSetupPasscode: false,
    activeAdminCount: 0,
    minimumRequiredAdmins: 3,
    seats: [],
  });
  const [liveToast, setLiveToast] = useState<VerifiedAlert | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const t = TRANSLATIONS[lang];

  const fetchAlerts = useCallback(async () => {
    try {
      const res = await apiRequest<{alerts: VerifiedAlert[]}>('/api/alerts');
      setAlerts(res.alerts);
    } catch {
      // Keep current alerts on transient network error
    }
  }, []);

  const fetchBootstrapStatus = useCallback(async () => {
    try {
      const res = await apiRequest<BootstrapStatus>('/api/admin/bootstrap-status');
      setBootstrapStatus(res);
    } catch {
      // Ignore transient error
    }
  }, []);

  useEffect(() => {
    void fetchAlerts();
    void fetchBootstrapStatus();
  }, [fetchAlerts, fetchBootstrapStatus]);

  useEffect(() => {
    let closed = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (closed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onclose = () => {
        if (!closed) {
          reconnectTimer = setTimeout(connect, 4000);
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            payload?: {alert?: VerifiedAlert};
          };
          if (msg.type === 'alert:verified' && msg.payload?.alert) {
            const incoming = msg.payload.alert;
            setAlerts((prev) =>
              prev.some((a) => a.id === incoming.id) ? prev : [incoming, ...prev],
            );
            setLiveToast(incoming);
          }
        } catch {
          // Ignore malformed message
        }
      };
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, []);

  const handleAuthenticated = (nextToken: string, nextUser: UserProfile) => {
    setToken(nextToken);
    setUser(nextUser);
    setView(nextUser.role === 'admin' ? 'admin' : 'home');
  };

  const handleSignOut = () => {
    setToken(null);
    setUser(null);
    setView('home');
  };

  return (
    <div className="min-h-screen bg-[#f3f6f3] text-[#183329] flex flex-col">
      {/* Verified Emergency Alert Banner */}
      {liveToast && (
        <div className="bg-[#facc15] border-b border-[#eab308] text-[#153d30] px-4 py-3 z-40">
          <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm font-bold">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <span>
                {t.liveAlertBanner}: {liveToast.locationText}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setView('alerts');
                  setLiveToast(null);
                }}
                className="rounded-lg bg-[#153d30] px-3 py-1.5 text-xs font-bold text-white"
              >
                {t.btnViewAlerts}
              </button>
              <button
                type="button"
                onClick={() => setLiveToast(null)}
                className="rounded-lg border border-[#153d30]/40 px-2.5 py-1.5 text-xs font-semibold text-[#153d30]"
              >
                {t.dismissBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-[#153d30] text-white shadow-sm">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setView('home')}
            className="text-base sm:text-lg font-bold text-white hover:text-[#d1fae5] whitespace-nowrap shrink-0 font-display truncate max-w-[200px] sm:max-w-none"
          >
            {t.brandName}
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold">
            <button
              type="button"
              onClick={() => setView('home')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'home'
                  ? 'border-[#facc15] text-white'
                  : 'border-transparent text-[#d1fae5] hover:text-white'
              }`}
            >
              {t.navHome}
            </button>
            <button
              type="button"
              onClick={() => setView('alerts')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'alerts'
                  ? 'border-[#facc15] text-white'
                  : 'border-transparent text-[#d1fae5] hover:text-white'
              }`}
            >
              {t.navAlerts}
            </button>
            <button
              type="button"
              onClick={() => setView('contacts')}
              className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                view === 'contacts'
                  ? 'border-[#facc15] text-white'
                  : 'border-transparent text-[#d1fae5] hover:text-white'
              }`}
            >
              {t.navContacts}
            </button>
            {user?.role === 'admin' && (
              <button
                type="button"
                onClick={() => setView('admin')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                  view === 'admin'
                    ? 'border-[#facc15] text-white'
                    : 'border-transparent text-[#d1fae5] hover:text-white'
                }`}
              >
                {t.navAdmin}
              </button>
            )}
          </nav>

          <button
            type="button"
            onClick={() => setView('account')}
            className="min-h-[40px] rounded-xl bg-[#1f5945] border border-[#2f755d] px-4 py-2 text-xs sm:text-sm font-bold text-white hover:bg-[#246650] transition-colors whitespace-nowrap shrink-0"
          >
            {user ? `@${user.username}` : t.navSignIn}
          </button>
        </div>
      </header>

      {/* Village Tagline / Back Home + Language Switcher */}
      <div className="border-b border-[#dce5de] bg-white">
        <div className="max-w-4xl mx-auto px-4 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0">
            {view !== 'home' ? (
              <button
                type="button"
                onClick={() => setView('home')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#153d30] hover:text-[#1f5945] py-1"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span>{t.backHome}</span>
              </button>
            ) : (
              <p className="text-xs sm:text-sm font-semibold text-[#1f5945] truncate">
                {t.headerSubtitle}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {user?.role === 'admin' && view !== 'admin' && (
              <button
                type="button"
                onClick={() => setView('admin')}
                className="rounded-lg bg-[#facc15] px-3 py-1.5 text-xs font-bold text-[#153d30] hover:bg-[#fde047] transition-colors whitespace-nowrap"
              >
                {t.navAdmin}
              </button>
            )}
            <div className="flex items-center gap-1 rounded-xl bg-[#f3f6f3] p-1 border border-[#dce5de]">
              <Languages className="h-4 w-4 text-[#153d30] ml-1.5 mr-0.5" />
              <button
                type="button"
                onClick={() => setLang('si')}
                className={`min-h-[32px] px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'si'
                    ? 'bg-[#1f5945] text-white'
                    : 'text-[#153d30] hover:bg-[#e7eee9]'
                }`}
              >
                සිංහල
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                className={`min-h-[32px] px-3 py-1 text-xs font-bold rounded-lg transition-colors whitespace-nowrap ${
                  lang === 'en'
                    ? 'bg-[#1f5945] text-white'
                    : 'text-[#153d30] hover:bg-[#e7eee9]'
                }`}
              >
                English
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 py-6 sm:py-8">
        {/* 1. Simple Home Screen — ONLY 3 Main Buttons */}
        {view === 'home' && (
          <div className="max-w-xl mx-auto space-y-5">
            <div className="rounded-2xl border border-[#dce5de] bg-white p-6 space-y-3.5 shadow-sm">
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[#153d30]">
                  {t.homeTitle}
                </h1>
                <p className="text-sm sm:text-base text-[#183329] leading-relaxed">
                  {t.homeSubtitle}
                </p>
              </div>
              <div className="rounded-xl border border-[#f0d56b] bg-[#fff7d6] px-4 py-3 text-sm font-medium text-[#183329] flex items-start gap-2.5 leading-relaxed">
                <AlertTriangle className="h-5 w-5 shrink-0 mt-0.5 text-[#b45309]" />
                <span>{t.homeSafetyNote}</span>
              </div>
              <p className="text-xs font-medium text-[#64756b]">{t.homeVerifiedNote}</p>
            </div>

            <div className="space-y-3.5">
              {/* Button 1: Report Elephant */}
              <button
                type="button"
                onClick={() => setView('report')}
                className="w-full min-h-[84px] rounded-2xl bg-[#1f5945] hover:bg-[#153d30] text-white p-5 flex items-center gap-4 text-left shadow-sm transition-colors"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#facc15] text-[#153d30] shrink-0">
                  <AlertTriangle className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-lg sm:text-xl font-bold">{t.btnReportElephant}</div>
                  <div className="text-sm text-[#d1fae5] mt-0.5">
                    {t.btnReportElephantDesc}
                  </div>
                </div>
              </button>

              {/* Button 2: View Alerts */}
              <button
                type="button"
                onClick={() => setView('alerts')}
                className="w-full min-h-[84px] rounded-2xl border-2 border-[#f0d56b] bg-[#fff7d6] hover:bg-[#fef0b8] text-[#183329] p-5 flex items-center gap-4 text-left shadow-sm transition-colors"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#facc15] text-[#153d30] shrink-0">
                  <Bell className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-lg sm:text-xl font-bold">{t.btnViewAlerts}</span>
                    <span className="text-sm font-bold text-[#153d30] font-mono-tabular">
                      {alerts.length}
                    </span>
                  </div>
                  <div className="text-sm text-[#183329]/80 mt-0.5">
                    {t.btnViewAlertsDesc}
                  </div>
                </div>
              </button>

              {/* Button 3: Emergency Contacts */}
              <button
                type="button"
                onClick={() => setView('contacts')}
                className="w-full min-h-[84px] rounded-2xl border-2 border-[#dce5de] bg-white hover:bg-[#e7eee9]/50 text-[#183329] p-5 flex items-center gap-4 text-left shadow-sm transition-colors"
              >
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#e7eee9] text-[#153d30] shrink-0">
                  <PhoneCall className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-lg sm:text-xl font-bold">
                    {t.btnEmergencyContacts}
                  </div>
                  <div className="text-sm text-[#64756b] mt-0.5">
                    {t.btnEmergencyContactsDesc}
                  </div>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* 2. Report Elephant Form */}
        {view === 'report' && (
          <ReportForm
            lang={lang}
            token={token}
            user={user}
            onGoToSignIn={() => setView('account')}
          />
        )}

        {/* 3. Verified Alerts Screen (ONLY verified alerts, manual location & time) */}
        {view === 'alerts' && (
          <div className="max-w-2xl mx-auto space-y-5">
            <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-1">
              <h2 className="text-2xl font-bold text-[#183329]">{t.alertsHeading}</h2>
              <p className="text-sm text-[#64756b]">{t.alertsSubheading}</p>
            </div>

            {alerts.length === 0 ? (
              <div className="rounded-2xl border border-[#dce5de] bg-white p-8 text-center text-[#64756b]">
                {t.noAlerts}
              </div>
            ) : (
              <div className="space-y-4">
                {alerts.map((alert) => (
                  <article
                    key={alert.id}
                    className="rounded-2xl border-2 border-[#f0d56b] bg-white overflow-hidden shadow-sm"
                  >
                    <div className="bg-[#fff7d6] px-5 py-2.5 border-b border-[#f0d56b] flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-sm font-bold text-[#153d30]">
                        <ShieldCheck className="h-4 w-4 text-[#1f5945] shrink-0" />
                        <span>{t.verifiedBadge}</span>
                        <span aria-hidden="true">·</span>
                        <span>{t.activities[alert.activity]}</span>
                      </div>
                      <span className="text-xs font-medium text-[#183329]">
                        {t.verifiedByLabel}: @{alert.verifiedByUsername}
                      </span>
                    </div>

                    <div className="p-5 space-y-3">
                      <div className="flex items-start gap-2.5">
                        <MapPin className="h-5 w-5 text-[#1f5945] shrink-0 mt-0.5" />
                        <div>
                          <div className="text-xs font-semibold text-[#64756b]">
                            {t.locationLabel}
                          </div>
                          <div className="text-lg font-bold text-[#183329]">
                            {alert.locationText}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 text-sm text-[#153d30] font-mono-tabular">
                        <Clock className="h-4 w-4 text-[#1f5945] shrink-0" />
                        <span>
                          {t.reportTimeLabel}: {new Date(alert.observedAt).toLocaleString()}
                        </span>
                      </div>

                      {alert.reviewNote && (
                        <p className="rounded-xl bg-[#f3f6f3] border border-[#dce5de] px-4 py-2.5 text-sm text-[#183329]">
                          {alert.reviewNote}
                        </p>
                      )}

                      {alert.photoUrl && (
                        <img
                          src={alert.photoUrl}
                          alt="Verified elephant sighting"
                          className="max-h-64 w-full rounded-xl border border-[#dce5de] object-cover"
                        />
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. Emergency Contacts Screen */}
        {view === 'contacts' && (
          <div className="max-w-xl mx-auto space-y-5">
            <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-1">
              <h2 className="text-2xl font-bold text-[#183329]">{t.contactsHeading}</h2>
              <p className="text-sm text-[#64756b]">{t.contactsSubheading}</p>
            </div>

            <div className="space-y-3">
              {t.contactsList.map((contact) => (
                <div
                  key={contact.phone}
                  className="rounded-2xl border border-[#dce5de] bg-white p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <h3 className="text-lg font-bold text-[#183329]">{contact.name}</h3>
                    <p className="text-sm text-[#64756b]">{contact.detail}</p>
                  </div>
                  <a
                    href={`tel:${contact.phone}`}
                    className="min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f5945] px-5 py-3 text-base font-bold text-white hover:bg-[#153d30] transition-colors whitespace-nowrap shrink-0 font-mono-tabular"
                  >
                    <PhoneCall className="h-4 w-4" />
                    <span>
                      {t.callNow} {contact.phone}
                    </span>
                  </a>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 5. Login & Registration */}
        {view === 'account' && (
          <AccountPanel
            lang={lang}
            user={user}
            bootstrapStatus={bootstrapStatus}
            onAuthenticated={handleAuthenticated}
            onSignOut={handleSignOut}
            onRefreshBootstrap={fetchBootstrapStatus}
            onGoHome={() => setView('home')}
          />
        )}

        {/* 6. Admin-Only Report Verification */}
        {view === 'admin' && user?.role === 'admin' && token && (
          <AdminConsole
            lang={lang}
            token={token}
            user={user}
            onRefreshAlerts={fetchAlerts}
            onRefreshBootstrap={fetchBootstrapStatus}
          />
        )}
      </main>

      <footer className="border-t border-[#dce5de] bg-white py-4 px-4 text-center text-xs text-[#64756b]">
        {t.brandName} · {t.headerSubtitle}
      </footer>
    </div>
  );
}

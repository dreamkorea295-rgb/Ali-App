import {useCallback, useEffect, useState} from 'react';
import {Check, ShieldCheck, UserPlus, Users, X} from 'lucide-react';
import type {BootstrapStatus, Language, SightingReport, UserProfile} from '../types.ts';
import {TRANSLATIONS} from '../i18n/translations.ts';
import {apiRequest} from '../lib/api.ts';

interface AdminDashboardData {
  pendingReports: SightingReport[];
  recentReviewed: SightingReport[];
  admins: UserProfile[];
  bootstrapStatus: BootstrapStatus;
}

interface AdminConsoleProps {
  lang: Language;
  token: string;
  user: UserProfile;
  onRefreshAlerts: () => Promise<void>;
  onRefreshBootstrap: () => Promise<void>;
}

export function AdminConsole({
  lang,
  token,
  user,
  onRefreshAlerts,
  onRefreshBootstrap,
}: AdminConsoleProps) {
  const t = TRANSLATIONS[lang];
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [newAdminSeatTitle, setNewAdminSeatTitle] = useState('Village Admin');

  const loadDashboard = useCallback(async () => {
    if (user.role !== 'admin') return;
    setLoading(true);
    try {
      const res = await apiRequest<AdminDashboardData>('/api/admin/dashboard', {token});
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load reports');
    } finally {
      setLoading(false);
    }
  }, [token, user.role]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  if (user.role !== 'admin') {
    return null;
  }

  const handleApprove = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/reports/${id}/approve`, {
        method: 'POST',
        token,
        body: {reviewNote: notes[id] || ''},
      });
      await Promise.all([loadDashboard(), onRefreshAlerts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
    }
  };

  const handleReject = async (id: string) => {
    setError(null);
    try {
      await apiRequest(`/api/admin/reports/${id}/reject`, {
        method: 'POST',
        token,
        body: {reviewNote: notes[id] || ''},
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reject failed');
    }
  };

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/api/admin/admins', {
        method: 'POST',
        token,
        body: {
          username: newAdminUsername,
          password: newAdminPassword,
          adminSeatTitle: newAdminSeatTitle,
        },
      });
      setNewAdminUsername('');
      setNewAdminPassword('');
      await Promise.all([loadDashboard(), onRefreshBootstrap()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add admin');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-5">
      <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e7eee9] pb-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-[#183329]">{t.adminVerifyHeading}</h2>
            <p className="text-sm text-[#64756b]">{t.adminVerifySubheading}</p>
          </div>
          <div className="rounded-lg bg-[#fff7d6] border border-[#f0d56b] px-3 py-1.5 text-sm font-bold text-[#153d30] font-mono-tabular">
            {t.pendingReportsCount}: {data?.pendingReports.length || 0}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
            {error}
          </div>
        )}

        {loading && !data ? (
          <p className="text-sm text-[#64756b] py-4">Loading...</p>
        ) : (data?.pendingReports.length || 0) === 0 ? (
          <p className="text-base text-[#64756b] py-6 text-center">{t.noPendingReports}</p>
        ) : (
          <div className="divide-y divide-[#e7eee9]">
            {data?.pendingReports.map((rep) => (
              <div key={rep.id} className="py-5 first:pt-2 last:pb-0 space-y-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#64756b]">
                    <span className="font-bold text-[#b45309]">
                      {t.activities[rep.activity]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {new Date(rep.observedAt).toLocaleString()}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>@{rep.reporterUsername}</span>
                  </div>
                  <h3 className="text-lg font-bold text-[#183329]">{rep.locationText}</h3>
                </div>

                {rep.photoUrl && (
                  <img
                    src={rep.photoUrl}
                    alt="Reported elephant sighting"
                    className="max-h-56 w-full sm:w-80 rounded-xl border border-[#dce5de] object-cover"
                  />
                )}

                <input
                  type="text"
                  value={notes[rep.id] || ''}
                  onChange={(e) =>
                    setNotes((prev) => ({...prev, [rep.id]: e.target.value}))
                  }
                  placeholder={t.noteOptionalPlaceholder}
                  className="w-full min-h-[44px] rounded-xl border border-[#cbd5ce] bg-white px-3.5 py-2 text-sm text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleApprove(rep.id)}
                    className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f5945] px-4 py-3 text-base font-bold text-white hover:bg-[#153d30] transition-colors"
                  >
                    <Check className="h-5 w-5" />
                    <span>{t.approveBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReject(rep.id)}
                    className="min-h-[50px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#9b2c2c] px-4 py-3 text-base font-bold text-white hover:bg-[#7f1d1d] transition-colors"
                  >
                    <X className="h-5 w-5" />
                    <span>{t.rejectBtn}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Admin Accounts (3+ Supported) */}
      <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between border-b border-[#e7eee9] pb-3">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-[#1f5945]" />
            <h3 className="text-lg font-bold text-[#183329]">{t.activeAdminsHeading}</h3>
          </div>
          <span className="text-sm font-bold text-[#1f5945] font-mono-tabular">
            {data?.admins.length || 0} active
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {data?.admins.map((adm) => (
            <div
              key={adm.id}
              className="rounded-xl border border-[#dce5de] bg-[#f3f6f3] p-3.5 space-y-1"
            >
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#1f5945]">
                <ShieldCheck className="h-3.5 w-3.5" />
                <span>{adm.adminSeatTitle}</span>
              </div>
              <div className="text-sm font-bold text-[#183329] font-mono-tabular">
                @{adm.username}
              </div>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddAdmin} className="border-t border-[#e7eee9] pt-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#183329]">
            <UserPlus className="h-4 w-4 text-[#1f5945]" />
            <span>{t.addAdminHeading}</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              required
              minLength={3}
              value={newAdminUsername}
              onChange={(e) => setNewAdminUsername(e.target.value)}
              placeholder={t.usernameLabel}
              className="min-h-[44px] rounded-xl border border-[#cbd5ce] px-3 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newAdminPassword}
              onChange={(e) => setNewAdminPassword(e.target.value)}
              placeholder={t.passwordPlaceholder}
              className="min-h-[44px] rounded-xl border border-[#cbd5ce] px-3 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
            />
            <input
              type="text"
              value={newAdminSeatTitle}
              onChange={(e) => setNewAdminSeatTitle(e.target.value)}
              placeholder="Role (e.g. Patrol Admin)"
              className="min-h-[44px] rounded-xl border border-[#cbd5ce] px-3 py-2 text-sm text-[#183329] focus:border-[#1f5945] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            className="min-h-[44px] rounded-xl bg-[#1f5945] px-5 py-2.5 text-sm font-bold text-white hover:bg-[#153d30] transition-colors"
          >
            {t.addAdminBtn}
          </button>
        </form>
      </div>
    </div>
  );
}

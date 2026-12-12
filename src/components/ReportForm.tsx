import {useEffect, useState} from 'react';
import {Camera, CheckCircle2, Clock, MapPin, Send, Trash2} from 'lucide-react';
import type {ActivityType, Language, SightingReport, UserProfile} from '../types.ts';
import {TRANSLATIONS} from '../i18n/translations.ts';
import {apiRequest} from '../lib/api.ts';

interface ReportFormProps {
  lang: Language;
  token: string | null;
  user: UserProfile | null;
  onGoToSignIn: () => void;
}

function getLocalDateTimeDefault(): string {
  const now = new Date();
  const offset = now.getTimezoneOffset();
  const local = new Date(now.getTime() - offset * 60000);
  return local.toISOString().slice(0, 16);
}

export function ReportForm({lang, token, user, onGoToSignIn}: ReportFormProps) {
  const t = TRANSLATIONS[lang];

  const [area, setArea] = useState<string>(t.areaOptions[0]);
  const [locationText, setLocationText] = useState('');
  const [observedAt, setObservedAt] = useState(getLocalDateTimeDefault);
  const [activity, setActivity] = useState<ActivityType>('seen');
  const [photoDataUrl, setPhotoDataUrl] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [myReports, setMyReports] = useState<SightingReport[]>([]);

  useEffect(() => {
    setArea(t.areaOptions[0]);
  }, [lang, t.areaOptions]);

  useEffect(() => {
    if (!token) {
      setMyReports([]);
      return;
    }
    apiRequest<{reports: SightingReport[]}>('/api/my-reports', {token})
      .then((res) => setMyReports(res.reports))
      .catch(() => {});
  }, [token]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Please choose a JPEG, PNG, or WebP photo.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setError('Photo must be smaller than 2 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setPhotoDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const trimmed = locationText.trim();
    if (!trimmed) {
      setError(t.locationRequiredHint);
      return;
    }

    setError(null);
    setSuccess(false);
    setSubmitting(true);

    try {
      const isoObserved = observedAt
        ? new Date(observedAt).toISOString()
        : new Date().toISOString();
      const combinedLocation = area ? `${area} — ${trimmed}` : trimmed;

      const res = await apiRequest<{report: SightingReport}>('/api/reports', {
        method: 'POST',
        token,
        body: {
          locationText: combinedLocation,
          observedAt: isoObserved,
          activity,
          photoDataUrl,
        },
      });
      setMyReports((prev) => [res.report, ...prev]);
      setLocationText('');
      setObservedAt(getLocalDateTimeDefault());
      setPhotoDataUrl(null);
      setSuccess(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report');
    } finally {
      setSubmitting(false);
    }
  };

  if (!user || !token) {
    return (
      <div className="max-w-lg mx-auto rounded-2xl border border-[#dce5de] bg-white p-7 text-center shadow-sm space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#fff7d6] text-[#153d30] border border-[#f0d56b]">
          <MapPin className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold text-[#183329]">{t.signInNeededTitle}</h2>
        <p className="text-sm text-[#64756b]">{t.signInNeededBody}</p>
        <button
          type="button"
          onClick={onGoToSignIn}
          className="w-full min-h-[50px] rounded-xl bg-[#1f5945] px-5 py-3 text-base font-bold text-white hover:bg-[#153d30] transition-colors"
        >
          {t.tabSignIn} / {t.tabRegister}
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-xl mx-auto space-y-5">
      <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-5">
        <div className="space-y-1 border-b border-[#e7eee9] pb-4">
          <h2 className="text-2xl font-bold text-[#183329]">{t.reportHeading}</h2>
          <p className="text-sm text-[#64756b]">{t.reportSubheading}</p>
        </div>

        {error && (
          <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-sm font-medium text-red-900">
            {error}
          </div>
        )}

        {success && (
          <div className="rounded-xl border border-[#f0d56b] bg-[#fff7d6] px-4 py-3.5 space-y-1">
            <div className="flex items-center gap-2 text-base font-bold text-[#153d30]">
              <CheckCircle2 className="h-5 w-5 text-[#1f5945] shrink-0" />
              <span>{t.reportSuccessTitle}</span>
            </div>
            <p className="text-sm text-[#183329]">{t.reportSuccessBody}</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Local Area Quick Selector */}
          <div>
            <label
              htmlFor="report-area"
              className="block text-sm font-bold text-[#183329] mb-1.5"
            >
              {t.areaLabel}
            </label>
            <select
              id="report-area"
              value={area}
              onChange={(e) => setArea(e.target.value)}
              className="w-full min-h-[48px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] focus:border-[#1f5945] focus:outline-none"
            >
              {t.areaOptions.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          {/* Required Manual Location Entry */}
          <div>
            <label
              htmlFor="enter-location"
              className="block text-sm font-bold text-[#183329] mb-1.5"
            >
              {t.enterLocationLabel} *
            </label>
            <input
              id="enter-location"
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={locationText}
              onChange={(e) => setLocationText(e.target.value)}
              placeholder={t.enterLocationPlaceholder}
              className="w-full min-h-[52px] rounded-xl border-2 border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] placeholder-[#64756b] focus:border-[#1f5945] focus:outline-none"
            />
            <p className="mt-1 text-xs text-[#64756b]">{t.locationRequiredHint}</p>
          </div>

          {/* Date and Time */}
          <div>
            <label
              htmlFor="report-datetime"
              className="block text-sm font-bold text-[#183329] mb-1.5"
            >
              {t.dateTimeLabel}
            </label>
            <input
              id="report-datetime"
              type="datetime-local"
              required
              value={observedAt}
              onChange={(e) => setObservedAt(e.target.value)}
              className="w-full min-h-[52px] rounded-xl border border-[#cbd5ce] bg-white px-4 py-3 text-base text-[#183329] font-mono-tabular focus:border-[#1f5945] focus:outline-none"
            />
          </div>

          {/* Elephant Activity */}
          <div>
            <div className="block text-sm font-bold text-[#183329] mb-2">
              {t.activityLabel}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {(['seen', 'moving', 'damaging_property'] as ActivityType[]).map((opt) => {
                const selected = activity === opt;
                return (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setActivity(opt)}
                    className={`min-h-[52px] rounded-xl border-2 px-3 py-3 text-sm font-bold transition-colors ${
                      selected
                        ? opt === 'damaging_property'
                          ? 'border-[#eab308] bg-[#facc15] text-[#153d30]'
                          : 'border-[#153d30] bg-[#1f5945] text-white'
                        : 'border-[#dce5de] bg-[#f3f6f3] text-[#183329] hover:border-[#1f5945]'
                    }`}
                  >
                    {t.activities[opt]}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Photo Upload */}
          <div>
            <div className="block text-sm font-bold text-[#183329] mb-1.5">
              {t.photoLabel}
            </div>
            {!photoDataUrl ? (
              <label className="flex min-h-[56px] cursor-pointer items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-[#cbd5ce] bg-[#f3f6f3] px-4 py-3 text-sm font-medium text-[#153d30] hover:bg-[#e7eee9] transition-colors">
                <Camera className="h-5 w-5 text-[#1f5945] shrink-0" />
                <span>{t.photoHint}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </label>
            ) : (
              <div className="rounded-xl border border-[#dce5de] bg-[#f3f6f3] p-3 space-y-2.5">
                <img
                  src={photoDataUrl}
                  alt="Selected elephant sighting preview"
                  className="max-h-48 w-full rounded-lg object-cover"
                />
                <button
                  type="button"
                  onClick={() => setPhotoDataUrl(null)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#9b2c2c] hover:underline"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>{t.removePhotoBtn}</span>
                </button>
              </div>
            )}
          </div>

          {/* Submit Report Button */}
          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[56px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#1f5945] px-6 py-3.5 text-lg font-bold text-white shadow-sm hover:bg-[#153d30] disabled:opacity-60 transition-colors"
          >
            <Send className="h-5 w-5" />
            <span>{submitting ? t.submittingBtn : t.submitReportBtn}</span>
          </button>
        </form>
      </div>

      {myReports.length > 0 && (
        <div className="rounded-2xl border border-[#dce5de] bg-white p-6 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-[#e7eee9] pb-3">
            <h3 className="text-base font-bold text-[#183329]">{t.myReportsTitle}</h3>
            <Clock className="h-4 w-4 text-[#1f5945]" />
          </div>
          <div className="divide-y divide-[#e7eee9]">
            {myReports.map((rep) => (
              <div key={rep.id} className="py-3 first:pt-1 last:pb-0 space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span
                    className={`font-bold ${
                      rep.status === 'approved'
                        ? 'text-[#1f5945]'
                        : rep.status === 'rejected'
                          ? 'text-[#9b2c2c]'
                          : 'text-[#b45309]'
                    }`}
                  >
                    {t.statuses[rep.status]}
                  </span>
                  <span className="text-[#64756b] font-mono-tabular">
                    {new Date(rep.observedAt).toLocaleString()}
                  </span>
                </div>
                <div className="text-sm font-semibold text-[#183329]">
                  {rep.locationText}
                </div>
                <div className="text-xs text-[#64756b]">{t.activities[rep.activity]}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

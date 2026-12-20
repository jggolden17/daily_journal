import { NavLink, useNavigate, useParams } from 'react-router-dom';
import { PageHeader } from '../components/layout/PageHeader';
import { BackupsSection } from '../components/settings/BackupsSection';
import { IssuesSection } from '../components/settings/IssuesSection';
import { NotificationsSection } from '../components/settings/NotificationsSection';
import { useAuth } from '../hooks/useAuth';
import { useSettings } from '../utils/settings';
import { useEffect, useState } from 'react';
import { healthApi, type HealthDaily } from '../api/health';
import { localDateKey } from '../utils/reflectionStatus';

// Fitbit sync health moved here from the day page, which no longer shows Fitbit figures.
function FitbitStatus() {
  const [health, setHealth] = useState<HealthDaily | null>(null);
  useEffect(() => {
    const today = localDateKey(new Date());
    healthApi
      .getDaily(today, today)
      .then(setHealth)
      .catch((error) => console.warn('Fitbit status unavailable:', error));
  }, []);
  if (!health?.enabled) return null;
  const last = health.sync?.last_success_at
    ? new Date(health.sync.last_success_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })
    : 'never';
  const problem = !health.available
    ? 'Fitbit data unavailable right now'
    : health.sync?.is_stale
      ? 'Stale: no successful sync in the last 36 hours'
      : null;
  return (
    <div className="border-t border-gray-100 pt-5">
      <h2 className="text-sm font-semibold text-gray-900 mb-1">Fitbit</h2>
      <p className="text-sm text-gray-600">Last synced {last}</p>
      {problem && <p className="mt-1 text-sm text-amber-700">{problem}</p>}
    </div>
  );
}

const TABS = [
  { key: 'general', label: 'General', to: '/settings' },
  { key: 'notifications', label: 'Notifications', to: '/settings/notifications' },
  { key: 'backups', label: 'Backups', to: '/settings/backups' },
  { key: 'issues', label: 'Issues', to: '/settings/issues' },
] as const;

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function hourLabel(h: number): string {
  return `${String(h).padStart(2, '0')}:00`;
}

function GeneralSection() {
  const [settings, update] = useSettings();
  const { logout } = useAuth();
  const navigate = useNavigate();

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-sm font-semibold text-gray-900 mb-1">Check-ins</h2>
        <p className="text-sm text-gray-500 mb-3">
          Which check-in the + button and the Today shelf offer. Between the two times it is plain metrics.
        </p>
        <div className="space-y-3">
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="text-gray-700">Morning check-in until</span>
            <select
              className="border border-gray-300 rounded-md px-2 py-1.5 bg-white"
              value={settings.morningUntilHour}
              onChange={(e) => update({ morningUntilHour: Number(e.target.value) })}
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="text-gray-700">End of day from</span>
            <select
              className="border border-gray-300 rounded-md px-2 py-1.5 bg-white"
              value={settings.eveningFromHour}
              onChange={(e) => update({ eveningFromHour: Number(e.target.value) })}
            >
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {hourLabel(h)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-4 text-sm">
            <span className="text-gray-700">Skip paid productivity at weekends</span>
            <input
              type="checkbox"
              className="w-5 h-5 accent-jade-600"
              checked={settings.skipPaidAtWeekends}
              onChange={(e) => update({ skipPaidAtWeekends: e.target.checked })}
            />
          </label>
        </div>
        <p className="text-xs text-gray-400 mt-3">Saved on this device.</p>
      </div>
      <FitbitStatus />
      <div className="border-t border-gray-100 pt-5">
        <h2 className="text-sm font-semibold text-gray-900 mb-3">Account</h2>
        <button
          type="button"
          onClick={async () => {
            // logout() resolves false if the user chose to keep unsynced edits
            if (!(await logout())) return;
            navigate('/login');
          }}
          className="px-3 py-1.5 text-sm text-red-700 border border-red-200 rounded-md hover:bg-red-50"
        >
          Log out
        </button>
      </div>
    </section>
  );
}

export function SettingsPage() {
  const { tab } = useParams<{ tab?: string }>();
  const active = tab ?? 'general';

  return (
    <div className="w-full max-w-xl mx-auto px-4 pt-5 pb-10 bg-white min-h-screen">
      <PageHeader title="Settings" />
      <div className="flex gap-1 p-1 mb-6 bg-mist/60 rounded-lg w-fit" role="tablist">
        {TABS.map((t) => (
          <NavLink
            key={t.key}
            to={t.to}
            end
            role="tab"
            aria-selected={active === t.key}
            className={`px-3 py-1.5 text-sm rounded-md transition-colors ${
              active === t.key ? 'bg-white text-gray-900 shadow-sm font-medium' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            {t.label}
          </NavLink>
        ))}
      </div>
      {active === 'backups' ? (
        <BackupsSection />
      ) : active === 'issues' ? (
        <IssuesSection />
      ) : active === 'notifications' ? (
        <NotificationsSection />
      ) : (
        <GeneralSection />
      )}
    </div>
  );
}

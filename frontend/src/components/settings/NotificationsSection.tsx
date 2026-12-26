// Settings > Notifications: which reminders to get, when, and through which channels (this device's
// Web Push, Telegram). Rules are kept on the server, which sends them on a 15-minute schedule.
import { useCallback, useEffect, useState } from 'react';
import {
  notificationsApi,
  type Channel,
  type DayRating,
  type MorningField,
  type NotificationLogItem,
  type NotificationRules,
  type NotificationSettings,
  type RuleName,
  type TelegramChat,
} from '../../api/notifications';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../../utils/push';

function errorText(e: unknown, fallback: string): string {
  const message = (e as { message?: unknown })?.message;
  if (typeof message === 'string' && message) return message;
  // FastAPI errors carry {detail: {message}} here, which the client passes on as an object
  const nested = (message as { message?: unknown } | undefined)?.message;
  return typeof nested === 'string' && nested ? nested : fallback;
}

const CHANNEL_LABELS: Record<Channel, string> = { webpush: 'This app (push)', telegram: 'Telegram' };
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const MORNING_FIELDS: { key: MorningField; label: string }[] = [
  { key: 'sleep_quality', label: 'Sleep quality' },
  { key: 'asleep_by', label: 'Time asleep' },
  { key: 'awoke_at', label: 'Wake time' },
  { key: 'out_of_bed_at', label: 'Time out of bed' },
];
const DAY_RATINGS: { key: DayRating; label: string }[] = [
  { key: 'overall_mood', label: 'Mood' },
  { key: 'mood_volatility', label: 'Mood volatility' },
  { key: 'physical_activity', label: 'Activity' },
  { key: 'paid_productivity', label: 'Paid productivity' },
  { key: 'personal_productivity', label: 'Personal productivity' },
];
const RULE_TEXT: Record<RuleName, { title: string; summary: string }> = {
  metrics: {
    title: 'Metrics',
    summary: "Today's morning metrics, and yesterday's ratings, if any are still empty.",
  },
  writing: { title: 'Writing', summary: 'If nothing is written today.' },
  evening: {
    title: 'Reflect on the day',
    summary: 'If no entry was started since noon. A morning note does not count, even if you edit it later.',
  },
  weekly_reflection: {
    title: 'Weekly reflection',
    summary: "If the week's reflection isn't written (this week on a Sunday, otherwise the last full week).",
  },
  monthly_reflection: {
    title: 'Monthly reflection',
    summary: "On the first chosen weekday after a month ends, if that month's reflection isn't written.",
  },
  problems: {
    title: 'Problems',
    summary: 'If a backup failed or is overdue, or the Fitbit sync has stopped. Repeats daily until fixed; silent when all is well.',
  },
};
const RULE_ORDER: RuleName[] = ['metrics', 'writing', 'evening', 'weekly_reflection', 'monthly_reflection', 'problems'];

function toggle<T>(list: readonly T[], item: T, on: boolean): T[] {
  return on ? [...new Set([...list, item])] : list.filter((x) => x !== item);
}

function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="inline-flex items-center gap-2 text-sm text-gray-700">
      <input type="checkbox" className="w-4 h-4 accent-jade-600" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

function Times({ times, onChange }: { times: string[]; onChange: (times: string[]) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {times.map((time, i) => (
        <span key={`${time}-${i}`} className="inline-flex items-center gap-1">
          <input
            type="time"
            value={time}
            step={60}
            aria-label={`Time ${i + 1}`}
            onChange={(e) => e.target.value && onChange(times.map((t, j) => (j === i ? e.target.value : t)))}
            className="border border-gray-300 rounded-md px-2 py-1 text-sm bg-white"
          />
          {times.length > 1 && (
            <button
              type="button"
              aria-label={`Remove ${time}`}
              onClick={() => onChange(times.filter((_, j) => j !== i))}
              className="text-gray-400 hover:text-gray-700 px-1"
            >
              ×
            </button>
          )}
        </span>
      ))}
      {times.length < 6 && (
        <button
          type="button"
          onClick={() => onChange([...times, '20:00'])}
          className="text-sm text-jade-700 hover:underline"
        >
          + time
        </button>
      )}
    </div>
  );
}

function Days({ days, onChange }: { days: number[]; onChange: (days: number[]) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {WEEKDAYS.map((label, day) => {
        const on = days.includes(day);
        return (
          <button
            key={label}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(toggle(days, day, !on).sort())}
            className={`px-2 py-1 text-xs rounded-md border ${
              on ? 'bg-jade-600 text-white border-jade-600' : 'bg-white text-gray-600 border-gray-300'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function RuleCard({
  name,
  rules,
  onChange,
}: {
  name: RuleName;
  rules: NotificationRules;
  onChange: (rules: NotificationRules) => void;
}) {
  const rule = rules[name];
  const update = (patch: Partial<typeof rule>) => onChange({ ...rules, [name]: { ...rule, ...patch } });
  const text = RULE_TEXT[name];
  return (
    <div className="rounded-lg border border-gray-200 p-3 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-gray-900">{text.title}</h3>
          <p className="text-xs text-gray-500">{text.summary}</p>
        </div>
        <input
          type="checkbox"
          aria-label={`${text.title} reminders`}
          className="w-5 h-5 mt-0.5 accent-jade-600 shrink-0"
          checked={rule.enabled}
          onChange={(e) => update({ enabled: e.target.checked })}
        />
      </div>
      {rule.enabled && (
        <div className="space-y-3">
          <div className="space-y-1">
            <span className="text-xs font-medium text-gray-500">At</span>
            <Times times={rule.times} onChange={(times) => update({ times })} />
          </div>
          {'days' in rule && (
            <div className="space-y-1">
              <span className="text-xs font-medium text-gray-500">On</span>
              <Days days={rule.days} onChange={(days) => update({ days } as Partial<typeof rule>)} />
            </div>
          )}
          {'weekday' in rule && (
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <span className="text-xs font-medium text-gray-500">On</span>
              <select
                value={rule.weekday}
                onChange={(e) => update({ weekday: Number(e.target.value) } as Partial<typeof rule>)}
                className="border border-gray-300 rounded-md px-2 py-1 bg-white text-sm"
              >
                {WEEKDAY_NAMES.map((day, i) => (
                  <option key={day} value={i}>
                    {name === 'monthly_reflection' ? `First ${day} of the month` : day}
                  </option>
                ))}
              </select>
            </label>
          )}
          {name === 'metrics' && (
            <>
              <div className="space-y-1">
                <span className="text-xs font-medium text-gray-500">Today's morning metrics to check</span>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {MORNING_FIELDS.map((f) => (
                    <Checkbox
                      key={f.key}
                      label={f.label}
                      checked={rules.metrics.morning_fields.includes(f.key)}
                      onChange={(on) =>
                        onChange({ ...rules, metrics: { ...rules.metrics, morning_fields: toggle(rules.metrics.morning_fields, f.key, on) } })
                      }
                    />
                  ))}
                </div>
              </div>
              <div className="space-y-1">
                <span className="text-xs font-medium text-gray-500">Yesterday's ratings to check</span>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                  {DAY_RATINGS.map((f) => (
                    <Checkbox
                      key={f.key}
                      label={f.label}
                      checked={rules.metrics.previous_day_fields.includes(f.key)}
                      onChange={(on) =>
                        onChange({
                          ...rules,
                          metrics: { ...rules.metrics, previous_day_fields: toggle(rules.metrics.previous_day_fields, f.key, on) },
                        })
                      }
                    />
                  ))}
                </div>
                <Checkbox
                  label="Skip paid productivity at weekends"
                  checked={rules.metrics.skip_paid_at_weekends}
                  onChange={(on) => onChange({ ...rules, metrics: { ...rules.metrics, skip_paid_at_weekends: on } })}
                />
              </div>
            </>
          )}
          {name === 'problems' && (
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Checkbox
                label="Backups"
                checked={rules.problems.check_backups}
                onChange={(on) => onChange({ ...rules, problems: { ...rules.problems, check_backups: on } })}
              />
              <Checkbox
                label="Fitbit sync"
                checked={rules.problems.check_fitbit_sync}
                onChange={(on) => onChange({ ...rules, problems: { ...rules.problems, check_fitbit_sync: on } })}
              />
            </div>
          )}
          <div className="space-y-1">
            <span className="text-xs font-medium text-gray-500">Send to</span>
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              {(Object.keys(CHANNEL_LABELS) as Channel[]).map((channel) => (
                <Checkbox
                  key={channel}
                  label={CHANNEL_LABELS[channel]}
                  checked={rule.channels.includes(channel)}
                  onChange={(on) => update({ channels: toggle(rule.channels, channel, on) })}
                />
              ))}
            </div>
            {rule.channels.length === 0 && <p className="text-xs text-amber-700">No channel: this reminder is never sent.</p>}
          </div>
        </div>
      )}
    </div>
  );
}

function TestButton({ channel, disabled }: { channel: Channel; disabled: boolean }) {
  const [state, setState] = useState<{ busy: boolean; result: string | null; ok: boolean }>({
    busy: false,
    result: null,
    ok: true,
  });
  const send = async () => {
    setState({ busy: true, result: null, ok: true });
    try {
      const result = await notificationsApi.sendTest(channel);
      setState({ busy: false, result: result.sent ? `Sent: ${result.detail ?? ''}` : `Not sent: ${result.detail ?? ''}`, ok: result.sent });
    } catch (e) {
      setState({ busy: false, result: errorText(e, 'Test failed'), ok: false });
    }
  };
  return (
    <div className="space-y-1">
      <button
        type="button"
        disabled={disabled || state.busy}
        onClick={send}
        className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
      >
        {state.busy ? 'Sending…' : 'Send a test'}
      </button>
      {state.result && <p className={`text-xs ${state.ok ? 'text-gray-600' : 'text-red-600'}`}>{state.result}</p>}
    </div>
  );
}

function PushDevice({ settings, onChanged }: { settings: NotificationSettings; onChanged: () => void }) {
  const support = pushSupport();
  const [subscribed, setSubscribed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    currentSubscription()
      .then((s) => setSubscribed(s !== null))
      .catch(() => setSubscribed(false));
  }, []);

  const turnOn = async () => {
    if (!settings.webpush_public_key) return;
    setBusy(true);
    setError(null);
    try {
      await enablePush(settings.webpush_public_key);
      setSubscribed(true);
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Could not turn notifications on'));
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    setError(null);
    try {
      await disablePush();
      setSubscribed(false);
      onChanged();
    } catch (e) {
      setError(errorText(e, 'Could not turn notifications off'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">This app (push)</h3>
      {support !== 'supported' ? (
        <p className="text-sm text-gray-500">
          {support === 'insecure' ? 'Push needs the https app.' : 'This browser cannot receive push notifications.'}
        </p>
      ) : !settings.webpush_public_key ? (
        <p className="text-sm text-gray-500">{settings.webpush.detail ?? 'Push is not set up on the server.'}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {subscribed ? (
            <button
              type="button"
              disabled={busy}
              onClick={turnOff}
              className="px-3 py-1.5 text-sm border border-gray-300 rounded-md hover:bg-gray-50 disabled:opacity-50"
            >
              Turn off on this device
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || subscribed === null}
              onClick={turnOn}
              className="px-3 py-1.5 text-sm text-white bg-jade-600 rounded-md hover:bg-jade-700 disabled:opacity-50"
            >
              Turn on for this device
            </button>
          )}
          <TestButton channel="webpush" disabled={!settings.webpush.configured} />
        </div>
      )}
      <p className="text-xs text-gray-400">
        {settings.push_subscription_count === 1 ? '1 device' : `${settings.push_subscription_count} devices`} receiving push.
      </p>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function TelegramSetup({
  settings,
  chatId,
  onChatId,
}: {
  settings: NotificationSettings;
  chatId: string;
  onChatId: (chatId: string) => void;
}) {
  const [chats, setChats] = useState<TelegramChat[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const botReady = settings.telegram.configured || settings.telegram.detail !== 'No bot token on the server';

  const find = async () => {
    setError(null);
    try {
      const found = await notificationsApi.telegramChats();
      setChats(found);
      if (found.length === 0) setError('No recent chats: send the bot any message in Telegram, then try again.');
    } catch (e) {
      setError(errorText(e, 'Could not reach Telegram'));
    }
  };

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-900">Telegram</h3>
      {!botReady ? (
        <p className="text-sm text-gray-500">No bot token on the server.</p>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-gray-700 shrink-0">Chat id</span>
            <input
              type="text"
              inputMode="numeric"
              value={chatId}
              placeholder={settings.telegram_uses_default_chat ? 'Server default' : 'Not set'}
              onChange={(e) => onChatId(e.target.value.trim())}
              className="w-40 border border-gray-300 rounded-md px-2 py-1 bg-white"
            />
            <button type="button" onClick={find} className="text-sm text-jade-700 hover:underline">
              Find my chat
            </button>
          </label>
          {settings.telegram_uses_default_chat && !chatId && (
            <p className="text-xs text-gray-500">Using the chat set on the server. Enter one here to override it.</p>
          )}
          {chats && chats.length > 0 && (
            <ul className="text-sm space-y-1">
              {chats.map((chat) => (
                <li key={chat.chat_id}>
                  <button type="button" onClick={() => onChatId(chat.chat_id)} className="text-left hover:underline">
                    {chat.name} <span className="text-gray-400">({chat.chat_id})</span>
                    {chat.last_message && <span className="text-gray-500">: “{chat.last_message}”</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <TestButton channel="telegram" disabled={!settings.telegram.configured} />
          {!settings.telegram.configured && settings.telegram.detail && (
            <p className="text-xs text-gray-500">{settings.telegram.detail}; save first.</p>
          )}
        </>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}

function RecentLog({ refreshKey }: { refreshKey: number }) {
  const [items, setItems] = useState<NotificationLogItem[] | null>(null);
  useEffect(() => {
    notificationsApi
      .log(15)
      .then(setItems)
      .catch(() => setItems([]));
  }, [refreshKey]);
  if (!items || items.length === 0) return null;
  return (
    <div className="border-t border-gray-100 pt-5">
      <h2 className="text-sm font-semibold text-gray-900 mb-2">Recently sent</h2>
      <ul className="text-xs text-gray-600 space-y-1">
        {items.map((item) => (
          <li key={item.id} className="flex gap-2">
            <span className="text-gray-400 shrink-0">
              {new Date(item.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}
            </span>
            <span className={item.status === 'failed' ? 'text-red-600' : ''}>
              {CHANNEL_LABELS[item.channel]}: {item.title}
              {item.status === 'failed' && item.detail ? ` (failed: ${item.detail})` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function NotificationsSection() {
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [rules, setRules] = useState<NotificationRules | null>(null);
  const [chatId, setChatId] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [logKey, setLogKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const data = await notificationsApi.getSettings();
      setSettings(data);
      setRules(data.rules);
      setChatId(data.telegram_chat_id ?? '');
      setDirty(false);
    } catch (e) {
      setError(errorText(e, 'Could not load notification settings'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const refreshStatus = useCallback(async () => {
    // channel state only, keeping unsaved rule edits
    try {
      const data = await notificationsApi.getSettings();
      setSettings(data);
      setLogKey((k) => k + 1);
    } catch {
      // the next load shows it
    }
  }, []);

  const save = async () => {
    if (!rules) return;
    setSaving(true);
    setError(null);
    try {
      const data = await notificationsApi.saveSettings(rules, chatId || null);
      setSettings(data);
      setRules(data.rules);
      setChatId(data.telegram_chat_id ?? '');
      setDirty(false);
      setSaved(true);
      window.setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      setError(errorText(e, 'Could not save'));
    } finally {
      setSaving(false);
    }
  };

  if (!settings || !rules) {
    return error ? <p className="text-sm text-red-600">{error}</p> : <p className="text-sm text-gray-500">Loading…</p>;
  }

  return (
    <section className="space-y-6">
      <div className="space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 mb-1">Channels</h2>
          <p className="text-sm text-gray-500">Where reminders can go. Each reminder below picks its own.</p>
        </div>
        <PushDevice settings={settings} onChanged={refreshStatus} />
        <TelegramSetup
          settings={settings}
          chatId={chatId}
          onChatId={(value) => {
            setChatId(value);
            setDirty(true);
          }}
        />
      </div>

      <div className="border-t border-gray-100 pt-5 space-y-3">
        <div>
          <h2 className="text-sm font-semibold text-gray-900 mb-1">Reminders</h2>
          <p className="text-sm text-gray-500">
            Checked every 15 minutes ({settings.timezone} time), so a reminder can arrive up to 15 minutes after its
            time. Nothing is sent if there is nothing to do.
          </p>
        </div>
        {RULE_ORDER.map((name) => (
          <RuleCard
            key={name}
            name={name}
            rules={rules}
            onChange={(next) => {
              setRules(next);
              setDirty(true);
            }}
          />
        ))}
      </div>

      <div className="flex items-center gap-3 sticky bottom-0 bg-white py-3 border-t border-gray-100">
        <button
          type="button"
          disabled={!dirty || saving}
          onClick={save}
          className="px-4 py-2 text-sm text-white bg-jade-600 rounded-md hover:bg-jade-700 disabled:opacity-50"
        >
          {saving ? 'Saving…' : 'Save'}
        </button>
        {dirty && (
          <button type="button" onClick={load} className="text-sm text-gray-600 hover:underline">
            Discard changes
          </button>
        )}
        {saved && <span className="text-sm text-gray-500">Saved</span>}
        {error && <span className="text-sm text-red-600">{error}</span>}
      </div>

      <RecentLog refreshKey={logKey} />
    </section>
  );
}

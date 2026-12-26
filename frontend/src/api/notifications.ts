import { apiClient } from './client';

export type Channel = 'webpush' | 'telegram';
export type MorningField = 'sleep_quality' | 'asleep_by' | 'awoke_at' | 'out_of_bed_at';
export type DayRating =
  | 'overall_mood'
  | 'mood_volatility'
  | 'physical_activity'
  | 'paid_productivity'
  | 'personal_productivity';

interface RuleBase {
  enabled: boolean;
  /** Local "HH:MM" times, sorted. */
  times: string[];
  channels: Channel[];
}

export interface MetricsRule extends RuleBase {
  /** Weekdays it runs on; Monday is 0. */
  days: number[];
  morning_fields: MorningField[];
  previous_day_fields: DayRating[];
  skip_paid_at_weekends: boolean;
}

export interface WritingRule extends RuleBase {
  days: number[];
}

export interface ReflectionRule extends RuleBase {
  /** Monday is 0, Sunday 6. */
  weekday: number;
}

export interface ProblemsRule extends RuleBase {
  check_backups: boolean;
  /** Owner only: the Fitbit data is theirs. */
  check_fitbit_sync: boolean;
}

export interface NotificationRules {
  metrics: MetricsRule;
  writing: WritingRule;
  evening: WritingRule;
  weekly_reflection: ReflectionRule;
  monthly_reflection: ReflectionRule;
  problems: ProblemsRule;
}

export type RuleName = keyof NotificationRules;

export interface ChannelStatus {
  configured: boolean;
  detail: string | null;
}

export interface NotificationSettings {
  rules: NotificationRules;
  telegram_chat_id: string | null;
  telegram_uses_default_chat: boolean;
  telegram: ChannelStatus;
  webpush: ChannelStatus;
  webpush_public_key: string | null;
  push_subscription_count: number;
  timezone: string;
}

export interface SendResult {
  channel: Channel;
  sent: boolean;
  detail: string | null;
}

export interface TelegramChat {
  chat_id: string;
  name: string;
  last_message: string | null;
  last_message_at: string | null;
}

export interface NotificationLogItem {
  id: string;
  rule: string;
  slot: string;
  channel: Channel;
  status: 'sent' | 'failed';
  title: string;
  detail: string | null;
  created_at: string;
}

const BASE = '/latest/notifications';

interface Wrapped<T> {
  data: T;
}

export const notificationsApi = {
  async getSettings(): Promise<NotificationSettings> {
    return (await apiClient.get<Wrapped<NotificationSettings>>(`${BASE}/settings`)).data;
  },

  async saveSettings(rules: NotificationRules, telegramChatId: string | null): Promise<NotificationSettings> {
    const body = { rules, telegram_chat_id: telegramChatId };
    return (await apiClient.put<Wrapped<NotificationSettings>>(`${BASE}/settings`, body)).data;
  },

  async subscribe(subscription: PushSubscriptionJSON): Promise<void> {
    await apiClient.post<void>(`${BASE}/webpush/subscriptions`, subscription);
  },

  async unsubscribe(endpoint: string): Promise<void> {
    await apiClient.post<void>(`${BASE}/webpush/unsubscribe`, { endpoint });
  },

  async telegramChats(): Promise<TelegramChat[]> {
    return (await apiClient.get<Wrapped<TelegramChat[]>>(`${BASE}/telegram/chats`)).data;
  },

  async sendTest(channel: Channel): Promise<SendResult> {
    return (await apiClient.post<Wrapped<SendResult>>(`${BASE}/test`, { channel })).data;
  },

  async log(limit = 30): Promise<NotificationLogItem[]> {
    return (await apiClient.get<Wrapped<NotificationLogItem[]>>(`${BASE}/log?limit=${limit}`)).data;
  },
};

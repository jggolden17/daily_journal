// What each 1-7 rating means: one sentence plus seven anchors. Shown by the (i) buttons in the
// check-ins and the metrics pop-up. DRAFT wording (Dec 2026): Jack to rewrite.
import type { MetricFieldKey } from './metricFields';

export type RatingKey = Extract<
  MetricFieldKey,
  'sleep_quality' | 'physical_activity' | 'overall_mood' | 'mood_volatility' | 'paid_productivity' | 'personal_productivity'
>;

export interface MetricInfo {
  label: string;
  summary: string;
  /** Seven anchors, for 1 to 7. */
  anchors: readonly [string, string, string, string, string, string, string];
  /** Whether a higher number is better (volatility is not). */
  higherIsBetter: boolean;
}

export const METRIC_INFO: Readonly<Record<RatingKey, MetricInfo>> = {
  sleep_quality: {
    label: 'Sleep quality',
    summary: 'How rested you felt from last night’s sleep, whatever the hours said.',
    anchors: [
      'Barely slept; wrecked',
      'Broken and unrefreshing',
      'Below par; woke tired',
      'Fine; nothing to note',
      'Good; woke ready',
      'Deep and refreshing',
      'The best night in weeks',
    ],
    higherIsBetter: true,
  },
  physical_activity: {
    label: 'Physical activity',
    summary: 'How much you moved today, compared with what is normal for you.',
    anchors: [
      'Hardly moved',
      'Very little; mostly sitting',
      'A short walk or two',
      'An ordinary amount',
      'A proper walk or light workout',
      'A real workout',
      'A big effort: long run, hike, match',
    ],
    higherIsBetter: true,
  },
  overall_mood: {
    label: 'Overall mood',
    summary: 'Your overall mood across the day, not how you feel right now. Rate the whole day as you would describe it to a friend.',
    anchors: [
      'One of the worst days; hard to function',
      'Clearly low for most of the day',
      'A bit below par',
      'Ordinary; neither up nor down',
      'A good day',
      'Noticeably happy most of the day',
      'One of the best days in months',
    ],
    higherIsBetter: true,
  },
  mood_volatility: {
    label: 'Mood volatility',
    summary: 'How much your mood moved during the day, whatever its level. A steady bad day is a 1; a great day with a crash in the middle is a 5 or 6. Higher is not better.',
    anchors: [
      'Steady all day',
      'Small dips, quickly over',
      'A few noticeable shifts',
      'Some real ups and downs',
      'Big swings once or twice',
      'Swinging for much of the day',
      'All over the place, all day',
    ],
    higherIsBetter: false,
  },
  paid_productivity: {
    label: 'Paid productivity',
    summary: 'How much good work you got done in your job today, against what you meant to do.',
    anchors: [
      'Nothing useful done',
      'Mostly stuck or distracted',
      'Less than I hoped',
      'A normal day’s work',
      'A solid, focused day',
      'Very productive',
      'One of my best work days',
    ],
    higherIsBetter: true,
  },
  personal_productivity: {
    label: 'Personal productivity',
    summary: 'Progress on things outside work that matter to you: projects, chores, learning, people.',
    anchors: [
      'Nothing done',
      'Very little',
      'A small thing or two',
      'An ordinary amount',
      'Good progress on something',
      'A lot done',
      'A big step on something important',
    ],
    higherIsBetter: true,
  },
};

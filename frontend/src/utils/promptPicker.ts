import type { Prompt, PromptCategory } from '../api/prompts';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Window for the prompt sheet and "Surprise me": skip prompts written about this recently. */
export const AVOID_USED_WITHIN_DAYS = 30;

interface PickOptions {
  categories: PromptCategory[];
  /** Prefer prompts not written about in this many days; falls back to any if all were. */
  avoidUsedWithinDays: number;
  /** Avoid this prompt (e.g. "Another"), unless it is the only one left. */
  excludeId?: string;
  random?: () => number;
  now?: Date;
}

/** Pick a random visible prompt from the categories, preferring ones not used recently. */
export function pickPrompt(prompts: Prompt[], opts: PickOptions): Prompt | null {
  const random = opts.random ?? Math.random;
  const cutoff = (opts.now ?? new Date()).getTime() - opts.avoidUsedWithinDays * DAY_MS;

  const visible = prompts.filter((p) => !p.hidden && opts.categories.includes(p.category));
  const others = visible.filter((p) => p.id !== opts.excludeId);
  const pool = others.length > 0 ? others : visible;
  if (pool.length === 0) return null;

  const fresh = pool.filter((p) => p.lastUsedAt === null || new Date(p.lastUsedAt).getTime() < cutoff);
  const from = fresh.length > 0 ? fresh : pool;
  return from[Math.min(Math.floor(random() * from.length), from.length - 1)];
}

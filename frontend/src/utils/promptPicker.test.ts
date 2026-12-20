import { describe, expect, it } from 'vitest';
import type { Prompt } from '../api/prompts';
import { pickPrompt } from './promptPicker';

const NOW = new Date('2026-12-20T12:00:00Z');

function prompt(id: string, overrides: Partial<Prompt> = {}): Prompt {
  return {
    id,
    text: `Prompt ${id}`,
    category: 'daily',
    builtin: true,
    starred: false,
    hidden: false,
    position: 0,
    useCount: 0,
    lastUsedAt: null,
    ...overrides,
  };
}

const daysAgo = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
const base = { avoidUsedWithinDays: 30, now: NOW };

describe('pickPrompt', () => {
  it('returns null when nothing matches', () => {
    expect(pickPrompt([], { ...base, categories: ['daily'] })).toBeNull();
    expect(pickPrompt([prompt('a', { category: 'evening' })], { ...base, categories: ['daily'] })).toBeNull();
  });

  it('keeps to the requested categories', () => {
    const prompts = [prompt('d'), prompt('e', { category: 'essay' }), prompt('v', { category: 'evening' })];
    for (const r of [0, 0.5, 0.99]) {
      expect(pickPrompt(prompts, { ...base, categories: ['essay'], random: () => r })?.id).toBe('e');
    }
    const ids = new Set([0, 0.99].map((r) => pickPrompt(prompts, { ...base, categories: ['daily', 'essay'], random: () => r })?.id));
    expect(ids).toEqual(new Set(['d', 'e']));
  });

  it('skips hidden prompts, even as the last resort', () => {
    const prompts = [prompt('a', { hidden: true }), prompt('b')];
    expect(pickPrompt(prompts, { ...base, categories: ['daily'], random: () => 0 })?.id).toBe('b');
    expect(pickPrompt([prompt('a', { hidden: true })], { ...base, categories: ['daily'] })).toBeNull();
  });

  it('prefers prompts not used within the window', () => {
    const prompts = [prompt('recent', { lastUsedAt: daysAgo(3) }), prompt('old', { lastUsedAt: daysAgo(31) }), prompt('never')];
    const picked = new Set([0, 0.4, 0.6, 0.99].map((r) => pickPrompt(prompts, { ...base, categories: ['daily'], random: () => r })?.id));
    expect(picked).toEqual(new Set(['old', 'never']));
  });

  it('falls back to recently used prompts when all were used', () => {
    const prompts = [prompt('a', { lastUsedAt: daysAgo(1) }), prompt('b', { lastUsedAt: daysAgo(2) })];
    expect(pickPrompt(prompts, { ...base, categories: ['daily'], random: () => 0.99 })?.id).toBe('b');
  });

  it('avoids the excluded prompt unless it is the only one', () => {
    const prompts = [prompt('a'), prompt('b')];
    for (const r of [0, 0.99]) {
      expect(pickPrompt(prompts, { ...base, categories: ['daily'], excludeId: 'a', random: () => r })?.id).toBe('b');
    }
    expect(pickPrompt([prompt('a')], { ...base, categories: ['daily'], excludeId: 'a' })?.id).toBe('a');
  });

  it('excluding a fresh prompt can leave only used ones, which are then picked', () => {
    const prompts = [prompt('fresh'), prompt('used', { lastUsedAt: daysAgo(1) })];
    expect(pickPrompt(prompts, { ...base, categories: ['daily'], excludeId: 'fresh' })?.id).toBe('used');
  });

  it('copes with random() returning 1', () => {
    expect(pickPrompt([prompt('a'), prompt('b')], { ...base, categories: ['daily'], random: () => 1 })?.id).toBe('b');
  });
});

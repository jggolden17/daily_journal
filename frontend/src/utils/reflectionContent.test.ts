import { describe, expect, it } from 'vitest';
import {
  DEFAULT_TEMPLATE,
  composeReflection,
  extractCarryForward,
  firstLine,
  isUntouchedTemplate,
  loadTemplate,
  normaliseTemplate,
  parseReflection,
  saveTemplate,
} from './reflectionContent';

describe('extractCarryForward', () => {
  it('returns the text under the Carry forward heading, up to the next heading', () => {
    const md = '## What went well\n\nA calm week.\n\n## Carry forward\n\nTwo evenings without screens.\n\n## Other\n\nx';
    expect(extractCarryForward(md)).toBe('Two evenings without screens.');
  });

  it('is case-insensitive and keeps multi-line text and sub-headings', () => {
    const md = '# carry FORWARD\n\n- walk at lunch\n- read\n\n### detail\n\nmore\n\n# Next';
    expect(extractCarryForward(md)).toBe('- walk at lunch\n- read\n\n### detail\n\nmore');
  });

  it('accepts a trailing colon on the heading', () => {
    expect(extractCarryForward('## Carry forward:\n\nStretch daily.')).toBe('Stretch daily.');
  });

  it('returns null when there is no heading or it is empty', () => {
    expect(extractCarryForward('## What went well\n\nNothing to carry.')).toBeNull();
    expect(extractCarryForward('## Carry forward\n\n## Next\n\ntext')).toBeNull();
  });

  it("does not read the review section's quoted carry forward as this period's", () => {
    const md = "## Last week's carry forward\n\n> Old aim.\n\nDid it happen: Yes\n\n## What went well\n\nFine.";
    expect(extractCarryForward(md)).toBeNull();
  });
});

describe('review section round trip', () => {
  it('composes and parses back the quote, the answer and the body', () => {
    const body = '## What went well\n\nInvented text.\n\n## Carry forward\n\nSleep earlier.';
    const doc = composeReflection('weekly', { quote: 'Two evenings\nwithout screens.', answer: 'Partly' }, body);
    expect(doc.startsWith("## Last week's carry forward\n\n> Two evenings\n> without screens.\n\nDid it happen: Partly\n\n")).toBe(true);
    const parsed = parseReflection(doc);
    expect(parsed.review).toEqual({ quote: 'Two evenings\nwithout screens.', answer: 'Partly' });
    expect(parsed.body).toBe(body);
  });

  it('uses the monthly heading for monthly reflections', () => {
    const doc = composeReflection('monthly', { quote: 'More outdoors.', answer: 'No' }, 'Body.');
    expect(doc).toContain("## Last month's carry forward");
    expect(parseReflection(doc).review?.answer).toBe('No');
  });

  it('leaves the body alone when there is no review', () => {
    expect(composeReflection('weekly', null, 'Just text.')).toBe('Just text.');
    expect(composeReflection('weekly', { quote: '', answer: null }, 'Just text.')).toBe('Just text.');
  });

  it('opens reflections written before the review existed unchanged', () => {
    const old = '## What went well\n\nOld text.';
    expect(parseReflection(old)).toEqual({ review: null, body: old });
    expect(parseReflection('')).toEqual({ review: null, body: '' });
  });

  it('reads an unknown answer as unanswered', () => {
    const parsed = parseReflection("## Last week's carry forward\n\n> Aim.\n\nDid it happen: maybe\n\nBody");
    expect(parsed.review).toEqual({ quote: 'Aim.', answer: null });
    expect(parsed.body).toBe('Body');
  });

  it('keeps a review with an empty body', () => {
    const doc = composeReflection('weekly', { quote: 'Aim.', answer: 'Yes' }, '');
    expect(parseReflection(doc)).toEqual({ review: { quote: 'Aim.', answer: 'Yes' }, body: '' });
  });
});

describe('firstLine', () => {
  it('skips headings, the review section and markdown syntax', () => {
    const doc = composeReflection('weekly', { quote: 'Aim.', answer: 'Yes' }, '## What went well\n\n- **Good** [run](http://x)\n');
    expect(firstLine(doc)).toBe('Good run');
  });

  it('strips entry markers and returns empty for headings only', () => {
    expect(firstLine('\u200B\u200BENTRY:abc\u200B\u200BMorning walk.')).toBe('Morning walk.');
    expect(firstLine(DEFAULT_TEMPLATE)).toBe('');
  });
});

describe('template', () => {
  it('normalises blank lines between headings', () => {
    expect(normaliseTemplate('## A\n## B\n\n\n## C  ')).toBe('## A\n\n## B\n\n## C\n');
    expect(normaliseTemplate('  \n')).toBe('');
  });

  it('stores per type and falls back to the default', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(loadTemplate('weekly', storage)).toBe(DEFAULT_TEMPLATE);
    saveTemplate('weekly', '## Wins\n## Lessons', storage);
    expect(loadTemplate('weekly', storage)).toBe('## Wins\n\n## Lessons\n');
    expect(loadTemplate('monthly', storage)).toBe(DEFAULT_TEMPLATE);
  });

  it('recognises an untouched template regardless of spacing', () => {
    expect(isUntouchedTemplate('## What went well\n## What was hard\n\n## Carry forward', DEFAULT_TEMPLATE)).toBe(true);
    expect(isUntouchedTemplate('## What went well\n\nA line.\n\n## What was hard\n\n## Carry forward', DEFAULT_TEMPLATE)).toBe(false);
  });
});

describe('review section never swallows the body', () => {
  it('keeps plain body text that follows the section without a heading', () => {
    const doc = composeReflection('weekly', { quote: 'Aim.', answer: 'Yes' }, 'Plain first paragraph.\n\nSecond.');
    expect(parseReflection(doc)).toEqual({ review: { quote: 'Aim.', answer: 'Yes' }, body: 'Plain first paragraph.\n\nSecond.' });
  });

  it('stops at the first non-quote line when there is no answer', () => {
    const parsed = parseReflection("## Last week's carry forward\n\n> Aim.\n\nBody text.");
    expect(parsed).toEqual({ review: { quote: 'Aim.', answer: null }, body: 'Body text.' });
  });
});

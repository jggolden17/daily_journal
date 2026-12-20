// Pure helpers for a reflection's markdown: the review section (last period's carry forward and
// "did it happen"), the carry-forward extraction, first lines for lists, and the heading template.
//
// A reflection is one markdown document. The review section, when present, is always the first
// section, so documents written before it existed parse as "no review, whole document is body".
import type { ReflectionType } from '../types/reflections';
import { ENTRY_MARKER_PREFIX, ENTRY_MARKER_SUFFIX } from './entryMarkers';

export type CarryForwardAnswer = 'Yes' | 'Partly' | 'No';

export const CARRY_FORWARD_ANSWERS: readonly CarryForwardAnswer[] = ['Yes', 'Partly', 'No'];

export interface CarryForwardReview {
  /** The previous period's carry-forward text, as quoted when the review was answered. */
  quote: string;
  answer: CarryForwardAnswer | null;
}

export interface ParsedReflection {
  review: CarryForwardReview | null;
  /** Everything after the review section: what the editor shows. */
  body: string;
}

const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const REVIEW_HEADING = /^##\s+last\s+(week|month)['’]s\s+carry\s+forward\s*$/i;
const ANSWER_LINE = /^did\s+it\s+happen\s*:\s*(.*)$/i;

/** Heading of the review section for a reflection type. */
export function reviewHeading(type: ReflectionType): string {
  return type === 'monthly' ? "## Last month's carry forward" : "## Last week's carry forward";
}

/**
 * Return the text under the first "Carry forward" heading (any level, case-insensitive), or null.
 *
 * The section ends at the next heading of the same or a higher level. The review section's own
 * heading ("Last week's carry forward") never matches, so answers are not re-quoted.
 */
export function extractCarryForward(markdown: string): string | null {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  let level = 0;
  const collected: string[] = [];
  for (const line of lines) {
    const m = HEADING.exec(line.trim());
    if (level === 0) {
      if (m && /^carry\s+forward:?$/i.test(m[2].trim())) level = m[1].length;
      continue;
    }
    if (m && m[1].length <= level) break;
    collected.push(line);
  }
  if (level === 0) return null;
  const text = collected.join('\n').trim();
  return text || null;
}

function parseAnswer(raw: string): CarryForwardAnswer | null {
  const value = raw.trim().replace(/[.*_]/g, '').toLowerCase();
  return CARRY_FORWARD_ANSWERS.find((a) => a.toLowerCase() === value) ?? null;
}

/** Split a reflection into its review section (if it starts with one) and the rest. */
export function parseReflection(markdown: string): ParsedReflection {
  const lines = (markdown ?? '').replace(/\r\n/g, '\n').split('\n');
  let i = 0;
  while (i < lines.length && lines[i].trim() === '') i++;
  if (i >= lines.length || !REVIEW_HEADING.test(lines[i].trim())) {
    return { review: null, body: markdown ?? '' };
  }
  i++;
  const quoteLines: string[] = [];
  let answer: CarryForwardAnswer | null = null;
  // The section holds only quote lines, blank lines and the answer line; anything else is body.
  for (; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    const answerMatch = ANSWER_LINE.exec(trimmed);
    if (answerMatch) {
      answer = parseAnswer(answerMatch[1]);
      i++;
      break;
    }
    if (trimmed.startsWith('>')) quoteLines.push(trimmed.replace(/^>\s?/, ''));
    else if (trimmed !== '') break;
  }
  return {
    review: { quote: quoteLines.join('\n').trim(), answer },
    body: lines.slice(i).join('\n').replace(/^\n+/, ''),
  };
}

/** Join a review section and a body back into one markdown document. */
export function composeReflection(type: ReflectionType, review: CarryForwardReview | null, body: string): string {
  if (!review || (!review.quote && !review.answer)) return body;
  const parts = [reviewHeading(type)];
  if (review.quote) {
    parts.push(
      review.quote
        .split('\n')
        .map((l) => (l.trim() ? `> ${l}` : '>'))
        .join('\n'),
    );
  }
  if (review.answer) parts.push(`Did it happen: ${review.answer}`);
  const head = parts.join('\n\n');
  return body.trim() ? `${head}\n\n${body.replace(/^\n+/, '')}` : `${head}\n`;
}

function stripInline(text: string): string {
  return text
    .replace(new RegExp(`${ENTRY_MARKER_PREFIX}.*?${ENTRY_MARKER_SUFFIX}`, 'g'), '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(?:>\s*)+/, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?/, '')
    .replace(/(\*\*|__|\*|_|~~|`)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** First line of real text in markdown: skips headings, blank lines, rules and the review section. */
export function firstLine(markdown: string): string {
  const { body } = parseReflection(markdown ?? '');
  for (const line of body.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || HEADING.test(trimmed) || /^([-*_]\s*){3,}$/.test(trimmed) || trimmed.startsWith('```')) continue;
    const text = stripInline(trimmed);
    if (text) return text;
  }
  return '';
}

// Template of headings for new reflections, per device. Decision (Dec 2026): stored in localStorage
// per reflection type, not on the server, so no backend change is needed.
export const DEFAULT_TEMPLATE = '## What went well\n\n## What was hard\n\n## Carry forward\n';

const TEMPLATE_KEY_PREFIX = 'reflectionTemplate.';

/** Turn whatever the user typed in the template box into clean markdown headings and text. */
export function normaliseTemplate(raw: string): string {
  const lines = raw
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trimEnd());
  const out: string[] = [];
  for (const line of lines) {
    if (line.trim() === '') continue;
    out.push(line);
  }
  return out.length ? `${out.join('\n\n')}\n` : '';
}

/** The template for a reflection type on this device, or the default. */
export function loadTemplate(type: ReflectionType, storage: Pick<Storage, 'getItem'> = localStorage): string {
  try {
    const stored = storage.getItem(TEMPLATE_KEY_PREFIX + type);
    return stored ?? DEFAULT_TEMPLATE;
  } catch {
    return DEFAULT_TEMPLATE;
  }
}

/** Store the template for a reflection type on this device; an empty template is kept as empty. */
export function saveTemplate(
  type: ReflectionType,
  template: string,
  storage: Pick<Storage, 'setItem'> = localStorage,
): string {
  const normalised = normaliseTemplate(template);
  storage.setItem(TEMPLATE_KEY_PREFIX + type, normalised);
  return normalised;
}

/** True when a body holds nothing beyond the template's headings (so there is nothing to save yet). */
export function isUntouchedTemplate(body: string, template: string): boolean {
  const squash = (s: string) =>
    s
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .join('\n');
  return squash(body) === squash(template);
}

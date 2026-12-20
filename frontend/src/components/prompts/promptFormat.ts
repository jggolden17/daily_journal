import type { Prompt, PromptCategory } from '../../api/prompts';

export const CATEGORY_LABELS: Record<PromptCategory, string> = {
  daily: 'Daily',
  essay: 'Essay',
  evening: 'End of day',
};

function shortDate(iso: string): string {
  const date = new Date(iso);
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** "used 2× · last 3 Nov", or "never used". */
export function usageLabel(prompt: Prompt): string {
  if (prompt.useCount === 0 || prompt.lastUsedAt === null) return 'never used';
  return `used ${prompt.useCount}× · last ${shortDate(prompt.lastUsedAt)}`;
}

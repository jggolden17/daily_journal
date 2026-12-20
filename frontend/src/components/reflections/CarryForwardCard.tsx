import { CARRY_FORWARD_ANSWERS, type CarryForwardAnswer } from '../../utils/reflectionContent';

interface CarryForwardCardProps {
  /** "Last week (7–13 Dec)", "On 23–29 Nov", "Last month (November)". */
  whenLabel: string;
  quote: string;
  answer: CarryForwardAnswer | null;
  onAnswer: (answer: CarryForwardAnswer) => void;
}

/** The review step's first card: what the last reflection carried forward, and did it happen. */
export function CarryForwardCard({ whenLabel, quote, answer, onAnswer }: CarryForwardCardProps) {
  return (
    <section className="rounded-xl border border-gray-200 border-l-4 border-l-jade-600 bg-white px-4 py-3.5">
      <p className="text-sm text-gray-500">{whenLabel} you said you&apos;d carry forward</p>
      <blockquote className="mt-1 text-[15px] leading-snug text-gray-900 whitespace-pre-line">
        &ldquo;{quote}&rdquo;
      </blockquote>
      <div className="mt-3 flex flex-wrap items-center gap-2" role="radiogroup" aria-label="Did it happen?">
        <span className="text-sm text-gray-500 mr-1">Did it happen?</span>
        {CARRY_FORWARD_ANSWERS.map((a) => {
          const selected = a === answer;
          return (
            <button
              key={a}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onAnswer(a)}
              className={`min-h-[36px] px-3.5 rounded-full text-sm border transition-colors ${
                selected
                  ? 'bg-jade-600 border-jade-600 text-white'
                  : 'bg-white border-gray-300 text-gray-700 hover:bg-gray-50'
              }`}
            >
              {a}
            </button>
          );
        })}
      </div>
    </section>
  );
}

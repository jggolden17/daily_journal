import { useEffect, useRef, useState } from 'react';
import type { Prompts } from '../../data/prompts';

type Category = 'daily' | 'essay';
type Mode = 'random' | 'specific';

interface PromptMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onPromptSelected: (promptText: string) => void;
  prompts: Prompts;
}

type Step = 1 | 2 | 'list';

function pickRandom(arr: string[]): string {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function PromptMenu({
  isOpen,
  onClose,
  onPromptSelected,
  prompts,
}: PromptMenuProps) {
  const popupRef = useRef<HTMLDivElement>(null);
  const [step, setStep] = useState<Step>(1);
  const [category, setCategory] = useState<Category | null>(null);

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setCategory(null);
    }
  }, [isOpen]);

  // Handle escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (step === 'list' || step === 2) {
          setStep(step === 'list' ? 2 : 1);
          if (step === 2) setCategory(null);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [isOpen, onClose, step]);

  // Handle outside click
  useEffect(() => {
    if (!isOpen) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (popupRef.current && !popupRef.current.contains(event.target as Node)) {
        onClose();
      }
    };

    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCategory = (c: Category) => {
    setCategory(c);
    setStep(2);
  };

  const handleMode = (mode: Mode) => {
    if (!category) return;
    const list = prompts[category];
    if (mode === 'random') {
      const promptText = pickRandom(list);
      onPromptSelected(promptText);
      onClose();
    } else {
      setStep('list');
    }
  };

  const handleSelectPrompt = (promptText: string) => {
    onPromptSelected(promptText);
    onClose();
  };

  const list = category ? prompts[category] : [];

  return (
    <>
      <div className="fixed inset-0 bg-black bg-opacity-25 z-40" />

      <div
        ref={popupRef}
        className="fixed z-50 bg-white rounded-lg shadow-lg p-6 max-w-md w-full mx-auto max-h-[85vh] flex flex-col"
        style={{
          top: '50%',
          left: '50%',
          transform: 'translate(-50%, -50%)',
        }}
      >
        {step === 1 && (
          <>
            <h2 className="text-xl font-semibold mb-4">Choose prompt type</h2>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => handleCategory('daily')}
                className="w-full px-4 py-3 text-left border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Daily prompt
              </button>
              <button
                type="button"
                onClick={() => handleCategory('essay')}
                className="w-full px-4 py-3 text-left border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Essay prompt
              </button>
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <button
              type="button"
              onClick={() => setStep(1)}
              className="self-start text-sm text-gray-500 hover:text-gray-700 mb-2"
              aria-label="Back"
            >
              Back
            </button>
            <h2 className="text-xl font-semibold mb-4">Random or specific?</h2>
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => handleMode('random')}
                className="w-full px-4 py-3 text-left border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Random
              </button>
              <button
                type="button"
                onClick={() => handleMode('specific')}
                className="w-full px-4 py-3 text-left border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
              >
                Specific
              </button>
            </div>
          </>
        )}

        {step === 'list' && (
          <>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="self-start text-sm text-gray-500 hover:text-gray-700 mb-2"
              aria-label="Back"
            >
              Back
            </button>
            <h2 className="text-xl font-semibold mb-4">Choose a prompt</h2>
            <ul className="flex-1 overflow-y-auto min-h-0 space-y-2 pr-1">
              {list.map((promptText) => (
                <li key={promptText}>
                  <button
                    type="button"
                    onClick={() => handleSelectPrompt(promptText)}
                    className="w-full px-4 py-3 text-left border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
                  >
                    {promptText}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </>
  );
}

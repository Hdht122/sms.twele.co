import { useEffect, useRef, useState } from 'react';
import { ClipboardPaste } from 'lucide-react';

interface OtpCodeInputProps {
  id?: string;
  length: 5 | 6;
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onChange: (nextCode: string) => void;
  onComplete?: (completedCode: string) => void;
  showPasteButton?: boolean;
}

/**
 * Single transparent `autocomplete="one-time-code"` input overlaid over crisp visual digit boxes.
 * Guarantees reliable iOS Safari / Android Gboard "From Mail" keyboard AutoFill in one tap,
 * native paste, effortless backspace, and immediate completion callbacks.
 */
export function OtpCodeInput({
  id = 'otp-one-time-code',
  length,
  value,
  disabled = false,
  autoFocus = true,
  onChange,
  onComplete,
  showPasteButton = true,
}: OtpCodeInputProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const lastCompletedRef = useRef<string>('');
  const [isFocused, setIsFocused] = useState(false);
  const [pasteHint, setPasteHint] = useState<string | null>(null);

  const normalized = value.replace(/\D/g, '').slice(0, length);

  useEffect(() => {
    if (!autoFocus || disabled) return;
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(timer);
  }, [autoFocus, disabled, length]);

  useEffect(() => {
    if (normalized.length < length) {
      lastCompletedRef.current = '';
      return;
    }
    if (onComplete && normalized.length === length && lastCompletedRef.current !== normalized) {
      lastCompletedRef.current = normalized;
      onComplete(normalized);
    }
  }, [normalized, length, onComplete]);

  const handleRawUpdate = (raw: string) => {
    const digitsOnly = raw.replace(/\D/g, '').slice(0, length);
    onChange(digitsOnly);
  };

  const handlePasteFromClipboard = async () => {
    if (disabled) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
        const clipText = await navigator.clipboard.readText();
        const match = clipText.match(new RegExp(`\\d{${length}}`));
        const extracted = (match ? match[0] : clipText.replace(/\D/g, '')).slice(0, length);
        if (extracted) {
          onChange(extracted);
          setPasteHint('Code pasted');
          window.setTimeout(() => setPasteHint(null), 1600);
          return;
        }
      }
      inputRef.current?.focus();
      setPasteHint('Tap and paste inside the code box');
      window.setTimeout(() => setPasteHint(null), 2000);
    } catch {
      inputRef.current?.focus();
      setPasteHint('Long-press the code box to paste');
      window.setTimeout(() => setPasteHint(null), 2000);
    }
  };

  const activeSlotIndex = Math.min(normalized.length, length - 1);

  return (
    <div className="space-y-2.5">
      <div
        className="relative flex items-center justify-center gap-2 sm:gap-2.5 cursor-text select-none"
        onClick={() => inputRef.current?.focus()}
      >
        <input
          id={id}
          ref={inputRef}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="one-time-code"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="done"
          maxLength={length}
          disabled={disabled}
          value={normalized}
          aria-label={`Enter ${length}-digit verification code`}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          onChange={(e) => handleRawUpdate(e.target.value)}
          onPaste={(e) => {
            const pasted = e.clipboardData.getData('text');
            const match = pasted.match(new RegExp(`\\d{${length}}`));
            const cleaned = (match ? match[0] : pasted.replace(/\D/g, '')).slice(0, length);
            if (!cleaned) return;
            e.preventDefault();
            onChange(cleaned);
          }}
          className="absolute inset-0 z-10 w-full h-full opacity-0 cursor-text text-base"
        />

        {Array.from({ length }).map((_, idx) => {
          const char = normalized[idx] || '';
          const isActive = isFocused && idx === activeSlotIndex;
          return (
            <div
              key={idx}
              aria-hidden="true"
              className={`${
                length === 5 ? 'w-12 h-14' : 'w-11 h-14'
              } rounded-2xl border-2 flex items-center justify-center text-xl font-mono font-bold tabular-nums transition-all ${
                disabled
                  ? 'opacity-50 border-slate-200 bg-slate-50 text-slate-900'
                  : isActive
                    ? 'border-[#7C3AED] ring-4 ring-purple-500/15 bg-white text-slate-900'
                    : char
                      ? 'border-[#7C3AED]/60 bg-white text-slate-900'
                      : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              {char ? (
                <span>{char}</span>
              ) : isActive ? (
                <span className="w-0.5 h-6 bg-[#7C3AED] rounded-full animate-pulse" />
              ) : null}
            </div>
          );
        })}
      </div>

      {showPasteButton && (
        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => void handlePasteFromClipboard()}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-xl bg-purple-50 hover:bg-purple-100 text-[#6D28D9] text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            <span>{pasteHint || 'Paste Code'}</span>
          </button>
        </div>
      )}
    </div>
  );
}

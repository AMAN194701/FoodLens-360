import { useEffect, useState } from 'react';
import { useLanguage } from '../features/i18n/LanguageProvider';

type NumericFieldProps = {
  id?: string;
  name?: string;
  value?: number;
  onValueChange: (value: number | undefined) => void;
  min?: number;
  max?: number;
  integer?: boolean;
  allowDecimal?: boolean;
  clearable?: boolean;
  required?: boolean;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  onInvalid?: (message: string) => void;
};

/**
 * Text-backed numeric input that lets users type, backspace, delete, arrow-navigate,
 * and paste freely without premature coercion, cursor jumps, or accidental wheel scrolling.
 */
export function NumericField({
  id,
  name,
  value,
  onValueChange,
  min,
  max,
  integer = false,
  allowDecimal = !integer,
  clearable = true,
  required = false,
  placeholder,
  className = 'field',
  ariaLabel,
  onInvalid,
}: NumericFieldProps) {
  const { t } = useLanguage();
  const [draft, setDraft] = useState<string>(() => (value === undefined ? '' : String(value)));
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    if (focused) return;
    setDraft(value === undefined ? '' : String(value));
  }, [value, focused]);

  function parseCandidate(raw: string): { valid: boolean; parsed?: number; empty: boolean } {
    const cleaned = raw.trim().replaceAll(',', '');
    if (!cleaned) return { valid: clearable && !required, parsed: undefined, empty: true };
    const pattern = allowDecimal ? /^\d*(?:\.\d*)?$/ : /^\d+$/;
    if (!pattern.test(cleaned) || cleaned === '.') return { valid: false, empty: false };
    const num = Number(cleaned);
    if (!Number.isFinite(num)) return { valid: false, empty: false };
    if (integer && !Number.isInteger(num)) return { valid: false, empty: false };
    if (min !== undefined && num < min) return { valid: false, empty: false };
    if (max !== undefined && num > max) return { valid: false, empty: false };
    return { valid: true, parsed: num, empty: false };
  }

  return (
    <input
      id={id}
      name={name}
      className={className}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      aria-label={ariaLabel}
      required={required}
      placeholder={placeholder}
      value={draft}
      onFocus={() => setFocused(true)}
      onChange={(event) => {
        const nextRaw = event.target.value;
        setDraft(nextRaw);
        const result = parseCandidate(nextRaw);
        if (result.empty) {
          if (clearable) onValueChange(undefined);
          onInvalid?.('');
        } else if (result.valid && result.parsed !== undefined) {
          onValueChange(result.parsed);
          onInvalid?.('');
        }
      }}
      onBlur={() => {
        setFocused(false);
        const result = parseCandidate(draft);
        if (result.empty) {
          if (required && value !== undefined) setDraft(String(value));
          else if (clearable) setDraft('');
          onInvalid?.('');
          return;
        }
        if (result.valid && result.parsed !== undefined) {
          onValueChange(result.parsed);
          setDraft(String(result.parsed));
          onInvalid?.('');
          return;
        }
        if (min !== undefined && max !== undefined) {
          onInvalid?.(t('Enter a number between {min} and {max}.', { min, max }));
        } else if (min !== undefined) {
          onInvalid?.(t('Enter a number of at least {min}.', { min }));
        } else {
          onInvalid?.(t('Enter a valid number.'));
        }
        setDraft(value === undefined ? '' : String(value));
      }}
    />
  );
}

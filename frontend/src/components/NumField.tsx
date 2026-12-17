import React, { useEffect, useState } from 'react';

interface Props {
  value: number;
  onValue: (n: number) => void; // NaN when empty / invalid
  error?: boolean;
  className?: string;
  step?: number;
  tone?: string; // border colour class when valid
}

/** Numeric input that keeps its own text so typing/clearing never forces a leading 0. */
export const NumField: React.FC<Props> = ({ value, onValue, error, className = '', step, tone = 'border-slate-300' }) => {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '');

  useEffect(() => {
    const parsed = parseFloat(text);
    if (Number.isFinite(value) ? parsed !== value : text.trim() !== '') {
      setText(Number.isFinite(value) ? String(value) : '');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      type="number"
      inputMode="decimal"
      step={step}
      value={text}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        setText(e.target.value);
        const n = parseFloat(e.target.value);
        onValue(Number.isFinite(n) ? n : NaN);
      }}
      className={`w-full mt-0.5 px-2 py-1 text-xs font-mono bg-white border rounded transition focus:outline-none focus:ring-2 ${
        error
          ? 'border-rose-500 bg-rose-50 text-rose-900 ring-1 ring-rose-300 focus:ring-rose-400'
          : `${tone} focus:ring-blue-400`
      } ${className}`}
    />
  );
};

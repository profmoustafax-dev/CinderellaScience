import React from 'react';
import { Delete } from 'lucide-react';
import { playTapSfx } from '../audio/sfx';

/**
 * Custom Docked LTR Term Keyboard & Math/SI Unit Keypad (inputmode="none")
 * Prevents intrusive mobile OS keyboards from breaking 100dvh zero-scroll layouts.
 */

interface MathUnitKeypadProps {
  onInsert: (token: string) => void;
  onBackspace: () => void;
  onClear: () => void;
  units?: string[];
  onSelectUnit?: (unit: string) => void;
  selectedUnit?: string;
}

const MATH_KEYS = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '-', '0', '.', '/', '+'];
const DEFAULT_UNITS = ['protons', 'neutrons', 'electrons', 'u', 'g/cm3', 'g', 'cm3', '°C'];

export const MathUnitKeypad: React.FC<MathUnitKeypadProps> = ({
  onInsert,
  onBackspace,
  onClear,
  units = DEFAULT_UNITS,
  onSelectUnit,
  selectedUnit,
}) => {
  return (
    <div dir="ltr" className="w-full rounded-2xl bg-[var(--bg-subtle)] p-2 space-y-1.5 border border-[var(--border-hairline)]">
      {onSelectUnit && (
        <div className="flex flex-wrap gap-1 justify-center">
          {units.map((u) => (
            <button
              key={u}
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => onSelectUnit(u)}
              className={`min-h-[34px] px-2.5 rounded-xl text-xs font-bold tabular-nums tap-tactile border ${
                selectedUnit === u
                  ? 'bg-[var(--brand-primary)] text-white border-transparent'
                  : 'bg-[var(--bg-surface)] text-[var(--ink-primary)] border-[var(--border-hairline)]'
              }`}
            >
              {u}
            </button>
          ))}
        </div>
      )}

      <div className="grid grid-cols-4 gap-1.5">
        {MATH_KEYS.map((k) => (
          <button
            key={k}
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => onInsert(k)}
            className="min-h-[42px] rounded-xl bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-base tabular-nums border border-[var(--border-hairline)] tap-tactile"
          >
            {k}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-4 gap-1.5">
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={() => onInsert('(')}
          className="min-h-[38px] rounded-xl bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-sm border border-[var(--border-hairline)]"
        >
          (
        </button>
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={() => onInsert(')')}
          className="min-h-[38px] rounded-xl bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-sm border border-[var(--border-hairline)]"
        >
          )
        </button>
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={onClear}
          className="min-h-[38px] rounded-xl bg-[var(--bg-surface)] text-[var(--state-retry)] font-bold text-xs border border-[var(--border-hairline)]"
        >
          مسح
        </button>
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={onBackspace}
          aria-label="حذف رقم"
          className="min-h-[38px] rounded-xl bg-[var(--bg-surface)] text-[var(--ink-primary)] flex items-center justify-center border border-[var(--border-hairline)]"
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};

interface TermKeyboardProps {
  onChar: (ch: string) => void;
  onBackspace: () => void;
  onSpace: () => void;
  quickChars?: string[];
}

const ROW1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const ROW2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'];
const ROW3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm'];

export const TermKeyboard: React.FC<TermKeyboardProps> = ({
  onChar,
  onBackspace,
  onSpace,
  quickChars,
}) => {
  return (
    <div dir="ltr" className="w-full rounded-2xl bg-[var(--bg-subtle)] p-1.5 space-y-1 border border-[var(--border-hairline)]">
      {quickChars && quickChars.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1 pb-0.5">
          {quickChars.map((q) => (
            <button
              key={q}
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => onChar(q)}
              className="min-h-[30px] px-2 rounded-lg bg-[var(--brand-primary-soft)] text-[var(--brand-primary)] text-xs font-bold"
            >
              {q}
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-10 gap-1">
        {ROW1.map((c) => (
          <button
            key={c}
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => onChar(c)}
            className="min-h-[36px] rounded-lg bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-sm border border-[var(--border-hairline)] tap-tactile"
          >
            {c}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-9 gap-1 px-2">
        {ROW2.map((c) => (
          <button
            key={c}
            type="button"
            onPointerDown={() => playTapSfx()}
            onClick={() => onChar(c)}
            className="min-h-[36px] rounded-lg bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-sm border border-[var(--border-hairline)] tap-tactile"
          >
            {c}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1 px-1">
        <div className="grid grid-cols-7 gap-1 flex-1">
          {ROW3.map((c) => (
            <button
              key={c}
              type="button"
              onPointerDown={() => playTapSfx()}
              onClick={() => onChar(c)}
              className="min-h-[36px] rounded-lg bg-[var(--bg-surface)] text-[var(--ink-primary)] font-bold text-sm border border-[var(--border-hairline)] tap-tactile"
            >
              {c}
            </button>
          ))}
        </div>
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={onBackspace}
          aria-label="حذف حرف"
          className="min-w-[44px] min-h-[36px] rounded-lg bg-[var(--bg-surface)] text-[var(--state-retry)] flex items-center justify-center border border-[var(--border-hairline)]"
        >
          <Delete className="w-4 h-4" />
        </button>
      </div>
      <div className="flex justify-center">
        <button
          type="button"
          onPointerDown={() => playTapSfx()}
          onClick={onSpace}
          className="w-2/3 min-h-[34px] rounded-lg bg-[var(--bg-surface)] text-[var(--ink-secondary)] text-xs font-semibold border border-[var(--border-hairline)]"
        >
          مسافة (Space)
        </button>
      </div>
    </div>
  );
};

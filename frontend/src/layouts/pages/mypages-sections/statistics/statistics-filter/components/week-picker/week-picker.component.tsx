'use client';

import { cx } from '@sk-web-gui/react';
import { Calendar } from 'lucide-react';
import { FocusEvent, KeyboardEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { WeekCalendar } from './week-calendar.component';

export interface WeekPickerProps {
  /** Any date in the selected week, as YYYY-MM-DD */
  value: string;
  /** First and last date that can be picked, as YYYY-MM-DD */
  min: string;
  max: string;
  /** Called with a date in the picked week, as YYYY-MM-DD */
  onChange: (date: string) => void;
  /** The selected week as shown in the field, e.g. "Vecka 46 2026" */
  displayValue: string;
  /** Id of the label above the field */
  labelId?: string;
  size?: 'sm' | 'md';
  dataCy?: string;
}

/** A field that opens a calendar where a whole week is picked at once. Looks like the other filter fields. */
export const WeekPicker = ({
  value,
  min,
  max,
  onChange,
  displayValue,
  labelId,
  size = 'md',
  dataCy = 'week-select',
}: WeekPickerProps) => {
  const { t } = useTranslation('statistics');
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const fieldRef = useRef<HTMLButtonElement>(null);
  const valueId = useId();

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePress = (event: PointerEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePress);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePress);
  }, [open]);

  const closeAndFocusField = () => {
    setOpen(false);
    fieldRef.current?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (open && event.key === 'Escape') {
      event.stopPropagation();
      closeAndFocusField();
    }
  };

  // Closes when keyboard focus leaves the field and the calendar
  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative w-full" onKeyDown={handleKeyDown} onBlur={handleBlur}>
      <button
        ref={fieldRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        onClick={() => setOpen(!open)}
        data-cy={dataCy}
        className={cx(
          'flex w-full items-center justify-between border-1 border-input-field-outline bg-input-field-surface text-left text-dark-primary',
          'hover:border-input-field-outline-hover focus-visible:outline-none focus-visible:ring focus-visible:ring-ring focus-visible:ring-offset',
          size === 'sm'
            ? 'h-32 gap-6 rounded-button-sm px-12 text-input-small'
            : 'h-40 gap-8 rounded-button-md px-16 text-input-medium'
        )}
      >
        <span id={valueId} className="truncate" data-cy={`${dataCy}-value`}>
          {displayValue}
        </span>
        <Calendar
          aria-hidden
          className={cx('shrink-0 text-dark-secondary', size === 'sm' ? 'h-16 w-16' : 'h-18 w-18')}
        />
      </button>

      {open && (
        <div
          role="dialog"
          // Focusable, so that a press on an empty or disabled part keeps focus inside instead of closing the calendar
          tabIndex={-1}
          aria-label={t('statistics:weekPicker.title')}
          className="absolute left-0 top-full z-10 mt-8 w-[288px] max-w-[calc(100vw-32px)] rounded-utility bg-background-100 p-12 shadow-100 focus:outline-none"
          data-cy={`${dataCy}-calendar`}
        >
          <WeekCalendar
            value={value}
            min={min}
            max={max}
            autoFocus
            onSelect={(date) => {
              onChange(date);
              closeAndFocusField();
            }}
          />
        </div>
      )}
    </div>
  );
};

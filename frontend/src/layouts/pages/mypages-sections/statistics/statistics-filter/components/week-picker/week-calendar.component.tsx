'use client';

import { Button, cx } from '@sk-web-gui/react';
import { formatDateRange } from '@services/measurement-data-service';
import dayjs, { Dayjs } from 'dayjs';
import { ArrowDown, ArrowUp } from 'lucide-react';
import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { startOfWeek } from '../../statistics-filter.rules';
import { getCalendarWeeks, getDateInWeek, isWeekSelectable } from './week-picker.utils';

export interface WeekCalendarProps {
  /** Any date in the selected week, as YYYY-MM-DD */
  value: string;
  /** First and last date that can be picked, as YYYY-MM-DD */
  min: string;
  max: string;
  /** Called with a date in the picked week, as YYYY-MM-DD */
  onSelect: (date: string) => void;
  /** Moves focus to the selected week when the calendar is shown */
  autoFocus?: boolean;
}

const GRID = 'grid grid-cols-8 items-center text-center';
const FIRST_WEEK = 'first';

/** Focuses the week that starts on the given Monday, or the first week that can be picked */
const focusWeek = (list: HTMLUListElement | null, key: string) => {
  const week =
    key === FIRST_WEEK ? null : list?.querySelector<HTMLButtonElement>(`button[data-week="${key}"]:not(:disabled)`);
  (week ?? list?.querySelector<HTMLButtonElement>('button:not(:disabled)'))?.focus();
};

/**
 * A month where each week is one button, so that a whole week is marked and picked at once.
 * Tab or the up and down arrows move between the weeks, Page Up and Page Down change month, Enter or Space picks.
 */
export const WeekCalendar = ({ value, min, max, onSelect, autoFocus = false }: WeekCalendarProps) => {
  const { t } = useTranslation('statistics');
  const [month, setMonth] = useState(() => dayjs(value).startOf('month'));
  const weeksRef = useRef<HTMLUListElement>(null);
  // The week to focus once another month is shown
  const pendingFocus = useRef<string | null>(null);

  const minDate = dayjs(min);
  const maxDate = dayjs(max);
  const today = dayjs();
  const selectedMonday = startOfWeek(dayjs(value)).format('YYYY-MM-DD');
  const weeks = getCalendarWeeks(month);
  const weekdays = weeks[0].days.map((day) => ({ key: day.day(), label: day.format('ddd').toLowerCase() }));

  const canGoBack = month.isAfter(minDate, 'month');
  const canGoForward = month.isBefore(maxDate, 'month');
  const canPickThisWeek = !today.isBefore(minDate, 'day') && !today.isAfter(maxDate, 'day');

  const showMonth = (nextMonth: Dayjs, focus: string | null) => {
    pendingFocus.current = focus;
    setMonth(nextMonth);
  };

  // An arrow that reaches the first or last month is disabled and loses focus, so focus moves to the weeks instead
  const stepMonth = (step: 1 | -1) => {
    const nextMonth = month.add(step, 'month');
    const reachesLimit = step === 1 ? !nextMonth.isBefore(maxDate, 'month') : !nextMonth.isAfter(minDate, 'month');
    showMonth(nextMonth, reachesLimit ? FIRST_WEEK : null);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    const current = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-week]')?.dataset.week;
    if (!current) return;

    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const monday = dayjs(current).add(step * 7, 'day');
      const key = monday.format('YYYY-MM-DD');
      const selectable = !monday.add(6, 'day').isBefore(minDate, 'day') && !monday.isAfter(maxDate, 'day');
      if (!selectable) return;
      if (weeks.some((week) => week.key === key)) focusWeek(weeksRef.current, key);
      else showMonth(month.add(step, 'month'), key);
    } else if (event.key === 'PageDown' || event.key === 'PageUp') {
      event.preventDefault();
      const step = event.key === 'PageDown' ? 1 : -1;
      if (step === 1 ? canGoForward : canGoBack) showMonth(month.add(step, 'month'), FIRST_WEEK);
    }
  };

  useEffect(() => {
    if (!pendingFocus.current) return;
    focusWeek(weeksRef.current, pendingFocus.current);
    pendingFocus.current = null;
  }, [month]);

  useEffect(() => {
    if (!autoFocus) return;
    const selected = weeksRef.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    focusWeek(weeksRef.current, selected?.dataset.week ?? FIRST_WEEK);
  }, [autoFocus]);

  return (
    <div className="flex w-full flex-col gap-8" data-cy="week-calendar">
      <div className="flex items-center justify-between gap-8">
        <span className="pl-8 text-label-medium" aria-live="polite" data-cy="week-calendar-month">
          {month.format('MMMM YYYY')}
        </span>
        <div className="flex items-center gap-4">
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            iconButton
            showBackground={false}
            aria-label={t('statistics:weekPicker.previousMonth')}
            disabled={!canGoBack}
            onClick={() => stepMonth(-1)}
            data-cy="week-calendar-previous"
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            variant="tertiary"
            size="sm"
            iconButton
            showBackground={false}
            aria-label={t('statistics:weekPicker.nextMonth')}
            disabled={!canGoForward}
            onClick={() => stepMonth(1)}
            data-cy="week-calendar-next"
          >
            <ArrowDown />
          </Button>
        </div>
      </div>

      <div className={cx(GRID, 'text-label-small text-dark-secondary')} aria-hidden>
        <span>{t('statistics:weekPicker.weekNumber')}</span>
        {weekdays.map((weekday) => (
          <span key={weekday.key}>{weekday.label}</span>
        ))}
      </div>

      <ul ref={weeksRef} className="m-0 flex list-none flex-col gap-2 p-0" onKeyDown={handleKeyDown}>
        {weeks.map((week) => {
          const selected = week.key === selectedMonday;
          const selectable = isWeekSelectable(week, minDate, maxDate);
          const range = formatDateRange(week.key, week.days[6].format('YYYY-MM-DD'));

          return (
            <li key={week.key}>
              <button
                type="button"
                disabled={!selectable}
                aria-pressed={selected}
                aria-label={t('statistics:weekPicker.weekLabel', { week: week.weekNumber, range })}
                onClick={() => onSelect(getDateInWeek(week, month, minDate, maxDate))}
                data-cy="week-calendar-week"
                data-week={week.key}
                className={cx(
                  GRID,
                  'h-32 w-full rounded-utility text-small ring-ring focus-visible:outline-none focus-visible:ring',
                  selected && 'bg-vattjom-surface-primary font-bold text-vattjom-text-secondary',
                  !selected && selectable && 'text-dark-primary hover:bg-menu-item-surface-hover',
                  !selectable && 'cursor-not-allowed text-dark-disabled'
                )}
              >
                <span className={cx('text-label-small', !selected && selectable && 'text-dark-secondary')}>
                  {week.weekNumber}
                </span>
                {week.days.map((day) => (
                  <span
                    key={day.format('YYYY-MM-DD')}
                    className={cx(
                      !selected && selectable && !day.isSame(month, 'month') && 'text-dark-secondary',
                      day.isSame(today, 'day') && 'underline underline-offset-4'
                    )}
                  >
                    {day.date()}
                  </span>
                ))}
              </button>
            </li>
          );
        })}
      </ul>

      {canPickThisWeek && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setMonth(today.startOf('month'));
              onSelect(today.format('YYYY-MM-DD'));
            }}
            data-cy="week-calendar-this-week"
            className="rounded-utility px-8 py-4 text-small font-bold text-vattjom-surface-primary ring-ring hover:underline focus-visible:outline-none focus-visible:ring"
          >
            {t('statistics:weekPicker.thisWeek')}
          </button>
        </div>
      )}
    </div>
  );
};

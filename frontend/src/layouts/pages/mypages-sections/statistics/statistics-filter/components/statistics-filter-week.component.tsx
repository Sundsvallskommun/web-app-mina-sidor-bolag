'use client';

import { FormLabel } from '@sk-web-gui/react';
import dayjs from 'dayjs';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { getWeekNumber, getWeekYear } from '../statistics-filter.rules';
import { useStatisticsFilter, useStatisticsPeriod } from '../statistics-filter.store';
import { WeekCalendar } from './week-picker/week-calendar.component';
import { WeekPicker } from './week-picker/week-picker.component';

export interface StatisticsFilterWeekProps {
  size?: 'sm' | 'md';
  /** Shows the calendar directly instead of in a popup. Used where a popup would be cut off. */
  inline?: boolean;
}

export const StatisticsFilterWeek: React.FC<StatisticsFilterWeekProps> = ({ size = 'md', inline = false }) => {
  const { t } = useTranslation('statistics');
  const setDate = useStatisticsFilter((state) => state.setDate);
  const { date, fromDate } = useStatisticsPeriod();
  const labelId = useId();

  // Same limits as the other period fields: from the start of the year three years back, until today
  const min = dayjs().startOf('year').subtract(3, 'year').format('YYYY-MM-DD');
  const max = dayjs().format('YYYY-MM-DD');

  const selectedWeek = t('statistics:weekValue', {
    week: getWeekNumber(dayjs(fromDate)),
    year: getWeekYear(dayjs(fromDate)),
  });

  const handleChange = (pickedDate: string) => setDate(pickedDate, 'week');

  return (
    <div className="flex flex-col gap-8 w-full lg:pt-0">
      <FormLabel id={labelId} className="text-label-medium stats:text-label-small">
        {t('statistics:week')}
      </FormLabel>
      {inline ? (
        <div
          role="group"
          aria-labelledby={labelId}
          className="flex flex-col gap-8 rounded-utility border-1 border-input-field-outline bg-input-field-surface p-8"
        >
          <span className="px-4 text-input-medium" aria-live="polite" data-cy="week-select-value">
            {selectedWeek}
          </span>
          <WeekCalendar value={date} min={min} max={max} onSelect={handleChange} />
        </div>
      ) : (
        <WeekPicker
          value={date}
          min={min}
          max={max}
          onChange={handleChange}
          displayValue={selectedWeek}
          labelId={labelId}
          size={size}
        />
      )}
    </div>
  );
};

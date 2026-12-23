import { Dayjs } from 'dayjs';
import { getWeekNumber, getWeekYear, startOfWeek } from '../../statistics-filter.rules';

export interface CalendarWeek {
  /** The Monday as YYYY-MM-DD */
  key: string;
  /** Monday to Sunday */
  days: Dayjs[];
  weekNumber: number;
  weekYear: number;
}

/** The weeks that have at least one day in the month, each from Monday to Sunday */
export const getCalendarWeeks = (month: Dayjs): CalendarWeek[] => {
  const lastDay = month.endOf('month');
  const weeks: CalendarWeek[] = [];
  let monday = startOfWeek(month.startOf('month'));

  while (!monday.isAfter(lastDay, 'day')) {
    const start = monday;
    weeks.push({
      key: start.format('YYYY-MM-DD'),
      days: Array.from({ length: 7 }, (_, index) => start.add(index, 'day')),
      weekNumber: getWeekNumber(start),
      weekYear: getWeekYear(start),
    });
    monday = monday.add(7, 'day');
  }

  return weeks;
};

const isWithin = (day: Dayjs, min: Dayjs, max: Dayjs): boolean => !day.isBefore(min, 'day') && !day.isAfter(max, 'day');

/** A week can be picked when at least one of its days is within the limits */
export const isWeekSelectable = (week: CalendarWeek, min: Dayjs, max: Dayjs): boolean =>
  week.days.some((day) => isWithin(day, min, max));

/**
 * The date that stands for a picked week. It is always within the limits, and in the month that is shown when
 * possible, so that the calendar opens on the same month the next time.
 */
export const getDateInWeek = (week: CalendarWeek, month: Dayjs, min: Dayjs, max: Dayjs): string => {
  const allowed = week.days.filter((day) => isWithin(day, min, max));
  const day = allowed.find((candidate) => candidate.isSame(month, 'month')) ?? allowed[0] ?? week.days[0];
  return day.format('YYYY-MM-DD');
};

import {
  Aggregation,
  Data,
  MeasurementPoints,
  MeasurementSerie,
  MergedMeasurementPoints,
  MergedStatisticsMeasurementData,
  StatisticsMeasurementData,
  TemperatureMeasurementPoints,
} from '@interfaces/measurement-data';
import dayjs, { Dayjs } from 'dayjs';
import { InstalledBaseItem } from '@data-contracts/installedbase/data-contracts';
import { toFixedNumber } from '@utils/to-fixed-number';
import { TFunction } from 'i18next';
import { CORRECTED_USAGE_TYPE } from '@utils/normal-year';

export const handleMeasurementDataByMonthResponse = (
  data: Data,
  date: Dayjs
): { current: number; previous: number } => {
  const currentMonth = date.startOf('month');
  const previousMonth = date.subtract(1, 'year').startOf('month');

  const usageSeries =
    data.measurementSeries?.find((m) => {
      const type = m.measurementType?.toLowerCase();
      return type === 'energy' || (data.category === 'DISTRICT_COOLING' && type === 'flow');
    }) ?? {};

  const points = usageSeries?.measurementPoints ?? [];

  const valueForMonth = (month: Dayjs): number => {
    const point = points.find((p) => dayjs(p.timestamp).isSame(month, 'month'));
    return Math.round(point?.value ?? 0);
  };

  return {
    current: valueForMonth(currentMonth),
    previous: valueForMonth(previousMonth),
  };
};

export const measurementDataByMonthHandler =
  (date: Dayjs) =>
  (data: Data): { current: number; previous: number } =>
    handleMeasurementDataByMonthResponse(data, date);

/** The period the user asked for, as local dates (YYYY-MM-DD) */
export interface RequestedPeriod {
  fromDate: string;
  toDate: string;
}

/** A Monday to Sunday period. Its days are shown with their full date, since a week can span two months. */
export const isWeekPeriod = (fromDate?: string, toDate?: string): boolean =>
  !!fromDate && !!toDate && dayjs(toDate).startOf('day').diff(dayjs(fromDate).startOf('day'), 'day') === 6;

export const formatDateRange = (fromDate: string, toDate: string): string => {
  const from = dayjs(fromDate);
  const to = dayjs(toDate);
  let fromFormat = 'D MMMM YYYY';
  if (from.isSame(to, 'month')) fromFormat = 'D';
  else if (from.isSame(to, 'year')) fromFormat = 'D MMMM';
  return `${from.format(fromFormat)}–${to.format('D MMMM YYYY')}`.toLowerCase();
};

export const handleStatisticsMeasurementDataResponse: (
  data: Data,
  requestedPeriod?: RequestedPeriod
) => StatisticsMeasurementData = (data, requestedPeriod) => {
  const weekPeriod = isWeekPeriod(requestedPeriod?.fromDate, requestedPeriod?.toDate);
  const addTimestampToMeasurementPoint: (m: MeasurementPoints) => MeasurementPoints = (m) =>
    Object.assign(m, {
      chartTimestamp: formatMeasurementDates(m.timestamp ?? '', data.aggregateOn ?? '', weekPeriod),
    }) as MeasurementPoints;

  const addTimestamps: (series: MeasurementSerie) => void = (series: MeasurementSerie) => {
    series?.measurementPoints?.forEach(addTimestampToMeasurementPoint);
  };
  const addQuarterValues: (series: MeasurementSerie) => void = (series: MeasurementSerie) => {
    if (data.aggregateOn === Aggregation.QUARTER && series?.measurementPoints) {
      series.measurementPoints = groupQuartersByHour(series.measurementPoints);
    }
  };

  const groupQuartersByHour = (measurementPoints: MeasurementPoints[]) => {
    const newPoints: MeasurementPoints[] = [];
    for (let i = 0; i < measurementPoints.length; i += 4) {
      const quarterPoints = measurementPoints.slice(i, i + 4);
      const quarterValues = quarterPoints.map((point) => point.value ?? 0);
      const value = quarterValues.reduce((acc, v) => acc + v, 0);
      const timestamp = quarterPoints[0]?.timestamp;
      newPoints.push({
        value,
        values: quarterValues,
        timestamp,
        chartTimestamp: formatMeasurementDates(timestamp ?? '', Aggregation.QUARTER),
      });
    }
    return newPoints;
  };

  const filterPointsToRange: (series: MeasurementSerie) => void = (series) => {
    // Prefer the period the user asked for. The dates echoed by the API are the request boundaries, which for a
    // year are wider than the year itself. Trusting them lets a point from January next year through, which then
    // shows up as "jan" in the wrong year.
    const rangeFrom = requestedPeriod?.fromDate ?? data?.fromDate;
    const rangeTo = requestedPeriod ? requestedPeriod.toDate : data?.toDate;
    if (!rangeFrom || !series?.measurementPoints) {
      return;
    }
    // Compare on day boundaries so a date-only toDate (parsed as midnight) still covers the whole day.
    const from = dayjs(rangeFrom).startOf('day');
    const to = rangeTo ? dayjs(rangeTo).endOf('day') : undefined;
    // Sorted, since the order of the points is the order of the bars and the API gives no guarantee.
    series.measurementPoints = series.measurementPoints
      .filter((point) => {
        const timestamp = dayjs(point.timestamp);
        return !timestamp.isBefore(from) && !(to && timestamp.isAfter(to));
      })
      .sort((a, b) => dayjs(a.timestamp).valueOf() - dayjs(b.timestamp).valueOf());
  };

  const measurementData =
    data?.measurementSeries?.filter(
      (measurement) =>
        (measurement.unit === 'kWh' && measurement.measurementType !== CORRECTED_USAGE_TYPE) ||
        (data.category === 'DISTRICT_COOLING' && measurement.measurementType?.toLowerCase() === 'flow')
    ) ?? [];
  measurementData.forEach(filterPointsToRange);
  measurementData.forEach(addTimestamps);
  measurementData.forEach(addQuarterValues);

  const correctedUsageData =
    data?.measurementSeries?.filter((measurement) => measurement.measurementType === CORRECTED_USAGE_TYPE) ?? [];
  correctedUsageData.forEach(filterPointsToRange);

  const peakHourUsage =
    data?.measurementSeries?.filter((measurement) => measurement.measurementType === 'Peakhourusage') ?? [];
  peakHourUsage.forEach(filterPointsToRange);
  peakHourUsage.forEach(addTimestamps);

  const temperatureData =
    data?.measurementSeries?.filter((measurement) => measurement.measurementType === 'outdoor_temperature') ?? [];
  temperatureData.forEach(filterPointsToRange);
  temperatureData.forEach(addTimestamps);

  temperatureData.forEach((series) =>
    series.measurementPoints?.forEach((measurement) =>
      measurement.value ? toFixedNumber(measurement.value ?? 0, 2) : undefined
    )
  );

  return {
    category: data?.category,
    formattedDate: getFormattedDate(
      data?.aggregateOn,
      requestedPeriod?.fromDate ?? data.fromDate,
      weekPeriod ? requestedPeriod?.toDate : undefined
    ),
    aggregatedOn: data?.aggregateOn,
    measurementData: measurementData,
    correctedUsageData: correctedUsageData,
    peakHourUsage: peakHourUsage,
    temperatureData: temperatureData,
    totalConsumption: calculateTotalConsumption(measurementData),
    peakConsumptionValue: calculateHighestValue(data?.aggregateOn, measurementData),
    averageConsumption: calculateAverageConsumption(measurementData),
    peakEffectValue: calculateHighestValue(data?.aggregateOn, peakHourUsage),
    unit: formatUnit(measurementData[0]?.unit),
  };
};

export const statisticsMeasurementDataHandler = (data: Data, requestedPeriod?: RequestedPeriod) =>
  handleStatisticsMeasurementDataResponse(data, requestedPeriod);

export const getAddressesFromFacilities = (
  facilities: InstalledBaseItem[] | undefined,
  facilityIds: string[] | undefined
): string[] => {
  const ids = new Set(facilityIds ?? []);
  const streets = (facilities ?? [])
    .filter((facility) => facility?.facilityId && ids.has(facility.facilityId))
    .map((facility) => facility?.address?.street)
    .filter((street): street is string => !!street);
  return Array.from(new Set(streets));
};

export const calculateYearDifference = (current: number | undefined, previous: number | undefined) => {
  return current && previous ? Math.round(((previous - current) / previous) * 100) : false;
};

export const formatMeasurementDates = (date: string, aggregation: string, weekPeriod = false) => {
  switch (aggregation) {
    case 'QUARTER':
    case 'HOUR':
      return dayjs(date).format('HH').toLowerCase();
    case 'DAY':
      return dayjs(date)
        .format(weekPeriod ? 'D MMMM' : 'D')
        .toLowerCase();
    case 'MONTH':
      return dayjs(date).format('MMM').toLowerCase();
    case '':
      return 'Saknas';
  }
};

export const calculateTotalConsumption = (measurementData: MeasurementSerie[] | undefined) => {
  if (measurementData?.[0]?.measurementPoints) {
    return Math.round(
      measurementData[0]?.measurementPoints?.reduce((accumulator, currentValue) => {
        return currentValue.value ? accumulator + currentValue?.value : accumulator;
      }, 0)
    );
  } else {
    return 0;
  }
};

export const calculateHighestValue = (aggregateOn?: Aggregation, measurementData: MeasurementSerie[] = []) => {
  const points = measurementData[0]?.measurementPoints ?? [];

  if (!points.length) {
    return { value: 0, timestamp: '' };
  }

  return aggregateOn === Aggregation.QUARTER
    ? calculateHighestQuarterValue(points)
    : calculateHighestRegularValue(points, aggregateOn);
};

const calculateHighestQuarterValue = (points: MeasurementPoints[]) => {
  const quarterValues = points.flatMap((point) => point.values ?? []);

  if (quarterValues.length === 0) {
    return { value: 0, timestamp: '' };
  }

  const maxValue = Math.max(...quarterValues);
  const maxPoint = points.find((point) => point.values?.includes(maxValue));
  const maxIndex = maxPoint?.values?.indexOf(maxValue) ?? 0;

  const baseTime = dayjs(maxPoint?.timestamp);
  const startTime = baseTime.add(maxIndex * 15, 'minute').format();
  const endTime = baseTime.add((maxIndex + 1) * 15, 'minute').format();

  return {
    value: toFixedNumber(maxValue, 2),
    timestamp: `${formatHighestValueDate(Aggregation.QUARTER, startTime)} – ${formatHighestValueDate(Aggregation.QUARTER, endTime)}`,
  };
};

const calculateHighestRegularValue = (points: MeasurementPoints[], aggregateOn?: Aggregation) => {
  const maxValue = Math.max(...points.map((p) => p.value ?? 0));
  const maxPoint = points.find((p) => p.value === maxValue);

  return {
    value: toFixedNumber(maxValue, 2),
    timestamp: formatHighestValueDate(aggregateOn, maxPoint?.timestamp),
  };
};

export const formatHighestValueDate = (aggregateOn?: Aggregation, timestamp?: string) => {
  if (!timestamp) return 'Saknas';
  switch (aggregateOn) {
    case Aggregation.QUARTER:
    case Aggregation.HOUR:
      return dayjs(timestamp).format('HH:mm');
    case Aggregation.DAY:
      return dayjs(timestamp).format('D MMM').toLowerCase();
    case Aggregation.MONTH:
      return dayjs(timestamp).format('MMMM');
    default:
      return 'Saknas';
  }
};

export const calculateAverageConsumption = (measurementData: MeasurementSerie[]) => {
  if (measurementData?.[0]?.measurementPoints) {
    const points = measurementData[0]?.measurementPoints ?? [];

    const sum = points.reduce((accumulator, currentValue) => {
      return currentValue.value ? accumulator + currentValue?.value : accumulator;
    }, 0);

    // If the data is aggregated by quarter
    if (points.length && points[0].values?.length === 4) {
      const count = points.length * points[0].values.length;
      return Math.round(sum / count);
    }

    return Math.round(sum / measurementData[0]?.measurementPoints.length);
  } else {
    return 0;
  }
};

export const getFormattedDate = (aggregation?: Aggregation, fromDate?: string, toDate?: string) => {
  if (!fromDate) return 'Datum saknas';
  switch (aggregation) {
    case Aggregation.QUARTER:
    case Aggregation.HOUR:
      return dayjs(fromDate).format('D MMMM YYYY').toLowerCase();
    case Aggregation.DAY:
      return toDate ? formatDateRange(fromDate, toDate) : dayjs(fromDate).format('MMMM YYYY').toLowerCase();
    case Aggregation.MONTH:
      return dayjs(fromDate).format('YYYY');
    default:
      return 'Datum saknas';
  }
};

export const translateAggregateOn = (aggregateOn?: Aggregation, t?: TFunction) => {
  switch (aggregateOn) {
    case Aggregation.QUARTER:
      return t ? t('statistics:quarter').toLocaleLowerCase() : 'kvart';
    case Aggregation.HOUR:
      return t ? t('statistics:hour').toLocaleLowerCase() : 'timme';
    case Aggregation.DAY:
      return t ? t('statistics:day').toLocaleLowerCase() : 'dag';
    case Aggregation.MONTH:
      return t ? t('statistics:month').toLocaleLowerCase() : 'månad';
    default:
      return '';
  }
};

const getDataLength = (aggregation: string, fromDate: string, weekPeriod = false) => {
  switch (aggregation) {
    case Aggregation.HOUR:
      return 24;
    case Aggregation.DAY:
      return weekPeriod ? 7 : dayjs(fromDate).daysInMonth();
    case Aggregation.MONTH:
      return 12;
    default:
      return 0;
  }
};

const getCurrentDate = (index: number, fromDate: string, aggregation: string, weekPeriod = false) => {
  const oldDate = dayjs(fromDate);
  switch (aggregation) {
    case Aggregation.HOUR:
      return `${oldDate.format('YYYY-MM-DD')}T${index < 10 ? '0' + index : index}:00:00`;
    case Aggregation.DAY:
      return `${(weekPeriod ? oldDate : oldDate.startOf('month')).add(index, 'day').format('YYYY-MM-DD')}T00:00:00`;
    case Aggregation.MONTH:
      return `${oldDate.startOf('year').add(index, 'month').format('YYYY-MM-DD')}T00:00:00`;
    default:
      return '';
  }
};
const getDateFindFormat = (aggregation: string, weekPeriod = false) => {
  switch (aggregation) {
    case Aggregation.HOUR:
      return 'HH';
    case Aggregation.DAY:
      return weekPeriod ? 'MM-DD' : 'DD';
    case Aggregation.MONTH:
      return 'MM';
    default:
      return 'DD';
  }
};

export const mergeMeasurementDataSets = (
  current: StatisticsMeasurementData,
  previous: StatisticsMeasurementData,
  fromDate: string,
  toDate?: string
): MergedStatisticsMeasurementData | undefined => {
  const aggregation = current.aggregatedOn;
  if (!fromDate || !aggregation) {
    return;
  }

  const hasPoints = (data: StatisticsMeasurementData) => !!data.measurementData?.[0]?.measurementPoints?.length;
  if (!hasPoints(current) && !hasPoints(previous)) {
    return;
  }

  const weekPeriod = isWeekPeriod(fromDate, toDate);
  const array = Array.from(new Array(getDataLength(aggregation, fromDate, weekPeriod)));

  const measurementPoints: MergedMeasurementPoints[] = array.map((_, index) => {
    const currentDate = getCurrentDate(index, fromDate, aggregation, weekPeriod);
    const format = getDateFindFormat(aggregation, weekPeriod);

    const currentMeasurement = current.measurementData?.[0]?.measurementPoints?.find(
      (point) => dayjs(point.timestamp).format(format) === dayjs(currentDate).format(format)
    );
    const previousMeasurement = previous.measurementData?.[0]?.measurementPoints?.find(
      (point) => dayjs(point.timestamp).format(format) === dayjs(currentDate).format(format)
    );
    const { value, ...rest } = currentMeasurement || {};
    return {
      ...rest,
      timestamp: currentDate,
      chartTimestamp: formatMeasurementDates(currentDate, aggregation, weekPeriod),
      value: value ?? 0,
      previousValue: previousMeasurement?.value ?? 0,
    };
  });

  if (current && measurementPoints?.length > 0) {
    return {
      ...current,
      measurementData: [
        {
          ...current.measurementData?.[0],
          measurementPoints,
        },
      ],
      previousTemperatureData: previous.temperatureData,
    };
  }
};

export const fillChartPeriod = <T extends StatisticsMeasurementData | MergedStatisticsMeasurementData>(
  data: T,
  fromDate: string,
  toDate?: string
): T => {
  const aggregation = data.aggregatedOn;
  const series = data.measurementData?.[0];
  if (!aggregation || !fromDate || !series) {
    return data;
  }

  const slotAggregation = aggregation === Aggregation.QUARTER ? Aggregation.HOUR : aggregation;
  const weekPeriod = isWeekPeriod(fromDate, toDate);
  const length = getDataLength(slotAggregation, fromDate, weekPeriod);
  if (!length) {
    return data;
  }

  const format = getDateFindFormat(slotAggregation, weekPeriod);
  const points: Array<MeasurementPoints | MergedMeasurementPoints> = series.measurementPoints ?? [];
  const existingSlots = new Set(points.map((point) => dayjs(point.timestamp).format(format)));

  const missingPoints = Array.from({ length }, (_, index) =>
    getCurrentDate(index, fromDate, slotAggregation, weekPeriod)
  )
    .filter((timestamp) => !existingSlots.has(dayjs(timestamp).format(format)))
    .map((timestamp) => ({
      timestamp,
      chartTimestamp: formatMeasurementDates(timestamp, aggregation, weekPeriod),
      value: 0,
      ...(aggregation === Aggregation.QUARTER ? { values: new Array(4).fill(0) } : {}),
    }));

  if (!missingPoints.length) {
    return data;
  }

  const measurementPoints = [...points, ...missingPoints].sort(
    (a, b) => dayjs(a.timestamp).valueOf() - dayjs(b.timestamp).valueOf()
  );

  return { ...data, measurementData: [{ ...series, measurementPoints }] } as T;
};

/**
 * Keeps the value of the highest point and removes the values of the others. The points themselves are kept, so
 * the chart still has every period on its axis. Points that share the highest value are all kept.
 */
export const keepHighestValue = <T extends { value?: number }>(points: T[]): T[] => {
  const values = points.map((point) => point.value).filter((value): value is number => value !== undefined);
  if (!values.length) {
    return points;
  }
  const highest = Math.max(...values);
  return points.map((point) => (point.value === highest ? point : { ...point, value: undefined }));
};

export const mergeCorrectedUsageDataSets = (
  current: StatisticsMeasurementData,
  fromDate: string
): MergedStatisticsMeasurementData | undefined =>
  mergeMeasurementDataSets(
    current,
    { ...current, measurementData: current.correctedUsageData, temperatureData: undefined },
    fromDate
  );

const temperatureMatchFormat: Partial<Record<Aggregation, string>> = {
  [Aggregation.QUARTER]: 'MM-DD HH',
  [Aggregation.HOUR]: 'MM-DD HH',
  [Aggregation.DAY]: 'MM-DD',
  [Aggregation.MONTH]: 'MM',
};

const hasTemperaturePoints = (series: MeasurementSerie[] | undefined) => !!series?.[0]?.measurementPoints?.length;

export const canShowTemperature = (data: StatisticsMeasurementData | MergedStatisticsMeasurementData | undefined) =>
  !!data?.aggregatedOn &&
  !!temperatureMatchFormat[data.aggregatedOn] &&
  (hasTemperaturePoints(data.temperatureData) ||
    ('previousTemperatureData' in data && hasTemperaturePoints(data.previousTemperatureData)));

export const findTemperature = (
  series: MeasurementSerie[] | undefined,
  timestamp: string | undefined,
  format: string
) =>
  series?.[0]?.measurementPoints?.find((t) => dayjs(t.timestamp).format(format) === dayjs(timestamp).format(format))
    ?.value;

export const addTemperatureToMeasurementPoints = (
  data: StatisticsMeasurementData | MergedStatisticsMeasurementData
): TemperatureMeasurementPoints[] => {
  const points = data.measurementData?.[0]?.measurementPoints ?? [];
  const format = data.aggregatedOn && temperatureMatchFormat[data.aggregatedOn];
  if (!format) {
    return points;
  }

  const previousTemperatureData = 'previousTemperatureData' in data ? data.previousTemperatureData : undefined;

  return points.map((point) => ({
    ...point,
    temperature: findTemperature(data.temperatureData, point.timestamp, format),
    previousTemperature: findTemperature(previousTemperatureData, point.timestamp, format),
  }));
};

const formatUnit = (unit?: string) => {
  if (unit?.toLowerCase() === 'm3') {
    return 'm³';
  }
  return unit ?? 'kWh';
};

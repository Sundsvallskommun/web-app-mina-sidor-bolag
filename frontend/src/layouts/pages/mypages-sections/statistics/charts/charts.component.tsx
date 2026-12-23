import React, { useMemo, useState } from 'react';
import Consumption from '@layouts/pages/mypages-sections/statistics/charts/consumption/consumption.component';
import { Button, Icon } from '@sk-web-gui/react';
import {
  mergeCorrectedUsageDataSets,
  mergeMeasurementDataSets,
  statisticsMeasurementDataHandler,
} from '@services/measurement-data-service';
import { isNormalYear } from '@utils/normal-year';
import { useApi } from '@services/api-service';
import dayjs from 'dayjs';
import { AgreementData } from '@interfaces/agreement';
import { Aggregation, Category, Data } from '@interfaces/measurement-data';
import { ExportStatisticsButton } from '@layouts/pages/mypages-sections/statistics/export-statistics-button/export-statistics-button.component';
import { OnlyTrade } from '../../overview/consumption/only-trade.component';
import { EventLog } from '@layouts/pages/mypages-sections/statistics/event-log/event-log.component';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { StatisticsFilter } from '@layouts/pages/mypages-sections/statistics/statistics-filter/statistics-filter.component';
import {
  useSelectedAddresses,
  useStatisticsCategory,
  useStatisticsFilter,
  useStatisticsPeriod,
} from '@layouts/pages/mypages-sections/statistics/statistics-filter/statistics-filter.store';

export interface ChartsProps {
  readonly allAgreements: AgreementData;
  readonly isAllAgreementsDone: boolean;
  readonly allAgreementsCurrentPage: number;
  readonly allAgreementsTotalPages: number;
}

// The year view is requested with UTC boundaries, which are an hour off from the local year, and the API has left
// out months at the edges of the window. Asking for a month extra on each side makes sure the whole year is inside
// it. The extra months are dropped again when the response is filtered on the selected period.
const YEAR_VIEW_PADDING_MONTHS = 1;

const formatRequestBoundary = (date: dayjs.Dayjs, edge: 'start' | 'end', utcBoundaries: boolean): string => {
  if (utcBoundaries) {
    const padded =
      edge === 'start' ? date.subtract(YEAR_VIEW_PADDING_MONTHS, 'month') : date.add(YEAR_VIEW_PADDING_MONTHS, 'month');
    const utcDay = dayjs.utc(padded.format('YYYY-MM-DD'));
    const bounded = edge === 'start' ? utcDay.startOf('date') : utcDay.endOf('date');
    return bounded.format('YYYY-MM-DDTHH:mm:ss[Z]');
  }
  const bounded = edge === 'start' ? date.startOf('date') : date.endOf('date');
  return bounded.format();
};

export default function Charts({
  allAgreements,
  isAllAgreementsDone,
  allAgreementsCurrentPage,
  allAgreementsTotalPages,
}: ChartsProps) {
  const facilities = useStatisticsFilter((state) => state.facilities);
  const facilityIds = useStatisticsFilter((state) => state.facilityIds);
  const facilityType = useStatisticsFilter((state) => state.facilityType);
  const year = useStatisticsFilter((state) => state.compareYear);
  const isHourQuarter = useStatisticsFilter((state) => state.isHourQuarter);
  const { fromDate, toDate, year: periodYear } = useStatisticsPeriod();
  const categoryParam = useStatisticsCategory();
  const selectedAddresses = useSelectedAddresses();
  const normalYearComparison = isNormalYear(year);
  const [showEventLog, setShowEventLog] = useState<boolean>(false);
  const { t } = useTranslation(['event', 'statistics']);

  const aggregateOnParam = useMemo(() => {
    const difference = dayjs(toDate).diff(fromDate, 'days');

    let aggregationType = Aggregation.MONTH;
    if (difference < 2 && isHourQuarter && categoryParam === Category.ELECTRICITY)
      aggregationType = Aggregation.QUARTER;
    else if (difference < 2) aggregationType = Aggregation.HOUR;
    else if (difference < 31) aggregationType = Aggregation.DAY;

    return aggregationType;
  }, [fromDate, toDate, isHourQuarter, categoryParam]);

  const useUtcBoundaries = aggregateOnParam === Aggregation.MONTH;

  const fromDateParam = useMemo(() => {
    return formatRequestBoundary(dayjs(fromDate), 'start', useUtcBoundaries);
  }, [fromDate, useUtcBoundaries]);
  const toDateParam = useMemo(() => {
    return formatRequestBoundary(dayjs(toDate), 'end', useUtcBoundaries);
  }, [toDate, useUtcBoundaries]);
  // Both ends are shifted by the same number of years, counted from the year the period belongs to. A week over
  // New Year has days in two years, and shifting each end on its own year would put the end before the start.
  const yearsToCompareYear = Number.parseInt(periodYear) - Number.parseInt(year);
  const fromDatePreviousParam = useMemo(() => {
    return formatRequestBoundary(dayjs(fromDate).subtract(yearsToCompareYear, 'year'), 'start', useUtcBoundaries);
  }, [fromDate, yearsToCompareYear, useUtcBoundaries]);
  const toDatePreviousParam = useMemo(() => {
    return formatRequestBoundary(dayjs(toDate).subtract(yearsToCompareYear, 'year'), 'end', useUtcBoundaries);
  }, [toDate, yearsToCompareYear, useUtcBoundaries]);

  // The selected period shifted to the comparison year, as local dates
  const previousPeriod = useMemo(() => {
    const shiftToCompareYear = (date: string) => dayjs(date).subtract(yearsToCompareYear, 'year').format('YYYY-MM-DD');
    return { fromDate: shiftToCompareYear(fromDate), toDate: shiftToCompareYear(toDate) };
  }, [fromDate, toDate, yearsToCompareYear]);

  const buildParamsString = (
    categoryParam: string,
    facilityIds: string[],
    fromDate: string,
    toDate: string,
    aggregateOn: string
  ) => {
    const params = new URLSearchParams();
    params.set('category', categoryParam ?? '');
    facilityIds.forEach((id) => params.append('facilityIds', id));
    params.set('fromDate', fromDate);
    params.set('toDate', toDate);
    params.set('aggregateOn', aggregateOn);
    if (facilityIds.length > 1) {
      params.set('display', 'ONLYAGGREGATED');
    }
    return params.toString();
  };

  const paramsString = useMemo(
    () => buildParamsString(categoryParam, facilityIds ?? [], fromDateParam, toDateParam, aggregateOnParam),
    [categoryParam, facilityIds, fromDateParam, toDateParam, aggregateOnParam]
  );

  const paramsPreviousString = useMemo(
    () =>
      buildParamsString(categoryParam, facilityIds ?? [], fromDatePreviousParam, toDatePreviousParam, aggregateOnParam),
    [categoryParam, facilityIds, fromDatePreviousParam, toDatePreviousParam, aggregateOnParam]
  );

  const { data: measurementData, isFetching: isFetchingMeasurementData } = useApi({
    url: `/measurementdata?${paramsString}`,
    method: 'get',
    dataHandler: (data: Data) => statisticsMeasurementDataHandler(data, { fromDate, toDate }),
    queryKey: ['statistics', facilityIds, paramsString],
    queryOptions: {
      enabled:
        !!facilityIds?.length &&
        !!toDate &&
        !!fromDate &&
        paramsString.includes('category=') &&
        paramsString.includes('aggregateOn='),
    },
  });

  const { data: previousMeasurementData, isFetching: isPreviousFetching } = useApi({
    url: `/measurementdata?${paramsPreviousString}`,
    method: 'get',
    dataHandler: (data: Data) => statisticsMeasurementDataHandler(data, previousPeriod),
    queryKey: ['previousStatistics', year, paramsPreviousString],
    queryOptions: {
      enabled: !!year && !normalYearComparison,
    },
  });

  // A facility without a net agreement only has trade (no measurement data). Only decided once all agreements are loaded.
  const onlyTrade = useMemo(() => {
    if (!facilityIds.length || !isAllAgreementsDone) return false;
    if (categoryParam === Category.DISTRICT_HEATING || categoryParam === Category.DISTRICT_COOLING) return false;
    return !Object.values(allAgreements ?? {})
      .flat()
      .some((agreement) => facilityIds.includes(agreement.facilityId) && agreement.category.code === 'ELECTRICITY');
  }, [facilityIds, categoryParam, allAgreements, isAllAgreementsDone]);

  const mergedMeasurementData = useMemo(() => {
    if (measurementData && normalYearComparison) {
      return mergeCorrectedUsageDataSets(measurementData, fromDate);
    }
    if (measurementData && previousMeasurementData) {
      return mergeMeasurementDataSets(measurementData, previousMeasurementData, fromDate, toDate);
    }
    return undefined;
  }, [measurementData, previousMeasurementData, normalYearComparison, fromDate, toDate]);

  const formattedDate = (mergedMeasurementData ?? measurementData)?.formattedDate;
  const comparisonYear = year && !normalYearComparison && !isFetchingMeasurementData ? ` och ${year}` : '';
  const period = formattedDate ? `${formattedDate}${comparisonYear}` : '';
  const periodAndAddress = [period, selectedAddresses.join(', ')].filter(Boolean).join(', ');
  const isOnlyTradeFacility =
    onlyTrade && facilityIds.length === 1 && facilities.some((f) => f.facilityId === facilityIds[0]);

  return (
    <>
      <div className="mt-24 stats:bg-background-content stats:rounded-cards stats:shadow-50 stats:py-40 stats:px-20 lg:px-32">
        <h2 className="text-h4-md stats:hidden">
          {t('statistics:overview.titleWithType', { facilityType: facilityType?.toLowerCase() ?? '' })}
        </h2>
        <h2 className="text-h4-lg hidden stats:block mb-32">{t('statistics:overview.title')}</h2>

        <p className="stats:hidden first-letter:uppercase">{periodAndAddress}</p>

        <div className="stats:block hidden">
          <StatisticsFilter
            allAgreements={{
              isDone: isAllAgreementsDone,
              currentPage: allAgreementsCurrentPage,
              totalPages: allAgreementsTotalPages,
            }}
          />
        </div>

        {isOnlyTradeFacility ? (
          <div className="flex justify-center items-center">
            <OnlyTrade
              key={`handel-facility-${facilityIds[0]}`}
              facility={facilities.find((f) => f.facilityId === facilityIds[0])}
            />
          </div>
        ) : (
          <Consumption
            data={mergedMeasurementData ?? measurementData}
            addresses={selectedAddresses}
            isFetching={isFetchingMeasurementData}
            isPreviousFetching={isPreviousFetching}
          />
        )}
      </div>

      {!isOnlyTradeFacility && (
        <>
          <div className="mt-40 flex items-start lg:flex-row flex-col gap-24">
            <ExportStatisticsButton
              data={mergedMeasurementData ?? measurementData}
              isFetching={isFetchingMeasurementData}
            />
            <Button
              variant="ghost"
              rightIcon={showEventLog ? <Icon icon={<ChevronUp />} /> : <Icon icon={<ChevronDown />} />}
              onClick={() => (showEventLog ? setShowEventLog(false) : setShowEventLog(true))}
              size="md"
              data-cy="event-log-toggle"
            >
              {showEventLog ? t('event:hideExports') : t('event:showExports')}
            </Button>
          </div>

          {showEventLog && <EventLog />}
        </>
      )}
    </>
  );
}

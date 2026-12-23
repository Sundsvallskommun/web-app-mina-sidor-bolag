import React from 'react';
import dayjs from 'dayjs';
import { useTranslation } from 'react-i18next';
import { Aggregation, Months } from '@interfaces/measurement-data';
import { chartColors } from '@utils/chart-colors.const';
import { isNormalYear } from '@utils/normal-year';
import { makeMask } from './mask.component';

const LOCALE = 'se';
const UNIT_CONSUMPTION = 'kWh';
const UNIT_TEMPERATURE = '°C';
const PAYLOAD_NAMES = {
  CURRENT: 'value',
  PREVIOUS: 'previousValue',
  TEMPERATURE: 'temperature',
  PREVIOUS_TEMPERATURE: 'previousTemperature',
} as const;

type PayloadItem = {
  value: number;
  payload: { previousValue?: number; timestamp?: string };
  name: string;
};

interface CustomTooltipProps {
  active?: boolean;
  payload?: PayloadItem[];
  label?: keyof typeof Months;
  fromDate: string;
  /** The year the shown period belongs to. Defaults to the year of fromDate. */
  currentYear?: string;
  year?: string;
  isConsumption: boolean;
  aggregatedOn?: Aggregation;
  isDarkMode?: boolean;
  unit?: string;
}

// Helper functions
const getUnit = (isConsumption: boolean, unit?: string) =>
  isConsumption ? (unit ?? UNIT_CONSUMPTION) : UNIT_TEMPERATURE;

const formatNumber = (value: number) =>
  new Intl.NumberFormat(LOCALE, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  }).format(value);

const formatDateLabel = (
  aggregatedOn: Aggregation | undefined,
  fromDate: string,
  label: keyof typeof Months | undefined,
  timestamp?: string
) => {
  switch (aggregatedOn) {
    case Aggregation.QUARTER:
    case Aggregation.HOUR:
      return (
        <strong>
          {dayjs(fromDate).format('D MMMM').toLowerCase()} kl {String(label)}.00
        </strong>
      );
    case Aggregation.DAY:
      // The date of the bar itself, since a week can span two months
      return (
        <strong>
          {timestamp
            ? dayjs(timestamp).format('D MMMM').toLowerCase()
            : `${label} ${dayjs(fromDate).format('MMMM').toLowerCase()}`}
        </strong>
      );
    case Aggregation.MONTH:
      return <strong>{label && Months[label]}</strong>;
    default:
      return null;
  }
};

interface QuarterTooltipProps {
  fromDate: string;
  label?: keyof typeof Months;
  payload: PayloadItem[];
  unit: string;
  isDarkMode: boolean;
}

const isTemperatureItem = (item: PayloadItem) =>
  item.name === PAYLOAD_NAMES.TEMPERATURE || item.name === PAYLOAD_NAMES.PREVIOUS_TEMPERATURE;

const legendTeckShape = (props: { index: number; isDarkMode: boolean; maskId?: string }) => {
  const stroked = true;
  const width = 14;
  const height = 14;
  const radius = 2;
  const stripSize = 2;
  const maskSize = 1;
  const strokeWidth = stroked && width > 4 ? 1 : 0;

  const fill = props.isDarkMode ? chartColors.stackBar.dark[props.index] : chartColors.stackBar.light[props.index];
  const stroke = props.isDarkMode
    ? chartColors.stackBar.borderDark[props.index]
    : chartColors.stackBar.borderLight[props.index];

  return (
    <svg width={width} height={height} style={{ marginRight: '8px', verticalAlign: 'middle' }}>
      {props.maskId && makeMask(props.maskId, stripSize, maskSize)}
      <rect
        mask={props.maskId ? `url(#${props.maskId})` : ''}
        x={0}
        y={0}
        width={width}
        height={height - strokeWidth}
        rx={radius}
        ry={radius}
        fill={fill}
        stroke={stroke}
        strokeWidth={strokeWidth}
      />
    </svg>
  );
};

const QuarterTooltip: React.FC<QuarterTooltipProps> = ({ fromDate, label, payload, unit, isDarkMode }) => {
  const { t } = useTranslation('statistics');
  const temperatureItem = payload.find((p) => p.name === PAYLOAD_NAMES.TEMPERATURE);

  const items = payload
    .filter((item) => !isTemperatureItem(item))
    .map((item, index) => {
      const fromMin = dayjs(item.payload.timestamp)
        .add(index * 15, 'minute')
        .format('HH.mm');
      const toMin = dayjs(item.payload.timestamp)
        .add((index + 1) * 15, 'minute')
        .format('HH.mm');
      return (
        <div key={'quarter-tooltip-item-' + index} className="flex flex-row items-center">
          <div className="h-18 m-0 flex items-center flex-row">
            {legendTeckShape({
              index,
              isDarkMode: isDarkMode ?? false,
              maskId: index === 1 ? 'tool-mask' : undefined,
            })}
          </div>
          <div className="h-18 ml-4 flex items-center">
            <span>
              <b>
                {fromMin}–{toMin}:
              </b>{' '}
              {formatNumber(item.value)} {unit}
            </span>
          </div>
        </div>
      );
    });

  const reversedItems = [...items].reverse();

  return (
    <div className="flex flex-col gap-8 justify-evenly shadow-100 rounded-utility px-16 py-10 bg-background-content text-small">
      {formatDateLabel(Aggregation.QUARTER, fromDate, label)}
      {reversedItems}
      {temperatureItem?.value !== undefined && (
        <div className="h-18 flex items-center">
          <span>
            <b>{t('statistics:temperature.title')}:</b> {formatNumber(temperatureItem.value)} {UNIT_TEMPERATURE}
          </span>
        </div>
      )}
    </div>
  );
};

interface StandardTooltipProps {
  fromDate: string;
  label?: keyof typeof Months;
  aggregatedOn?: Aggregation;
  payload: PayloadItem[];
  unit: string;
  currentYear?: string;
  year?: string;
}

const StandardTooltip: React.FC<StandardTooltipProps> = ({
  fromDate,
  label,
  aggregatedOn,
  payload,
  unit,
  currentYear,
  year,
}) => {
  const { t } = useTranslation('statistics');
  const normalYear = isNormalYear(year);

  const periodYear = currentYear ?? dayjs(fromDate).format('YYYY');
  const timestamp = payload[0]?.payload.timestamp;
  // A week can span two years, so a day is labelled with its own year
  const barYear = aggregatedOn === Aggregation.DAY && timestamp ? dayjs(timestamp).format('YYYY') : periodYear;
  const yearOffset = Number.parseInt(barYear) - Number.parseInt(periodYear);

  const currentLabel = normalYear ? t('statistics:consumption.totalConsumption') : barYear;
  const compareYearLabel = year ? String(Number.parseInt(year) + yearOffset) : null;
  const comparisonLabel = normalYear ? t('statistics:consumption.correctedConsumption') : compareYearLabel;

  const currentValueItem = payload.find((p) => p.name === PAYLOAD_NAMES.CURRENT);
  const previousValueItem = payload.find((p) => p.name === PAYLOAD_NAMES.PREVIOUS);
  const temperatureItem = payload.find((p) => p.name === PAYLOAD_NAMES.TEMPERATURE);
  const previousTemperatureItem = payload.find((p) => p.name === PAYLOAD_NAMES.PREVIOUS_TEMPERATURE);

  const temperatureTitle = t('statistics:temperature.title');
  const currentTemperatureLabel = previousTemperatureItem ? `${temperatureTitle} ${currentLabel}` : temperatureTitle;

  return (
    <div className="shadow-100 rounded-utility px-16 py-10 bg-background-content text-small">
      {formatDateLabel(aggregatedOn, fromDate, label, timestamp)}

      <div className="[&>p]:my-2">
        {currentValueItem && (
          <p>
            <strong>{currentLabel}:</strong> {formatNumber(currentValueItem.value)} {unit}
          </p>
        )}

        {comparisonLabel && previousValueItem && (
          <p>
            <strong>{comparisonLabel}:</strong> {formatNumber(previousValueItem.payload.previousValue ?? 0)} {unit}
          </p>
        )}

        {temperatureItem?.value !== undefined && (
          <p>
            <strong>{currentTemperatureLabel}:</strong> {formatNumber(temperatureItem.value)} {UNIT_TEMPERATURE}
          </p>
        )}

        {previousTemperatureItem?.value !== undefined && (
          <p>
            <strong>
              {temperatureTitle} {comparisonLabel}:
            </strong>{' '}
            {formatNumber(previousTemperatureItem.value)} {UNIT_TEMPERATURE}
          </p>
        )}
      </div>
    </div>
  );
};

// Main component
export default function CustomTooltip({
  active,
  payload,
  label,
  fromDate,
  currentYear,
  year,
  isConsumption,
  aggregatedOn,
  isDarkMode,
  unit,
}: CustomTooltipProps) {
  if (!active || !payload?.length) {
    return null;
  }

  const toolTipUnit = getUnit(isConsumption, unit);

  if (aggregatedOn === Aggregation.QUARTER) {
    return (
      <QuarterTooltip
        fromDate={fromDate}
        label={label}
        payload={payload}
        unit={toolTipUnit}
        isDarkMode={isDarkMode ?? false}
      />
    );
  }

  return (
    <StandardTooltip
      fromDate={fromDate}
      label={label}
      aggregatedOn={aggregatedOn}
      payload={payload}
      unit={toolTipUnit}
      currentYear={currentYear}
      year={year}
    />
  );
}

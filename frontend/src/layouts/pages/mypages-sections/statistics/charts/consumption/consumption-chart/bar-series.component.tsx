'use client';

import { Bar, BarShapeProps, matchByDataKey, Rectangle, useActiveTooltipLabel, useIsTooltipActive } from 'recharts';
import { chartColors } from '@utils/chart-colors.const';
import { makeMask } from '../../mask.component';

interface ChartBarShapeStyle {
  fill: string;
  stroke: string;
  radius: number | [number, number, number, number];
  maskId?: string;
  // Stacked segments: space left above each segment. Thin segments also drop their stroke.
  stackGap?: number;
  dimInactive?: boolean;
  borderWidth?: number;
  // Leaves out the border along the baseline, so the bar stands open on the x-axis
  openBottom?: boolean;
}

// Left side, rounded top and right side of a bar, without the bottom edge
const getOpenBottomOutline = (x: number, y: number, width: number, height: number, topRadius: number): string => {
  const r = Math.max(0, Math.min(topRadius, width / 2, height));
  const right = x + width;
  const bottom = y + height;
  return [
    `M${x},${bottom}`,
    `L${x},${y + r}`,
    `A${r},${r} 0 0 1 ${x + r},${y}`,
    `L${right - r},${y}`,
    `A${r},${r} 0 0 1 ${right},${y + r}`,
    `L${right},${bottom}`,
  ].join(' ');
};

// Shared shape for every bar series. Dims the bar when another slot is active in the tooltip.
const ChartBarShape = ({
  x = 0,
  y = 0,
  width = 0,
  height = 0,
  payload,
  fill,
  stroke,
  radius,
  maskId,
  stackGap,
  dimInactive = true,
  borderWidth = 1,
  openBottom = false,
}: Partial<BarShapeProps> & ChartBarShapeStyle) => {
  const isTooltipActive = useIsTooltipActive();
  const activeLabel = useActiveTooltipLabel();
  const isDimmed =
    dimInactive &&
    isTooltipActive &&
    activeLabel !== undefined &&
    String(payload?.chartTimestamp) !== String(activeLabel);

  const strokeWidth = stackGap === undefined || width > 4 ? borderWidth : 0;
  const heightInset = stackGap === undefined ? 0 : stackGap + strokeWidth;
  const opacity = isDimmed ? 0.4 : 1;

  if (openBottom) {
    const topRadius = Array.isArray(radius) ? radius[0] : radius;
    return (
      <g className="transition-opacity duration-150" style={{ opacity }}>
        <Rectangle x={x} y={y} width={width} height={height} radius={radius} fill={fill} />
        {height > 0 && strokeWidth > 0 && (
          <path
            d={getOpenBottomOutline(x, y, width, height, topRadius)}
            fill="none"
            stroke={stroke}
            strokeWidth={strokeWidth}
          />
        )}
      </g>
    );
  }

  return (
    <Rectangle
      x={x}
      y={y}
      width={width}
      height={Math.max(0, height - heightInset)}
      radius={radius}
      fill={fill}
      stroke={stroke}
      strokeWidth={strokeWidth}
      mask={maskId ? `url(#${maskId})` : undefined}
      className="transition-opacity duration-150"
      style={{ opacity }}
    />
  );
};

const matchBySlot = matchByDataKey('chartTimestamp');

interface SingleBarProps {
  isDarkMode: boolean;
  dimInactive: boolean;
}

const SingleBar = ({ isDarkMode, dimInactive }: SingleBarProps) => {
  const colors = isDarkMode ? chartColors.singleBar.dark : chartColors.singleBar.light;
  return (
    <Bar
      dataKey="value"
      animationMatchBy={matchBySlot}
      shape={
        <ChartBarShape fill={colors.fill} stroke={colors.stroke} radius={[2, 2, 0, 0]} dimInactive={dimInactive} />
      }
    />
  );
};

interface QuarterlyBarsProps {
  isDarkMode: boolean;
}

const QuarterlyBars = ({ isDarkMode }: QuarterlyBarsProps) => {
  const fills = isDarkMode ? chartColors.stackBar.dark : chartColors.stackBar.light;
  const strokes = isDarkMode ? chartColors.stackBar.borderDark : chartColors.stackBar.borderLight;
  return (
    <>
      {makeMask('mask-stripe', 3, 2)}
      {[0, 1, 2, 3].map((idx) => (
        <Bar
          key={`bar-${idx}`}
          dataKey={`values[${idx}]`}
          maxBarSize={14}
          stackId="a"
          shape={
            <ChartBarShape
              fill={fills[idx]}
              stroke={strokes[idx]}
              radius={2}
              maskId={idx === 1 ? 'mask-stripe' : undefined}
              stackGap={4}
            />
          }
        />
      ))}
    </>
  );
};

interface PreviousValueBarProps {
  isDarkMode: boolean;
}

const PreviousValueBar = ({ isDarkMode }: PreviousValueBarProps) => {
  const colors = isDarkMode ? chartColors.previousValue.dark : chartColors.previousValue.light;
  return (
    <Bar
      dataKey="previousValue"
      shape={
        <ChartBarShape fill={colors.fill} stroke={colors.stroke} radius={[2, 2, 0, 0]} borderWidth={1.5} openBottom />
      }
    />
  );
};

interface BarSeriesProps {
  aggregatedOn?: string;
  isDarkMode: boolean;
  showPreviousYear: boolean;
  dimInactive?: boolean;
}

export const BarSeries = ({ aggregatedOn, isDarkMode, showPreviousYear, dimInactive = true }: BarSeriesProps) => (
  <>
    {aggregatedOn === 'QUARTER' ? (
      <QuarterlyBars isDarkMode={isDarkMode} />
    ) : (
      <SingleBar isDarkMode={isDarkMode} dimInactive={dimInactive} />
    )}
    {showPreviousYear && <PreviousValueBar isDarkMode={isDarkMode} />}
  </>
);

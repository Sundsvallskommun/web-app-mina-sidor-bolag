'use client';

import { useEffect, useRef } from 'react';
import { useActiveTooltipLabel, useIsTooltipActive } from 'recharts';
import { useMediaQuery } from 'usehooks-ts';

export const BarHaptics = () => {
  const isTouchDevice = useMediaQuery('(pointer: coarse)');
  const isTooltipActive = useIsTooltipActive();
  const activeLabel = useActiveTooltipLabel();
  const lastTick = useRef(0);

  useEffect(() => {
    if (!isTouchDevice || !isTooltipActive || activeLabel === undefined) return;
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;

    const now = Date.now();
    // A fast swipe passes many bars. Without a 40 ms pause between the ticks they blur into one long buzz.
    if (now - lastTick.current < 40) return;
    lastTick.current = now;
    navigator.vibrate(10);
  }, [isTouchDevice, isTooltipActive, activeLabel]);

  return null;
};

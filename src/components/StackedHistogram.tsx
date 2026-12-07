import { useMemo, useState } from 'react';
import type { HistogramBucket } from '../shared/analytics';
import { formatDurationHuman } from '../shared/timerLogic';
import type { PeriodView } from '../shared/types';

interface StackedHistogramProps {
  buckets: HistogramBucket[];
  maxBucketCount: number;
  view: PeriodView;
  compact?: boolean;
  onSelectProject?: (projectId: string) => void;
}

function shouldShowXLabel(view: PeriodView, index: number, total: number, compact: boolean): boolean {
  if (view === 'week') return true;
  if (view === 'day') {
    const step = compact ? 6 : 3;
    return index % step === 0;
  }
  // Month view: show 1, 5, 10, 15, 20, 25, and last day (or wider step in compact)
  if (compact) {
    return index === 0 || (index + 1) % 7 === 0 || index === total - 1;
  }
  return index === 0 || (index + 1) % 5 === 0 || index === total - 1;
}

function computeYTicks(maxValue: number): { yMax: number; ticks: number[] } {
  const safeMax = Math.max(1, maxValue);
  if (safeMax <= 4) {
    const ticks: number[] = [];
    for (let i = 0; i <= safeMax; i++) ticks.push(i);
    return { yMax: safeMax, ticks };
  }
  const step = Math.ceil(safeMax / 4);
  const yMax = step * 4;
  return {
    yMax,
    ticks: [0, step, step * 2, step * 3, yMax],
  };
}

export function StackedHistogram({
  buckets,
  maxBucketCount,
  view,
  compact = false,
  onSelectProject,
}: StackedHistogramProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = compact ? 344 : 760;
  const height = compact ? 156 : 268;
  const padTop = compact ? 12 : 18;
  const padRight = compact ? 8 : 14;
  const padBottom = view === 'week' && !compact ? 42 : 28;
  const padLeft = compact ? 26 : 34;

  const plotWidth = width - padLeft - padRight;
  const plotHeight = height - padTop - padBottom;

  const { yMax, ticks } = useMemo(() => computeYTicks(maxBucketCount), [maxBucketCount]);

  const slotWidth = buckets.length > 0 ? plotWidth / buckets.length : plotWidth;
  const barWidth = Math.max(
    compact ? 5 : 9,
    Math.min(compact ? 26 : 44, slotWidth * (view === 'week' ? 0.56 : 0.72)),
  );

  const hoveredBucket = hoveredIdx !== null ? buckets[hoveredIdx] ?? null : null;

  const tooltipAlignClass = useMemo(() => {
    if (hoveredIdx === null || buckets.length === 0) return '';
    const ratio = (hoveredIdx + 0.5) / buckets.length;
    if (ratio < 0.22) return 'align-left';
    if (ratio > 0.78) return 'align-right';
    return '';
  }, [hoveredIdx, buckets.length]);

  const tooltipLeftPct = useMemo(() => {
    if (hoveredIdx === null || buckets.length === 0) return 50;
    const xPx = padLeft + (hoveredIdx + 0.5) * slotWidth;
    return (xPx / width) * 100;
  }, [hoveredIdx, buckets.length, padLeft, slotWidth, width]);

  const tooltipTopPct = useMemo(() => {
    if (hoveredIdx === null || !hoveredBucket) return 20;
    const barH = (hoveredBucket.totalCount / yMax) * plotHeight;
    const yPx = Math.max(padTop + 4, padTop + plotHeight - barH);
    return (yPx / height) * 100;
  }, [hoveredIdx, hoveredBucket, yMax, plotHeight, padTop, height]);

  const totalInChart = useMemo(
    () => buckets.reduce((acc, b) => acc + b.totalCount, 0),
    [buckets],
  );

  if (totalInChart === 0) {
    return (
      <div className="chart-empty" style={{ minHeight: compact ? 130 : 210 }}>
        <div className="chart-empty-title">No completed Pomodoros yet</div>
        <div>
          {view === 'day'
            ? 'Start a focus session to see your hourly activity.'
            : 'Complete focus sessions or navigate to another period to view your histogram.'}
        </div>
      </div>
    );
  }

  return (
    <div
      className="chart-container"
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width="100%"
        height="auto"
        role="img"
        aria-label={`Stacked Pomodoro histogram by ${view}`}
        style={{ display: 'block', overflow: 'visible' }}
      >
        {/* Horizontal gridlines and Y-axis labels */}
        {ticks.map((tick) => {
          const y = padTop + plotHeight - (tick / yMax) * plotHeight;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={tick === 0 ? '#D6D3D1' : '#F0EFED'}
                strokeWidth={1}
              />
              <text
                x={padLeft - 8}
                y={y + 3.5}
                textAnchor="end"
                fontSize={compact ? 10 : 11}
                fill="#78716C"
                style={{ fontVariantNumeric: 'tabular-nums' }}
              >
                {tick}
              </text>
            </g>
          );
        })}

        {/* Bars */}
        {buckets.map((bucket, idx) => {
          const slotX = padLeft + idx * slotWidth;
          const barX = slotX + (slotWidth - barWidth) / 2;
          const isHovered = hoveredIdx === idx;
          const totalBarHeight = (bucket.totalCount / yMax) * plotHeight;
          const topY = padTop + plotHeight - totalBarHeight;
          const clipId = `bp-bar-clip-${view}-${compact ? 'c' : 'f'}-${idx}`;
          const cornerR = Math.min(5, barWidth / 2, totalBarHeight / 2);

          let currentY = padTop + plotHeight;

          return (
            <g
              key={bucket.key}
              onMouseEnter={() => setHoveredIdx(idx)}
              style={{ cursor: bucket.totalCount > 0 ? 'pointer' : 'default' }}
            >
              {/* Invisible full-column hover target + subtle column highlight */}
              <rect
                x={slotX}
                y={padTop}
                width={slotWidth}
                height={plotHeight}
                fill={isHovered ? 'rgba(28, 25, 23, 0.04)' : 'transparent'}
                rx={4}
              />

              {bucket.totalCount > 0 && (
                <>
                  <defs>
                    <clipPath id={clipId}>
                      <path
                        d={`M ${barX},${padTop + plotHeight}
                            L ${barX},${topY + cornerR}
                            Q ${barX},${topY} ${barX + cornerR},${topY}
                            L ${barX + barWidth - cornerR},${topY}
                            Q ${barX + barWidth},${topY} ${barX + barWidth},${topY + cornerR}
                            L ${barX + barWidth},${padTop + plotHeight}
                            Z`}
                      />
                    </clipPath>
                  </defs>
                  <g clipPath={`url(#${clipId})`}>
                    {bucket.segments.map((seg) => {
                      const segH = (seg.count / yMax) * plotHeight;
                      currentY -= segH;
                      return (
                        <rect
                          key={seg.projectId}
                          x={barX}
                          y={currentY}
                          width={barWidth}
                          height={Math.max(0.5, segH)}
                          fill={seg.color}
                          opacity={hoveredIdx === null || isHovered ? 0.96 : 0.62}
                          onClick={() => onSelectProject?.(seg.projectId)}
                        />
                      );
                    })}
                  </g>
                </>
              )}

              {/* X-axis labels */}
              {shouldShowXLabel(view, idx, buckets.length, compact) && (
                <>
                  <text
                    x={slotX + slotWidth / 2}
                    y={padTop + plotHeight + 16}
                    textAnchor="middle"
                    fontSize={compact ? 10 : 11.5}
                    fontWeight={isHovered ? 600 : 500}
                    fill={isHovered ? '#1C1917' : '#78716C'}
                  >
                    {bucket.label}
                  </text>
                  {view === 'week' && !compact && bucket.subLabel && (
                    <text
                      x={slotX + slotWidth / 2}
                      y={padTop + plotHeight + 31}
                      textAnchor="middle"
                      fontSize={10.5}
                      fill="#A8A29E"
                    >
                      {bucket.subLabel}
                    </text>
                  )}
                </>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredBucket && hoveredBucket.totalCount > 0 && (
        <div
          className={`chart-tooltip ${tooltipAlignClass}`}
          style={{
            left: `${tooltipLeftPct}%`,
            top: `${tooltipTopPct}%`,
          }}
        >
          <div className="chart-tooltip-title">{hoveredBucket.fullLabel}</div>
          <div className="chart-tooltip-summary">
            {hoveredBucket.totalCount}{' '}
            {hoveredBucket.totalCount === 1 ? 'pomodoro' : 'pomodoros'} ·{' '}
            {formatDurationHuman(hoveredBucket.totalMinutes)}
          </div>
          <div className="chart-tooltip-list">
            {hoveredBucket.segments.map((seg) => (
              <div key={seg.projectId} className="chart-tooltip-row">
                <span className="chart-tooltip-name">
                  <span className="color-dot" style={{ background: seg.color }} />
                  <span>{seg.projectName}</span>
                </span>
                <span className="chart-tooltip-val">
                  {seg.count} ({formatDurationHuman(seg.minutes)})
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

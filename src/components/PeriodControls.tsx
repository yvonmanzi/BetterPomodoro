import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatPeriodLabel, isSamePeriod, shiftAnchorDate } from '../shared/analytics';
import type { PeriodView } from '../shared/types';

interface PeriodControlsProps {
  view: PeriodView;
  anchorDate: Date;
  onViewChange: (view: PeriodView) => void;
  onAnchorChange: (next: Date) => void;
  compact?: boolean;
}

const VIEWS: Array<{ value: PeriodView; label: string }> = [
  { value: 'day', label: 'Day' },
  { value: 'week', label: 'Week' },
  { value: 'month', label: 'Month' },
];

export function PeriodControls({
  view,
  anchorDate,
  onViewChange,
  onAnchorChange,
  compact = false,
}: PeriodControlsProps) {
  const today = new Date();
  const isCurrentPeriod = isSamePeriod(view, anchorDate, today);
  const label = formatPeriodLabel(view, anchorDate);

  return (
    <div className="period-controls">
      <div className="segmented" role="tablist" aria-label="Time period view">
        {VIEWS.map((v) => (
          <button
            key={v.value}
            type="button"
            role="tab"
            aria-selected={view === v.value}
            className={`segmented-item ${view === v.value ? 'active' : ''}`}
            onClick={() => onViewChange(v.value)}
          >
            {v.label}
          </button>
        ))}
      </div>

      <div className="period-nav-group">
        <button
          type="button"
          className="btn btn-icon"
          aria-label={`Previous ${view}`}
          onClick={() => onAnchorChange(shiftAnchorDate(view, anchorDate, -1))}
        >
          <ChevronLeft size={15} />
        </button>

        <span className={`period-label ${compact ? 'compact' : ''}`}>{label}</span>

        <button
          type="button"
          className="btn btn-icon"
          aria-label={`Next ${view}`}
          onClick={() => onAnchorChange(shiftAnchorDate(view, anchorDate, 1))}
        >
          <ChevronRight size={15} />
        </button>

        <button
          type="button"
          className="btn btn-sm"
          disabled={isCurrentPeriod}
          onClick={() => onAnchorChange(new Date())}
        >
          Today
        </button>
      </div>
    </div>
  );
}

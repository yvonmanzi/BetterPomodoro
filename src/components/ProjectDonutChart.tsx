import { useState } from 'react';
import type { ProjectBreakdownItem } from '../shared/analytics';
import { formatDurationHuman } from '../shared/timerLogic';

interface ProjectDonutChartProps {
  items: ProjectBreakdownItem[];
  totalPomodoros: number;
  totalMinutes: number;
  selectedProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
}

export function ProjectDonutChart({
  items,
  totalPomodoros,
  totalMinutes,
  selectedProjectId,
  onSelectProject,
}: ProjectDonutChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const size = 190;
  const strokeWidth = 26;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;

  if (totalPomodoros === 0 || items.length === 0) {
    return (
      <div className="donut-wrap" style={{ minHeight: 200 }}>
        <div className="donut-svg-box">
          <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke="#F0EFED"
              strokeWidth={strokeWidth}
            />
          </svg>
          <div className="donut-center">
            <div className="donut-center-num" style={{ color: '#A8A29E' }}>
              0
            </div>
            <div className="donut-center-label">No sessions</div>
          </div>
        </div>
      </div>
    );
  }

  let cumulative = 0;
  const hoveredItem = items.find((i) => i.projectId === hoveredId) ?? null;

  return (
    <div className="donut-wrap">
      <div className="donut-svg-box">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          style={{ transform: 'rotate(-90deg)' }}
          role="img"
          aria-label="Pomodoro distribution by project"
        >
          {items.map((item) => {
            const fraction = item.count / totalPomodoros;
            const dashLength = Math.max(2, fraction * circumference - (items.length > 1 ? 2 : 0));
            const dashOffset = -cumulative * circumference;
            cumulative += fraction;
            const isActive =
              hoveredId === null || hoveredId === item.projectId;
            const isSelected = selectedProjectId === item.projectId;

            return (
              <circle
                key={item.projectId}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={item.color}
                strokeWidth={hoveredId === item.projectId || isSelected ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${dashLength} ${circumference}`}
                strokeDashoffset={dashOffset}
                strokeLinecap="butt"
                opacity={isActive ? 1 : 0.45}
                style={{
                  cursor: 'pointer',
                  transition: 'stroke-width 140ms ease, opacity 140ms ease',
                }}
                onMouseEnter={() => setHoveredId(item.projectId)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() =>
                  onSelectProject(selectedProjectId === item.projectId ? null : item.projectId)
                }
              />
            );
          })}
        </svg>

        <div className="donut-center">
          {hoveredItem ? (
            <>
              <div className="donut-center-num" style={{ color: hoveredItem.color }}>
                {hoveredItem.count}
              </div>
              <div className="donut-center-label" title={hoveredItem.projectName}>
                {hoveredItem.projectName}
              </div>
              <div className="donut-center-label">
                {Math.round(hoveredItem.percentage)}% · {formatDurationHuman(hoveredItem.minutes)}
              </div>
            </>
          ) : (
            <>
              <div className="donut-center-num">{totalPomodoros}</div>
              <div className="donut-center-label">
                {totalPomodoros === 1 ? 'Pomodoro' : 'Pomodoros'}
              </div>
              <div className="donut-center-label">{formatDurationHuman(totalMinutes)}</div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

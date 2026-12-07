import type { ProjectBreakdownItem } from '../shared/analytics';
import { formatDurationHuman } from '../shared/timerLogic';

interface ProjectBreakdownProps {
  items: ProjectBreakdownItem[];
  selectedProjectId: string | null;
  onSelectProject: (projectId: string | null) => void;
  compact?: boolean;
}

export function ProjectBreakdown({
  items,
  selectedProjectId,
  onSelectProject,
  compact = false,
}: ProjectBreakdownProps) {
  if (items.length === 0) {
    return (
      <div className="chart-empty" style={{ padding: compact ? '16px 8px' : '28px 16px' }}>
        <div className="chart-empty-title">No project activity</div>
        <div>Completed focus sessions in this range will appear here.</div>
      </div>
    );
  }

  const maxCount = Math.max(1, ...items.map((i) => i.count));

  return (
    <div className="breakdown-list">
      {items.map((item) => {
        const isSelected = selectedProjectId === item.projectId;
        const barPct = (item.count / maxCount) * 100;
        return (
          <button
            key={item.projectId}
            type="button"
            className={`breakdown-row ${isSelected ? 'selected' : ''}`}
            onClick={() => onSelectProject(isSelected ? null : item.projectId)}
            title={isSelected ? 'Click to show all projects' : `Filter by ${item.projectName}`}
          >
            <div className="breakdown-row-top">
              <div className="breakdown-name">
                <span className="color-dot" style={{ background: item.color }} />
                <span className="breakdown-name-text">{item.projectName}</span>
                {item.archived && <span className="pill pill-archived">Archived</span>}
                {item.deleted && <span className="pill pill-deleted">Deleted</span>}
              </div>
              <div className="breakdown-metrics">
                <span className="breakdown-count">
                  {item.count} {compact ? '' : item.count === 1 ? 'pomo' : 'pomos'}
                </span>
                <span className="breakdown-time">{formatDurationHuman(item.minutes)}</span>
                <span className="breakdown-pct">{Math.round(item.percentage)}%</span>
              </div>
            </div>
            <div className="breakdown-bar-track">
              <div
                className="breakdown-bar-fill"
                style={{ width: `${barPct}%`, background: item.color }}
              />
            </div>
          </button>
        );
      })}
    </div>
  );
}

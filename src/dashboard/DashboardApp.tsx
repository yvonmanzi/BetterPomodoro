import { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  FolderKanban,
  History,
  Pause,
  Play,
  Settings,
  Trash2,
} from 'lucide-react';
import { PeriodControls } from '../components/PeriodControls';
import { ProjectBreakdown } from '../components/ProjectBreakdown';
import { ProjectDonutChart } from '../components/ProjectDonutChart';
import { ProjectManager } from '../components/ProjectManager';
import { SettingsPanel } from '../components/SettingsPanel';
import { StackedHistogram } from '../components/StackedHistogram';
import {
  buildAnalyticsReport,
  resolveProjectMeta,
} from '../shared/analytics';
import {
  deleteSession,
  sendBackgroundMessage,
} from '../shared/storage';
import {
  formatDurationHuman,
  formatTimeMMSS,
  getModeLabel,
} from '../shared/timerLogic';
import type { PeriodView, Project } from '../shared/types';
import { useAppData } from '../shared/useAppData';

type DashboardTab = 'analytics' | 'history' | 'projects' | 'settings';

function parseHashTab(): DashboardTab {
  const hash = window.location.hash.replace('#', '');
  if (hash === 'history' || hash === 'projects' || hash === 'settings') {
    return hash;
  }
  return 'analytics';
}

function formatSessionDateTime(ts: number): { dateStr: string; timeStr: string } {
  const d = new Date(ts);
  const dateStr = d.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  const timeStr = d.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
  return { dateStr, timeStr };
}

export function DashboardApp() {
  const { data, remainingMs, refresh } = useAppData();
  const [tab, setTab] = useState<DashboardTab>(parseHashTab);
  const [view, setView] = useState<PeriodView>('week');
  const [anchorDate, setAnchorDate] = useState<Date>(() => new Date());
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [historyScope, setHistoryScope] = useState<'period' | 'all'>('all');

  useEffect(() => {
    const onHashChange = () => setTab(parseHashTab());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const switchTab = (next: DashboardTab) => {
    setTab(next);
    window.history.replaceState(null, '', `#${next}`);
  };

  const report = useMemo(() => {
    if (!data) return null;
    return buildAnalyticsReport(
      data.sessions,
      data.projects,
      view,
      anchorDate,
      selectedProjectId,
    );
  }, [data, view, anchorDate, selectedProjectId]);

  const projectMap = useMemo(() => {
    const map = new Map<string, Project>();
    if (data) {
      for (const p of data.projects) map.set(p.id, p);
    }
    return map;
  }, [data]);

  const filterableProjects = useMemo(() => {
    if (!data || !report) return [];
    const seen = new Set<string>();
    const list: Array<{ id: string; name: string; color: string; archived: boolean; deleted: boolean }> = [];

    // Active projects first
    for (const p of data.projects) {
      if (!p.archived) {
        seen.add(p.id);
        list.push({ id: p.id, name: p.name, color: p.color, archived: false, deleted: false });
      }
    }
    // Archived or deleted projects that have data in the viewed period (or are currently selected)
    for (const pid of [...report.periodProjectIds, ...(selectedProjectId ? [selectedProjectId] : [])]) {
      if (seen.has(pid)) continue;
      seen.add(pid);
      const meta = resolveProjectMeta(pid, projectMap);
      list.push({
        id: pid,
        name: meta.projectName,
        color: meta.color,
        archived: meta.archived,
        deleted: meta.deleted,
      });
    }
    return list;
  }, [data, report, projectMap, selectedProjectId]);

  const historySessions = useMemo(() => {
    if (!data || !report) return [];
    if (historyScope === 'period') {
      return report.filteredSessions;
    }
    const base = selectedProjectId
      ? data.sessions.filter((s) => s.projectId === selectedProjectId)
      : data.sessions;
    return [...base].sort((a, b) => b.completedAt - a.completedAt);
  }, [data, report, historyScope, selectedProjectId]);

  if (!data || !report) {
    return (
      <div
        className="dash-shell"
        style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}
      >
        Loading BetterPomo Dashboard…
      </div>
    );
  }

  const { timerState, projects, sessions, settings } = data;
  const activeProject = projects.find((p) => p.id === timerState.selectedProjectId) ?? null;

  const handleToggleTimer = async () => {
    if (timerState.status === 'running') {
      await sendBackgroundMessage({ type: 'TIMER_PAUSE' });
    } else {
      await sendBackgroundMessage({
        type: 'TIMER_START',
        projectId: timerState.selectedProjectId ?? projects.find((p) => !p.archived)?.id ?? null,
      });
    }
    void refresh();
  };

  const handleDeleteSession = async (sessionId: string) => {
    await deleteSession(sessionId);
    void refresh();
  };

  const selectedProjectObj = selectedProjectId
    ? resolveProjectMeta(selectedProjectId, projectMap)
    : null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <div className="dash-header-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
            <div className="brand">
              <img src="icons/icon32.png" alt="" className="brand-icon" />
              <span>BetterPomo</span>
            </div>

            <nav className="dash-nav" aria-label="Dashboard sections">
              <button
                type="button"
                className={`dash-nav-btn ${tab === 'analytics' ? 'active' : ''}`}
                onClick={() => switchTab('analytics')}
              >
                <BarChart3 size={15} />
                <span>Analytics</span>
              </button>
              <button
                type="button"
                className={`dash-nav-btn ${tab === 'history' ? 'active' : ''}`}
                onClick={() => switchTab('history')}
              >
                <History size={15} />
                <span>History</span>
              </button>
              <button
                type="button"
                className={`dash-nav-btn ${tab === 'projects' ? 'active' : ''}`}
                onClick={() => switchTab('projects')}
              >
                <FolderKanban size={15} />
                <span>Projects</span>
              </button>
              <button
                type="button"
                className={`dash-nav-btn ${tab === 'settings' ? 'active' : ''}`}
                onClick={() => switchTab('settings')}
              >
                <Settings size={15} />
                <span>Settings &amp; Data</span>
              </button>
            </nav>
          </div>

          {/* Live timer status pill */}
          <div className="dash-timer-pill">
            <span
              className="color-dot"
              style={{
                background:
                  timerState.status === 'running'
                    ? timerState.mode === 'focus'
                      ? '#E5484D'
                      : '#16A34A'
                    : timerState.status === 'paused'
                      ? '#D97706'
                      : '#A8A29E',
              }}
            />
            <span style={{ fontWeight: 600 }}>{formatTimeMMSS(remainingMs)}</span>
            <span style={{ color: 'var(--text-muted)' }}>
              {getModeLabel(timerState.mode)}
              {timerState.mode === 'focus' && activeProject ? ` · ${activeProject.name}` : ''}
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 6px' }}
              onClick={() => void handleToggleTimer()}
              title={timerState.status === 'running' ? 'Pause timer' : 'Start timer'}
            >
              {timerState.status === 'running' ? <Pause size={13} /> : <Play size={13} />}
            </button>
          </div>
        </div>
      </header>

      <main className="dash-main">
        {tab === 'analytics' && (
          <>
            {/* Top Controls Bar */}
            <div className="card card-pad" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <PeriodControls
                view={view}
                anchorDate={anchorDate}
                onViewChange={(v) => setView(v)}
                onAnchorChange={(d) => setAnchorDate(d)}
              />

              <div className="filter-pills" role="group" aria-label="Filter by project">
                <button
                  type="button"
                  className={`filter-pill ${selectedProjectId === null ? 'active' : ''}`}
                  onClick={() => setSelectedProjectId(null)}
                >
                  All Projects
                </button>
                {filterableProjects.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`filter-pill ${selectedProjectId === p.id ? 'active' : ''}`}
                    onClick={() =>
                      setSelectedProjectId((cur) => (cur === p.id ? null : p.id))
                    }
                  >
                    <span className="color-dot" style={{ background: p.color }} />
                    <span>{p.name}</span>
                    {p.archived && <span style={{ opacity: 0.7 }}>(Archived)</span>}
                  </button>
                ))}
              </div>
            </div>

            {/* Summary KPI Cards */}
            <div className="kpi-grid">
              <div className="card kpi-card">
                <span className="kpi-label">Completed Pomodoros</span>
                <span className="kpi-value">{report.totalPomodoros}</span>
                <span className="kpi-sub">
                  {selectedProjectObj ? `Filtered: ${selectedProjectObj.projectName}` : report.periodLabel}
                </span>
              </div>

              <div className="card kpi-card">
                <span className="kpi-label">Total Focus Time</span>
                <span className="kpi-value">{formatDurationHuman(report.totalMinutes)}</span>
                <span className="kpi-sub">
                  {report.totalPomodoros > 0
                    ? `Avg ${Math.round(report.totalMinutes / report.totalPomodoros)}m per session`
                    : '0 minutes logged'}
                </span>
              </div>

              <div className="card kpi-card">
                <span className="kpi-label">
                  {view === 'day' ? 'Active Hours' : 'Daily Average'}
                </span>
                <span className="kpi-value">
                  {view === 'day'
                    ? report.activeBuckets
                    : report.averagePerDay.toFixed(1)}
                </span>
                <span className="kpi-sub">
                  {view === 'day'
                    ? `${report.activeBuckets} of 24 hours with focus`
                    : report.activeBuckets > 0
                      ? `${report.averagePerActiveDay.toFixed(1)} / active day (${report.activeBuckets} active)`
                      : `Across ${report.bounds.daysInPeriod} days`}
                </span>
              </div>

              <div className="card kpi-card">
                <span className="kpi-label">Top Project</span>
                {report.topProject ? (
                  <>
                    <span
                      className="kpi-value kpi-value-sm"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        overflow: 'hidden',
                      }}
                    >
                      <span
                        className="color-dot"
                        style={{ background: report.topProject.color, width: 11, height: 11 }}
                      />
                      <span
                        style={{
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {report.topProject.projectName}
                      </span>
                    </span>
                    <span className="kpi-sub">
                      {report.topProject.count} pomos ·{' '}
                      {formatDurationHuman(report.topProject.minutes)} (
                      {Math.round(report.topProject.percentage)}%)
                    </span>
                  </>
                ) : (
                  <>
                    <span className="kpi-value kpi-value-sm" style={{ color: 'var(--text-muted)' }}>
                      —
                    </span>
                    <span className="kpi-sub">No sessions in range</span>
                  </>
                )}
              </div>
            </div>

            {/* Stacked Bar Histogram */}
            <div className="card card-pad-lg">
              <div className="section-header">
                <div>
                  <h2 className="section-title">
                    Pomodoros by {view === 'day' ? 'Hour' : view === 'week' ? 'Day of Week' : 'Day of Month'}
                  </h2>
                  <p className="section-subtitle">
                    {report.periodLabel} · Hover any bar for exact counts and focus time
                  </p>
                </div>

                {selectedProjectId && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setSelectedProjectId(null)}
                  >
                    Clear Project Filter
                  </button>
                )}
              </div>

              <StackedHistogram
                buckets={report.buckets}
                maxBucketCount={report.maxBucketCount}
                view={view}
                onSelectProject={(pid) =>
                  setSelectedProjectId((cur) => (cur === pid ? null : pid))
                }
              />
            </div>

            {/* Distribution: Donut + Breakdown */}
            <div className="analytics-grid">
              <div className="card card-pad-lg">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Project Share</h2>
                    <p className="section-subtitle">Click a slice to filter</p>
                  </div>
                </div>
                <ProjectDonutChart
                  items={report.projectBreakdown}
                  totalPomodoros={report.totalPomodoros}
                  totalMinutes={report.totalMinutes}
                  selectedProjectId={selectedProjectId}
                  onSelectProject={(pid) => setSelectedProjectId(pid)}
                />
              </div>

              <div className="card card-pad-lg">
                <div className="section-header">
                  <div>
                    <h2 className="section-title">Project Breakdown</h2>
                    <p className="section-subtitle">
                      Completed pomodoros &amp; focus time per project
                    </p>
                  </div>
                </div>
                <ProjectBreakdown
                  items={report.projectBreakdown}
                  selectedProjectId={selectedProjectId}
                  onSelectProject={(pid) => setSelectedProjectId(pid)}
                />
              </div>
            </div>
          </>
        )}

        {tab === 'history' && (
          <div className="card card-pad-lg">
            <div className="section-header" style={{ flexWrap: 'wrap' }}>
              <div>
                <h2 className="section-title">Session History</h2>
                <p className="section-subtitle">
                  {historySessions.length}{' '}
                  {historySessions.length === 1 ? 'session' : 'sessions'} shown · Remove any mistaken entry
                </p>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <div className="segmented">
                  <button
                    type="button"
                    className={`segmented-item ${historyScope === 'all' ? 'active' : ''}`}
                    onClick={() => setHistoryScope('all')}
                  >
                    All Time
                  </button>
                  <button
                    type="button"
                    className={`segmented-item ${historyScope === 'period' ? 'active' : ''}`}
                    onClick={() => setHistoryScope('period')}
                  >
                    {report.periodLabel}
                  </button>
                </div>

                <select
                  className="select"
                  style={{ width: 180 }}
                  aria-label="Filter history by project"
                  value={selectedProjectId ?? ''}
                  onChange={(e) => setSelectedProjectId(e.target.value || null)}
                >
                  <option value="">All Projects</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {p.archived ? ' (Archived)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {historySessions.length === 0 ? (
              <div className="chart-empty">
                <Clock size={22} />
                <div className="chart-empty-title">No sessions recorded</div>
                <div>Completed focus sessions will automatically appear here.</div>
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table className="session-table">
                  <thead>
                    <tr>
                      <th>Project</th>
                      <th>Date</th>
                      <th>Time</th>
                      <th>Duration</th>
                      <th style={{ width: 64, textAlign: 'right' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {historySessions.map((s) => {
                      const meta = resolveProjectMeta(s.projectId, projectMap);
                      const startFmt = formatSessionDateTime(s.startedAt);
                      const endFmt = formatSessionDateTime(s.completedAt);
                      return (
                        <tr key={s.id}>
                          <td>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                              <span className="color-dot" style={{ background: meta.color }} />
                              <span style={{ fontWeight: 500 }}>{meta.projectName}</span>
                              {meta.archived && <span className="pill pill-archived">Archived</span>}
                              {meta.deleted && <span className="pill pill-deleted">Deleted</span>}
                            </div>
                          </td>
                          <td>{endFmt.dateStr}</td>
                          <td style={{ color: 'var(--text-secondary)', fontVariantNumeric: 'tabular-nums' }}>
                            {startFmt.timeStr} – {endFmt.timeStr}
                          </td>
                          <td style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                            {s.durationMinutes} min
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-icon"
                              title="Delete entry"
                              aria-label="Delete session entry"
                              onClick={() => void handleDeleteSession(s.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {tab === 'projects' && (
          <div style={{ maxWidth: 740 }}>
            <div className="section-header">
              <div>
                <h2 className="section-title">Manage Projects</h2>
                <p className="section-subtitle">
                  Create, rename, color-code, archive, or delete projects. Archiving hides a project from the timer picker while keeping its historical analytics intact.
                </p>
              </div>
            </div>
            <ProjectManager
              projects={projects}
              sessions={sessions}
              onChanged={() => void refresh()}
            />
          </div>
        )}

        {tab === 'settings' && (
          <div style={{ maxWidth: 740 }}>
            <SettingsPanel
              settings={settings}
              projects={projects}
              sessions={sessions}
              onChanged={() => void refresh()}
              showDataTransfer
            />
          </div>
        )}
      </main>
    </div>
  );
}

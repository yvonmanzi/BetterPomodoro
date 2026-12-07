import { useMemo, useState } from 'react';
import {
  BarChart3,
  Check,
  ExternalLink,
  FolderKanban,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import { PeriodControls } from '../components/PeriodControls';
import { ProjectBreakdown } from '../components/ProjectBreakdown';
import { ProjectManager } from '../components/ProjectManager';
import { SettingsPanel } from '../components/SettingsPanel';
import { StackedHistogram } from '../components/StackedHistogram';
import { buildAnalyticsReport } from '../shared/analytics';
import {
  createProject,
  openDashboardPage,
  sendBackgroundMessage,
} from '../shared/storage';
import {
  formatDurationHuman,
  formatTimeMMSS,
  getModeLabel,
} from '../shared/timerLogic';
import {
  PROJECT_COLORS,
  type PeriodView,
  type TimerMode,
} from '../shared/types';
import { useAppData } from '../shared/useAppData';

type PopupTab = 'timer' | 'stats' | 'manage';

const MODE_COLORS: Record<TimerMode, string> = {
  focus: '#E5484D',
  shortBreak: '#16A34A',
  longBreak: '#4F46E5',
};

export function PopupApp() {
  const { data, remainingMs, refresh } = useAppData();
  const [tab, setTab] = useState<PopupTab>('timer');

  // Inline quick-create project in Timer tab
  const [showQuickCreate, setShowQuickCreate] = useState(false);
  const [quickName, setQuickName] = useState('');
  const [quickColor, setQuickColor] = useState<string>(PROJECT_COLORS[5].hex);

  // Popup Stats tab state
  const [statsView, setStatsView] = useState<PeriodView>('day');
  const [statsAnchor, setStatsAnchor] = useState<Date>(() => new Date());
  const [statsProjectId, setStatsProjectId] = useState<string | null>(null);

  const todayReport = useMemo(() => {
    if (!data) return null;
    return buildAnalyticsReport(data.sessions, data.projects, 'day', new Date(), null);
  }, [data]);

  const statsReport = useMemo(() => {
    if (!data) return null;
    return buildAnalyticsReport(
      data.sessions,
      data.projects,
      statsView,
      statsAnchor,
      statsProjectId,
    );
  }, [data, statsView, statsAnchor, statsProjectId]);

  if (!data) {
    return (
      <div className="popup-shell" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <span style={{ color: 'var(--text-muted)', fontSize: 13 }}>Loading BetterPomo…</span>
      </div>
    );
  }

  const { timerState, projects, settings, sessions } = data;
  const activeProjects = projects.filter((p) => !p.archived);
  const selectedProject =
    projects.find((p) => p.id === timerState.selectedProjectId) ?? null;

  const progress =
    timerState.durationMs > 0
      ? Math.min(1, Math.max(0, 1 - remainingMs / timerState.durationMs))
      : 0;
  const ringRadius = 82;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = ringCircumference * (1 - progress);
  const modeAccent = MODE_COLORS[timerState.mode];

  const handleStartPause = async () => {
    if (timerState.status === 'running') {
      await sendBackgroundMessage({ type: 'TIMER_PAUSE' });
    } else {
      const targetProject =
        timerState.selectedProjectId ?? activeProjects[0]?.id ?? null;
      await sendBackgroundMessage({ type: 'TIMER_START', projectId: targetProject });
    }
    void refresh();
  };

  const handleReset = async () => {
    await sendBackgroundMessage({ type: 'TIMER_RESET' });
    void refresh();
  };

  const handleSkip = async () => {
    await sendBackgroundMessage({ type: 'TIMER_SKIP' });
    void refresh();
  };

  const handleModeChange = async (mode: TimerMode) => {
    await sendBackgroundMessage({ type: 'TIMER_SET_MODE', mode });
    void refresh();
  };

  const handleSelectProject = async (projectId: string) => {
    await sendBackgroundMessage({
      type: 'TIMER_SELECT_PROJECT',
      projectId: projectId || null,
    });
    void refresh();
  };

  const handleQuickCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickName.trim();
    if (!trimmed) return;
    const created = await createProject(trimmed, quickColor);
    await sendBackgroundMessage({
      type: 'TIMER_SELECT_PROJECT',
      projectId: created.id,
    });
    setQuickName('');
    setShowQuickCreate(false);
    void refresh();
  };

  return (
    <div className="popup-shell">
      <header className="popup-header">
        <div className="brand">
          <img src="icons/icon32.png" alt="" className="brand-icon" />
          <span>BetterPomo</span>
        </div>

        <button
          type="button"
          className="btn btn-sm"
          onClick={() => openDashboardPage('analytics')}
          title="Open full analytics dashboard"
        >
          <span>Dashboard</span>
          <ExternalLink size={13} />
        </button>
      </header>

      <nav className="popup-tabs" aria-label="Popup sections">
        <button
          type="button"
          className={`popup-tab ${tab === 'timer' ? 'active' : ''}`}
          onClick={() => setTab('timer')}
        >
          <Timer size={14} />
          <span>Timer</span>
        </button>
        <button
          type="button"
          className={`popup-tab ${tab === 'stats' ? 'active' : ''}`}
          onClick={() => setTab('stats')}
        >
          <BarChart3 size={14} />
          <span>Stats</span>
        </button>
        <button
          type="button"
          className={`popup-tab ${tab === 'manage' ? 'active' : ''}`}
          onClick={() => setTab('manage')}
        >
          <FolderKanban size={14} />
          <span>Projects</span>
        </button>
      </nav>

      <main className="popup-content">
        {tab === 'timer' && (
          <>
            <div className="card timer-card">
              <div className="segmented" role="tablist" aria-label="Timer mode">
                {(['focus', 'shortBreak', 'longBreak'] as TimerMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="tab"
                    aria-selected={timerState.mode === m}
                    className={`segmented-item ${timerState.mode === m ? 'active' : ''}`}
                    onClick={() => void handleModeChange(m)}
                  >
                    {getModeLabel(m)}
                  </button>
                ))}
              </div>

              <div className="timer-ring-wrap">
                <svg className="timer-ring-svg" viewBox="0 0 188 188">
                  <circle
                    cx={94}
                    cy={94}
                    r={ringRadius}
                    fill="none"
                    stroke="#F0EFED"
                    strokeWidth={8}
                  />
                  <circle
                    cx={94}
                    cy={94}
                    r={ringRadius}
                    fill="none"
                    stroke={modeAccent}
                    strokeWidth={8}
                    strokeLinecap="round"
                    strokeDasharray={ringCircumference}
                    strokeDashoffset={strokeDashoffset}
                    style={{ transition: 'stroke-dashoffset 220ms linear, stroke 180ms ease' }}
                  />
                </svg>

                <div className="timer-ring-center">
                  <div className="timer-status-text" style={{ color: modeAccent }}>
                    {timerState.status === 'running'
                      ? getModeLabel(timerState.mode)
                      : timerState.status === 'paused'
                        ? 'Paused'
                        : 'Ready'}
                  </div>
                  <div className="timer-digits">{formatTimeMMSS(remainingMs)}</div>
                  <div
                    className="cycle-dots"
                    title={`${timerState.completedFocusCount} of ${settings.longBreakInterval} focus sessions until long break`}
                  >
                    {Array.from({ length: settings.longBreakInterval }).map((_, i) => (
                      <span
                        key={i}
                        className={`cycle-dot ${i < timerState.completedFocusCount ? 'filled' : ''}`}
                      />
                    ))}
                  </div>
                </div>
              </div>

              {/* Project picker */}
              <div className="project-selector-box">
                <div className="project-selector-row">
                  <div className="project-select-wrap">
                    <span
                      className="color-dot project-select-dot"
                      style={{
                        background: selectedProject?.color ?? '#A8A29E',
                      }}
                    />
                    <select
                      className="select"
                      aria-label="Active project"
                      value={timerState.selectedProjectId ?? ''}
                      onChange={(e) => void handleSelectProject(e.target.value)}
                    >
                      {activeProjects.length === 0 && (
                        <option value="">No project selected</option>
                      )}
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                      {selectedProject?.archived && (
                        <option value={selectedProject.id}>
                          {selectedProject.name} (Archived)
                        </option>
                      )}
                    </select>
                  </div>

                  <button
                    type="button"
                    className="btn btn-icon"
                    title="Create new project"
                    aria-label="Create new project"
                    onClick={() => setShowQuickCreate((prev) => !prev)}
                  >
                    {showQuickCreate ? <X size={15} /> : <Plus size={15} />}
                  </button>
                </div>

                {showQuickCreate && (
                  <form
                    className="inline-create-form"
                    onSubmit={(e) => void handleQuickCreateProject(e)}
                  >
                    <input
                      className="input"
                      placeholder="Project name..."
                      value={quickName}
                      onChange={(e) => setQuickName(e.target.value)}
                      maxLength={60}
                      autoFocus
                    />
                    <div className="inline-create-actions">
                      <div className="swatch-grid">
                        {PROJECT_COLORS.slice(0, 7).map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            className={`swatch-btn ${quickColor === c.hex ? 'selected' : ''}`}
                            style={{ background: c.hex, width: 18, height: 18 }}
                            title={c.name}
                            onClick={() => setQuickColor(c.hex)}
                          />
                        ))}
                      </div>
                      <button type="submit" className="btn btn-primary btn-sm">
                        <Check size={13} />
                        Create
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Primary Timer Controls */}
              <div className="timer-controls">
                <button
                  type="button"
                  className="btn btn-icon"
                  title="Reset timer"
                  aria-label="Reset timer"
                  onClick={() => void handleReset()}
                  disabled={timerState.status === 'idle'}
                >
                  <RotateCcw size={15} />
                </button>

                <button
                  type="button"
                  className={`btn btn-primary btn-lg mode-${timerState.mode}`}
                  onClick={() => void handleStartPause()}
                  style={{ minWidth: 132 }}
                >
                  {timerState.status === 'running' ? (
                    <>
                      <Pause size={16} />
                      <span>Pause</span>
                    </>
                  ) : (
                    <>
                      <Play size={16} />
                      <span>{timerState.status === 'paused' ? 'Resume' : 'Start'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="btn btn-icon"
                  title="Skip to next interval"
                  aria-label="Skip to next interval"
                  onClick={() => void handleSkip()}
                >
                  <SkipForward size={15} />
                </button>
              </div>
            </div>

            {/* Today quick snapshot */}
            {todayReport && (
              <div
                className="card"
                style={{ cursor: 'pointer' }}
                onClick={() => setTab('stats')}
              >
                <div className="today-strip">
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text-muted)' }}>
                      TODAY
                    </div>
                    <div className="today-strip-metrics">
                      <span className="today-strip-count">
                        {todayReport.totalPomodoros}{' '}
                        {todayReport.totalPomodoros === 1 ? 'pomodoro' : 'pomodoros'}
                      </span>
                      <span className="today-strip-sub">
                        {formatDurationHuman(todayReport.totalMinutes)}
                      </span>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--focus)', fontWeight: 500 }}>
                    View stats →
                  </span>
                </div>
                {todayReport.projectBreakdown.length > 0 && (
                  <div style={{ padding: '0 14px 12px' }}>
                    <div className="mini-stack-bar">
                      {todayReport.projectBreakdown.map((item) => (
                        <div
                          key={item.projectId}
                          style={{
                            width: `${item.percentage}%`,
                            background: item.color,
                          }}
                          title={`${item.projectName}: ${item.count}`}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {tab === 'stats' && statsReport && (
          <>
            <PeriodControls
              view={statsView}
              anchorDate={statsAnchor}
              onViewChange={(v) => setStatsView(v)}
              onAnchorChange={(d) => setStatsAnchor(d)}
              compact
            />

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <select
                className="select"
                aria-label="Filter analytics by project"
                value={statsProjectId ?? ''}
                onChange={(e) => setStatsProjectId(e.target.value || null)}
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

            <div className="kpi-grid-2">
              <div className="card kpi-card" style={{ padding: '11px 13px' }}>
                <span className="kpi-label">Pomodoros</span>
                <span className="kpi-value kpi-value-sm">{statsReport.totalPomodoros}</span>
              </div>
              <div className="card kpi-card" style={{ padding: '11px 13px' }}>
                <span className="kpi-label">Focus Time</span>
                <span className="kpi-value kpi-value-sm">
                  {formatDurationHuman(statsReport.totalMinutes)}
                </span>
              </div>
            </div>

            <div className="card card-pad">
              <StackedHistogram
                buckets={statsReport.buckets}
                maxBucketCount={statsReport.maxBucketCount}
                view={statsView}
                compact
                onSelectProject={(id) =>
                  setStatsProjectId((cur) => (cur === id ? null : id))
                }
              />
            </div>

            <div className="card card-pad">
              <div
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  color: 'var(--text-muted)',
                  marginBottom: 8,
                  textTransform: 'uppercase',
                  letterSpacing: '0.04em',
                }}
              >
                By Project
              </div>
              <ProjectBreakdown
                items={statsReport.projectBreakdown}
                selectedProjectId={statsProjectId}
                onSelectProject={(id) => setStatsProjectId(id)}
                compact
              />
            </div>

            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              onClick={() => openDashboardPage('analytics')}
            >
              <span>Open Full Analytics Dashboard</span>
              <ExternalLink size={13} />
            </button>
          </>
        )}

        {tab === 'manage' && (
          <>
            <ProjectManager
              projects={projects}
              sessions={sessions}
              onChanged={() => void refresh()}
              compact
            />
            <SettingsPanel
              settings={settings}
              projects={projects}
              sessions={sessions}
              onChanged={() => void refresh()}
              showDataTransfer={false}
            />
            <button
              type="button"
              className="btn"
              style={{ width: '100%' }}
              onClick={() => openDashboardPage('settings')}
            >
              <span>Export / Import &amp; History in Dashboard</span>
              <ExternalLink size={13} />
            </button>
          </>
        )}
      </main>
    </div>
  );
}

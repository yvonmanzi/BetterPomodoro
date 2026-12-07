export type TimerMode = 'focus' | 'shortBreak' | 'longBreak';
export type TimerStatus = 'idle' | 'running' | 'paused';
export type PeriodView = 'day' | 'week' | 'month';

export interface Project {
  id: string;
  name: string;
  color: string;
  archived: boolean;
  createdAt: number;
}

export interface PomodoroSession {
  id: string;
  projectId: string;
  startedAt: number;
  completedAt: number;
  durationMinutes: number;
}

export interface TimerSettings {
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  longBreakInterval: number;
}

export interface TimerState {
  mode: TimerMode;
  status: TimerStatus;
  selectedProjectId: string | null;
  durationMs: number;
  remainingMs: number;
  startedAt: number | null;
  endsAt: number | null;
  completedFocusCount: number;
}

export interface AppData {
  projects: Project[];
  sessions: PomodoroSession[];
  settings: TimerSettings;
  timerState: TimerState;
}

export interface ExportPayload {
  app: 'BetterPomo';
  schemaVersion: 1;
  exportedAt: number;
  projects: Project[];
  sessions: PomodoroSession[];
  settings: TimerSettings;
}

export const PROJECT_COLORS = [
  { name: 'Coral', hex: '#E5484D' },
  { name: 'Orange', hex: '#EA580C' },
  { name: 'Amber', hex: '#D97706' },
  { name: 'Emerald', hex: '#16A34A' },
  { name: 'Teal', hex: '#0D9488' },
  { name: 'Sky', hex: '#0284C7' },
  { name: 'Indigo', hex: '#4F46E5' },
  { name: 'Violet', hex: '#7C3AED' },
  { name: 'Rose', hex: '#DB2777' },
  { name: 'Slate', hex: '#475569' },
] as const;

export const DEFAULT_SETTINGS: TimerSettings = {
  focusMinutes: 60,
  shortBreakMinutes: 10,
  longBreakMinutes: 30,
  longBreakInterval: 4,
};

export const DELETED_PROJECT_COLOR = '#94A3B8';
export const DELETED_PROJECT_NAME = 'Deleted Project';

export function createDefaultProjects(now = Date.now()): Project[] {
  return [
    { id: 'proj-ai', name: 'AI', color: '#4F46E5', archived: false, createdAt: now },
    { id: 'proj-reading', name: 'Reading', color: '#16A34A', archived: false, createdAt: now + 1 },
    { id: 'proj-backend', name: 'Backend', color: '#EA580C', archived: false, createdAt: now + 2 },
  ];
}

export const STORAGE_KEYS = {
  projects: 'bp_projects',
  sessions: 'bp_sessions',
  settings: 'bp_settings',
  timerState: 'bp_timer_state',
} as const;

export const ALARM_NAMES = {
  complete: 'betterpomo-complete',
  tick: 'betterpomo-tick',
} as const;

export type BackgroundMessage =
  | { type: 'TIMER_SYNC' }
  | { type: 'TIMER_START'; projectId?: string | null }
  | { type: 'TIMER_PAUSE' }
  | { type: 'TIMER_RESET' }
  | { type: 'TIMER_SKIP' }
  | { type: 'TIMER_SET_MODE'; mode: TimerMode }
  | { type: 'TIMER_SELECT_PROJECT'; projectId: string | null }
  | { type: 'SETTINGS_UPDATE'; settings: TimerSettings };

export interface BackgroundResponse {
  ok: boolean;
  timerState?: TimerState;
  error?: string;
}

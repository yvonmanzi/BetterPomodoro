import {
  DEFAULT_SETTINGS,
  type PomodoroSession,
  type TimerMode,
  type TimerSettings,
  type TimerState,
} from './types';

export function clampNumber(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function sanitizeSettings(input: Partial<TimerSettings> | undefined | null): TimerSettings {
  return {
    focusMinutes: clampNumber(
      input?.focusMinutes ?? DEFAULT_SETTINGS.focusMinutes,
      1,
      180,
      DEFAULT_SETTINGS.focusMinutes,
    ),
    shortBreakMinutes: clampNumber(
      input?.shortBreakMinutes ?? DEFAULT_SETTINGS.shortBreakMinutes,
      1,
      60,
      DEFAULT_SETTINGS.shortBreakMinutes,
    ),
    longBreakMinutes: clampNumber(
      input?.longBreakMinutes ?? DEFAULT_SETTINGS.longBreakMinutes,
      1,
      90,
      DEFAULT_SETTINGS.longBreakMinutes,
    ),
    longBreakInterval: clampNumber(
      input?.longBreakInterval ?? DEFAULT_SETTINGS.longBreakInterval,
      2,
      12,
      DEFAULT_SETTINGS.longBreakInterval,
    ),
  };
}

export function getDurationMsForMode(mode: TimerMode, settings: TimerSettings): number {
  switch (mode) {
    case 'focus':
      return settings.focusMinutes * 60_000;
    case 'shortBreak':
      return settings.shortBreakMinutes * 60_000;
    case 'longBreak':
      return settings.longBreakMinutes * 60_000;
  }
}

export function createInitialTimerState(
  settings: TimerSettings = DEFAULT_SETTINGS,
  selectedProjectId: string | null = null,
): TimerState {
  const durationMs = getDurationMsForMode('focus', settings);
  return {
    mode: 'focus',
    status: 'idle',
    selectedProjectId,
    durationMs,
    remainingMs: durationMs,
    startedAt: null,
    endsAt: null,
    completedFocusCount: 0,
  };
}

export function getRemainingMs(state: TimerState, now: number): number {
  if (state.status === 'running' && state.endsAt !== null) {
    return Math.max(0, state.endsAt - now);
  }
  return Math.max(0, state.remainingMs);
}

export function isTimerExpired(state: TimerState, now: number): boolean {
  return state.status === 'running' && state.endsAt !== null && state.endsAt <= now;
}

export function startTimer(
  state: TimerState,
  settings: TimerSettings,
  now: number,
  projectId?: string | null,
): TimerState {
  const nextProjectId = projectId !== undefined ? projectId : state.selectedProjectId;

  if (state.status === 'running') {
    if (nextProjectId === state.selectedProjectId) return state;
    return { ...state, selectedProjectId: nextProjectId };
  }

  if (state.status === 'paused') {
    const remainingMs = Math.max(1_000, state.remainingMs);
    return {
      ...state,
      status: 'running',
      selectedProjectId: nextProjectId,
      startedAt: state.startedAt ?? now,
      endsAt: now + remainingMs,
    };
  }

  const durationMs = getDurationMsForMode(state.mode, settings);
  return {
    ...state,
    status: 'running',
    selectedProjectId: nextProjectId,
    durationMs,
    remainingMs: durationMs,
    startedAt: now,
    endsAt: now + durationMs,
  };
}

export function pauseTimer(state: TimerState, now: number): TimerState {
  if (state.status !== 'running') return state;
  const remainingMs = getRemainingMs(state, now);
  return {
    ...state,
    status: 'paused',
    remainingMs,
    endsAt: null,
  };
}

export function resetTimer(state: TimerState, settings: TimerSettings): TimerState {
  const durationMs = getDurationMsForMode(state.mode, settings);
  return {
    ...state,
    status: 'idle',
    durationMs,
    remainingMs: durationMs,
    startedAt: null,
    endsAt: null,
  };
}

export function switchMode(
  state: TimerState,
  mode: TimerMode,
  settings: TimerSettings,
): TimerState {
  const durationMs = getDurationMsForMode(mode, settings);
  return {
    ...state,
    mode,
    status: 'idle',
    durationMs,
    remainingMs: durationMs,
    startedAt: null,
    endsAt: null,
  };
}

export function selectProject(state: TimerState, projectId: string | null): TimerState {
  return {
    ...state,
    selectedProjectId: projectId,
  };
}

export function applySettingsToTimer(state: TimerState, settings: TimerSettings): TimerState {
  if (state.status !== 'idle') return state;
  const durationMs = getDurationMsForMode(state.mode, settings);
  return {
    ...state,
    durationMs,
    remainingMs: durationMs,
  };
}

export interface CompleteTimerResult {
  nextState: TimerState;
  recordedSession: PomodoroSession | null;
  finishedMode: TimerMode;
}

export function completeTimer(
  state: TimerState,
  settings: TimerSettings,
  now: number,
  generateId: () => string = () => crypto.randomUUID(),
): CompleteTimerResult {
  const finishedMode = state.mode;
  const completedAt = state.endsAt ?? now;

  if (finishedMode === 'focus') {
    const durationMinutes = Math.max(1, Math.round(state.durationMs / 60_000));
    const startedAt = state.startedAt ?? Math.max(0, completedAt - state.durationMs);
    const recordedSession: PomodoroSession = {
      id: generateId(),
      projectId: state.selectedProjectId ?? 'unassigned',
      startedAt,
      completedAt,
      durationMinutes,
    };

    const nextCount = state.completedFocusCount + 1;
    const shouldTakeLongBreak = nextCount >= settings.longBreakInterval;
    const nextMode: TimerMode = shouldTakeLongBreak ? 'longBreak' : 'shortBreak';
    const nextDurationMs = getDurationMsForMode(nextMode, settings);

    return {
      finishedMode,
      recordedSession,
      nextState: {
        ...state,
        mode: nextMode,
        status: 'idle',
        durationMs: nextDurationMs,
        remainingMs: nextDurationMs,
        startedAt: null,
        endsAt: null,
        completedFocusCount: shouldTakeLongBreak ? 0 : nextCount,
      },
    };
  }

  const nextDurationMs = getDurationMsForMode('focus', settings);
  return {
    finishedMode,
    recordedSession: null,
    nextState: {
      ...state,
      mode: 'focus',
      status: 'idle',
      durationMs: nextDurationMs,
      remainingMs: nextDurationMs,
      startedAt: null,
      endsAt: null,
    },
  };
}

export function skipTimer(state: TimerState, settings: TimerSettings): TimerState {
  if (state.mode === 'focus') {
    const nextMode: TimerMode =
      state.completedFocusCount + 1 >= settings.longBreakInterval ? 'longBreak' : 'shortBreak';
    return switchMode(state, nextMode, settings);
  }
  return switchMode(state, 'focus', settings);
}

export function formatTimeMMSS(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function formatDurationHuman(totalMinutes: number): string {
  const rounded = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

export function formatBadgeText(state: TimerState, now: number): string {
  if (state.status === 'idle') return '';
  const remMs = getRemainingMs(state, now);
  if (remMs <= 0) return '';
  if (remMs < 60_000) return '<1m';
  const minutes = Math.ceil(remMs / 60_000);
  return minutes <= 99 ? `${minutes}m` : `${minutes}`;
}

export function getBadgeColor(state: TimerState): string {
  if (state.status === 'paused') return '#D97706';
  switch (state.mode) {
    case 'focus':
      return '#E5484D';
    case 'shortBreak':
      return '#16A34A';
    case 'longBreak':
      return '#4F46E5';
  }
}

export function getModeLabel(mode: TimerMode): string {
  switch (mode) {
    case 'focus':
      return 'Focus';
    case 'shortBreak':
      return 'Short Break';
    case 'longBreak':
      return 'Long Break';
  }
}

import { describe, expect, it } from 'vitest';
import {
  applySettingsToTimer,
  completeTimer,
  createInitialTimerState,
  formatBadgeText,
  formatDurationHuman,
  formatTimeMMSS,
  getBadgeColor,
  getRemainingMs,
  isTimerExpired,
  pauseTimer,
  resetTimer,
  sanitizeSettings,
  skipTimer,
  startTimer,
  switchMode,
} from './timerLogic';
import { DEFAULT_SETTINGS, type TimerSettings } from './types';

describe('timerLogic', () => {
  const settings: TimerSettings = {
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    longBreakInterval: 4,
  };

  it('sanitizes and clamps timer settings safely', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(
      sanitizeSettings({
        focusMinutes: 0,
        shortBreakMinutes: 100,
        longBreakMinutes: NaN,
        longBreakInterval: 1,
      }),
    ).toEqual({
      focusMinutes: 1,
      shortBreakMinutes: 60,
      longBreakMinutes: 15,
      longBreakInterval: 2,
    });
  });

  it('transitions cleanly through start -> pause -> resume -> complete and records session', () => {
    const t0 = 1_700_000_000_000;
    const initial = createInitialTimerState(settings, 'proj-ai');
    expect(initial.status).toBe('idle');
    expect(initial.remainingMs).toBe(25 * 60_000);

    const running = startTimer(initial, settings, t0);
    expect(running.status).toBe('running');
    expect(running.startedAt).toBe(t0);
    expect(running.endsAt).toBe(t0 + 25 * 60_000);
    expect(getRemainingMs(running, t0 + 10 * 60_000)).toBe(15 * 60_000);

    const paused = pauseTimer(running, t0 + 10 * 60_000);
    expect(paused.status).toBe('paused');
    expect(paused.remainingMs).toBe(15 * 60_000);
    expect(paused.endsAt).toBeNull();
    expect(paused.startedAt).toBe(t0);

    // Resume 5 minutes later
    const tResume = t0 + 15 * 60_000;
    const resumed = startTimer(paused, settings, tResume);
    expect(resumed.status).toBe('running');
    expect(resumed.startedAt).toBe(t0);
    expect(resumed.endsAt).toBe(tResume + 15 * 60_000);

    expect(isTimerExpired(resumed, resumed.endsAt! - 1)).toBe(false);
    expect(isTimerExpired(resumed, resumed.endsAt!)).toBe(true);

    // Complete slightly after endsAt (simulating wake from sleep)
    const { nextState, recordedSession, finishedMode } = completeTimer(
      resumed,
      settings,
      resumed.endsAt! + 5_000,
      () => 'sess-1',
    );

    expect(finishedMode).toBe('focus');
    expect(recordedSession).toEqual({
      id: 'sess-1',
      projectId: 'proj-ai',
      startedAt: t0,
      completedAt: resumed.endsAt!,
      durationMinutes: 25,
    });
    expect(nextState.mode).toBe('shortBreak');
    expect(nextState.status).toBe('idle');
    expect(nextState.durationMs).toBe(5 * 60_000);
    expect(nextState.completedFocusCount).toBe(1);
  });

  it('triggers longBreak after longBreakInterval focus completions and resets cycle count', () => {
    const customSettings: TimerSettings = {
      focusMinutes: 20,
      shortBreakMinutes: 5,
      longBreakMinutes: 15,
      longBreakInterval: 2,
    };

    let state = createInitialTimerState(customSettings, 'proj-backend');
    let now = 1_700_000_000_000;

    // Focus #1 -> Short Break
    state = startTimer(state, customSettings, now);
    now += 20 * 60_000;
    let res = completeTimer(state, customSettings, now, () => 's1');
    expect(res.recordedSession?.durationMinutes).toBe(20);
    expect(res.nextState.mode).toBe('shortBreak');
    expect(res.nextState.completedFocusCount).toBe(1);

    // Short Break -> Focus (no session recorded)
    state = startTimer(res.nextState, customSettings, now);
    now += 5 * 60_000;
    res = completeTimer(state, customSettings, now, () => 's-unused');
    expect(res.recordedSession).toBeNull();
    expect(res.nextState.mode).toBe('focus');
    expect(res.nextState.completedFocusCount).toBe(1);

    // Focus #2 -> Long Break & cycle count resets to 0
    state = startTimer(res.nextState, customSettings, now);
    now += 20 * 60_000;
    res = completeTimer(state, customSettings, now, () => 's2');
    expect(res.recordedSession?.id).toBe('s2');
    expect(res.nextState.mode).toBe('longBreak');
    expect(res.nextState.durationMs).toBe(15 * 60_000);
    expect(res.nextState.completedFocusCount).toBe(0);
  });

  it('skip, reset, and switchMode never record sessions', () => {
    const t0 = 1_700_000_000_000;
    const running = startTimer(createInitialTimerState(settings, 'proj-ai'), settings, t0);

    const reset = resetTimer(running, settings);
    expect(reset.status).toBe('idle');
    expect(reset.remainingMs).toBe(25 * 60_000);
    expect(reset.endsAt).toBeNull();

    const skipped = skipTimer(running, settings);
    expect(skipped.mode).toBe('shortBreak');
    expect(skipped.status).toBe('idle');

    const switched = switchMode(skipped, 'longBreak', settings);
    expect(switched.mode).toBe('longBreak');
    expect(switched.durationMs).toBe(15 * 60_000);
  });

  it('applies updated settings only when idle so active sessions stay uninterrupted', () => {
    const t0 = 1_700_000_000_000;
    const idle = createInitialTimerState(settings, 'proj-ai');
    const updatedSettings: TimerSettings = { ...settings, focusMinutes: 50 };

    const idleUpdated = applySettingsToTimer(idle, updatedSettings);
    expect(idleUpdated.durationMs).toBe(50 * 60_000);
    expect(idleUpdated.remainingMs).toBe(50 * 60_000);

    const running = startTimer(idle, settings, t0);
    const runningUpdated = applySettingsToTimer(running, updatedSettings);
    expect(runningUpdated.durationMs).toBe(25 * 60_000);
    expect(runningUpdated.endsAt).toBe(t0 + 25 * 60_000);
  });

  it('formats badge text, colors, MM:SS, and human durations accurately', () => {
    const t0 = 1_700_000_000_000;
    const idle = createInitialTimerState(settings, 'proj-ai');
    expect(formatBadgeText(idle, t0)).toBe('');

    const running = startTimer(idle, settings, t0);
    expect(formatBadgeText(running, t0)).toBe('25m');
    expect(formatBadgeText(running, t0 + 24 * 60_000 + 30_000)).toBe('<1m');
    expect(getBadgeColor(running)).toBe('#E5484D');

    const paused = pauseTimer(running, t0 + 5 * 60_000);
    expect(formatBadgeText(paused, t0 + 5 * 60_000)).toBe('20m');
    expect(getBadgeColor(paused)).toBe('#D97706');

    expect(formatTimeMMSS(25 * 60_000)).toBe('25:00');
    expect(formatTimeMMSS(59_100)).toBe('01:00');
    expect(formatTimeMMSS(59_000)).toBe('00:59');
    expect(formatTimeMMSS(0)).toBe('00:00');

    expect(formatDurationHuman(0)).toBe('0m');
    expect(formatDurationHuman(25)).toBe('25m');
    expect(formatDurationHuman(60)).toBe('1h');
    expect(formatDurationHuman(145)).toBe('2h 25m');
  });
});

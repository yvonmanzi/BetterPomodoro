import {
  appendSession,
  loadAppData,
  saveSettings,
  saveTimerState,
} from '../shared/storage';
import {
  applySettingsToTimer,
  completeTimer,
  formatBadgeText,
  getBadgeColor,
  isTimerExpired,
  pauseTimer,
  resetTimer,
  sanitizeSettings,
  selectProject,
  skipTimer,
  startTimer,
  switchMode,
} from '../shared/timerLogic';
import {
  ALARM_NAMES,
  type BackgroundMessage,
  type BackgroundResponse,
  type TimerMode,
  type TimerState,
} from '../shared/types';

// Serialize storage mutations so concurrent alarms and UI messages never race
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const next = queue.then(task, task);
  queue = next.catch(() => {});
  return next;
}

async function syncAlarms(state: TimerState): Promise<void> {
  await chrome.alarms.clear(ALARM_NAMES.complete);
  await chrome.alarms.clear(ALARM_NAMES.tick);

  if (state.status === 'running' && state.endsAt !== null) {
    const now = Date.now();
    await chrome.alarms.create(ALARM_NAMES.complete, {
      when: Math.max(now + 250, state.endsAt),
    });
    await chrome.alarms.create(ALARM_NAMES.tick, {
      delayInMinutes: 1,
      periodInMinutes: 1,
    });
  }
}

async function updateBadge(state: TimerState): Promise<void> {
  const text = formatBadgeText(state, Date.now());
  await chrome.action.setBadgeText({ text });
  if (text) {
    await chrome.action.setBadgeBackgroundColor({ color: getBadgeColor(state) });
    if (typeof chrome.action.setBadgeTextColor === 'function') {
      try {
        await chrome.action.setBadgeTextColor({ color: '#FFFFFF' });
      } catch {
        // Older Chrome versions ignore setBadgeTextColor
      }
    }
  }
}

async function notifyCompletion(
  finishedMode: TimerMode,
  nextMode: TimerMode,
  projectName: string | null,
  durationMinutes: number,
): Promise<void> {
  const title =
    finishedMode === 'focus'
      ? 'Focus session complete!'
      : finishedMode === 'longBreak'
        ? 'Long break finished'
        : 'Short break finished';

  const nextLabel =
    nextMode === 'longBreak'
      ? 'long break'
      : nextMode === 'shortBreak'
        ? 'short break'
        : 'focus session';

  const message =
    finishedMode === 'focus'
      ? `Logged ${durationMinutes}m${projectName ? ` on ${projectName}` : ''}. Ready for a ${nextLabel}.`
      : `Time to start your next ${nextLabel}.`;

  try {
    await chrome.notifications.create(`betterpomo-done-${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
      priority: 2,
    });
  } catch {
    // Notification permission may be muted at OS level
  }
}

async function reconcileState(): Promise<TimerState> {
  const data = await loadAppData();
  const now = Date.now();

  if (isTimerExpired(data.timerState, now)) {
    const result = completeTimer(data.timerState, data.settings, now);
    if (result.recordedSession) {
      await appendSession(result.recordedSession);
    }
    await saveTimerState(result.nextState);
    await syncAlarms(result.nextState);
    await updateBadge(result.nextState);

    const projectName =
      data.projects.find((p) => p.id === result.recordedSession?.projectId)?.name ?? null;
    await notifyCompletion(
      result.finishedMode,
      result.nextState.mode,
      projectName,
      result.recordedSession?.durationMinutes ?? data.settings.focusMinutes,
    );
    return result.nextState;
  }

  // Ensure running timers always have alarms registered after browser restart
  if (data.timerState.status === 'running' && data.timerState.endsAt !== null) {
    const existing = await chrome.alarms.get(ALARM_NAMES.complete);
    if (!existing) {
      await syncAlarms(data.timerState);
    }
  }

  await updateBadge(data.timerState);
  return data.timerState;
}

async function handleMessage(message: BackgroundMessage): Promise<BackgroundResponse> {
  return enqueue(async () => {
    // Always reconcile first in case timer just completed before this action
    let currentState = await reconcileState();
    const data = await loadAppData();
    const now = Date.now();
    let nextState = currentState;

    switch (message.type) {
      case 'TIMER_SYNC':
        return { ok: true, timerState: currentState };

      case 'TIMER_START':
        nextState = startTimer(currentState, data.settings, now, message.projectId);
        break;

      case 'TIMER_PAUSE':
        nextState = pauseTimer(currentState, now);
        break;

      case 'TIMER_RESET':
        nextState = resetTimer(currentState, data.settings);
        break;

      case 'TIMER_SKIP':
        nextState = skipTimer(currentState, data.settings);
        break;

      case 'TIMER_SET_MODE':
        nextState = switchMode(currentState, message.mode, data.settings);
        break;

      case 'TIMER_SELECT_PROJECT':
        nextState = selectProject(currentState, message.projectId);
        break;

      case 'SETTINGS_UPDATE': {
        const sanitized = sanitizeSettings(message.settings);
        await saveSettings(sanitized);
        nextState = applySettingsToTimer(currentState, sanitized);
        break;
      }

      default:
        return { ok: false, error: 'Unknown message type' };
    }

    await saveTimerState(nextState);
    await syncAlarms(nextState);
    await updateBadge(nextState);
    return { ok: true, timerState: nextState };
  });
}

chrome.runtime.onInstalled.addListener(() => {
  void enqueue(reconcileState);
});

chrome.runtime.onStartup.addListener(() => {
  void enqueue(reconcileState);
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAMES.complete || alarm.name === ALARM_NAMES.tick) {
    void enqueue(reconcileState);
  }
});

chrome.runtime.onMessage.addListener((message: BackgroundMessage, _sender, sendResponse) => {
  if (!message || typeof message !== 'object' || typeof message.type !== 'string') {
    return false;
  }
  handleMessage(message)
    .then((res) => sendResponse(res))
    .catch((err) => {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    });
  return true;
});

// Reconcile immediately when the service worker wakes up
void enqueue(reconcileState);

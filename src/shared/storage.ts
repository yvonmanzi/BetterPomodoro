import { createInitialTimerState, sanitizeSettings } from './timerLogic';
import {
  createDefaultProjects,
  DEFAULT_SETTINGS,
  STORAGE_KEYS,
  type AppData,
  type BackgroundMessage,
  type BackgroundResponse,
  type PomodoroSession,
  type Project,
  type TimerSettings,
  type TimerState,
} from './types';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadAppData(): Promise<AppData> {
  if (!hasChromeStorage()) {
    const projects = createDefaultProjects();
    const settings = { ...DEFAULT_SETTINGS };
    return {
      projects,
      sessions: [],
      settings,
      timerState: createInitialTimerState(settings, projects[0]?.id ?? null),
    };
  }

  const raw = await chrome.storage.local.get([
    STORAGE_KEYS.projects,
    STORAGE_KEYS.sessions,
    STORAGE_KEYS.settings,
    STORAGE_KEYS.timerState,
  ]);

  let needsWrite = false;
  const updates: Record<string, unknown> = {};

  let projects: Project[];
  if (Array.isArray(raw[STORAGE_KEYS.projects])) {
    projects = raw[STORAGE_KEYS.projects] as Project[];
  } else {
    projects = createDefaultProjects();
    updates[STORAGE_KEYS.projects] = projects;
    needsWrite = true;
  }

  let sessions: PomodoroSession[];
  if (Array.isArray(raw[STORAGE_KEYS.sessions])) {
    sessions = raw[STORAGE_KEYS.sessions] as PomodoroSession[];
  } else {
    sessions = [];
    updates[STORAGE_KEYS.sessions] = sessions;
    needsWrite = true;
  }

  let settings: TimerSettings;
  if (raw[STORAGE_KEYS.settings] && typeof raw[STORAGE_KEYS.settings] === 'object') {
    settings = sanitizeSettings(raw[STORAGE_KEYS.settings] as Partial<TimerSettings>);
  } else {
    settings = { ...DEFAULT_SETTINGS };
    updates[STORAGE_KEYS.settings] = settings;
    needsWrite = true;
  }

  const firstActiveProjectId = projects.find((p) => !p.archived)?.id ?? null;

  let timerState: TimerState;
  if (raw[STORAGE_KEYS.timerState] && typeof raw[STORAGE_KEYS.timerState] === 'object') {
    timerState = raw[STORAGE_KEYS.timerState] as TimerState;
  } else {
    timerState = createInitialTimerState(settings, firstActiveProjectId);
    updates[STORAGE_KEYS.timerState] = timerState;
    needsWrite = true;
  }

  if (needsWrite) {
    await chrome.storage.local.set(updates);
  }

  return { projects, sessions, settings, timerState };
}

export async function saveTimerState(timerState: TimerState): Promise<void> {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STORAGE_KEYS.timerState]: timerState });
}

export async function saveProjects(projects: Project[]): Promise<void> {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STORAGE_KEYS.projects]: projects });
}

export async function saveSessions(sessions: PomodoroSession[]): Promise<void> {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STORAGE_KEYS.sessions]: sessions });
}

export async function saveSettings(settings: TimerSettings): Promise<void> {
  if (!hasChromeStorage()) return;
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: sanitizeSettings(settings) });
}

export async function appendSession(session: PomodoroSession): Promise<PomodoroSession[]> {
  const data = await loadAppData();
  const nextSessions = [session, ...data.sessions];
  await saveSessions(nextSessions);
  return nextSessions;
}

export async function createProject(name: string, color: string): Promise<Project> {
  const trimmed = name.trim().slice(0, 60);
  if (!trimmed) {
    throw new Error('Project name cannot be empty.');
  }
  const data = await loadAppData();
  const project: Project = {
    id: `proj-${crypto.randomUUID().slice(0, 8)}`,
    name: trimmed,
    color,
    archived: false,
    createdAt: Date.now(),
  };
  await saveProjects([...data.projects, project]);
  return project;
}

export async function updateProject(
  projectId: string,
  patch: Partial<Pick<Project, 'name' | 'color' | 'archived'>>,
): Promise<Project[]> {
  const data = await loadAppData();
  const nextProjects = data.projects.map((p) => {
    if (p.id !== projectId) return p;
    return {
      ...p,
      name: patch.name !== undefined ? patch.name.trim().slice(0, 60) || p.name : p.name,
      color: patch.color !== undefined ? patch.color : p.color,
      archived: patch.archived !== undefined ? patch.archived : p.archived,
    };
  });
  await saveProjects(nextProjects);

  // If the currently selected idle project was archived, pick another active project if available
  if (patch.archived && data.timerState.selectedProjectId === projectId && data.timerState.status === 'idle') {
    const fallback = nextProjects.find((p) => !p.archived)?.id ?? null;
    await saveTimerState({ ...data.timerState, selectedProjectId: fallback });
  }

  return nextProjects;
}

export async function deleteProject(projectId: string): Promise<Project[]> {
  const data = await loadAppData();
  const nextProjects = data.projects.filter((p) => p.id !== projectId);
  await saveProjects(nextProjects);

  if (data.timerState.selectedProjectId === projectId) {
    const fallback = nextProjects.find((p) => !p.archived)?.id ?? null;
    await saveTimerState({ ...data.timerState, selectedProjectId: fallback });
  }

  return nextProjects;
}

export async function deleteSession(sessionId: string): Promise<PomodoroSession[]> {
  const data = await loadAppData();
  const nextSessions = data.sessions.filter((s) => s.id !== sessionId);
  await saveSessions(nextSessions);
  return nextSessions;
}

export async function replaceAllData(next: {
  projects: Project[];
  sessions: PomodoroSession[];
  settings: TimerSettings;
}): Promise<void> {
  if (!hasChromeStorage()) return;
  const current = await loadAppData();
  const sanitized = sanitizeSettings(next.settings);
  const selectedStillExists = next.projects.some(
    (p) => p.id === current.timerState.selectedProjectId && !p.archived,
  );
  const selectedProjectId = selectedStillExists
    ? current.timerState.selectedProjectId
    : next.projects.find((p) => !p.archived)?.id ?? null;

  const nextTimerState: TimerState =
    current.timerState.status === 'idle'
      ? createInitialTimerState(sanitized, selectedProjectId)
      : { ...current.timerState, selectedProjectId };

  await chrome.storage.local.set({
    [STORAGE_KEYS.projects]: next.projects,
    [STORAGE_KEYS.sessions]: next.sessions,
    [STORAGE_KEYS.settings]: sanitized,
    [STORAGE_KEYS.timerState]: nextTimerState,
  });
}

export async function sendBackgroundMessage(message: BackgroundMessage): Promise<BackgroundResponse> {
  if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
    return { ok: false, error: 'Chrome runtime unavailable' };
  }
  try {
    return (await chrome.runtime.sendMessage(message)) as BackgroundResponse;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

export function subscribeAppData(onChange: () => void): () => void {
  if (typeof chrome === 'undefined' || !chrome.storage?.onChanged) {
    return () => {};
  }
  const listener: Parameters<typeof chrome.storage.onChanged.addListener>[0] = (_changes, area) => {
    if (area === 'local') {
      onChange();
    }
  };
  chrome.storage.onChanged.addListener(listener);
  return () => {
    chrome.storage.onChanged.removeListener(listener);
  };
}

export function openDashboardPage(tab?: string): void {
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL && chrome.tabs?.create) {
    const base = chrome.runtime.getURL('dashboard.html');
    const url = tab ? `${base}#${tab}` : base;
    void chrome.tabs.create({ url });
  } else {
    window.open(tab ? `dashboard.html#${tab}` : 'dashboard.html', '_blank');
  }
}

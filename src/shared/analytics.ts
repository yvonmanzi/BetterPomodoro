import { sanitizeSettings } from './timerLogic';
import {
  DELETED_PROJECT_COLOR,
  DELETED_PROJECT_NAME,
  type ExportPayload,
  type PeriodView,
  type PomodoroSession,
  type Project,
  type TimerSettings,
} from './types';

export interface PeriodBounds {
  startMs: number;
  endMs: number;
  startDate: Date;
  endDateInclusive: Date;
  daysInPeriod: number;
}

export interface BucketSegment {
  projectId: string;
  projectName: string;
  color: string;
  count: number;
  minutes: number;
}

export interface HistogramBucket {
  key: string;
  label: string;
  subLabel?: string;
  fullLabel: string;
  totalCount: number;
  totalMinutes: number;
  segments: BucketSegment[];
}

export interface ProjectBreakdownItem {
  projectId: string;
  projectName: string;
  color: string;
  archived: boolean;
  deleted: boolean;
  count: number;
  minutes: number;
  percentage: number;
}

export interface AnalyticsReport {
  view: PeriodView;
  bounds: PeriodBounds;
  periodLabel: string;
  totalPomodoros: number;
  totalMinutes: number;
  activeBuckets: number;
  averagePerDay: number;
  averagePerActiveDay: number;
  topProject: ProjectBreakdownItem | null;
  buckets: HistogramBucket[];
  maxBucketCount: number;
  projectBreakdown: ProjectBreakdownItem[];
  filteredSessions: PomodoroSession[];
  periodProjectIds: string[];
}

const WEEKDAY_SHORT = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;
const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
] as const;
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
] as const;
const DAY_SHORT_SUN0 = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export function startOfLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

/** Monday = 0, Tuesday = 1, ..., Sunday = 6 */
export function getIsoWeekdayIndex(date: Date): number {
  return (date.getDay() + 6) % 7;
}

export function startOfLocalWeek(date: Date): Date {
  const dayStart = startOfLocalDay(date);
  const offset = getIsoWeekdayIndex(dayStart);
  return new Date(dayStart.getFullYear(), dayStart.getMonth(), dayStart.getDate() - offset);
}

export function startOfLocalMonth(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
}

export function getDaysInLocalMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

export function getPeriodBounds(view: PeriodView, anchorDate: Date): PeriodBounds {
  if (view === 'day') {
    const start = startOfLocalDay(anchorDate);
    const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
    return {
      startMs: start.getTime(),
      endMs: next.getTime(),
      startDate: start,
      endDateInclusive: start,
      daysInPeriod: 1,
    };
  }

  if (view === 'week') {
    const start = startOfLocalWeek(anchorDate);
    const next = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7);
    const endInclusive = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    return {
      startMs: start.getTime(),
      endMs: next.getTime(),
      startDate: start,
      endDateInclusive: endInclusive,
      daysInPeriod: 7,
    };
  }

  const start = startOfLocalMonth(anchorDate);
  const days = getDaysInLocalMonth(start.getFullYear(), start.getMonth());
  const next = new Date(start.getFullYear(), start.getMonth() + 1, 1);
  const endInclusive = new Date(start.getFullYear(), start.getMonth(), days);
  return {
    startMs: start.getTime(),
    endMs: next.getTime(),
    startDate: start,
    endDateInclusive: endInclusive,
    daysInPeriod: days,
  };
}

export function shiftAnchorDate(view: PeriodView, anchorDate: Date, delta: number): Date {
  if (view === 'day') {
    return new Date(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate() + delta);
  }
  if (view === 'week') {
    const weekStart = startOfLocalWeek(anchorDate);
    return new Date(weekStart.getFullYear(), weekStart.getMonth(), weekStart.getDate() + delta * 7);
  }
  return new Date(anchorDate.getFullYear(), anchorDate.getMonth() + delta, 1);
}

export function isSamePeriod(view: PeriodView, a: Date, b: Date): boolean {
  const ba = getPeriodBounds(view, a);
  const bb = getPeriodBounds(view, b);
  return ba.startMs === bb.startMs;
}

export function formatPeriodLabel(view: PeriodView, anchorDate: Date): string {
  const { startDate, endDateInclusive } = getPeriodBounds(view, anchorDate);

  if (view === 'day') {
    return `${DAY_SHORT_SUN0[startDate.getDay()]}, ${MONTH_SHORT[startDate.getMonth()]} ${startDate.getDate()}, ${startDate.getFullYear()}`;
  }

  if (view === 'week') {
    const sameYear = startDate.getFullYear() === endDateInclusive.getFullYear();
    const sameMonth = sameYear && startDate.getMonth() === endDateInclusive.getMonth();
    if (sameMonth) {
      return `${MONTH_SHORT[startDate.getMonth()]} ${startDate.getDate()} – ${endDateInclusive.getDate()}, ${startDate.getFullYear()}`;
    }
    if (sameYear) {
      return `${MONTH_SHORT[startDate.getMonth()]} ${startDate.getDate()} – ${MONTH_SHORT[endDateInclusive.getMonth()]} ${endDateInclusive.getDate()}, ${startDate.getFullYear()}`;
    }
    return `${MONTH_SHORT[startDate.getMonth()]} ${startDate.getDate()}, ${startDate.getFullYear()} – ${MONTH_SHORT[endDateInclusive.getMonth()]} ${endDateInclusive.getDate()}, ${endDateInclusive.getFullYear()}`;
  }

  return `${MONTH_LONG[startDate.getMonth()]} ${startDate.getFullYear()}`;
}

function formatHourShort(hour: number): string {
  if (hour === 0) return '12a';
  if (hour < 12) return `${hour}a`;
  if (hour === 12) return '12p';
  return `${hour - 12}p`;
}

function formatHourRange(hour: number): string {
  const format12 = (h: number) => {
    const normalized = ((h % 24) + 24) % 24;
    const suffix = normalized < 12 ? 'AM' : 'PM';
    const h12 = normalized % 12 === 0 ? 12 : normalized % 12;
    return `${h12}:00 ${suffix}`;
  };
  return `${format12(hour)} – ${format12(hour + 1)}`;
}

export function resolveProjectMeta(
  projectId: string,
  projectMap: Map<string, Project>,
): { projectName: string; color: string; archived: boolean; deleted: boolean } {
  const project = projectMap.get(projectId);
  if (project) {
    return {
      projectName: project.name,
      color: project.color,
      archived: project.archived,
      deleted: false,
    };
  }
  return {
    projectName: DELETED_PROJECT_NAME,
    color: DELETED_PROJECT_COLOR,
    archived: false,
    deleted: true,
  };
}

export function buildAnalyticsReport(
  sessions: PomodoroSession[],
  projects: Project[],
  view: PeriodView,
  anchorDate: Date,
  selectedProjectId: string | null = null,
): AnalyticsReport {
  const bounds = getPeriodBounds(view, anchorDate);
  const periodLabel = formatPeriodLabel(view, anchorDate);
  const projectMap = new Map<string, Project>();
  for (const p of projects) {
    projectMap.set(p.id, p);
  }

  const periodSessions: PomodoroSession[] = [];
  const periodProjectIdSet = new Set<string>();

  for (const s of sessions) {
    if (s.completedAt >= bounds.startMs && s.completedAt < bounds.endMs) {
      periodSessions.push(s);
      periodProjectIdSet.add(s.projectId);
    }
  }

  const filteredSessions = selectedProjectId
    ? periodSessions.filter((s) => s.projectId === selectedProjectId)
    : periodSessions;

  filteredSessions.sort((a, b) => b.completedAt - a.completedAt);

  // Aggregate per-project totals first so stacked bar segment ordering is consistent
  const totalsByProject = new Map<string, { count: number; minutes: number }>();
  let totalMinutes = 0;

  for (const s of filteredSessions) {
    totalMinutes += s.durationMinutes;
    const entry = totalsByProject.get(s.projectId) ?? { count: 0, minutes: 0 };
    entry.count += 1;
    entry.minutes += s.durationMinutes;
    totalsByProject.set(s.projectId, entry);
  }

  const totalPomodoros = filteredSessions.length;

  const projectBreakdown: ProjectBreakdownItem[] = Array.from(totalsByProject.entries())
    .map(([projectId, stats]) => {
      const meta = resolveProjectMeta(projectId, projectMap);
      return {
        projectId,
        projectName: meta.projectName,
        color: meta.color,
        archived: meta.archived,
        deleted: meta.deleted,
        count: stats.count,
        minutes: stats.minutes,
        percentage: totalPomodoros > 0 ? (stats.count / totalPomodoros) * 100 : 0,
      };
    })
    .sort((a, b) => b.count - a.count || b.minutes - a.minutes || a.projectName.localeCompare(b.projectName));

  const projectOrder = new Map<string, number>();
  projectBreakdown.forEach((item, index) => {
    projectOrder.set(item.projectId, index);
  });

  // Create empty buckets for the selected view
  interface MutableBucket {
    key: string;
    label: string;
    subLabel?: string;
    fullLabel: string;
    totalCount: number;
    totalMinutes: number;
    byProject: Map<string, { count: number; minutes: number }>;
  }

  const mutableBuckets: MutableBucket[] = [];

  if (view === 'day') {
    for (let hour = 0; hour < 24; hour++) {
      mutableBuckets.push({
        key: `h-${hour}`,
        label: formatHourShort(hour),
        fullLabel: formatHourRange(hour),
        totalCount: 0,
        totalMinutes: 0,
        byProject: new Map(),
      });
    }
  } else if (view === 'week') {
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const d = new Date(
        bounds.startDate.getFullYear(),
        bounds.startDate.getMonth(),
        bounds.startDate.getDate() + dayIdx,
      );
      const subLabel = `${MONTH_SHORT[d.getMonth()]} ${d.getDate()}`;
      mutableBuckets.push({
        key: `w-${dayIdx}`,
        label: WEEKDAY_SHORT[dayIdx],
        subLabel,
        fullLabel: `${WEEKDAY_SHORT[dayIdx]}, ${subLabel}, ${d.getFullYear()}`,
        totalCount: 0,
        totalMinutes: 0,
        byProject: new Map(),
      });
    }
  } else {
    for (let day = 1; day <= bounds.daysInPeriod; day++) {
      const d = new Date(bounds.startDate.getFullYear(), bounds.startDate.getMonth(), day);
      mutableBuckets.push({
        key: `m-${day}`,
        label: String(day),
        fullLabel: `${DAY_SHORT_SUN0[d.getDay()]}, ${MONTH_SHORT[d.getMonth()]} ${day}, ${d.getFullYear()}`,
        totalCount: 0,
        totalMinutes: 0,
        byProject: new Map(),
      });
    }
  }

  const activeDayKeys = new Set<string>();

  for (const s of filteredSessions) {
    const completedDate = new Date(s.completedAt);
    activeDayKeys.add(
      `${completedDate.getFullYear()}-${completedDate.getMonth()}-${completedDate.getDate()}`,
    );

    let bucketIndex = 0;
    if (view === 'day') {
      bucketIndex = completedDate.getHours();
    } else if (view === 'week') {
      bucketIndex = getIsoWeekdayIndex(completedDate);
    } else {
      bucketIndex = completedDate.getDate() - 1;
    }

    const bucket = mutableBuckets[bucketIndex];
    if (!bucket) continue;

    bucket.totalCount += 1;
    bucket.totalMinutes += s.durationMinutes;
    const projEntry = bucket.byProject.get(s.projectId) ?? { count: 0, minutes: 0 };
    projEntry.count += 1;
    projEntry.minutes += s.durationMinutes;
    bucket.byProject.set(s.projectId, projEntry);
  }

  let maxBucketCount = 0;
  let activeBuckets = 0;

  const buckets: HistogramBucket[] = mutableBuckets.map((b) => {
    if (b.totalCount > maxBucketCount) maxBucketCount = b.totalCount;
    if (b.totalCount > 0) activeBuckets += 1;

    const segments: BucketSegment[] = Array.from(b.byProject.entries())
      .map(([projectId, stats]) => {
        const meta = resolveProjectMeta(projectId, projectMap);
        return {
          projectId,
          projectName: meta.projectName,
          color: meta.color,
          count: stats.count,
          minutes: stats.minutes,
        };
      })
      .sort(
        (a, bSeg) =>
          (projectOrder.get(a.projectId) ?? Number.MAX_SAFE_INTEGER) -
          (projectOrder.get(bSeg.projectId) ?? Number.MAX_SAFE_INTEGER),
      );

    return {
      key: b.key,
      label: b.label,
      subLabel: b.subLabel,
      fullLabel: b.fullLabel,
      totalCount: b.totalCount,
      totalMinutes: b.totalMinutes,
      segments,
    };
  });

  const activeDayCount = activeDayKeys.size;
  const averagePerDay = bounds.daysInPeriod > 0 ? totalPomodoros / bounds.daysInPeriod : 0;
  const averagePerActiveDay = activeDayCount > 0 ? totalPomodoros / activeDayCount : 0;

  return {
    view,
    bounds,
    periodLabel,
    totalPomodoros,
    totalMinutes,
    activeBuckets,
    averagePerDay,
    averagePerActiveDay,
    topProject: projectBreakdown[0] ?? null,
    buckets,
    maxBucketCount,
    projectBreakdown,
    filteredSessions,
    periodProjectIds: Array.from(periodProjectIdSet),
  };
}

export function createExportPayload(data: {
  projects: Project[];
  sessions: PomodoroSession[];
  settings: TimerSettings;
}): ExportPayload {
  return {
    app: 'BetterPomo',
    schemaVersion: 1,
    exportedAt: Date.now(),
    projects: data.projects,
    sessions: data.sessions,
    settings: sanitizeSettings(data.settings),
  };
}

export interface ParsedImportResult {
  ok: true;
  payload: ExportPayload;
}

export interface ParsedImportError {
  ok: false;
  error: string;
}

export function parseImportPayload(rawJson: string): ParsedImportResult | ParsedImportError {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Invalid JSON file. Could not parse contents.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'JSON root must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;
  if (!Array.isArray(obj.projects) || !Array.isArray(obj.sessions)) {
    return {
      ok: false,
      error: 'Missing required "projects" or "sessions" arrays in backup file.',
    };
  }

  const projects: Project[] = [];
  for (const item of obj.projects) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Record<string, unknown>;
    if (typeof p.id !== 'string' || !p.id.trim()) continue;
    if (typeof p.name !== 'string' || !p.name.trim()) continue;
    projects.push({
      id: p.id.trim(),
      name: p.name.trim().slice(0, 60),
      color: typeof p.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : '#4F46E5',
      archived: Boolean(p.archived),
      createdAt: typeof p.createdAt === 'number' && Number.isFinite(p.createdAt) ? p.createdAt : Date.now(),
    });
  }

  const sessions: PomodoroSession[] = [];
  for (const item of obj.sessions) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Record<string, unknown>;
    if (typeof s.id !== 'string' || !s.id.trim()) continue;
    if (typeof s.projectId !== 'string' || !s.projectId.trim()) continue;
    if (typeof s.completedAt !== 'number' || !Number.isFinite(s.completedAt)) continue;
    const durationMinutes =
      typeof s.durationMinutes === 'number' && Number.isFinite(s.durationMinutes) && s.durationMinutes > 0
        ? Math.round(s.durationMinutes)
        : 25;
    const startedAt =
      typeof s.startedAt === 'number' && Number.isFinite(s.startedAt)
        ? s.startedAt
        : s.completedAt - durationMinutes * 60_000;
    sessions.push({
      id: s.id.trim(),
      projectId: s.projectId.trim(),
      startedAt,
      completedAt: s.completedAt,
      durationMinutes,
    });
  }

  const settings = sanitizeSettings(
    obj.settings && typeof obj.settings === 'object' ? (obj.settings as Partial<TimerSettings>) : undefined,
  );

  return {
    ok: true,
    payload: {
      app: 'BetterPomo',
      schemaVersion: 1,
      exportedAt: typeof obj.exportedAt === 'number' ? obj.exportedAt : Date.now(),
      projects,
      sessions,
      settings,
    },
  };
}

export function mergeImportedData(
  existing: { projects: Project[]; sessions: PomodoroSession[]; settings: TimerSettings },
  incoming: ExportPayload,
  mode: 'merge' | 'replace',
): { projects: Project[]; sessions: PomodoroSession[]; settings: TimerSettings } {
  if (mode === 'replace') {
    return {
      projects: incoming.projects,
      sessions: [...incoming.sessions].sort((a, b) => b.completedAt - a.completedAt),
      settings: incoming.settings,
    };
  }

  const projectById = new Map<string, Project>();
  for (const p of existing.projects) projectById.set(p.id, p);
  for (const p of incoming.projects) {
    if (!projectById.has(p.id)) {
      projectById.set(p.id, p);
    }
  }

  const sessionById = new Map<string, PomodoroSession>();
  for (const s of existing.sessions) sessionById.set(s.id, s);
  for (const s of incoming.sessions) {
    if (!sessionById.has(s.id)) {
      sessionById.set(s.id, s);
    }
  }

  return {
    projects: Array.from(projectById.values()),
    sessions: Array.from(sessionById.values()).sort((a, b) => b.completedAt - a.completedAt),
    settings: existing.settings,
  };
}

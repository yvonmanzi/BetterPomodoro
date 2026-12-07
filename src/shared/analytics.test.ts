import { describe, expect, it } from 'vitest';
import {
  buildAnalyticsReport,
  createExportPayload,
  formatPeriodLabel,
  getPeriodBounds,
  mergeImportedData,
  parseImportPayload,
  shiftAnchorDate,
} from './analytics';
import { DEFAULT_SETTINGS, type PomodoroSession, type Project } from './types';

function localTs(year: number, month1Based: number, day: number, hour = 10, minute = 0): number {
  return new Date(year, month1Based - 1, day, hour, minute, 0, 0).getTime();
}

function makeSession(
  id: string,
  projectId: string,
  year: number,
  month1Based: number,
  day: number,
  hour: number,
  durationMinutes = 25,
): PomodoroSession {
  const completedAt = localTs(year, month1Based, day, hour, 30);
  return {
    id,
    projectId,
    startedAt: completedAt - durationMinutes * 60_000,
    completedAt,
    durationMinutes,
  };
}

describe('analytics date bounds & navigation (local time)', () => {
  it('computes exact local Day bounds', () => {
    const anchor = new Date(2026, 11, 5, 14, 45); // Dec 5, 2026 2:45 PM
    const bounds = getPeriodBounds('day', anchor);
    expect(bounds.daysInPeriod).toBe(1);
    expect(bounds.startMs).toBe(new Date(2026, 11, 5, 0, 0, 0, 0).getTime());
    expect(bounds.endMs).toBe(new Date(2026, 11, 6, 0, 0, 0, 0).getTime());
  });

  it('computes ISO Week bounds (Mon–Sun) including Sunday and cross-month weeks', () => {
    // Saturday Dec 5, 2026 -> Week is Mon Nov 30 – Sun Dec 6, 2026
    const satBounds = getPeriodBounds('week', new Date(2026, 11, 5, 15, 0));
    expect(satBounds.daysInPeriod).toBe(7);
    expect(satBounds.startDate.getFullYear()).toBe(2026);
    expect(satBounds.startDate.getMonth()).toBe(10); // Nov
    expect(satBounds.startDate.getDate()).toBe(30);
    expect(satBounds.endDateInclusive.getMonth()).toBe(11); // Dec
    expect(satBounds.endDateInclusive.getDate()).toBe(6);

    // Sunday Dec 6, 2026 must still belong to the same week Mon Nov 30 – Sun Dec 6
    const sunBounds = getPeriodBounds('week', new Date(2026, 11, 6, 23, 59));
    expect(sunBounds.startMs).toBe(satBounds.startMs);
    expect(sunBounds.endMs).toBe(satBounds.endMs);
  });

  it('computes Month bounds including leap February', () => {
    const leapFeb = getPeriodBounds('month', new Date(2024, 1, 15));
    expect(leapFeb.daysInPeriod).toBe(29);
    expect(leapFeb.endDateInclusive.getDate()).toBe(29);

    const dec2026 = getPeriodBounds('month', new Date(2026, 11, 19));
    expect(dec2026.daysInPeriod).toBe(31);
    expect(dec2026.startDate.getDate()).toBe(1);
    expect(dec2026.endDateInclusive.getDate()).toBe(31);
  });

  it('shifts month anchor without skipping short months (Jan 31 -> Feb 1)', () => {
    const jan31 = new Date(2026, 0, 31);
    const feb = shiftAnchorDate('month', jan31, 1);
    expect(feb.getFullYear()).toBe(2026);
    expect(feb.getMonth()).toBe(1); // Feb
    expect(feb.getDate()).toBe(1);

    const prevDec = shiftAnchorDate('month', jan31, -1);
    expect(prevDec.getFullYear()).toBe(2025);
    expect(prevDec.getMonth()).toBe(11); // Dec 2025
  });

  it('formats period labels cleanly across same-month, cross-month, and cross-year weeks', () => {
    expect(formatPeriodLabel('day', new Date(2026, 11, 5))).toBe('Sat, Dec 5, 2026');
    expect(formatPeriodLabel('week', new Date(2026, 11, 5))).toBe('Nov 30 – Dec 6, 2026');
    expect(formatPeriodLabel('week', new Date(2026, 11, 10))).toBe('Dec 7 – 13, 2026');
    expect(formatPeriodLabel('week', new Date(2026, 11, 30))).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(formatPeriodLabel('month', new Date(2026, 11, 5))).toBe('December 2026');
  });
});

describe('analytics bucketing, project filtering, and aggregation', () => {
  const projects: Project[] = [
    { id: 'ai', name: 'AI', color: '#4F46E5', archived: false, createdAt: 1 },
    { id: 'reading', name: 'Reading', color: '#16A34A', archived: false, createdAt: 2 },
    { id: 'legacy', name: 'Old Work', color: '#EA580C', archived: true, createdAt: 3 },
  ];

  const sessions: PomodoroSession[] = [
    // Mon Nov 30, 2026 (in week Nov 30 – Dec 6)
    makeSession('s1', 'ai', 2026, 11, 30, 9, 25),
    makeSession('s2', 'ai', 2026, 11, 30, 10, 25),
    // Wed Dec 2, 2026
    makeSession('s3', 'reading', 2026, 12, 2, 14, 30),
    makeSession('s4', 'ai', 2026, 12, 2, 14, 25),
    // Sat Dec 5, 2026
    makeSession('s5', 'ai', 2026, 12, 5, 9, 25),
    makeSession('s6', 'legacy', 2026, 12, 5, 16, 25),
    makeSession('s7', 'deleted-proj', 2026, 12, 5, 16, 25),
    // Previous month (Nov 15, 2026)
    makeSession('s8', 'reading', 2026, 11, 15, 11, 25),
  ];

  it('buckets Day view into 24 local hours and preserves archived/deleted metadata', () => {
    const report = buildAnalyticsReport(sessions, projects, 'day', new Date(2026, 11, 5), null);
    expect(report.buckets).toHaveLength(24);
    expect(report.totalPomodoros).toBe(3);
    expect(report.totalMinutes).toBe(75);
    expect(report.activeBuckets).toBe(2);

    // 9 AM has 1 AI session
    expect(report.buckets[9].totalCount).toBe(1);
    expect(report.buckets[9].segments[0].projectName).toBe('AI');

    // 4 PM (16) has 1 archived + 1 deleted project session
    expect(report.buckets[16].totalCount).toBe(2);
    const namesAt16 = report.buckets[16].segments.map((s) => s.projectName).sort();
    expect(namesAt16).toEqual(['Deleted Project', 'Old Work']);
  });

  it('buckets Week view into Mon–Sun and filters accurately by project', () => {
    const anchor = new Date(2026, 11, 5); // Week Nov 30 – Dec 6, 2026
    const allWeek = buildAnalyticsReport(sessions, projects, 'week', anchor, null);

    expect(allWeek.buckets).toHaveLength(7);
    expect(allWeek.totalPomodoros).toBe(7);
    expect(allWeek.buckets[0].label).toBe('Mon');
    expect(allWeek.buckets[0].totalCount).toBe(2); // Nov 30
    expect(allWeek.buckets[2].label).toBe('Wed');
    expect(allWeek.buckets[2].totalCount).toBe(2); // Dec 2
    expect(allWeek.buckets[5].label).toBe('Sat');
    expect(allWeek.buckets[5].totalCount).toBe(3); // Dec 5
    expect(allWeek.topProject?.projectId).toBe('ai');
    expect(allWeek.topProject?.count).toBe(4);

    // Filter to "AI" for the week -> "how many pomodoros I worked on AI this week"
    const aiWeek = buildAnalyticsReport(sessions, projects, 'week', anchor, 'ai');
    expect(aiWeek.totalPomodoros).toBe(4);
    expect(aiWeek.totalMinutes).toBe(100);
    expect(aiWeek.buckets[0].totalCount).toBe(2); // Mon
    expect(aiWeek.buckets[2].totalCount).toBe(1); // Wed
    expect(aiWeek.buckets[5].totalCount).toBe(1); // Sat
    expect(aiWeek.projectBreakdown).toHaveLength(1);
    expect(aiWeek.projectBreakdown[0].percentage).toBeCloseTo(100);
  });

  it('buckets Month view by day of month and excludes neighboring months', () => {
    const decReport = buildAnalyticsReport(sessions, projects, 'month', new Date(2026, 11, 5), null);
    expect(decReport.buckets).toHaveLength(31);
    expect(decReport.totalPomodoros).toBe(5); // Dec 2 (2) + Dec 5 (3); excludes Nov 30 and Nov 15
    expect(decReport.buckets[1].totalCount).toBe(2); // Day 2 -> index 1
    expect(decReport.buckets[4].totalCount).toBe(3); // Day 5 -> index 4

    // Previous month (November 2026) -> Nov 15 (1) + Nov 30 (2) = 3
    const novAnchor = shiftAnchorDate('month', new Date(2026, 11, 5), -1);
    const novReport = buildAnalyticsReport(sessions, projects, 'month', novAnchor, null);
    expect(novReport.buckets).toHaveLength(30);
    expect(novReport.totalPomodoros).toBe(3);
    expect(novReport.buckets[14].totalCount).toBe(1); // Nov 15
    expect(novReport.buckets[29].totalCount).toBe(2); // Nov 30
  });
});

describe('JSON export & import', () => {
  const projects: Project[] = [
    { id: 'p1', name: 'AI', color: '#4F46E5', archived: false, createdAt: 100 },
  ];
  const sessions: PomodoroSession[] = [
    makeSession('s1', 'p1', 2026, 12, 5, 10, 25),
  ];

  it('round-trips valid payloads and rejects malformed input', () => {
    const payload = createExportPayload({ projects, sessions, settings: DEFAULT_SETTINGS });
    const parsed = parseImportPayload(JSON.stringify(payload));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.payload.projects).toHaveLength(1);
      expect(parsed.payload.sessions).toHaveLength(1);
      expect(parsed.payload.settings).toEqual(DEFAULT_SETTINGS);
    }

    expect(parseImportPayload('not json').ok).toBe(false);
    expect(parseImportPayload('{"foo": 1}').ok).toBe(false);
  });

  it('merges without duplicating existing IDs and replaces cleanly', () => {
    const incoming = createExportPayload({
      projects: [
        { id: 'p1', name: 'AI Renamed', color: '#000000', archived: false, createdAt: 100 },
        { id: 'p2', name: 'Reading', color: '#16A34A', archived: false, createdAt: 200 },
      ],
      sessions: [
        makeSession('s1', 'p1', 2026, 12, 5, 10, 25), // duplicate id
        makeSession('s2', 'p2', 2026, 12, 5, 11, 25), // new
      ],
      settings: { ...DEFAULT_SETTINGS, focusMinutes: 45 },
    });

    const merged = mergeImportedData(
      { projects, sessions, settings: DEFAULT_SETTINGS },
      incoming,
      'merge',
    );
    expect(merged.projects).toHaveLength(2);
    expect(merged.projects.find((p) => p.id === 'p1')?.name).toBe('AI'); // preserves existing
    expect(merged.sessions).toHaveLength(2);
    expect(merged.settings.focusMinutes).toBe(25);

    const replaced = mergeImportedData(
      { projects, sessions, settings: DEFAULT_SETTINGS },
      incoming,
      'replace',
    );
    expect(replaced.projects).toHaveLength(2);
    expect(replaced.projects.find((p) => p.id === 'p1')?.name).toBe('AI Renamed');
    expect(replaced.settings.focusMinutes).toBe(45);
  });
});

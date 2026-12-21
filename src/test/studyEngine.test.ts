import { beforeEach, describe, expect, it } from 'vitest';
import {
  AllUserStudyData,
  DEFAULT_MINI_TASK_TEMPLATES,
  INITIAL_SUBJECTS_SEED,
  StudyStorageAdapter,
  buildNewActiveTimer,
  buildPausedActiveTimer,
  buildReportEntriesForDate,
  buildResumedActiveTimer,
  buildSessionsFromActiveTimer,
  computeMiniTasksDurationMs,
  createDefaultSettings,
  getActiveTimerElapsedMs,
  getMiniTasksForDate,
  isActiveTimerAlreadySaved,
  pauseActiveTimer,
  resumeActiveTimer,
  saveDailyReportToCloud,
  startSubjectTimer,
  stopAndPersistActiveTimer,
  stopAndPersistActiveTimerDetailed,
  toggleSickDayInCloud,
  withRetry,
} from '../db/database';
import { getFlightRating } from '../components/ShareableReportCard';
import {
  AchievementUnlock,
  ActiveTimerState,
  AppSettings,
  DailyReport,
  StudySession,
  Subject,
} from '../types/models';
import {
  computeMilestonesSummary,
  computeOverallAnalytics,
  computeStreaks,
  computeWeeklyReview,
} from '../utils/analyticsEngine';
import {
  exportDatabaseToJson,
  importDatabaseFromBackup,
  validateBackupJson,
} from '../utils/backupEngine';
import {
  addDays,
  formatTimeRange,
  getStudyDateForTimestamp,
  splitIntervalByStudyDay,
} from '../utils/dateBoundary';

/**
 * In-memory PostgreSQL simulation implementing StudyStorageAdapter
 * with per-user RLS isolation and controllable failure injection.
 */
class InMemoryCloudAdapter implements StudyStorageAdapter {
  private stores = new Map<string, AllUserStudyData>();
  public failNextWrites = 0;

  private getOrInit(userId: string): AllUserStudyData {
    let data = this.stores.get(userId);
    if (!data) {
      const now = Date.now();
      data = {
        subjects: INITIAL_SUBJECTS_SEED.map((s) => ({
          ...s,
          createdAt: now,
          updatedAt: now,
        })),
        sessions: [],
        activeTimer: undefined,
        dailyReports: [],
        settings: createDefaultSettings(now),
        achievements: [],
      };
      this.stores.set(userId, data);
    }
    return data;
  }

  private checkFailure() {
    if (this.failNextWrites > 0) {
      this.failNextWrites -= 1;
      throw new Error('Simulated transient Supabase network error');
    }
  }

  async loadAll(userId: string): Promise<AllUserStudyData> {
    const d = this.getOrInit(userId);
    return structuredClone(d);
  }

  async upsertSubjects(userId: string, subjects: Subject[]): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    const map = new Map(d.subjects.map((s) => [s.id, s]));
    for (const s of subjects) map.set(s.id, structuredClone(s));
    d.subjects = Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }

  async deleteSubject(userId: string, subjectId: string): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.subjects = d.subjects.filter((s) => s.id !== subjectId);
  }

  async insertSessions(userId: string, sessions: StudySession[]): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    const map = new Map(d.sessions.map((s) => [s.id, s]));
    for (const s of sessions) map.set(s.id, structuredClone(s));
    d.sessions = Array.from(map.values()).sort((a, b) => a.startedAt - b.startedAt);
  }

  async deleteSession(userId: string, sessionId: string): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.sessions = d.sessions.filter((s) => s.id !== sessionId);
  }

  async upsertActiveTimer(userId: string, timer: ActiveTimerState): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.activeTimer = structuredClone(timer);
  }

  async deleteActiveTimer(userId: string): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.activeTimer = undefined;
  }

  async upsertDailyReport(userId: string, report: DailyReport): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.dailyReports = [
      ...d.dailyReports.filter((r) => r.studyDate !== report.studyDate),
      structuredClone(report),
    ];
  }

  async upsertSettings(userId: string, settings: AppSettings): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    d.settings = structuredClone(settings);
  }

  async upsertAchievements(
    userId: string,
    unlocks: AchievementUnlock[]
  ): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    const map = new Map(d.achievements.map((a) => [a.id, a]));
    for (const u of unlocks) map.set(u.id, structuredClone(u));
    d.achievements = Array.from(map.values());
  }

  async deleteAchievements(userId: string, ids: string[]): Promise<void> {
    this.checkFailure();
    const d = this.getOrInit(userId);
    const set = new Set(ids);
    d.achievements = d.achievements.filter((a) => !set.has(a.id));
  }

  async replaceAllData(userId: string, data: AllUserStudyData): Promise<void> {
    this.checkFailure();
    this.stores.set(userId, structuredClone(data));
  }
}

let adapter: InMemoryCloudAdapter;
const USER_A = 'user-uuid-a';
const USER_B = 'user-uuid-b';

beforeEach(() => {
  adapter = new InMemoryCloudAdapter();
});

describe('Cloud Defaults, RLS Isolation & 4:00 AM Study-Day Boundary', () => {
  it('initializes per-user defaults (6h/9h/45h) and isolates data between users', async () => {
    const aData = await adapter.loadAll(USER_A);
    expect(aData.settings.minDailyHours).toBe(6);
    expect(aData.settings.targetDailyHours).toBe(9);
    expect(aData.settings.weeklyTargetHours).toBe(45);
    expect(aData.subjects.length).toBe(6);

    const t0 = new Date(2026, 11, 10, 10, 0, 0).getTime();
    await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      aData.settings,
      t0,
      'User A note'
    );
    const bData = await adapter.loadAll(USER_B);
    expect(bData.activeTimer).toBeUndefined();
    expect(bData.sessions.length).toBe(0);
  });

  it('attributes 02:30 AM to previous day and splits sessions crossing 4:00 AM', () => {
    const t230am = new Date(2026, 11, 10, 2, 30, 0).getTime();
    const t400am = new Date(2026, 11, 10, 4, 0, 0).getTime();
    expect(getStudyDateForTimestamp(t230am, 4)).toBe('2026-12-09');
    expect(getStudyDateForTimestamp(t400am, 4)).toBe('2026-12-10');

    const start = new Date(2026, 11, 10, 3, 0, 0).getTime();
    const end = new Date(2026, 11, 10, 5, 0, 0).getTime();
    const segments = splitIntervalByStudyDay(start, end, 2 * 3600000, 4);
    expect(segments.length).toBe(2);
    expect(segments[0].studyDate).toBe('2026-12-09');
    expect(segments[1].studyDate).toBe('2026-12-10');
    expect(segments[0].durationMs + segments[1].durationMs).toBe(2 * 3600000);
  });

  it('formats session time ranges in 12-hour format like 1:14 pm to 2:36 pm', () => {
    const start = new Date(2026, 11, 10, 13, 14, 0).getTime();
    const end = new Date(2026, 11, 10, 14, 36, 0).getTime();
    expect(formatTimeRange(start, end)).toBe('1:14 pm to 2:36 pm');
  });
});

describe('Cloud Timer Recovery, Retries & Confirmation Guarantees', () => {
  it('recovers active timer directly from cloud across simulated refresh/reopen', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 10, 10, 0, 0).getTime();

    await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      data.settings,
      t0,
      'Mechanics'
    );

    // Simulate browser closed and reopened 45 minutes later -> fresh loadAll from Supabase
    const reopened = await adapter.loadAll(USER_A);
    const tWake = t0 + 45 * 60000;
    expect(getActiveTimerElapsedMs(reopened.activeTimer, tWake)).toBe(45 * 60000);

    const paused = await pauseActiveTimer(
      adapter,
      USER_A,
      reopened.activeTimer,
      tWake
    );
    const resumed = await resumeActiveTimer(
      adapter,
      USER_A,
      paused!,
      tWake + 15 * 60000
    );
    const saved = await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      resumed,
      reopened.settings,
      tWake + 30 * 60000
    );

    expect(saved.length).toBe(1);
    expect(saved[0].durationMs).toBe(60 * 60000);
    const afterStop = await adapter.loadAll(USER_A);
    expect(afterStop.activeTimer).toBeUndefined();
    expect(afterStop.sessions.length).toBe(1);
  });

  it('retries transient failures automatically and never clears active timer if DB save fails', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 10, 9, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-mathematics',
      undefined,
      data.settings,
      t0,
      'Calculus'
    );

    // 2 transient failures -> withRetry (3 attempts) succeeds on 3rd attempt
    adapter.failNextWrites = 2;
    const saved = await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      activeTimer,
      data.settings,
      t0 + 3600000
    );
    expect(saved.length).toBe(1);

    // 4 consecutive failures (> 3 attempts) -> must throw and preserve activeTimer in DB
    const { activeTimer: active2 } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-english',
      undefined,
      data.settings,
      t0 + 4000000,
      'Grammar'
    );
    adapter.failNextWrites = 4;
    await expect(
      stopAndPersistActiveTimer(
        adapter,
        USER_A,
        active2,
        data.settings,
        t0 + 5000000
      )
    ).rejects.toThrow();

    adapter.failNextWrites = 0;
    const stillActive = await adapter.loadAll(USER_A);
    expect(stillActive.activeTimer?.subjectId).toBe('sub-english');
    // Only the first confirmed session is saved
    expect(stillActive.sessions.length).toBe(1);

    // Retry helper sanity
    adapter.failNextWrites = 1;
    await expect(
      withRetry(() => adapter.deleteActiveTimer(USER_A), 3, 10)
    ).resolves.toBeUndefined();
  });

  it('produces idempotent session IDs so duplicate stop calls never duplicate study hours', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 18, 10, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      data.settings,
      t0,
      'Double-click stress test'
    );

    const tStop = t0 + 3600000; // 1 hour
    // Simulate 3 rapid concurrent/duplicate stop calls using the same activeTimer snapshot
    await Promise.all([
      stopAndPersistActiveTimer(adapter, USER_A, activeTimer, data.settings, tStop),
      stopAndPersistActiveTimer(adapter, USER_A, activeTimer, data.settings, tStop + 100),
      stopAndPersistActiveTimer(adapter, USER_A, activeTimer, data.settings, tStop + 200),
    ]);

    const after = await adapter.loadAll(USER_A);
    expect(after.sessions.length).toBe(1);
    expect(after.sessions[0].durationMs).toBeGreaterThanOrEqual(3600000);
    expect(after.sessions[0].durationMs).toBeLessThan(3601000);
  });

  it('handles start -> rapid pause/resume cycles, <1s taps, and subject switching with exact math', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 21, 9, 0, 0).getTime();

    // Pure state transitions: 10m run -> 5m pause -> 15m run -> 10m pause -> 5m run = 30m active
    let timer = buildNewActiveTimer('sub-physics', data.settings, t0, 'Kinematics');
    timer = buildPausedActiveTimer(timer, t0 + 10 * 60000);
    expect(getActiveTimerElapsedMs(timer, t0 + 15 * 60000)).toBe(10 * 60000);
    timer = buildResumedActiveTimer(timer, t0 + 15 * 60000);
    timer = buildPausedActiveTimer(timer, t0 + 30 * 60000);
    timer = buildResumedActiveTimer(timer, t0 + 40 * 60000);

    const sessions = buildSessionsFromActiveTimer(
      timer,
      data.settings,
      t0 + 45 * 60000
    );
    expect(sessions.length).toBe(1);
    expect(sessions[0].durationMs).toBe(30 * 60000);

    // Sub-1s accidental tap produces 0 sessions
    const shortTimer = buildNewActiveTimer('sub-gk', data.settings, t0);
    expect(
      buildSessionsFromActiveTimer(shortTimer, data.settings, t0 + 400).length
    ).toBe(0);

    // Multi-subject switching sequence: Physics (20m) -> Math (15m) -> Math again (no-op) -> Stop
    const s1 = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      data.settings,
      t0,
      'Optics'
    );
    const s2 = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-mathematics',
      s1.activeTimer,
      data.settings,
      t0 + 20 * 60000,
      'Vectors'
    );
    expect(s2.savedSessions.length).toBe(1);
    expect(s2.savedSessions[0].durationMs).toBe(20 * 60000);

    // Clicking same running subject is a no-op
    const s2Same = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-mathematics',
      s2.activeTimer,
      data.settings,
      t0 + 25 * 60000
    );
    expect(s2Same.savedSessions.length).toBe(0);
    expect(s2Same.activeTimer.sessionStartTimestamp).toBe(t0 + 20 * 60000);

    await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      s2Same.activeTimer,
      data.settings,
      t0 + 35 * 60000
    );

    const finalState = await adapter.loadAll(USER_A);
    expect(finalState.activeTimer).toBeUndefined();
    expect(finalState.sessions.length).toBe(2);
    const total = finalState.sessions.reduce((acc, s) => acc + s.durationMs, 0);
    expect(total).toBe(35 * 60000);
  });

  it('prevents double-counting if insertSessions succeeds but deleteActiveTimer fails', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 21, 11, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-reasoning',
      undefined,
      data.settings,
      t0,
      'Puzzles'
    );

    // Make insertSessions succeed, then fail the next 3 deleteActiveTimer calls (exhausting 3 retries)
    const origDelete = adapter.deleteActiveTimer.bind(adapter);
    let deleteFails = 3;
    adapter.deleteActiveTimer = async (uid: string) => {
      if (deleteFails > 0) {
        deleteFails -= 1;
        throw new Error('Transient cleanup error');
      }
      return origDelete(uid);
    };

    const res = await stopAndPersistActiveTimerDetailed(
      adapter,
      USER_A,
      activeTimer,
      data.settings,
      t0 + 45 * 60000
    );
    expect(res.savedSessions.length).toBe(1);
    expect(res.savedSessions[0].durationMs).toBe(45 * 60000);
    expect(res.activeTimerCleared).toBe(false);
    expect(res.cleanupError).toBeDefined();

    // Even if active_timers row was left behind in DB, isActiveTimerAlreadySaved catches it
    const stateAfter = await adapter.loadAll(USER_A);
    expect(
      isActiveTimerAlreadySaved(stateAfter.activeTimer, stateAfter.sessions)
    ).toBe(true);
    expect(stateAfter.sessions.length).toBe(1);
  });
});

describe('Reports, Controlled Edits, Sick Days & ATC Milestones in Cloud', () => {
  it('excludes pending sessions until finalized, preserves sick-day streaks, and updates milestones on edit', async () => {
    let data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 8, 8, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      data.settings,
      t0,
      'Thermo'
    );
    await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      activeTimer,
      data.settings,
      t0 + 6 * 3600000
    );

    data = await adapter.loadAll(USER_A);
    let analytics = computeOverallAnalytics(
      data.dailyReports,
      data.subjects,
      data.settings,
      '2026-12-08',
      '2026-12-10',
      '2026-12-10'
    );
    expect(analytics.totalMs).toBe(0);

    // Finalize Dec 08
    const entries08 = buildReportEntriesForDate(
      '2026-12-08',
      data.sessions,
      data.subjects,
      null
    );
    const res08 = await saveDailyReportToCloud(
      adapter,
      USER_A,
      {
        studyDate: '2026-12-08',
        status: 'finalized',
        isSickDay: false,
        entries: entries08,
      },
      {
        allReports: data.dailyReports,
        subjects: data.subjects,
        settings: data.settings,
        currentUnlocks: data.achievements,
      }
    );
    expect(res08.newlyUnlockedMilestones).toContain('first-clearance');
    expect(res08.newlyUnlockedMilestones).toContain('minimum-clearance');

    // Sick day on Dec 09
    data = await adapter.loadAll(USER_A);
    await toggleSickDayInCloud(adapter, USER_A, '2026-12-09', true, 'Rest', {
      allReports: data.dailyReports,
      sessions: data.sessions,
      subjects: data.subjects,
      settings: data.settings,
      currentUnlocks: data.achievements,
    });

    // Finalize Dec 10 with 9h Mathematics
    data = await adapter.loadAll(USER_A);
    const t10 = new Date(2026, 11, 10, 8, 0, 0).getTime();
    const { activeTimer: t10Timer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-mathematics',
      undefined,
      data.settings,
      t10,
      'Algebra'
    );
    await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      t10Timer,
      data.settings,
      t10 + 9 * 3600000
    );

    data = await adapter.loadAll(USER_A);
    const entries10 = buildReportEntriesForDate(
      '2026-12-10',
      data.sessions,
      data.subjects,
      null
    );
    const res10 = await saveDailyReportToCloud(
      adapter,
      USER_A,
      {
        studyDate: '2026-12-10',
        status: 'finalized',
        isSickDay: false,
        entries: entries10,
      },
      {
        allReports: data.dailyReports,
        subjects: data.subjects,
        settings: data.settings,
        currentUnlocks: data.achievements,
      }
    );
    expect(res10.newlyUnlockedMilestones).toContain('full-flight');

    // Verify after fresh reload
    data = await adapter.loadAll(USER_A);
    const streaks = computeStreaks(data.dailyReports, data.settings, '2026-12-10');
    expect(streaks.currentStreak).toBe(2);
    expect(streaks.totalSickDays).toBe(1);

    // Controlled edit reducing Dec 10 from 9h to 7h revokes 'full-flight'
    await saveDailyReportToCloud(
      adapter,
      USER_A,
      {
        studyDate: '2026-12-10',
        status: 'finalized',
        isSickDay: false,
        entries: entries10.map((e) => ({ ...e, recordedMs: 7 * 3600000 })),
        editReason: 'Corrected duration',
      },
      {
        existingReport: res10.report,
        allReports: data.dailyReports,
        subjects: data.subjects,
        settings: data.settings,
        currentUnlocks: data.achievements,
      }
    );

    data = await adapter.loadAll(USER_A);
    const milestones = computeMilestonesSummary(
      data.dailyReports,
      data.subjects,
      data.settings,
      '2026-12-10'
    );
    expect(milestones.milestones.find((m) => m.id === 'full-flight')?.unlocked).toBe(
      false
    );
    const weekly = computeWeeklyReview(
      data.dailyReports,
      data.subjects,
      data.settings,
      '2026-12-10',
      '2026-12-10'
    );
    expect(weekly.totalMs).toBe(13 * 3600000);
  });

  it('tracks weekly and lifetime ATC milestones across a 7-day finalized run', async () => {
    let data = await adapter.loadAll(USER_A);
    for (let i = 0; i < 7; i++) {
      const dateStr = addDays('2026-11-30', i);
      await saveDailyReportToCloud(
        adapter,
        USER_A,
        {
          studyDate: dateStr,
          status: 'finalized',
          isSickDay: false,
          entries: [
            {
              id: `e-${i}`,
              subjectId: 'sub-physics',
              subjectNameSnapshot: 'Physics',
              recordedMs: 7.5 * 3600000,
              timerRecordedMs: 7.5 * 3600000,
              notes: 'Practice',
            },
          ],
        },
        {
          allReports: data.dailyReports,
          subjects: data.subjects,
          settings: data.settings,
          currentUnlocks: data.achievements,
        }
      );
      data = await adapter.loadAll(USER_A);
    }

    const summary = computeMilestonesSummary(
      data.dailyReports,
      data.subjects,
      data.settings,
      '2026-12-06'
    );
    const find = (id: string) => summary.milestones.find((m) => m.id === id)!;
    expect(find('consistent-operations').completedDate).toBe('2026-12-04');
    expect(find('weekly-controller').completedDate).toBe('2026-12-05');
    expect(find('seven-day-runway').completedDate).toBe('2026-12-06');
    expect(find('lifetime-25').completedDate).toBe('2026-12-03');
  });
});

describe('Cloud JSON Backup Export, Validation & Restore', () => {
  it('exports checksummed JSON, deduplicates on merge, and restores cleanly into a fresh account', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 10, 10, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-english',
      undefined,
      data.settings,
      t0,
      'Essay'
    );
    await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      activeTimer,
      data.settings,
      t0 + 3600000
    );

    const payload = await exportDatabaseToJson(adapter, USER_A);
    const jsonStr = JSON.stringify(payload);
    expect(validateBackupJson(jsonStr).valid).toBe(true);
    expect(validateBackupJson(jsonStr.replace('Essay', 'Tampered')).valid).toBe(
      false
    );

    const mergeReport = await importDatabaseFromBackup(
      adapter,
      USER_A,
      payload,
      'merge'
    );
    expect(mergeReport.sessionsAdded).toBe(0);
    expect(mergeReport.sessionsSkippedDuplicates).toBe(1);

    const replaceReport = await importDatabaseFromBackup(
      adapter,
      USER_B,
      payload,
      'replace'
    );
    expect(replaceReport.sessionsAdded).toBe(1);
    const userBData = await adapter.loadAll(USER_B);
    expect(userBData.sessions.length).toBe(1);
    expect(userBData.sessions[0].notes).toBe('Essay');
  });
});

describe('Daily Mandatory Drills (custom time spent & >6h Bonus Rating)', () => {
  it('defaults drills to 0m, adds user-entered drill minutes to totalRecordedMs, preserves custom minutes on reload, and awards bonus rating when all done and >6h', async () => {
    const data = await adapter.loadAll(USER_A);
    const tasks = getMiniTasksForDate(data.settings, null);
    expect(tasks.length).toBe(4);
    expect(DEFAULT_MINI_TASK_TEMPLATES[0].title).toContain('5 vocab words');
    expect(tasks.every((t) => t.minutes === 0)).toBe(true);

    // Checking drills with default 0 minutes must NOT add +10m automatically
    const completedZeroMinutes = tasks.map((t) => ({
      ...t,
      completed: true,
    }));
    expect(computeMiniTasksDurationMs(completedZeroMinutes)).toBe(0);

    // Enter actual time spent per drill (15 + 12 + 8 + 10 = 45m) and mark completed
    const enteredMinutes = [15, 12, 8, 10];
    const completedTasks = tasks.map((t, idx) => ({
      ...t,
      minutes: enteredMinutes[idx],
      completed: true,
      notes: 'Practiced thoroughly',
    }));
    expect(computeMiniTasksDurationMs(completedTasks)).toBe(45 * 60000);

    // Finalize report with 6h subject study + 45m drills = 6h 45m (> 6h)
    const saved = await saveDailyReportToCloud(
      adapter,
      USER_A,
      {
        studyDate: '2026-12-11',
        status: 'finalized',
        isSickDay: false,
        entries: [
          {
            id: 'e-1',
            subjectId: 'sub-mathematics',
            subjectNameSnapshot: 'Mathematics',
            recordedMs: 6 * 3600000,
            timerRecordedMs: 6 * 3600000,
            notes: 'Calculus',
          },
        ],
        miniTasks: completedTasks,
      },
      {
        allReports: data.dailyReports,
        subjects: data.subjects,
        settings: data.settings,
        currentUnlocks: data.achievements,
      }
    );

    expect(saved.report.totalRecordedMs).toBe(6 * 3600000 + 45 * 60000);

    // Reloading tasks for that report preserves user-entered minutes (does not overwrite with template 0)
    const reloadedTasks = getMiniTasksForDate(data.settings, saved.report);
    expect(reloadedTasks.map((t) => t.minutes)).toEqual([15, 12, 8, 10]);

    // Bonus rating awarded when all drills done AND > 6 hours (base 3 stars -> 4 stars!)
    const ratingWithBonus = getFlightRating(
      saved.report.totalRecordedMs,
      6,
      9,
      false,
      true
    );
    expect(ratingWithBonus.bonusAwarded).toBe(true);
    expect(ratingWithBonus.stars).toBe(4);

    // No bonus if <= 6 hours even when all drills done
    const underSixHours = getFlightRating(5.5 * 3600000, 6, 9, false, true);
    expect(underSixHours.bonusAwarded).toBe(false);

    // No bonus if > 6 hours but drills incomplete
    const missingDrills = getFlightRating(6.5 * 3600000, 6, 9, false, false);
    expect(missingDrills.bonusAwarded).toBe(false);
    expect(missingDrills.stars).toBe(3);
  });

  it('records actual study time on sick days while preserving streak exemption', async () => {
    const data = await adapter.loadAll(USER_A);
    const t0 = new Date(2026, 11, 12, 14, 0, 0).getTime();
    const { activeTimer } = await startSubjectTimer(
      adapter,
      USER_A,
      'sub-physics',
      undefined,
      data.settings,
      t0,
      'Light revision while unwell'
    );
    await stopAndPersistActiveTimer(
      adapter,
      USER_A,
      activeTimer,
      data.settings,
      t0 + 2.5 * 3600000
    );

    const updated = await adapter.loadAll(USER_A);
    const sickRes = await toggleSickDayInCloud(
      adapter,
      USER_A,
      '2026-12-12',
      true,
      'Mild fever, low performance',
      {
        allReports: updated.dailyReports,
        sessions: updated.sessions,
        subjects: updated.subjects,
        settings: updated.settings,
        currentUnlocks: updated.achievements,
      }
    );

    expect(sickRes.report.isSickDay).toBe(true);
    expect(sickRes.report.totalRecordedMs).toBe(2.5 * 3600000);

    const after = await adapter.loadAll(USER_A);
    const overall = computeOverallAnalytics(
      after.dailyReports,
      after.subjects,
      after.settings,
      '2026-12-12',
      '2026-12-12',
      '2026-12-12'
    );
    expect(overall.totalMs).toBe(2.5 * 3600000);
    expect(overall.sickDaysCount).toBe(1);
    expect(overall.goalAchievedDays).toBe(0);
  });
});

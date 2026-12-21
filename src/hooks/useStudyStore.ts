import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from '@supabase/supabase-js';
import {
  AllUserStudyData,
  StudyStorageAdapter,
  buildNewActiveTimer,
  buildPausedActiveTimer,
  buildReportEntriesForDate,
  buildResumedActiveTimer,
  computeMiniTasksDurationMs,
  createDefaultSettings,
  createDefaultSupabaseAdapter,
  getActiveTimerElapsedMs,
  getEffectiveCurrentStudyDate,
  getMiniTasksForDate,
  isActiveTimerAlreadySaved,
  makeId,
  saveDailyReportToCloud,
  stopAndPersistActiveTimerDetailed,
  syncAchievementsInCloud,
  toggleSickDayInCloud,
  withRetry,
} from '../db/database';
import { isSupabaseConfigured, supabase } from '../lib/supabaseClient';
import {
  AchievementUnlock,
  ActiveTimerState,
  AppSettings,
  BackupPayloadV1,
  DailyMiniTaskItem,
  DailyReport,
  StudySession,
  Subject,
} from '../types/models';
import {
  computeMilestonesSummary,
  computeStreaks,
} from '../utils/analyticsEngine';
import {
  ImportReport,
  exportDatabaseToJson,
  importDatabaseFromBackup,
} from '../utils/backupEngine';

export type SyncStatus = 'online' | 'saving' | 'failed' | 'offline';

interface FailedOperation {
  id: string;
  label: string;
  run: () => Promise<void>;
}

export function useNowTicker(isRunning: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        setNow(Date.now());
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [isRunning]);

  return now;
}

export function useStudyData() {
  const adapterRef = useRef<StudyStorageAdapter | null>(
    createDefaultSupabaseAdapter()
  );

  const [authReady, setAuthReady] = useState(!isSupabaseConfigured);
  const [user, setUser] = useState<User | null>(null);

  const [dataLoaded, setDataLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | undefined>(
    undefined
  );
  const [dailyReports, setDailyReports] = useState<DailyReport[]>([]);
  const [settings, setSettings] = useState<AppSettings>(() =>
    createDefaultSettings()
  );
  const [achievementUnlocks, setAchievementUnlocks] = useState<
    AchievementUnlock[]
  >([]);

  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [savingCount, setSavingCount] = useState(0);
  const [failedOps, setFailedOps] = useState<FailedOperation[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);

  // Ref snapshot so async mutations always read latest confirmed state
  const stateRef = useRef({
    subjects,
    sessions,
    activeTimer,
    dailyReports,
    settings,
    achievementUnlocks,
  });
  stateRef.current = {
    subjects,
    sessions,
    activeTimer,
    dailyReports,
    settings,
    achievementUnlocks,
  };

  const userId = user?.id ?? null;

  // Auth subscription — ignore token refreshes when user ID is unchanged
  useEffect(() => {
    if (!supabase) {
      setAuthReady(true);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      const nextUser = data.session?.user ?? null;
      setUser((prev) => (prev?.id === nextUser?.id ? prev : nextUser));
      setAuthReady(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      const nextUser = session?.user ?? null;
      setUser((prev) => (prev?.id === nextUser?.id ? prev : nextUser));
      setAuthReady(true);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const refreshFromCloud = useCallback(async () => {
    const adapter = adapterRef.current;
    if (!adapter || !userId) return;
    setLoadError(null);
    try {
      const all: AllUserStudyData = await withRetry(() =>
        adapter.loadAll(userId)
      );
      setSubjects(all.subjects);
      setSessions(all.sessions);
      setActiveTimer(all.activeTimer);
      setDailyReports(all.dailyReports);
      setSettings(all.settings);
      setAchievementUnlocks(all.achievements);
      setDataLoaded(true);
      setLastSavedAt(Date.now());
      setSyncError(null);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Failed to load data from Supabase.'
      );
    }
  }, [userId]);

  // Load user's PostgreSQL data only when userId actually changes (not on JWT token refresh)
  useEffect(() => {
    if (!userId) {
      setDataLoaded(false);
      setSubjects([]);
      setSessions([]);
      setActiveTimer(undefined);
      setDailyReports([]);
      setAchievementUnlocks([]);
      setFailedOps([]);
      setSyncError(null);
      return;
    }
    refreshFromCloud();
  }, [userId, refreshFromCloud]);

  // Helper to run any cloud write, never claiming saved until DB confirms,
  // and queuing failed writes in memory for retry.
  const runCloudMutation = useCallback(
    async <T,>(
      label: string,
      op: (adapter: StudyStorageAdapter, uid: string) => Promise<T>
    ): Promise<T> => {
      const adapter = adapterRef.current;
      if (!adapter || !userId) {
        throw new Error('Not signed in to Supabase.');
      }
      const opId = makeId('op');
      setSavingCount((c) => c + 1);
      setSyncError(null);

      try {
        const result = await op(adapter, userId);
        setLastSavedAt(Date.now());
        setFailedOps((prev) => prev.filter((item) => item.id !== opId && item.label !== label));
        return result;
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Failed to save to Supabase.';
        setSyncError(`${label}: ${msg}`);
        setFailedOps((prev) => [
          ...prev.filter((item) => item.label !== label),
          {
            id: opId,
            label,
            run: async () => {
              await op(adapter, userId);
            },
          },
        ]);
        throw err;
      } finally {
        setSavingCount((c) => Math.max(0, c - 1));
      }
    },
    [userId]
  );

  const retryFailedSaves = useCallback(async () => {
    if (failedOps.length === 0) return;
    const ops = [...failedOps];
    setSavingCount((c) => c + 1);
    setSyncError(null);

    const remaining: FailedOperation[] = [];
    for (const item of ops) {
      try {
        await item.run();
      } catch (err) {
        remaining.push(item);
        setSyncError(
          err instanceof Error ? err.message : `Retry failed for ${item.label}`
        );
      }
    }
    setFailedOps(remaining);
    if (remaining.length === 0) {
      setLastSavedAt(Date.now());
      await refreshFromCloud();
    }
    setSavingCount((c) => Math.max(0, c - 1));
  }, [failedOps, refreshFromCloud]);

  // Monitor browser online/offline events & auto-retry when back online
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      if (failedOps.length > 0) {
        retryFailedSaves();
      }
    };
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [failedOps.length, retryFailedSaves]);

  const syncStatus: SyncStatus = useMemo(() => {
    if (savingCount > 0) return 'saving';
    if (failedOps.length > 0 || syncError) return 'failed';
    if (!isOnline) return 'offline';
    return 'online';
  }, [savingCount, failedOps.length, syncError, isOnline]);

  // Timer clock ticker
  const isRunning = activeTimer?.status === 'running';
  const now = useNowTicker(isRunning);

  const [idleMinuteTick, setIdleMinuteTick] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setIdleMinuteTick(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const effectiveNow = isRunning ? now : idleMinuteTick;
  const currentStudyDate = useMemo(
    () => getEffectiveCurrentStudyDate(settings, effectiveNow),
    [settings, effectiveNow]
  );

  const activeTimerElapsedMs = useMemo(
    () => getActiveTimerElapsedMs(activeTimer, now),
    [activeTimer, now]
  );

  const todaySubjectTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of sessions) {
      if (s.studyDate === currentStudyDate) {
        map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + s.durationMs);
      }
    }
    // Defensive guard: never double-count if activeTimer already matches a saved session
    if (
      activeTimer &&
      activeTimer.studyDate === currentStudyDate &&
      !isActiveTimerAlreadySaved(activeTimer, sessions)
    ) {
      map.set(
        activeTimer.subjectId,
        (map.get(activeTimer.subjectId) ?? 0) + activeTimerElapsedMs
      );
    }
    return map;
  }, [sessions, currentStudyDate, activeTimer, activeTimerElapsedMs]);

  const todayReport = useMemo(
    () => dailyReports.find((r) => r.studyDate === currentStudyDate),
    [dailyReports, currentStudyDate]
  );

  const todayMiniTasks = useMemo(
    () => getMiniTasksForDate(settings, todayReport),
    [settings, todayReport]
  );

  const todayMiniTasksMs = useMemo(
    () => computeMiniTasksDurationMs(todayMiniTasks),
    [todayMiniTasks]
  );

  const todayTotalMs = useMemo(() => {
    let sum = 0;
    for (const v of todaySubjectTotals.values()) sum += v;
    return sum + todayMiniTasksMs;
  }, [todaySubjectTotals, todayMiniTasksMs]);

  const streaks = useMemo(
    () => computeStreaks(dailyReports, settings, currentStudyDate),
    [dailyReports, settings, currentStudyDate]
  );

  const milestonesSummary = useMemo(
    () =>
      computeMilestonesSummary(
        dailyReports,
        subjects,
        settings,
        currentStudyDate
      ),
    [dailyReports, subjects, settings, currentStudyDate]
  );

  const pendingPastDates = useMemo(() => {
    const reportMap = new Map(dailyReports.map((r) => [r.studyDate, r]));
    const candidateDates = new Set<string>();
    for (const s of sessions) {
      if (s.studyDate < currentStudyDate) candidateDates.add(s.studyDate);
    }
    for (const r of dailyReports) {
      if (r.studyDate < currentStudyDate && r.status !== 'finalized') {
        candidateDates.add(r.studyDate);
      }
    }
    return Array.from(candidateDates)
      .filter((d) => reportMap.get(d)?.status !== 'finalized')
      .sort()
      .reverse();
  }, [sessions, dailyReports, currentStudyDate]);

  const backupDue = useMemo(() => {
    if (sessions.length === 0 && dailyReports.length === 0) return false;
    if (!settings.lastBackupAt)
      return dailyReports.length >= 2 || sessions.length >= 3;
    const daysSince = (Date.now() - settings.lastBackupAt) / (24 * 3600 * 1000);
    return daysSince >= settings.backupReminderDays;
  }, [
    settings.lastBackupAt,
    settings.backupReminderDays,
    sessions.length,
    dailyReports.length,
  ]);

  // Debounced active timer notes sync & ordered FIFO cloud queue
  const notesDebounceRef = useRef<number | null>(null);
  const timerQueueRef = useRef<Promise<void>>(Promise.resolve());
  const stoppingRef = useRef(false);
  const [timerBusy, setTimerBusy] = useState(false);

  const enqueueTimerOp = useCallback(<T,>(fn: () => Promise<T>): Promise<T> => {
    const next = timerQueueRef.current.then(fn, fn);
    timerQueueRef.current = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }, []);

  const persistStopSnapshot = useCallback(
    async (
      frozenTimer: ActiveTimerState,
      stopNow: number,
      overrideNotes?: string
    ): Promise<StudySession[]> => {
      const snap = stateRef.current;
      const res = await runCloudMutation(
        'Save study session',
        async (adapter, uid) =>
          stopAndPersistActiveTimerDetailed(
            adapter,
            uid,
            frozenTimer,
            snap.settings,
            stopNow,
            overrideNotes
          )
      );

      // Commit confirmed sessions immediately after insertSessions succeeded
      if (res.savedSessions.length > 0) {
        setSessions((prev) => {
          const map = new Map(prev.map((s) => [s.id, s]));
          for (const s of res.savedSessions) map.set(s.id, s);
          return Array.from(map.values());
        });
      }

      // Clear activeTimer in state so it is never double-counted
      stateRef.current.activeTimer = undefined;
      setActiveTimer(undefined);

      // Remove any stale 'Sync active timer' retry left over from earlier offline start/pause
      setFailedOps((prev) =>
        prev.filter((item) => item.label !== 'Sync active timer')
      );

      // If deleting active_timers failed after insertSessions succeeded, queue only the cleanup
      if (!res.activeTimerCleared && res.cleanupError && adapterRef.current && userId) {
        const adapter = adapterRef.current;
        const uid = userId;
        setSyncError(`Clear active timer: ${res.cleanupError.message}`);
        setFailedOps((prev) => [
          ...prev.filter((item) => item.label !== 'Clear active timer'),
          {
            id: makeId('op'),
            label: 'Clear active timer',
            run: async () => {
              await withRetry(() => adapter.deleteActiveTimer(uid));
            },
          },
        ]);
      }

      return res.savedSessions;
    },
    [runCloudMutation, userId]
  );

  // ---------- Cloud-Verified Actions (Instant UI + Ordered FIFO Cloud Sync) ----------

  const pauseTimer = useCallback(async () => {
    if (stoppingRef.current) return null;
    const cur = stateRef.current.activeTimer;
    if (!cur || cur.status === 'paused') return cur ?? null;

    // Instant 0ms UI update
    const updated = buildPausedActiveTimer(cur, Date.now());
    stateRef.current.activeTimer = updated;
    setActiveTimer(updated);

    return enqueueTimerOp(async () => {
      await runCloudMutation('Sync active timer', (adapter, uid) =>
        withRetry(() => adapter.upsertActiveTimer(uid, updated))
      );
      return updated;
    });
  }, [enqueueTimerOp, runCloudMutation]);

  const resumeTimer = useCallback(async () => {
    if (stoppingRef.current) return stateRef.current.activeTimer ?? null;
    const cur = stateRef.current.activeTimer;
    if (!cur) throw new Error('No active timer to resume.');
    if (cur.status === 'running') return cur;

    // Instant 0ms UI update
    const updated = buildResumedActiveTimer(cur, Date.now());
    stateRef.current.activeTimer = updated;
    setActiveTimer(updated);

    return enqueueTimerOp(async () => {
      await runCloudMutation('Sync active timer', (adapter, uid) =>
        withRetry(() => adapter.upsertActiveTimer(uid, updated))
      );
      return updated;
    });
  }, [enqueueTimerOp, runCloudMutation]);

  const startTimer = useCallback(
    async (subjectId: string, notes = '') => {
      if (stoppingRef.current) return undefined;
      const cur = stateRef.current.activeTimer;

      // Same subject already paused -> instant resume
      if (cur && cur.subjectId === subjectId && cur.status === 'paused') {
        return resumeTimer();
      }
      // Same subject already running -> no-op
      if (cur && cur.subjectId === subjectId && cur.status === 'running') {
        return cur;
      }

      if (notesDebounceRef.current) {
        window.clearTimeout(notesDebounceRef.current);
        notesDebounceRef.current = null;
      }

      // No active timer -> instant 0ms start!
      if (!cur) {
        const next = buildNewActiveTimer(
          subjectId,
          stateRef.current.settings,
          Date.now(),
          notes
        );
        stateRef.current.activeTimer = next;
        setActiveTimer(next);

        return enqueueTimerOp(async () => {
          await runCloudMutation('Sync active timer', (adapter, uid) =>
            withRetry(() => adapter.upsertActiveTimer(uid, next))
          );
          return next;
        });
      }

      // Switching from another active subject: freeze old timer at click time, save it, then start new one
      const switchNow = Date.now();
      stoppingRef.current = true;
      setTimerBusy(true);
      const frozenOld = buildPausedActiveTimer(cur, switchNow);
      stateRef.current.activeTimer = frozenOld;
      setActiveTimer(frozenOld);

      return enqueueTimerOp(async () => {
        try {
          await persistStopSnapshot(frozenOld, switchNow);
          const next = buildNewActiveTimer(
            subjectId,
            stateRef.current.settings,
            switchNow,
            notes
          );
          stateRef.current.activeTimer = next;
          setActiveTimer(next);

          await runCloudMutation('Sync active timer', (adapter, uid) =>
            withRetry(() => adapter.upsertActiveTimer(uid, next))
          );
          return next;
        } finally {
          stoppingRef.current = false;
          setTimerBusy(false);
        }
      });
    },
    [enqueueTimerOp, persistStopSnapshot, resumeTimer, runCloudMutation]
  );

  const stopTimer = useCallback(
    async (overrideNotes?: string): Promise<StudySession[]> => {
      if (stoppingRef.current) return [];
      const cur = stateRef.current.activeTimer;
      if (!cur) return [];

      if (notesDebounceRef.current) {
        window.clearTimeout(notesDebounceRef.current);
        notesDebounceRef.current = null;
      }

      // Capture exact stop timestamp & freeze elapsed clock immediately on click
      const stopNow = Date.now();
      stoppingRef.current = true;
      setTimerBusy(true);
      const frozen = buildPausedActiveTimer(cur, stopNow);
      stateRef.current.activeTimer = frozen;
      setActiveTimer(frozen);

      return enqueueTimerOp(async () => {
        try {
          return await persistStopSnapshot(frozen, stopNow, overrideNotes);
        } finally {
          stoppingRef.current = false;
          setTimerBusy(false);
        }
      });
    },
    [enqueueTimerOp, persistStopSnapshot]
  );

  const updateNotes = useCallback(
    (notes: string) => {
      if (stoppingRef.current) return;
      const cur = stateRef.current.activeTimer;
      if (!cur) return;

      const updated: ActiveTimerState = {
        ...cur,
        notes,
        updatedAt: Date.now(),
      };
      stateRef.current.activeTimer = updated;
      setActiveTimer(updated);

      if (notesDebounceRef.current) {
        window.clearTimeout(notesDebounceRef.current);
      }
      notesDebounceRef.current = window.setTimeout(() => {
        const latest = stateRef.current.activeTimer;
        if (!latest || stoppingRef.current) return;
        enqueueTimerOp(() =>
          runCloudMutation('Sync active timer', (adapter, uid) =>
            withRetry(() => adapter.upsertActiveTimer(uid, latest))
          )
        ).catch(() => {
          // Handled cleanly by syncStatus = 'failed' & retry queue
        });
      }, 600);
    },
    [enqueueTimerOp, runCloudMutation]
  );

  const addManualSession = useCallback(
    async (session: StudySession) => {
      await runCloudMutation('Add study session', (adapter, uid) =>
        withRetry(() => adapter.insertSessions(uid, [session]))
      );
      setSessions((prev) => [...prev, session]);
    },
    [runCloudMutation]
  );

  const deleteSession = useCallback(
    async (sessionId: string) => {
      await runCloudMutation('Delete session', (adapter, uid) =>
        withRetry(() => adapter.deleteSession(uid, sessionId))
      );
      setSessions((prev) => prev.filter((s) => s.id !== sessionId));
    },
    [runCloudMutation]
  );

  const saveReport = useCallback(
    async (params: {
      studyDate: string;
      status: 'draft' | 'finalized';
      isSickDay: boolean;
      sickDayReason?: string;
      entries: DailyReport['entries'];
      miniTasks?: DailyMiniTaskItem[];
      dayNotes?: string;
      editReason?: string;
    }) => {
      const snap = stateRef.current;
      const existingReport = snap.dailyReports.find(
        (r) => r.studyDate === params.studyDate
      );
      const res = await runCloudMutation('Save daily report', (adapter, uid) =>
        saveDailyReportToCloud(adapter, uid, params, {
          existingReport,
          allReports: snap.dailyReports,
          subjects: snap.subjects,
          settings: snap.settings,
          currentUnlocks: snap.achievementUnlocks,
        })
      );

      setDailyReports((prev) => [
        ...prev.filter((r) => r.studyDate !== res.report.studyDate),
        res.report,
      ]);
      setSettings(res.updatedSettings);
      setAchievementUnlocks(res.updatedUnlocks);
      return res;
    },
    [runCloudMutation]
  );

  const toggleSickDay = useCallback(
    async (studyDate: string, isSickDay: boolean, reason = '') => {
      const snap = stateRef.current;
      const existingReport = snap.dailyReports.find(
        (r) => r.studyDate === studyDate
      );
      const res = await runCloudMutation('Update sick day', (adapter, uid) =>
        toggleSickDayInCloud(adapter, uid, studyDate, isSickDay, reason, {
          existingReport,
          allReports: snap.dailyReports,
          sessions: snap.sessions,
          subjects: snap.subjects,
          settings: snap.settings,
          currentUnlocks: snap.achievementUnlocks,
        })
      );
      setDailyReports((prev) => [
        ...prev.filter((r) => r.studyDate !== res.report.studyDate),
        res.report,
      ]);
      setAchievementUnlocks(res.updatedUnlocks);
      return res.report;
    },
    [runCloudMutation]
  );

  const saveSubject = useCallback(
    async (subject: Subject) => {
      await runCloudMutation('Save subject', (adapter, uid) =>
        withRetry(() => adapter.upsertSubjects(uid, [subject]))
      );
      setSubjects((prev) => {
        const exists = prev.some((s) => s.id === subject.id);
        const next = exists
          ? prev.map((s) => (s.id === subject.id ? subject : s))
          : [...prev, subject];
        return [...next].sort((a, b) => a.sortOrder - b.sortOrder);
      });
    },
    [runCloudMutation]
  );

  const deleteSubject = useCallback(
    async (subjectId: string) => {
      await runCloudMutation('Delete subject', (adapter, uid) =>
        withRetry(() => adapter.deleteSubject(uid, subjectId))
      );
      setSubjects((prev) => prev.filter((s) => s.id !== subjectId));
    },
    [runCloudMutation]
  );

  const updateSettings = useCallback(
    async (patch: Partial<AppSettings>) => {
      const next: AppSettings = { ...stateRef.current.settings, ...patch };
      await runCloudMutation('Update settings', (adapter, uid) =>
        withRetry(() => adapter.upsertSettings(uid, next))
      );
      setSettings(next);
      return next;
    },
    [runCloudMutation]
  );

  const exportBackup = useCallback(async (): Promise<BackupPayloadV1> => {
    const payload = await runCloudMutation('Export backup', (adapter, uid) =>
      exportDatabaseToJson(adapter, uid)
    );
    setSettings((prev) => ({ ...prev, lastBackupAt: payload.exportedAt }));
    return payload;
  }, [runCloudMutation]);

  const importBackup = useCallback(
    async (
      payload: BackupPayloadV1,
      mode: 'merge' | 'replace'
    ): Promise<ImportReport> => {
      const report = await runCloudMutation('Import backup', (adapter, uid) =>
        importDatabaseFromBackup(adapter, uid, payload, mode)
      );
      await refreshFromCloud();
      return report;
    },
    [runCloudMutation, refreshFromCloud]
  );

  const saveMiniTasksForDate = useCallback(
    async (studyDate: string, miniTasks: DailyMiniTaskItem[]) => {
      const snap = stateRef.current;
      const existing = snap.dailyReports.find((r) => r.studyDate === studyDate);
      const nowTs = Date.now();
      const entries =
        existing?.entries ??
        buildReportEntriesForDate(studyDate, snap.sessions, snap.subjects, null);
      const entriesMs = entries.reduce((s, e) => s + Math.max(0, e.recordedMs), 0);
      const miniTasksMs = computeMiniTasksDurationMs(miniTasks);
      const nextReport: DailyReport = {
        studyDate,
        status: existing?.status ?? 'pending',
        isSickDay: existing?.isSickDay ?? false,
        sickDayReason: existing?.sickDayReason,
        entries,
        miniTasks,
        totalRecordedMs: entriesMs + miniTasksMs,
        submittedAt: existing?.submittedAt,
        finalizedAt: existing?.finalizedAt,
        editHistory: existing?.editHistory ?? [],
        dayNotes: existing?.dayNotes,
        createdAt: existing?.createdAt ?? nowTs,
        updatedAt: nowTs,
      };

      await runCloudMutation('Save daily drills', async (adapter, uid) => {
        await withRetry(() => adapter.upsertDailyReport(uid, nextReport));
        if (nextReport.status === 'finalized') {
          const nextReports = [
            ...snap.dailyReports.filter((r) => r.studyDate !== studyDate),
            nextReport,
          ];
          const syncRes = await syncAchievementsInCloud(
            adapter,
            uid,
            nextReports,
            snap.subjects,
            snap.settings,
            snap.achievementUnlocks,
            nowTs
          );
          setAchievementUnlocks(syncRes.updatedUnlocks);
        }
      });

      setDailyReports((prev) => [
        ...prev.filter((r) => r.studyDate !== studyDate),
        nextReport,
      ]);
      return nextReport;
    },
    [runCloudMutation]
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  return {
    isSupabaseConfigured,
    authReady,
    user,
    ready: authReady && (!user || dataLoaded),
    loadError,
    refreshFromCloud,
    syncStatus,
    syncError,
    lastSavedAt,
    pendingRetryCount: failedOps.length,
    retryFailedSaves,
    timerBusy,
    subjects,
    sessions,
    activeTimer,
    activeTimerElapsedMs,
    dailyReports,
    settings,
    achievementUnlocks,
    currentStudyDate,
    todaySubjectTotals,
    todayMiniTasks,
    todayMiniTasksMs,
    todayTotalMs,
    streaks,
    milestonesSummary,
    pendingPastDates,
    backupDue,
    actions: {
      startTimer,
      pauseTimer,
      resumeTimer,
      stopTimer,
      updateNotes,
      addManualSession,
      deleteSession,
      saveReport,
      saveMiniTasksForDate,
      toggleSickDay,
      saveSubject,
      deleteSubject,
      updateSettings,
      exportBackup,
      importBackup,
      signOut,
    },
  };
}

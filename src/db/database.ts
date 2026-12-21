import { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../lib/supabaseClient';
import {
  AchievementUnlock,
  ActiveTimerState,
  AppSettings,
  DailyMiniTaskItem,
  DailyReport,
  MiniTaskTemplate,
  ReportEntry,
  ReportEditLog,
  StudySession,
  Subject,
} from '../types/models';
import { computeMilestonesSummary } from '../utils/analyticsEngine';
import {
  getStudyDateForTimestamp,
  splitIntervalByStudyDay,
} from '../utils/dateBoundary';

export const CURRENT_SCHEMA_VERSION = 3;

export const MINI_TASKS_ENTRY_SENTINEL = '__mini_tasks_meta__';
export const MINI_TASK_TEMPLATES_ACH_SENTINEL = '__mini_task_templates__';

export const DEFAULT_MINI_TASK_TEMPLATES: MiniTaskTemplate[] = [
  { id: 'drill-vocab', title: 'Write 5 vocab words', minutes: 0 },
  { id: 'drill-table', title: 'Learn a table (15 multiplication table)', minutes: 0 },
  { id: 'drill-squares-cubes', title: 'Learn squares & cubes', minutes: 0 },
  { id: 'drill-mult-practice', title: 'Multiplication practice', minutes: 0 },
];

export function getMiniTasksForDate(
  settings: AppSettings,
  existingReport?: DailyReport | null
): DailyMiniTaskItem[] {
  const templates =
    settings.miniTaskTemplates && settings.miniTaskTemplates.length > 0
      ? settings.miniTaskTemplates
      : DEFAULT_MINI_TASK_TEMPLATES;

  const existing = existingReport?.miniTasks;
  if (!existing || existing.length === 0) {
    return templates.map((t) => ({
      id: t.id,
      title: t.title,
      minutes: t.minutes,
      completed: false,
      notes: '',
    }));
  }

  // If finalized, preserve exact historical snapshot
  if (existingReport?.status === 'finalized') {
    return existing;
  }

  // For pending/draft days, preserve user-entered minutes & notes while syncing template titles
  const existingMap = new Map(existing.map((item) => [item.id, item]));
  const merged = templates.map((t) => {
    const prev = existingMap.get(t.id);
    if (prev) {
      return {
        ...prev,
        title: t.title,
        minutes: typeof prev.minutes === 'number' ? prev.minutes : t.minutes,
      };
    }
    return {
      id: t.id,
      title: t.title,
      minutes: t.minutes,
      completed: false,
      notes: '',
    };
  });
  return merged;
}

export function computeMiniTasksDurationMs(
  miniTasks?: DailyMiniTaskItem[]
): number {
  if (!miniTasks || miniTasks.length === 0) return 0;
  return miniTasks.reduce(
    (sum, t) => sum + (t.completed ? Math.max(0, t.minutes) * 60000 : 0),
    0
  );
}

export const INITIAL_SUBJECTS_SEED: Omit<
  Subject,
  'createdAt' | 'updatedAt'
>[] = [
  {
    id: 'sub-physics',
    name: 'Physics',
    color: '#FF7A7A', // Bright pastel coral red
    weeklyTargetMinutes: 600,
    dailyTargetMinutes: 120,
    archived: false,
    sortOrder: 0,
  },
  {
    id: 'sub-mathematics',
    name: 'Mathematics',
    color: '#4ADE80', // Bright pastel mint green
    weeklyTargetMinutes: 600,
    dailyTargetMinutes: 120,
    archived: false,
    sortOrder: 1,
  },
  {
    id: 'sub-english',
    name: 'English',
    color: '#FACC15', // Bright pastel canary yellow
    weeklyTargetMinutes: 360,
    dailyTargetMinutes: 60,
    archived: false,
    sortOrder: 2,
  },
  {
    id: 'sub-reasoning',
    name: 'Reasoning',
    color: '#C084FC', // Bright pastel orchid purple
    weeklyTargetMinutes: 360,
    dailyTargetMinutes: 60,
    archived: false,
    sortOrder: 3,
  },
  {
    id: 'sub-aptitude',
    name: 'Aptitude',
    color: '#FB923C', // Bright pastel tangerine orange
    weeklyTargetMinutes: 420,
    dailyTargetMinutes: 90,
    archived: false,
    sortOrder: 4,
  },
  {
    id: 'sub-gk',
    name: 'GK',
    color: '#22D3EE', // Bright pastel aqua cyan
    weeklyTargetMinutes: 360,
    dailyTargetMinutes: 60,
    archived: false,
    sortOrder: 5,
  },
];

const LEGACY_DEFAULT_SUBJECT_COLORS: Record<string, string[]> = {
  'sub-physics': ['#38bdf8', '#60a5fa', '#7dd3fc'],
  'sub-mathematics': ['#2ec486', '#d4af37', '#86efac'],
  'sub-english': ['#2dd4bf', '#34d399', '#fde047'],
  'sub-reasoning': ['#a78bfa', '#c4b5fd'],
  'sub-aptitude': ['#e5a93c', '#f59e0b', '#fdba74'],
  'sub-gk': ['#f472b6', '#f9a8d4'],
};

export function createDefaultSettings(now = Date.now()): AppSettings {
  const studyDate = getStudyDateForTimestamp(now, 4);
  return {
    id: 'default',
    minDailyHours: 6,
    targetDailyHours: 9,
    weeklyTargetHours: 45,
    dayBoundaryHour: 4,
    resetMode: 'auto',
    manualCurrentStudyDate: studyDate,
    accentColor: 'radar',
    notificationsEnabled: false,
    backupReminderDays: 7,
    lastBackupAt: null,
    syncDeviceId:
      typeof crypto !== 'undefined' && crypto.randomUUID
        ? crypto.randomUUID()
        : `dev-${Math.random().toString(36).slice(2, 10)}`,
    lastSyncedAt: null,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    miniTaskTemplates: DEFAULT_MINI_TASK_TEMPLATES.map((t) => ({ ...t })),
  };
}

export interface AllUserStudyData {
  subjects: Subject[];
  sessions: StudySession[];
  activeTimer: ActiveTimerState | undefined;
  dailyReports: DailyReport[];
  settings: AppSettings;
  achievements: AchievementUnlock[];
}

/**
 * Storage adapter interface backed by Supabase PostgreSQL (or in-memory mock in tests).
 * Never uses IndexedDB, localStorage, or browser storage.
 */
export interface StudyStorageAdapter {
  loadAll(userId: string): Promise<AllUserStudyData>;
  upsertSubjects(userId: string, subjects: Subject[]): Promise<void>;
  deleteSubject(userId: string, subjectId: string): Promise<void>;
  insertSessions(userId: string, sessions: StudySession[]): Promise<void>;
  deleteSession(userId: string, sessionId: string): Promise<void>;
  upsertActiveTimer(userId: string, timer: ActiveTimerState): Promise<void>;
  deleteActiveTimer(userId: string): Promise<void>;
  upsertDailyReport(userId: string, report: DailyReport): Promise<void>;
  upsertSettings(userId: string, settings: AppSettings): Promise<void>;
  upsertAchievements(userId: string, unlocks: AchievementUnlock[]): Promise<void>;
  deleteAchievements(userId: string, ids: string[]): Promise<void>;
  replaceAllData(userId: string, data: AllUserStudyData): Promise<void>;
}

// ---------- Row Mappers ----------

function rowToSubject(row: Record<string, unknown>): Subject {
  return {
    id: String(row.id),
    name: String(row.name),
    color: String(row.color ?? '#2ec486'),
    weeklyTargetMinutes: Number(row.weekly_target_minutes ?? 360),
    dailyTargetMinutes: Number(row.daily_target_minutes ?? 60),
    archived: Boolean(row.archived),
    sortOrder: Number(row.sort_order ?? 0),
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function subjectToRow(userId: string, s: Subject) {
  return {
    user_id: userId,
    id: s.id,
    name: s.name,
    color: s.color,
    weekly_target_minutes: s.weeklyTargetMinutes,
    daily_target_minutes: s.dailyTargetMinutes,
    archived: s.archived,
    sort_order: s.sortOrder,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
  };
}

function rowToSession(row: Record<string, unknown>): StudySession {
  return {
    id: String(row.id),
    subjectId: String(row.subject_id),
    studyDate: String(row.study_date),
    startedAt: Number(row.started_at),
    endedAt: Number(row.ended_at),
    durationMs: Number(row.duration_ms),
    notes: String(row.notes ?? ''),
    source: (row.source as StudySession['source']) ?? 'timer',
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function sessionToRow(userId: string, s: StudySession) {
  return {
    user_id: userId,
    id: s.id,
    subject_id: s.subjectId,
    study_date: s.studyDate,
    started_at: s.startedAt,
    ended_at: s.endedAt,
    duration_ms: s.durationMs,
    notes: s.notes,
    source: s.source,
    created_at: s.createdAt,
    updated_at: s.updatedAt,
  };
}

function rowToActiveTimer(row: Record<string, unknown>): ActiveTimerState {
  return {
    id: 'current',
    subjectId: String(row.subject_id),
    studyDate: String(row.study_date),
    status: (row.status as ActiveTimerState['status']) ?? 'running',
    sessionStartTimestamp: Number(row.session_start_timestamp),
    lastResumedAt:
      row.last_resumed_at !== null && row.last_resumed_at !== undefined
        ? Number(row.last_resumed_at)
        : null,
    accumulatedMsBeforeResume: Number(row.accumulated_ms_before_resume ?? 0),
    notes: String(row.notes ?? ''),
    updatedAt: Number(row.updated_at),
  };
}

function activeTimerToRow(userId: string, t: ActiveTimerState) {
  return {
    user_id: userId,
    subject_id: t.subjectId,
    study_date: t.studyDate,
    status: t.status,
    session_start_timestamp: t.sessionStartTimestamp,
    last_resumed_at: t.lastResumedAt,
    accumulated_ms_before_resume: t.accumulatedMsBeforeResume,
    notes: t.notes,
    updated_at: t.updatedAt,
  };
}

function rowToReport(row: Record<string, unknown>): DailyReport {
  const rawEntries = Array.isArray(row.entries) ? row.entries : [];
  const subjectEntries: ReportEntry[] = [];
  let miniTasks: DailyMiniTaskItem[] | undefined;

  for (const item of rawEntries) {
    if (
      item &&
      typeof item === 'object' &&
      (item as { id?: string }).id === MINI_TASKS_ENTRY_SENTINEL
    ) {
      const mt = (item as { miniTasks?: DailyMiniTaskItem[] }).miniTasks;
      if (Array.isArray(mt)) miniTasks = mt;
    } else {
      subjectEntries.push(item as ReportEntry);
    }
  }

  return {
    studyDate: String(row.study_date),
    status: (row.status as DailyReport['status']) ?? 'pending',
    isSickDay: Boolean(row.is_sick_day),
    sickDayReason: row.sick_day_reason ? String(row.sick_day_reason) : undefined,
    entries: subjectEntries,
    miniTasks,
    totalRecordedMs: Number(row.total_recorded_ms ?? 0),
    submittedAt:
      row.submitted_at !== null && row.submitted_at !== undefined
        ? Number(row.submitted_at)
        : undefined,
    finalizedAt:
      row.finalized_at !== null && row.finalized_at !== undefined
        ? Number(row.finalized_at)
        : undefined,
    editHistory: Array.isArray(row.edit_history)
      ? (row.edit_history as ReportEditLog[])
      : [],
    dayNotes: row.day_notes ? String(row.day_notes) : undefined,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

function reportToRow(userId: string, r: DailyReport) {
  const encodedEntries: unknown[] = [...r.entries];
  if (r.miniTasks && r.miniTasks.length > 0) {
    encodedEntries.push({
      id: MINI_TASKS_ENTRY_SENTINEL,
      subjectId: MINI_TASKS_ENTRY_SENTINEL,
      subjectNameSnapshot: 'Daily Mandatory Drills',
      recordedMs: computeMiniTasksDurationMs(r.miniTasks),
      timerRecordedMs: 0,
      notes: '',
      miniTasks: r.miniTasks,
    });
  }

  return {
    user_id: userId,
    study_date: r.studyDate,
    status: r.status,
    is_sick_day: r.isSickDay,
    sick_day_reason: r.sickDayReason ?? null,
    entries: encodedEntries,
    total_recorded_ms: r.totalRecordedMs,
    submitted_at: r.submittedAt ?? null,
    finalized_at: r.finalizedAt ?? null,
    edit_history: r.editHistory,
    day_notes: r.dayNotes ?? null,
    created_at: r.createdAt,
    updated_at: r.updatedAt,
  };
}

function rowToSettings(row: Record<string, unknown>): AppSettings {
  return {
    id: 'default',
    minDailyHours: Number(row.min_daily_hours ?? 6),
    targetDailyHours: Number(row.target_daily_hours ?? 9),
    weeklyTargetHours: Number(row.weekly_target_hours ?? 45),
    dayBoundaryHour: Number(row.day_boundary_hour ?? 4),
    resetMode: (row.reset_mode as AppSettings['resetMode']) ?? 'auto',
    manualCurrentStudyDate: String(
      row.manual_current_study_date ?? getStudyDateForTimestamp(Date.now(), 4)
    ),
    accentColor: (row.accent_color as AppSettings['accentColor']) ?? 'radar',
    notificationsEnabled: Boolean(row.notifications_enabled),
    backupReminderDays: Number(row.backup_reminder_days ?? 7),
    lastBackupAt:
      row.last_backup_at !== null && row.last_backup_at !== undefined
        ? Number(row.last_backup_at)
        : null,
    syncDeviceId: String(row.sync_device_id ?? ''),
    lastSyncedAt:
      row.last_synced_at !== null && row.last_synced_at !== undefined
        ? Number(row.last_synced_at)
        : null,
    schemaVersion: Number(row.schema_version ?? CURRENT_SCHEMA_VERSION),
  };
}

function settingsToRow(userId: string, s: AppSettings, now = Date.now()) {
  return {
    user_id: userId,
    min_daily_hours: s.minDailyHours,
    target_daily_hours: s.targetDailyHours,
    weekly_target_hours: s.weeklyTargetHours,
    day_boundary_hour: s.dayBoundaryHour,
    reset_mode: s.resetMode,
    manual_current_study_date: s.manualCurrentStudyDate,
    accent_color: s.accentColor,
    notifications_enabled: s.notificationsEnabled,
    backup_reminder_days: s.backupReminderDays,
    last_backup_at: s.lastBackupAt,
    sync_device_id: s.syncDeviceId,
    last_synced_at: s.lastSyncedAt,
    schema_version: s.schemaVersion,
    updated_at: now,
  };
}

function rowToAchievement(row: Record<string, unknown>): AchievementUnlock {
  return {
    id: String(row.id),
    unlockedAt: Number(row.unlocked_at),
    studyDate: row.study_date ? String(row.study_date) : undefined,
  };
}

function achievementToRow(userId: string, a: AchievementUnlock) {
  return {
    user_id: userId,
    id: a.id,
    unlocked_at: a.unlockedAt,
    study_date: a.studyDate ?? null,
  };
}

// ---------- Retry & Timeout Helper ----------

export async function withTimeout<T>(
  operation: () => Promise<T>,
  timeoutMs = 10000,
  label = 'Database request'
): Promise<T> {
  if (timeoutMs <= 0) return operation();
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      operation(),
      new Promise<T>((_, reject) => {
        timerId = setTimeout(() => {
          reject(new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timerId !== undefined) clearTimeout(timerId);
  }
}

export async function withRetry<T>(
  operation: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 250,
  timeoutMs = 10000
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await withTimeout(operation, timeoutMs);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error(String(lastError ?? 'Database request failed'));
}

// ---------- Supabase PostgreSQL Adapter ----------

export class SupabaseStorageAdapter implements StudyStorageAdapter {
  private client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  private assertOk(error: { message: string } | null, context: string) {
    if (error) {
      throw new Error(`${context}: ${error.message}`);
    }
  }

  async loadAll(userId: string): Promise<AllUserStudyData> {
    const [subRes, sessRes, timerRes, repRes, setRes, achRes] =
      await Promise.all([
        this.client
          .from('subjects')
          .select('*')
          .eq('user_id', userId)
          .order('sort_order', { ascending: true }),
        this.client
          .from('study_sessions')
          .select('*')
          .eq('user_id', userId)
          .order('started_at', { ascending: true }),
        this.client
          .from('active_timers')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle(),
        this.client
          .from('daily_reports')
          .select('*')
          .eq('user_id', userId),
        this.client
          .from('user_settings')
          .select('*')
          .eq('user_id', userId)
          .maybeSingle(),
        this.client
          .from('achievement_unlocks')
          .select('*')
          .eq('user_id', userId),
      ]);

    this.assertOk(subRes.error, 'Load subjects');
    this.assertOk(sessRes.error, 'Load sessions');
    this.assertOk(timerRes.error, 'Load active timer');
    this.assertOk(repRes.error, 'Load daily reports');
    this.assertOk(setRes.error, 'Load settings');
    this.assertOk(achRes.error, 'Load achievements');

    const now = Date.now();
    let subjects = (subRes.data ?? []).map(rowToSubject);
    if (subjects.length === 0) {
      subjects = INITIAL_SUBJECTS_SEED.map((s) => ({
        ...s,
        createdAt: now,
        updatedAt: now,
      }));
      await this.upsertSubjects(userId, subjects);
    } else {
      const pastelById = new Map(
        INITIAL_SUBJECTS_SEED.map((s) => [s.id, s.color])
      );
      const migrated: Subject[] = [];
      subjects = subjects.map((sub) => {
        const legacyList = LEGACY_DEFAULT_SUBJECT_COLORS[sub.id];
        const targetColor = pastelById.get(sub.id);
        if (
          legacyList &&
          targetColor &&
          legacyList.includes(sub.color.toLowerCase())
        ) {
          const updated = { ...sub, color: targetColor, updatedAt: now };
          migrated.push(updated);
          return updated;
        }
        return sub;
      });
      if (migrated.length > 0) {
        await this.upsertSubjects(userId, migrated);
      }
    }

    const rawAchievements = (achRes.data ?? []).map(rowToAchievement);
    let miniTaskTemplates: MiniTaskTemplate[] | undefined;
    const achievements: AchievementUnlock[] = [];
    for (const a of rawAchievements) {
      if (a.id === MINI_TASK_TEMPLATES_ACH_SENTINEL && a.studyDate) {
        try {
          const parsed = JSON.parse(a.studyDate);
          if (Array.isArray(parsed)) miniTaskTemplates = parsed;
        } catch {
          // ignore malformed JSON
        }
      } else {
        achievements.push(a);
      }
    }

    let settings: AppSettings;
    if (setRes.data) {
      settings = {
        ...rowToSettings(setRes.data),
        miniTaskTemplates:
          miniTaskTemplates ??
          DEFAULT_MINI_TASK_TEMPLATES.map((t) => ({ ...t })),
      };
    } else {
      settings = createDefaultSettings(now);
      await this.upsertSettings(userId, settings);
    }

    const sessions = (sessRes.data ?? []).map(rowToSession);
    let activeTimer = timerRes.data
      ? rowToActiveTimer(timerRes.data)
      : undefined;

    // Self-heal if a past network failure left an active_timers row after study_sessions already persisted
    if (activeTimer && isActiveTimerAlreadySaved(activeTimer, sessions)) {
      activeTimer = undefined;
      this.deleteActiveTimer(userId).catch(() => {});
    }

    return {
      subjects,
      sessions,
      activeTimer,
      dailyReports: (repRes.data ?? []).map(rowToReport),
      settings,
      achievements,
    };
  }

  async upsertSubjects(userId: string, subjects: Subject[]): Promise<void> {
    if (subjects.length === 0) return;
    const { error } = await this.client
      .from('subjects')
      .upsert(
        subjects.map((s) => subjectToRow(userId, s)),
        { onConflict: 'user_id,id' }
      );
    this.assertOk(error, 'Save subjects');
  }

  async deleteSubject(userId: string, subjectId: string): Promise<void> {
    const { error } = await this.client
      .from('subjects')
      .delete()
      .eq('user_id', userId)
      .eq('id', subjectId);
    this.assertOk(error, 'Delete subject');
  }

  async insertSessions(
    userId: string,
    sessions: StudySession[]
  ): Promise<void> {
    if (sessions.length === 0) return;
    const { error } = await this.client
      .from('study_sessions')
      .upsert(
        sessions.map((s) => sessionToRow(userId, s)),
        { onConflict: 'user_id,id' }
      );
    this.assertOk(error, 'Save study sessions');
  }

  async deleteSession(userId: string, sessionId: string): Promise<void> {
    const { error } = await this.client
      .from('study_sessions')
      .delete()
      .eq('user_id', userId)
      .eq('id', sessionId);
    this.assertOk(error, 'Delete session');
  }

  async upsertActiveTimer(
    userId: string,
    timer: ActiveTimerState
  ): Promise<void> {
    const { error } = await this.client
      .from('active_timers')
      .upsert(activeTimerToRow(userId, timer), { onConflict: 'user_id' });
    this.assertOk(error, 'Save active timer');
  }

  async deleteActiveTimer(userId: string): Promise<void> {
    const { error } = await this.client
      .from('active_timers')
      .delete()
      .eq('user_id', userId);
    this.assertOk(error, 'Clear active timer');
  }

  async upsertDailyReport(userId: string, report: DailyReport): Promise<void> {
    const { error } = await this.client
      .from('daily_reports')
      .upsert(reportToRow(userId, report), { onConflict: 'user_id,study_date' });
    this.assertOk(error, 'Save daily report');
  }

  async upsertSettings(userId: string, settings: AppSettings): Promise<void> {
    const { error } = await this.client
      .from('user_settings')
      .upsert(settingsToRow(userId, settings), { onConflict: 'user_id' });
    this.assertOk(error, 'Save settings');

    if (settings.miniTaskTemplates) {
      const { error: tplErr } = await this.client
        .from('achievement_unlocks')
        .upsert(
          {
            user_id: userId,
            id: MINI_TASK_TEMPLATES_ACH_SENTINEL,
            unlocked_at: Date.now(),
            study_date: JSON.stringify(settings.miniTaskTemplates),
          },
          { onConflict: 'user_id,id' }
        );
      this.assertOk(tplErr, 'Save daily drill templates');
    }
  }

  async upsertAchievements(
    userId: string,
    unlocks: AchievementUnlock[]
  ): Promise<void> {
    if (unlocks.length === 0) return;
    const { error } = await this.client
      .from('achievement_unlocks')
      .upsert(
        unlocks.map((u) => achievementToRow(userId, u)),
        { onConflict: 'user_id,id' }
      );
    this.assertOk(error, 'Save milestones');
  }

  async deleteAchievements(userId: string, ids: string[]): Promise<void> {
    const safeIds = ids.filter((id) => id !== MINI_TASK_TEMPLATES_ACH_SENTINEL);
    if (safeIds.length === 0) return;
    const { error } = await this.client
      .from('achievement_unlocks')
      .delete()
      .eq('user_id', userId)
      .in('id', safeIds);
    this.assertOk(error, 'Delete milestones');
  }

  async replaceAllData(userId: string, data: AllUserStudyData): Promise<void> {
    // Clear existing user data cleanly in PostgreSQL, then insert restored state
    const tables = [
      'active_timers',
      'study_sessions',
      'daily_reports',
      'achievement_unlocks',
      'subjects',
    ] as const;

    for (const tbl of tables) {
      const { error } = await this.client.from(tbl).delete().eq('user_id', userId);
      this.assertOk(error, `Clear ${tbl}`);
    }

    await this.upsertSubjects(userId, data.subjects);
    await this.insertSessions(userId, data.sessions);
    for (const r of data.dailyReports) {
      await this.upsertDailyReport(userId, r);
    }
    await this.upsertAchievements(userId, data.achievements);
    await this.upsertSettings(userId, data.settings);
  }
}

export function createDefaultSupabaseAdapter(): StudyStorageAdapter | null {
  return supabase ? new SupabaseStorageAdapter(supabase) : null;
}

// ---------- Domain Operations (Cloud-Verified, Zero Local DB) ----------

export function getEffectiveCurrentStudyDate(
  settings: AppSettings,
  now = Date.now()
): string {
  if (settings.resetMode === 'manual' && settings.manualCurrentStudyDate) {
    return settings.manualCurrentStudyDate;
  }
  return getStudyDateForTimestamp(now, settings.dayBoundaryHour);
}

export function getActiveTimerElapsedMs(
  timer: ActiveTimerState | undefined | null,
  now = Date.now()
): number {
  if (!timer) return 0;
  if (timer.status === 'paused' || timer.lastResumedAt === null) {
    return Math.max(0, timer.accumulatedMsBeforeResume);
  }
  return Math.max(
    0,
    timer.accumulatedMsBeforeResume + (now - timer.lastResumedAt)
  );
}

export function makeId(prefix = 'id'): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function isActiveTimerAlreadySaved(
  active: ActiveTimerState | undefined | null,
  sessions: StudySession[]
): boolean {
  if (!active) return false;
  const idPrefix = `sess-${active.subjectId}-${active.sessionStartTimestamp}-`;
  return sessions.some(
    (s) =>
      s.id.startsWith(idPrefix) ||
      (s.subjectId === active.subjectId &&
        s.startedAt === active.sessionStartTimestamp)
  );
}

export function buildNewActiveTimer(
  subjectId: string,
  settings: AppSettings,
  now = Date.now(),
  initialNotes = ''
): ActiveTimerState {
  return {
    id: 'current',
    subjectId,
    studyDate: getEffectiveCurrentStudyDate(settings, now),
    status: 'running',
    sessionStartTimestamp: now,
    lastResumedAt: now,
    accumulatedMsBeforeResume: 0,
    notes: initialNotes,
    updatedAt: now,
  };
}

export function buildPausedActiveTimer(
  active: ActiveTimerState,
  now = Date.now()
): ActiveTimerState {
  if (active.status === 'paused') return active;
  return {
    ...active,
    status: 'paused',
    lastResumedAt: null,
    accumulatedMsBeforeResume: getActiveTimerElapsedMs(active, now),
    updatedAt: now,
  };
}

export function buildResumedActiveTimer(
  active: ActiveTimerState,
  now = Date.now()
): ActiveTimerState {
  if (active.status === 'running') return active;
  return {
    ...active,
    status: 'running',
    lastResumedAt: now,
    updatedAt: now,
  };
}

export function buildSessionsFromActiveTimer(
  active: ActiveTimerState,
  settings: AppSettings,
  now = Date.now(),
  overrideNotes?: string
): StudySession[] {
  const totalElapsedMs = getActiveTimerElapsedMs(active, now);
  if (totalElapsedMs < 1000) return [];

  const notes = (
    overrideNotes !== undefined ? overrideNotes : active.notes
  ).trim();
  const endTs = Math.max(active.sessionStartTimestamp + 1000, now);

  if (settings.resetMode === 'manual') {
    return [
      {
        id: `sess-${active.subjectId}-${active.sessionStartTimestamp}-0`,
        subjectId: active.subjectId,
        studyDate: active.studyDate,
        startedAt: active.sessionStartTimestamp,
        endedAt: endTs,
        durationMs: totalElapsedMs,
        notes,
        source: 'timer',
        createdAt: now,
        updatedAt: now,
      },
    ];
  }

  const segments = splitIntervalByStudyDay(
    active.sessionStartTimestamp,
    endTs,
    totalElapsedMs,
    settings.dayBoundaryHour
  );
  return segments.map((seg, idx) => ({
    id: `sess-${active.subjectId}-${active.sessionStartTimestamp}-${idx}`,
    subjectId: active.subjectId,
    studyDate: seg.studyDate,
    startedAt: seg.startedAt,
    endedAt: seg.endedAt,
    durationMs: seg.durationMs,
    notes,
    source: 'timer' as const,
    createdAt: now,
    updatedAt: now,
  }));
}

export interface StopTimerResult {
  savedSessions: StudySession[];
  activeTimerCleared: boolean;
  cleanupError?: Error;
}

/**
 * Persists study_sessions first, then clears active_timers.
 * If insertSessions succeeds and deleteActiveTimer fails, returns savedSessions with
 * activeTimerCleared = false so the UI never double-counts or loses confirmed sessions.
 */
export async function stopAndPersistActiveTimerDetailed(
  adapter: StudyStorageAdapter,
  userId: string,
  active: ActiveTimerState | undefined,
  settings: AppSettings,
  now = Date.now(),
  overrideNotes?: string
): Promise<StopTimerResult> {
  if (!active) return { savedSessions: [], activeTimerCleared: true };

  const savedSessions = buildSessionsFromActiveTimer(
    active,
    settings,
    now,
    overrideNotes
  );

  if (savedSessions.length > 0) {
    await withRetry(() => adapter.insertSessions(userId, savedSessions));
  }

  try {
    await withRetry(() => adapter.deleteActiveTimer(userId));
    return { savedSessions, activeTimerCleared: true };
  } catch (err) {
    return {
      savedSessions,
      activeTimerCleared: false,
      cleanupError:
        err instanceof Error ? err : new Error('Failed to clear active timer'),
    };
  }
}

/**
 * Stops the active timer and confirms session persistence in PostgreSQL BEFORE
 * clearing the active timer row. Never reports a session as saved until DB confirms.
 */
export async function stopAndPersistActiveTimer(
  adapter: StudyStorageAdapter,
  userId: string,
  active: ActiveTimerState | undefined,
  settings: AppSettings,
  now = Date.now(),
  overrideNotes?: string
): Promise<StudySession[]> {
  if (!active) return [];

  const savedSessions = buildSessionsFromActiveTimer(
    active,
    settings,
    now,
    overrideNotes
  );

  if (savedSessions.length > 0) {
    await withRetry(() => adapter.insertSessions(userId, savedSessions));
  }

  await withRetry(() => adapter.deleteActiveTimer(userId));
  return savedSessions;
}

export async function startSubjectTimer(
  adapter: StudyStorageAdapter,
  userId: string,
  subjectId: string,
  existingTimer: ActiveTimerState | undefined,
  settings: AppSettings,
  now = Date.now(),
  initialNotes = ''
): Promise<{ activeTimer: ActiveTimerState; savedSessions: StudySession[] }> {
  let savedSessions: StudySession[] = [];

  if (existingTimer) {
    if (
      existingTimer.subjectId === subjectId &&
      existingTimer.status === 'paused'
    ) {
      const resumed = await resumeActiveTimer(adapter, userId, existingTimer, now);
      return { activeTimer: resumed, savedSessions: [] };
    }
    if (
      existingTimer.subjectId === subjectId &&
      existingTimer.status === 'running'
    ) {
      return { activeTimer: existingTimer, savedSessions: [] };
    }
    savedSessions = await stopAndPersistActiveTimer(
      adapter,
      userId,
      existingTimer,
      settings,
      now
    );
  }

  const next = buildNewActiveTimer(subjectId, settings, now, initialNotes);
  await withRetry(() => adapter.upsertActiveTimer(userId, next));
  return { activeTimer: next, savedSessions };
}

export async function pauseActiveTimer(
  adapter: StudyStorageAdapter,
  userId: string,
  active: ActiveTimerState | undefined,
  now = Date.now()
): Promise<ActiveTimerState | null> {
  if (!active) return null;
  if (active.status === 'paused') return active;

  const updated = buildPausedActiveTimer(active, now);
  await withRetry(() => adapter.upsertActiveTimer(userId, updated));
  return updated;
}

export async function resumeActiveTimer(
  adapter: StudyStorageAdapter,
  userId: string,
  active: ActiveTimerState | undefined,
  now = Date.now()
): Promise<ActiveTimerState> {
  if (!active) {
    throw new Error('No active timer to resume.');
  }
  if (active.status === 'running') return active;

  const updated = buildResumedActiveTimer(active, now);
  await withRetry(() => adapter.upsertActiveTimer(userId, updated));
  return updated;
}

export async function updateActiveTimerNotes(
  adapter: StudyStorageAdapter,
  userId: string,
  active: ActiveTimerState | undefined,
  notes: string,
  now = Date.now()
): Promise<ActiveTimerState | null> {
  if (!active) return null;
  const updated: ActiveTimerState = {
    ...active,
    notes,
    updatedAt: now,
  };
  await withRetry(() => adapter.upsertActiveTimer(userId, updated));
  return updated;
}

export function buildReportEntriesForDate(
  studyDate: string,
  sessions: StudySession[],
  subjects: Subject[],
  existingReport?: DailyReport | null
): ReportEntry[] {
  const daySessions = sessions.filter((s) => s.studyDate === studyDate);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  const sessionAgg = new Map<
    string,
    { totalMs: number; notesList: string[] }
  >();

  for (const s of daySessions) {
    const prev = sessionAgg.get(s.subjectId) ?? { totalMs: 0, notesList: [] };
    prev.totalMs += s.durationMs;
    if (s.notes && s.notes.trim()) {
      prev.notesList.push(s.notes.trim());
    }
    sessionAgg.set(s.subjectId, prev);
  }

  if (!existingReport || existingReport.entries.length === 0) {
    return Array.from(sessionAgg.entries()).map(([subjectId, agg]) => ({
      id: makeId('ent'),
      subjectId,
      subjectNameSnapshot: subjectMap.get(subjectId)?.name ?? 'Subject',
      recordedMs: agg.totalMs,
      timerRecordedMs: agg.totalMs,
      notes: agg.notesList.join(' • '),
      isManual: false,
    }));
  }

  const result: ReportEntry[] = [];
  const handledSubjects = new Set<string>();

  for (const entry of existingReport.entries) {
    const agg = sessionAgg.get(entry.subjectId);
    if (entry.isManual) {
      result.push(entry);
      continue;
    }
    handledSubjects.add(entry.subjectId);
    const latestTimerMs = agg?.totalMs ?? 0;
    const deltaTimerMs = Math.max(0, latestTimerMs - (entry.timerRecordedMs ?? 0));

    result.push({
      ...entry,
      subjectNameSnapshot:
        subjectMap.get(entry.subjectId)?.name ?? entry.subjectNameSnapshot,
      recordedMs:
        existingReport.status === 'finalized'
          ? entry.recordedMs
          : entry.recordedMs + deltaTimerMs,
      timerRecordedMs:
        existingReport.status === 'finalized'
          ? entry.timerRecordedMs
          : latestTimerMs,
    });
  }

  if (existingReport.status !== 'finalized') {
    for (const [subjectId, agg] of sessionAgg.entries()) {
      if (!handledSubjects.has(subjectId)) {
        result.push({
          id: makeId('ent'),
          subjectId,
          subjectNameSnapshot: subjectMap.get(subjectId)?.name ?? 'Subject',
          recordedMs: agg.totalMs,
          timerRecordedMs: agg.totalMs,
          notes: agg.notesList.join(' • '),
          isManual: false,
        });
      }
    }
  }

  return result;
}

export async function syncAchievementsInCloud(
  adapter: StudyStorageAdapter,
  userId: string,
  reports: DailyReport[],
  subjects: Subject[],
  settings: AppSettings,
  currentUnlocks: AchievementUnlock[],
  now = Date.now()
): Promise<{
  updatedUnlocks: AchievementUnlock[];
  newlyUnlockedIds: string[];
}> {
  const currentStudyDate = getEffectiveCurrentStudyDate(settings, now);
  const summary = computeMilestonesSummary(
    reports,
    subjects,
    settings,
    currentStudyDate
  );

  const existingMap = new Map(currentUnlocks.map((u) => [u.id, u]));
  const toPut: AchievementUnlock[] = [];
  const toDelete: string[] = [];
  const newlyUnlockedIds: string[] = [];

  for (const item of summary.milestones) {
    if (item.unlocked && !existingMap.has(item.id)) {
      const unlock: AchievementUnlock = {
        id: item.id,
        unlockedAt: now,
        studyDate: item.completedDate ?? currentStudyDate,
      };
      toPut.push(unlock);
      newlyUnlockedIds.push(item.id);
    } else if (item.unlocked && existingMap.has(item.id)) {
      const existing = existingMap.get(item.id)!;
      if (item.completedDate && existing.studyDate !== item.completedDate) {
        toPut.push({
          ...existing,
          studyDate: item.completedDate,
        });
      }
    } else if (!item.unlocked && existingMap.has(item.id)) {
      toDelete.push(item.id);
    }
  }

  if (toPut.length > 0) {
    await withRetry(() => adapter.upsertAchievements(userId, toPut));
  }
  if (toDelete.length > 0) {
    await withRetry(() => adapter.deleteAchievements(userId, toDelete));
  }

  const nextMap = new Map(existingMap);
  for (const u of toPut) nextMap.set(u.id, u);
  for (const id of toDelete) nextMap.delete(id);

  return {
    updatedUnlocks: Array.from(nextMap.values()),
    newlyUnlockedIds,
  };
}

export async function saveDailyReportToCloud(
  adapter: StudyStorageAdapter,
  userId: string,
  params: {
    studyDate: string;
    status: 'draft' | 'finalized';
    isSickDay: boolean;
    sickDayReason?: string;
    entries: ReportEntry[];
    miniTasks?: DailyMiniTaskItem[];
    dayNotes?: string;
    editReason?: string;
  },
  context: {
    existingReport?: DailyReport;
    allReports: DailyReport[];
    subjects: Subject[];
    settings: AppSettings;
    currentUnlocks: AchievementUnlock[];
  },
  now = Date.now()
): Promise<{
  report: DailyReport;
  updatedSettings: AppSettings;
  updatedUnlocks: AchievementUnlock[];
  newlyUnlockedMilestones: string[];
}> {
  const existing = context.existingReport;
  const resolvedMiniTasks =
    params.miniTasks ?? existing?.miniTasks ?? getMiniTasksForDate(context.settings, existing);
  const miniTasksMs = computeMiniTasksDurationMs(resolvedMiniTasks);
  const entriesMs = params.entries.reduce(
    (sum, e) => sum + Math.max(0, e.recordedMs),
    0
  );
  // Record actual study time even on sick days (sick day only exempts goal/streak penalty)
  const totalRecordedMs = entriesMs + miniTasksMs;

  const editHistory = [...(existing?.editHistory ?? [])];
  if (existing?.status === 'finalized' && params.status === 'finalized') {
    editHistory.push({
      editedAt: now,
      reason: params.editReason?.trim() || 'Controlled report edit',
      previousTotalMs: existing.totalRecordedMs,
      newTotalMs: totalRecordedMs,
    });
  }

  const report: DailyReport = {
    studyDate: params.studyDate,
    status: params.status,
    isSickDay: params.isSickDay,
    sickDayReason: params.isSickDay ? params.sickDayReason?.trim() : undefined,
    entries: params.entries,
    miniTasks: resolvedMiniTasks,
    totalRecordedMs,
    submittedAt:
      params.status === 'finalized'
        ? existing?.submittedAt ?? now
        : existing?.submittedAt,
    finalizedAt: params.status === 'finalized' ? now : existing?.finalizedAt,
    editHistory,
    dayNotes: params.dayNotes?.trim(),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await withRetry(() => adapter.upsertDailyReport(userId, report));

  let updatedSettings = context.settings;
  if (
    context.settings.resetMode === 'manual' &&
    params.status === 'finalized' &&
    params.studyDate === context.settings.manualCurrentStudyDate
  ) {
    const calendarStudyDate = getStudyDateForTimestamp(
      now,
      context.settings.dayBoundaryHour
    );
    const nextDate =
      calendarStudyDate > params.studyDate
        ? calendarStudyDate
        : getStudyDateForTimestamp(
            now + 24 * 3600 * 1000,
            context.settings.dayBoundaryHour
          );
    updatedSettings = {
      ...context.settings,
      manualCurrentStudyDate: nextDate,
    };
    await withRetry(() => adapter.upsertSettings(userId, updatedSettings));
  }

  const nextReports = [
    ...context.allReports.filter((r) => r.studyDate !== report.studyDate),
    report,
  ];
  const { updatedUnlocks, newlyUnlockedIds } = await syncAchievementsInCloud(
    adapter,
    userId,
    nextReports,
    context.subjects,
    updatedSettings,
    context.currentUnlocks,
    now
  );

  return {
    report,
    updatedSettings,
    updatedUnlocks,
    newlyUnlockedMilestones: newlyUnlockedIds,
  };
}

export async function toggleSickDayInCloud(
  adapter: StudyStorageAdapter,
  userId: string,
  studyDate: string,
  isSickDay: boolean,
  reason: string,
  context: {
    existingReport?: DailyReport;
    allReports: DailyReport[];
    sessions: StudySession[];
    subjects: Subject[];
    settings: AppSettings;
    currentUnlocks: AchievementUnlock[];
  },
  now = Date.now()
): Promise<{
  report: DailyReport;
  updatedUnlocks: AchievementUnlock[];
}> {
  if (isSickDay) {
    const entries =
      context.existingReport?.entries && context.existingReport.entries.length > 0
        ? context.existingReport.entries
        : buildReportEntriesForDate(
            studyDate,
            context.sessions,
            context.subjects,
            context.existingReport
          );
    const miniTasks =
      context.existingReport?.miniTasks ??
      getMiniTasksForDate(context.settings, context.existingReport);

    const res = await saveDailyReportToCloud(
      adapter,
      userId,
      {
        studyDate,
        status: 'finalized',
        isSickDay: true,
        sickDayReason: reason || 'Rest & recovery',
        entries,
        miniTasks,
        dayNotes: context.existingReport?.dayNotes,
        editReason:
          context.existingReport?.status === 'finalized'
            ? 'Marked as Sick Day'
            : undefined,
      },
      context,
      now
    );
    return { report: res.report, updatedUnlocks: res.updatedUnlocks };
  }

  const entries = buildReportEntriesForDate(
    studyDate,
    context.sessions,
    context.subjects,
    null
  );
  const totalRecordedMs = entries.reduce((sum, e) => sum + e.recordedMs, 0);
  const updated: DailyReport = {
    studyDate,
    status: 'pending',
    isSickDay: false,
    entries,
    totalRecordedMs,
    editHistory: context.existingReport?.editHistory ?? [],
    createdAt: context.existingReport?.createdAt ?? now,
    updatedAt: now,
  };

  await withRetry(() => adapter.upsertDailyReport(userId, updated));

  const nextReports = [
    ...context.allReports.filter((r) => r.studyDate !== studyDate),
    updated,
  ];
  const { updatedUnlocks } = await syncAchievementsInCloud(
    adapter,
    userId,
    nextReports,
    context.subjects,
    context.settings,
    context.currentUnlocks,
    now
  );
  return { report: updated, updatedUnlocks };
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckSquare,
  Clock,
  FileCheck2,
  Flame,
  HeartPulse,
  Loader2,
  Maximize2,
  Pause,
  Play,
  Quote,
  Sparkles,
  Square,
} from 'lucide-react';
import {
  ActiveTimerState,
  AppSettings,
  DailyMiniTaskItem,
  DailyReport,
  NavTab,
  Subject,
} from '../types/models';
import { StreakStats } from '../utils/analyticsEngine';
import {
  formatDurationHM,
  formatDurationHMS,
  formatStudyDateLong,
} from '../utils/dateBoundary';
import { getQuoteForStudyDate } from '../utils/quotes';
import { ShareableReportCard } from '../components/ShareableReportCard';

interface OverviewViewProps {
  currentStudyDate: string;
  subjects: Subject[];
  todaySubjectTotals: Map<string, number>;
  todayMiniTasks: DailyMiniTaskItem[];
  todayMiniTasksMs: number;
  todayTotalMs: number;
  activeTimer?: ActiveTimerState;
  activeTimerElapsedMs: number;
  timerBusy: boolean;
  dailyReports: DailyReport[];
  settings: AppSettings;
  streaks: StreakStats;
  pendingPastDates: string[];
  backupDue: boolean;
  onStartTimer: (subjectId: string) => void;
  onPauseTimer: () => void;
  onResumeTimer: () => void;
  onStopTimer: () => void;
  onEnterFullFocus: () => void;
  onOpenReportModal: (studyDate: string) => void;
  onOpenShareCard: (report: DailyReport) => void;
  onSaveMiniTasks: (tasks: DailyMiniTaskItem[]) => Promise<unknown>;
  onNavigate: (tab: NavTab) => void;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  currentStudyDate,
  subjects,
  todaySubjectTotals,
  todayMiniTasks,
  todayMiniTasksMs,
  todayTotalMs,
  activeTimer,
  activeTimerElapsedMs,
  timerBusy,
  dailyReports,
  settings,
  streaks,
  pendingPastDates,
  backupDue,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onStopTimer,
  onEnterFullFocus,
  onOpenReportModal,
  onOpenShareCard,
  onSaveMiniTasks,
  onNavigate,
}) => {
  const [drillNotesDraft, setDrillNotesDraft] = useState<Record<string, string>>(
    {}
  );
  const [drillMinutesDraft, setDrillMinutesDraft] = useState<
    Record<string, string>
  >({});
  const [savingDrillId, setSavingDrillId] = useState<string | null>(null);

  useEffect(() => {
    const notesMap: Record<string, string> = {};
    const minsMap: Record<string, string> = {};
    for (const t of todayMiniTasks) {
      notesMap[t.id] = t.notes;
      minsMap[t.id] = t.minutes > 0 ? String(t.minutes) : '';
    }
    setDrillNotesDraft(notesMap);
    setDrillMinutesDraft(minsMap);
  }, [todayMiniTasks]);

  const parseDraftMinutes = (taskId: string, fallback: number): number => {
    const raw = drillMinutesDraft[taskId];
    if (raw === undefined) return fallback;
    if (raw.trim() === '') return 0;
    const n = Math.round(Number(raw));
    if (!Number.isFinite(n)) return fallback;
    return Math.max(0, Math.min(240, n));
  };

  const completedDrillsCount = useMemo(
    () => todayMiniTasks.filter((t) => t.completed).length,
    [todayMiniTasks]
  );
  const allDrillsDone =
    todayMiniTasks.length > 0 && completedDrillsCount === todayMiniTasks.length;

  const handleToggleDrill = async (taskId: string) => {
    setSavingDrillId(taskId);
    try {
      const next = todayMiniTasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: !t.completed,
              minutes: parseDraftMinutes(t.id, t.minutes),
              notes: drillNotesDraft[t.id] ?? t.notes,
            }
          : t
      );
      await onSaveMiniTasks(next);
    } finally {
      setSavingDrillId(null);
    }
  };

  const handleSaveDrillFields = async (taskId: string) => {
    const cur = todayMiniTasks.find((t) => t.id === taskId);
    if (!cur) return;
    const draftNotes = drillNotesDraft[taskId] ?? '';
    const draftMins = parseDraftMinutes(taskId, cur.minutes);
    if (cur.notes === draftNotes && cur.minutes === draftMins) return;
    setSavingDrillId(taskId);
    try {
      const next = todayMiniTasks.map((t) =>
        t.id === taskId
          ? { ...t, notes: draftNotes, minutes: draftMins }
          : t
      );
      await onSaveMiniTasks(next);
    } finally {
      setSavingDrillId(null);
    }
  };
  const quote = useMemo(
    () => getQuoteForStudyDate(currentStudyDate),
    [currentStudyDate]
  );

  const todayReport = useMemo(
    () => dailyReports.find((r) => r.studyDate === currentStudyDate),
    [dailyReports, currentStudyDate]
  );

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived),
    [subjects]
  );

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === activeTimer?.subjectId),
    [subjects, activeTimer?.subjectId]
  );

  const minMs = settings.minDailyHours * 3600000;
  const targetMs = settings.targetDailyHours * 3600000;
  const remainingToMinMs = Math.max(0, minMs - todayTotalMs);
  const remainingToTargetMs = Math.max(0, targetMs - todayTotalMs);
  const progressPct =
    targetMs > 0 ? Math.min(100, Math.round((todayTotalMs / targetMs) * 100)) : 0;
  const minMarkerPct =
    targetMs > 0 ? Math.min(100, Math.round((minMs / targetMs) * 100)) : 67;

  // Instrument ring SVG geometry
  const ringRadius = 54;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);
  const minAngleDeg = (minMarkerPct / 100) * 360 - 90;
  const minAngleRad = (minAngleDeg * Math.PI) / 180;
  const minTickX = 66 + ringRadius * Math.cos(minAngleRad);
  const minTickY = 66 + ringRadius * Math.sin(minAngleRad);

  const isRunning = activeTimer?.status === 'running';

  return (
    <div className="space-y-5">
      {/* Compact Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
            <span>{formatStudyDateLong(currentStudyDate)}</span>
            <span className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              {streaks.currentStreak}d Streak
            </span>
          </div>
          <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
            Today&apos;s Flight Deck
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {backupDue && (
            <button
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs font-medium text-slate-300 transition hover:border-white/20 hover:text-slate-100"
            >
              Export Backup
            </button>
          )}

          {todayReport?.isSickDay && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300">
              <HeartPulse className="h-3.5 w-3.5" />
              Sick Day
            </span>
          )}

          <button
            onClick={() => {
              if (todayReport?.status === 'finalized') {
                onOpenShareCard(todayReport);
              } else {
                onOpenReportModal(currentStudyDate);
              }
            }}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-[var(--accent-hover)] active:scale-[0.98]"
          >
            <FileCheck2 className="h-4 w-4" />
            {todayReport?.status === 'finalized'
              ? "View Today's Report"
              : todayReport?.status === 'draft'
                ? 'Continue Draft Report'
                : "Submit Today's Report"}
          </button>
        </div>
      </div>

      {/* Pending Past Reports Banner (only when unsubmitted days exist) */}
      {pendingPastDates.length > 0 && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
            <span>
              <strong>{pendingPastDates.length}</strong> unsubmitted past{' '}
              {pendingPastDates.length === 1 ? 'day' : 'days'} awaiting report
              finalization.
            </span>
          </div>
          <button
            onClick={() => onOpenReportModal(pendingPastDates[0])}
            className="shrink-0 font-semibold text-amber-300 underline-offset-2 hover:underline"
          >
            Submit {pendingPastDates[0]}
          </button>
        </div>
      )}

      {/* Row 1: Study Instrument (8 cols) + Daily Inspiration (4 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Hero Progress Instrument Card */}
        <div className="surface-card atc-radar-grid relative flex flex-col justify-between gap-6 overflow-hidden p-5 sm:flex-row sm:items-center sm:p-6 lg:col-span-8">
          <div className="flex items-center gap-5 sm:gap-6">
            {/* Compact Radar Instrument Ring */}
            <div className="relative flex h-[132px] w-[132px] shrink-0 items-center justify-center">
              {isRunning && (
                <div
                  className="animate-radar-sweep pointer-events-none absolute inset-2.5 rounded-full opacity-30"
                  style={{
                    background:
                      'conic-gradient(from 0deg, transparent 0deg, var(--accent) 42deg, transparent 60deg)',
                  }}
                />
              )}
              <svg className="h-[132px] w-[132px]" viewBox="0 0 132 132">
                <circle
                  cx="66"
                  cy="66"
                  r="40"
                  fill="none"
                  stroke="rgba(148,163,184,0.1)"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(148,163,184,0.14)"
                  strokeWidth="6.5"
                />
                <circle
                  cx="66"
                  cy="66"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    todayTotalMs >= targetMs ? '#34d399' : 'var(--accent)'
                  }
                  strokeWidth="6.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 66 66)"
                  style={{
                    transition:
                      'stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                <circle
                  cx={minTickX}
                  cy={minTickY}
                  r="3.2"
                  fill="#e5a93c"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono-timer text-xl font-semibold text-slate-50">
                  {progressPct}%
                </span>
                <span className="text-[10px] font-medium uppercase tracking-[0.12em] text-slate-400">
                  of {settings.targetDailyHours}h Goal
                </span>
              </div>
            </div>

            {/* Digital Flight Clock & Clearances */}
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
                <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Study Today</span>
                {activeTimer && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full bg-[var(--accent)] ${
                        isRunning ? 'animate-live-dot' : ''
                      }`}
                    />
                    {activeSubject?.name} ·{' '}
                    <span className="font-mono-timer">
                      {formatDurationHMS(activeTimerElapsedMs)}
                    </span>{' '}
                    · {isRunning ? 'Live' : 'Paused'}
                  </span>
                )}
              </div>

              <div className="font-mono-timer mt-1.5 text-4xl font-semibold tracking-tight text-slate-50 sm:text-5xl">
                {formatDurationHMS(todayTotalMs)}
              </div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#e5a93c]" />
                  Min{' '}
                  <strong className="text-slate-200">
                    {settings.minDailyHours}h
                  </strong>{' '}
                  {todayTotalMs >= minMs ? (
                    <span className="font-medium text-emerald-400">
                      Cleared
                    </span>
                  ) : (
                    <span>({formatDurationHM(remainingToMinMs)} left)</span>
                  )}
                </span>
                <span>
                  Target{' '}
                  <strong className="text-slate-200">
                    {settings.targetDailyHours}h
                  </strong>{' '}
                  {todayTotalMs >= targetMs ? (
                    <span className="font-medium text-emerald-400">
                      Complete
                    </span>
                  ) : (
                    <span>({formatDurationHM(remainingToTargetMs)} left)</span>
                  )}
                </span>
                {todayMiniTasksMs > 0 && (
                  <span className="text-[var(--accent-text)]">
                    +{formatDurationHM(todayMiniTasksMs)} drills
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Clean Active Controls */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-stretch">
            {activeTimer ? (
              <>
                <button
                  disabled={timerBusy}
                  onClick={isRunning ? onPauseTimer : onResumeTimer}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-slate-100 transition hover:bg-white/[0.12] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume
                    </>
                  )}
                </button>
                <button
                  disabled={timerBusy}
                  onClick={onStopTimer}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-red-500/30 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {timerBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                  {timerBusy ? 'Saving...' : 'Stop & Log'}
                </button>
                <button
                  onClick={onEnterFullFocus}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08]"
                >
                  <Maximize2 className="h-3 w-3 text-[var(--accent)]" />
                  Focus Mode
                </button>
              </>
            ) : (
              <button
                onClick={() => onNavigate('focus')}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent)]/20 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5" />
                Open Focus Timer
              </button>
            )}
          </div>
        </div>

        {/* Daily Inspiration (Compact & Well-Proportioned) */}
        <div className="surface-card flex flex-col justify-between p-5 sm:p-6 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
              <Quote className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Daily Inspiration</span>
            </div>
            <blockquote className="font-display mt-3 text-[15px] font-medium leading-relaxed text-slate-100">
              “{quote.text}”
            </blockquote>
          </div>
          <div className="mt-4 border-t border-white/[0.06] pt-2.5 text-xs font-medium text-slate-400">
            — {quote.author}
          </div>
        </div>
      </div>

      {/* Row 2: Subject Breakdown (7 cols) + Daily Mandatory Drills (5 cols) */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Subject-wise Breakdown */}
        <div className="surface-card flex flex-col p-5 sm:p-6 lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Subjects Today
            </h2>
            <button
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Manage <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid flex-1 grid-cols-1 gap-2.5 sm:grid-cols-2">
            {activeSubjects.map((sub) => {
              const ms = todaySubjectTotals.get(sub.id) ?? 0;
              const isThisActive = activeTimer?.subjectId === sub.id;
              const isThisRunning =
                isThisActive && activeTimer?.status === 'running';
              const share =
                todayTotalMs > 0 ? Math.round((ms / todayTotalMs) * 100) : 0;

              return (
                <div
                  key={sub.id}
                  className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 transition ${
                    isThisActive
                      ? 'border-[var(--accent)]/45 bg-[var(--accent-soft)]/50'
                      : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.14]'
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 truncate">
                        <span
                          className="h-2.5 w-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: sub.color }}
                        />
                        <span className="truncate text-sm font-medium text-slate-100">
                          {sub.name}
                        </span>
                      </div>
                      <span className="font-mono-timer text-xs font-medium text-slate-200">
                        {isThisActive
                          ? formatDurationHMS(ms)
                          : formatDurationHM(ms)}
                      </span>
                    </div>

                    <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full transition-all duration-300"
                        style={{
                          width: `${share}%`,
                          backgroundColor: sub.color,
                        }}
                      />
                    </div>
                  </div>

                  <button
                    disabled={timerBusy}
                    onClick={() => {
                      if (isThisRunning) onPauseTimer();
                      else if (isThisActive) onResumeTimer();
                      else onStartTimer(sub.id);
                    }}
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition active:scale-[0.95] disabled:cursor-not-allowed disabled:opacity-50 ${
                      isThisRunning
                        ? 'border-[var(--accent)] bg-[var(--accent)] text-slate-950'
                        : 'border-white/10 bg-white/[0.04] text-slate-300 hover:bg-white/[0.1] hover:text-white'
                    }`}
                    title={
                      isThisRunning
                        ? 'Pause timer'
                        : isThisActive
                          ? 'Resume timer'
                          : `Start ${sub.name}`
                    }
                  >
                    {isThisRunning ? (
                      <Pause className="h-3.5 w-3.5" />
                    ) : (
                      <Play className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Daily Mandatory Drills */}
        <div className="surface-card flex flex-col p-5 sm:p-6 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Daily Drills
              </h2>
              <span className="font-mono-timer rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300">
                {completedDrillsCount}/{todayMiniTasks.length} · +
                {Math.round(todayMiniTasksMs / 60000)}m
              </span>
              {allDrillsDone && todayTotalMs > 6 * 3600000 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#e5a93c]/40 bg-[#e5a93c]/15 px-2 py-0.5 text-[10px] font-semibold text-[#fde68a]">
                  <Sparkles className="h-2.5 w-2.5" />
                  Bonus
                </span>
              )}
            </div>

            <button
              onClick={() => onNavigate('settings')}
              className="shrink-0 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Edit →
            </button>
          </div>

          <div className="space-y-2.5">
            {todayMiniTasks.map((task) => {
              const isSavingThis = savingDrillId === task.id;
              return (
                <div
                  key={task.id}
                  className={`rounded-xl border px-3.5 py-2.5 transition ${
                    task.completed
                      ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/35'
                      : 'border-white/[0.06] bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2.5">
                    <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        disabled={isSavingThis}
                        onChange={() => handleToggleDrill(task.id)}
                        className="h-4 w-4 shrink-0 rounded border-white/20 bg-[#07090d] accent-[var(--accent)]"
                      />
                      <span
                        className={`truncate text-sm font-medium ${
                          task.completed ? 'text-slate-50' : 'text-slate-200'
                        }`}
                        title={task.title}
                      >
                        {task.title}
                      </span>
                    </label>

                    <label className="flex shrink-0 cursor-text items-center gap-1 rounded-lg bg-[#07090d]/70 px-2 py-1 ring-1 ring-white/[0.08] focus-within:ring-[var(--accent)]/60">
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={3}
                        value={drillMinutesDraft[task.id] ?? ''}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          setDrillMinutesDraft((prev) => ({
                            ...prev,
                            [task.id]: digits,
                          }));
                        }}
                        onBlur={() => handleSaveDrillFields(task.id)}
                        placeholder="0"
                        aria-label={`Minutes spent on ${task.title}`}
                        className="font-mono-timer w-7 bg-transparent text-right text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
                      />
                      <span className="text-[11px] text-slate-500">m</span>
                    </label>
                  </div>

                  <input
                    type="text"
                    value={drillNotesDraft[task.id] ?? ''}
                    onChange={(e) =>
                      setDrillNotesDraft((prev) => ({
                        ...prev,
                        [task.id]: e.target.value,
                      }))
                    }
                    onBlur={() => handleSaveDrillFields(task.id)}
                    placeholder="Notes — what did you practice?"
                    className="mt-2 w-full rounded-lg border border-white/[0.06] bg-[#07090d]/60 px-2.5 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-[var(--accent)]/50 focus:outline-none"
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Whole-Day Finalized Summary Card (Screenshot-Ready) */}
      {todayReport?.status === 'finalized' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-display text-base font-semibold text-slate-100">
              Today&apos;s Finalized Study Card
            </h2>
            <span className="text-xs text-slate-400">
              Ready to screenshot &amp; share
            </span>
          </div>
          <ShareableReportCard
            report={todayReport}
            subjects={subjects}
            settings={settings}
            onOpenScreenshotModal={() => onOpenShareCard(todayReport)}
            compact
          />
        </div>
      )}
    </div>
  );
};

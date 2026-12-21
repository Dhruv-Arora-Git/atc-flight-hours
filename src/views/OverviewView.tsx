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
  const ringRadius = 62;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - progressPct / 100);
  const minAngleDeg = (minMarkerPct / 100) * 360 - 90;
  const minAngleRad = (minAngleDeg * Math.PI) / 180;
  const minTickX = 76 + ringRadius * Math.cos(minAngleRad);
  const minTickY = 76 + ringRadius * Math.sin(minAngleRad);

  const isRunning = activeTimer?.status === 'running';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
            <span>{formatStudyDateLong(currentStudyDate)}</span>
            <span className="text-slate-600">·</span>
            <span>
              {settings.resetMode === 'auto'
                ? `${settings.dayBoundaryHour}:00 AM Reset`
                : 'Manual Day'}
            </span>
            <span className="text-slate-600">·</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <Flame className="h-3.5 w-3.5" />
              {streaks.currentStreak}d Streak
            </span>
          </div>
          <h1 className="font-display mt-1.5 text-3xl font-semibold tracking-tight text-slate-50">
            Today&apos;s Flight Deck
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {todayReport?.isSickDay && (
            <span className="inline-flex items-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs font-medium text-sky-300">
              <HeartPulse className="h-3.5 w-3.5" />
              Sick Day Active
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

      {/* Actionable Notices */}
      {(pendingPastDates.length > 0 || backupDue) && (
        <div className="flex flex-wrap gap-3">
          {pendingPastDates.length > 0 && (
            <div className="flex min-w-[260px] flex-1 items-center justify-between gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-2.5 text-xs text-amber-200">
              <div className="flex items-center gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  <strong>{pendingPastDates.length}</strong> unsubmitted past{' '}
                  {pendingPastDates.length === 1 ? 'day has' : 'days have'}{' '}
                  recorded sessions awaiting report finalization.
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

          {backupDue && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs text-slate-300">
              <span>Cloud JSON backup export recommended.</span>
              <button
                onClick={() => onNavigate('settings')}
                className="font-semibold text-[var(--accent)] hover:underline"
              >
                Export Backup
              </button>
            </div>
          )}
        </div>
      )}

      {/* Hero Progress Instrument Card */}
      <div className="surface-card atc-radar-grid relative overflow-hidden p-6 sm:p-8">
        <div className="flex flex-col gap-8 md:flex-row md:items-center md:justify-between">
          {/* Left: Instrument Progress Ring + Main Timer */}
          <div className="flex flex-col items-start gap-6 sm:flex-row sm:items-center">
            {/* Subtle Radar Instrument Ring */}
            <div className="relative flex h-[152px] w-[152px] shrink-0 items-center justify-center">
              {isRunning && (
                <div
                  className="animate-radar-sweep pointer-events-none absolute inset-3 rounded-full opacity-30"
                  style={{
                    background:
                      'conic-gradient(from 0deg, transparent 0deg, var(--accent) 42deg, transparent 60deg)',
                  }}
                />
              )}
              <svg className="h-[152px] w-[152px]" viewBox="0 0 152 152">
                {/* Inner subtle radar circle */}
                <circle
                  cx="76"
                  cy="76"
                  r="46"
                  fill="none"
                  stroke="rgba(148,163,184,0.1)"
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
                {/* Track */}
                <circle
                  cx="76"
                  cy="76"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(148,163,184,0.14)"
                  strokeWidth="7"
                />
                {/* Progress Arc */}
                <circle
                  cx="76"
                  cy="76"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    todayTotalMs >= targetMs ? '#34d399' : 'var(--accent)'
                  }
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 76 76)"
                  style={{
                    transition:
                      'stroke-dashoffset 0.6s cubic-bezier(0.22, 1, 0.36, 1)',
                  }}
                />
                {/* 6h Minimum Clearance Marker */}
                <circle
                  cx={minTickX}
                  cy={minTickY}
                  r="3.5"
                  fill="#e5a93c"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="font-mono-timer text-2xl font-semibold text-slate-50">
                  {progressPct}%
                </span>
                <span className="text-[10px] font-medium uppercase tracking-[0.14em] text-slate-400">
                  of {settings.targetDailyHours}h Goal
                </span>
              </div>
            </div>

            {/* Digital Flight Clock & Clearances */}
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
                <Clock className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>Total Study Today</span>
                {activeTimer && (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                    <span
                      className={`h-1.5 w-1.5 rounded-full bg-[var(--accent)] ${
                        isRunning ? 'animate-live-dot' : ''
                      }`}
                    />
                    {activeSubject?.name} · {isRunning ? 'Live' : 'Paused'}
                  </span>
                )}
              </div>

              <div className="font-mono-timer mt-2.5 text-5xl font-semibold tracking-tight text-slate-50 sm:text-6xl">
                {formatDurationHMS(todayTotalMs)}
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#e5a93c]" />
                  Min Clearance:{' '}
                  <strong className="text-slate-200">
                    {settings.minDailyHours}h
                  </strong>
                  {todayTotalMs >= minMs ? (
                    <span className="text-emerald-400 font-medium">
                      (Cleared)
                    </span>
                  ) : (
                    <span>({formatDurationHM(remainingToMinMs)} left)</span>
                  )}
                </span>
                <span>
                  Target:{' '}
                  <strong className="text-slate-200">
                    {settings.targetDailyHours}h
                  </strong>
                  {todayTotalMs >= targetMs ? (
                    <span className="ml-1 font-medium text-emerald-400">
                      (Full Flight)
                    </span>
                  ) : (
                    <span className="ml-1">
                      ({formatDurationHM(remainingToTargetMs)} left)
                    </span>
                  )}
                </span>
                {todayMiniTasksMs > 0 && (
                  <span className="text-[var(--accent-text)]">
                    Includes +{formatDurationHM(todayMiniTasksMs)} drills
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Right: Quick Active Controls */}
          <div className="flex flex-wrap items-center gap-2.5 md:flex-col md:items-end">
            {activeTimer ? (
              <>
                <button
                  disabled={timerBusy}
                  onClick={isRunning ? onPauseTimer : onResumeTimer}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.06] px-4 py-2.5 text-xs font-semibold text-slate-100 transition hover:bg-white/[0.12] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isRunning ? (
                    <>
                      <Pause className="h-3.5 w-3.5" />
                      Pause ({formatDurationHMS(activeTimerElapsedMs)})
                    </>
                  ) : (
                    <>
                      <Play className="h-3.5 w-3.5" />
                      Resume ({formatDurationHMS(activeTimerElapsedMs)})
                    </>
                  )}
                </button>
                <button
                  disabled={timerBusy}
                  onClick={onStopTimer}
                  className="inline-flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {timerBusy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Square className="h-3.5 w-3.5" />
                  )}
                  {timerBusy ? 'Saving to Cloud...' : 'Stop & Log Session'}
                </button>
                <button
                  onClick={onEnterFullFocus}
                  className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs font-medium text-slate-300 transition hover:bg-white/[0.08]"
                >
                  <Maximize2 className="h-3.5 w-3.5 text-[var(--accent)]" />
                  Distraction-Free Mode
                </button>
              </>
            ) : (
              <button
                onClick={() => onNavigate('focus')}
                className="inline-flex items-center gap-2 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent)]/20 active:scale-[0.98]"
              >
                <Play className="h-3.5 w-3.5" />
                Open Focus Timer
              </button>
            )}
          </div>
        </div>

        {/* Clean Dual-Milestone Linear Bar */}
        <div className="mt-7">
          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-800/90">
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${progressPct}%`,
                backgroundColor:
                  todayTotalMs >= targetMs ? '#34d399' : 'var(--accent)',
              }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#e5a93c]"
              style={{ left: `${minMarkerPct}%` }}
              title={`Minimum Goal: ${settings.minDailyHours}h`}
            />
          </div>
        </div>
      </div>

      {/* Bottom Grid: Subject Breakdown Today + Daily Quote */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Subject-wise Breakdown */}
        <div className="surface-card p-6 lg:col-span-8">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                Subject Breakdown Today
              </h2>
              <p className="text-xs text-slate-400">
                1-click focus start or switch across your subjects
              </p>
            </div>
            <button
              onClick={() => onNavigate('settings')}
              className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent)] hover:underline"
            >
              Configure Subjects <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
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
                  className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 transition ${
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

        {/* Daily Quote */}
        <div className="surface-card flex flex-col justify-between p-6 lg:col-span-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
              <Quote className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Daily Inspiration</span>
            </div>
            <blockquote className="font-display mt-4 text-lg font-medium leading-relaxed text-slate-100">
              “{quote.text}”
            </blockquote>
          </div>
          <div className="mt-4 border-t border-white/[0.06] pt-3 text-xs font-medium text-slate-400">
            — {quote.author}
          </div>
        </div>
      </div>

      {/* Daily Mandatory Drills */}
      <div className="surface-card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <CheckSquare className="h-4 w-4 text-[var(--accent)]" />
              <h2 className="font-display text-base font-semibold text-slate-100">
                Daily Mandatory Drills
              </h2>
              <span className="font-mono-timer rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 text-[11px] text-slate-300">
                {completedDrillsCount}/{todayMiniTasks.length} · +
                {Math.round(todayMiniTasksMs / 60000)}m
              </span>
              {allDrillsDone && todayTotalMs > 6 * 3600000 && (
                <span className="inline-flex items-center gap-1 rounded-full border border-[#e5a93c]/40 bg-[#e5a93c]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#fde68a]">
                  <Sparkles className="h-3 w-3" />
                  Bonus Rating Active
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-400">
              Enter the minutes spent on each drill and check it off to add to today&apos;s total. Complete all + study &gt;6h for a Bonus Rating.
            </p>
          </div>

          <button
            onClick={() => onNavigate('settings')}
            className="text-xs font-medium text-[var(--accent)] hover:underline"
          >
            Edit Drills →
          </button>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {todayMiniTasks.map((task) => {
            const isSavingThis = savingDrillId === task.id;
            return (
              <div
                key={task.id}
                className={`rounded-xl border p-4 transition ${
                  task.completed
                    ? 'border-[var(--accent)]/40 bg-[var(--accent-soft)]/35'
                    : 'border-white/[0.07] bg-white/[0.02]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="checkbox"
                      checked={task.completed}
                      disabled={isSavingThis}
                      onChange={() => handleToggleDrill(task.id)}
                      className="mt-0.5 h-4 w-4 rounded border-white/20 bg-[#07090d] accent-[var(--accent)]"
                    />
                    <div>
                      <div
                        className={`text-sm font-medium ${
                          task.completed
                            ? 'text-slate-50'
                            : 'text-slate-200'
                        }`}
                      >
                        {task.title}
                      </div>
                    </div>
                  </label>
                  <div className="flex shrink-0 items-center gap-1 rounded-lg border border-white/10 bg-[#07090d]/80 px-2 py-0.5">
                    <input
                      type="number"
                      min={0}
                      max={240}
                      value={drillMinutesDraft[task.id] ?? ''}
                      onChange={(e) =>
                        setDrillMinutesDraft((prev) => ({
                          ...prev,
                          [task.id]: e.target.value,
                        }))
                      }
                      onBlur={() => handleSaveDrillFields(task.id)}
                      placeholder="0"
                      aria-label={`Minutes spent on ${task.title}`}
                      className="font-mono-timer w-10 bg-transparent text-right text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
                    />
                    <span className="text-[11px] text-slate-400">min</span>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={drillNotesDraft[task.id] ?? ''}
                  onChange={(e) =>
                    setDrillNotesDraft((prev) => ({
                      ...prev,
                      [task.id]: e.target.value,
                    }))
                  }
                  onBlur={() => handleSaveDrillFields(task.id)}
                  placeholder="What did you actually practice? (auto-saves on click away)"
                  className="mt-3 w-full resize-none rounded-lg border border-white/[0.08] bg-[#07090d]/80 px-3 py-1.5 text-xs text-slate-200 placeholder:text-slate-500 focus:border-[var(--accent)]/50 focus:outline-none"
                />
              </div>
            );
          })}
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

import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileEdit,
  HeartPulse,
  Search,
} from 'lucide-react';
import {
  AppSettings,
  DailyReport,
  StudySession,
  Subject,
} from '../types/models';
import {
  formatDurationHM,
  formatStudyDateLong,
  formatTimeRange,
  msToHours,
  pad2,
  parseLocalDateString,
} from '../utils/dateBoundary';

interface HistoryViewProps {
  currentStudyDate: string;
  subjects: Subject[];
  sessions: StudySession[];
  dailyReports: DailyReport[];
  settings: AppSettings;
  onOpenReportModal: (studyDate: string) => void;
  onOpenShareCard: (report: DailyReport) => void;
  onToggleSickDay: (
    studyDate: string,
    isSickDay: boolean,
    reason?: string
  ) => Promise<unknown>;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  currentStudyDate,
  subjects,
  sessions,
  dailyReports,
  settings,
  onOpenReportModal,
  onOpenShareCard,
  onToggleSickDay,
}) => {
  const initialDate = parseLocalDateString(currentStudyDate);
  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth()); // 0..11
  const [selectedDate, setSelectedDate] = useState(currentStudyDate);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'finalized' | 'pending' | 'sick'
  >('all');

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const reportMap = useMemo(
    () => new Map(dailyReports.map((r) => [r.studyDate, r])),
    [dailyReports]
  );

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, StudySession[]>();
    for (const s of sessions) {
      const list = map.get(s.studyDate) ?? [];
      list.push(s);
      map.set(s.studyDate, list);
    }
    return map;
  }, [sessions]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(viewYear, viewMonth, 1);
    const startWeekday = (firstOfMonth.getDay() + 6) % 7; // Mon=0..Sun=6
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();

    const cells: { dateStr: string | null; dayNum: number | null }[] = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateStr: null, dayNum: null });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${viewYear}-${pad2(viewMonth + 1)}-${pad2(d)}`;
      cells.push({ dateStr, dayNum: d });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const selectedReport = reportMap.get(selectedDate);
  const selectedSessions = useMemo(
    () =>
      (sessionsByDate.get(selectedDate) ?? []).sort(
        (a, b) => a.startedAt - b.startedAt
      ),
    [sessionsByDate, selectedDate]
  );

  const selectedSessionTotalMs = useMemo(
    () => selectedSessions.reduce((sum, s) => sum + s.durationMs, 0),
    [selectedSessions]
  );

  // Searchable Historical Records list
  const historicalRecords = useMemo(() => {
    const allDates = new Set<string>();
    for (const r of dailyReports) allDates.add(r.studyDate);
    for (const s of sessions) allDates.add(s.studyDate);

    const q = searchQuery.trim().toLowerCase();

    return Array.from(allDates)
      .sort()
      .reverse()
      .map((dateStr) => {
        const rep = reportMap.get(dateStr);
        const daySess = sessionsByDate.get(dateStr) ?? [];
        const totalMs =
          rep?.status === 'finalized'
            ? rep.totalRecordedMs
            : rep?.totalRecordedMs ??
              daySess.reduce((sum, s) => sum + s.durationMs, 0);

        const subjectNames = Array.from(
          new Set([
            ...(rep?.entries.map(
              (e) => subjectMap.get(e.subjectId)?.name ?? e.subjectNameSnapshot
            ) ?? []),
            ...daySess.map((s) => subjectMap.get(s.subjectId)?.name ?? ''),
          ])
        ).filter(Boolean);

        const notesJoined = [
          rep?.dayNotes ?? '',
          rep?.sickDayReason ?? '',
          ...(rep?.entries.map((e) => e.notes) ?? []),
          ...daySess.map((s) => s.notes),
        ]
          .filter(Boolean)
          .join(' · ');

        const status: 'finalized' | 'draft' | 'pending' | 'sick' =
          rep?.isSickDay
            ? 'sick'
            : rep?.status === 'finalized'
              ? 'finalized'
              : rep?.status === 'draft'
                ? 'draft'
                : 'pending';

        return {
          dateStr,
          status,
          totalMs,
          subjectNames,
          notesJoined,
          report: rep,
          sessionsCount: daySess.length,
        };
      })
      .filter((item) => {
        if (statusFilter === 'finalized' && item.status !== 'finalized') return false;
        if (
          statusFilter === 'pending' &&
          item.status !== 'pending' &&
          item.status !== 'draft'
        )
          return false;
        if (statusFilter === 'sick' && item.status !== 'sick') return false;
        if (!q) return true;
        return (
          item.dateStr.includes(q) ||
          item.subjectNames.some((n) => n.toLowerCase().includes(q)) ||
          item.notesJoined.toLowerCase().includes(q)
        );
      });
  }, [dailyReports, sessions, reportMap, sessionsByDate, subjectMap, searchQuery, statusFilter]);

  const minMs = settings.minDailyHours * 3600000;
  const targetMs = settings.targetDailyHours * 3600000;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-zinc-500">
            Calendar & Audit Trail
          </p>
          <h1 className="font-display mt-1 text-3xl tracking-tight text-zinc-100">
            Study History
          </h1>
        </div>
      </div>

      {/* Calendar + Day Inspector */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        {/* Calendar Card */}
        <div className="surface-card p-6 xl:col-span-7">
          <div className="mb-5 flex items-center justify-between">
            <h2 className="font-display text-xl text-zinc-100">{monthLabel}</h2>
            <div className="flex items-center gap-1.5">
              <button
                onClick={prevMonth}
                className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/5"
                aria-label="Previous month"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                onClick={() => {
                  const d = parseLocalDateString(currentStudyDate);
                  setViewYear(d.getFullYear());
                  setViewMonth(d.getMonth());
                  setSelectedDate(currentStudyDate);
                }}
                className="rounded-lg border border-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/5"
              >
                Today
              </button>
              <button
                onClick={nextMonth}
                className="rounded-lg border border-white/10 p-1.5 text-zinc-300 hover:bg-white/5"
                aria-label="Next month"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-7 gap-2 text-center text-[11px] font-medium uppercase tracking-wider text-zinc-500">
            {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
              <div key={d} className="pb-1">
                {d}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-2">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateStr) {
                return <div key={`empty-${idx}`} className="h-14 sm:h-16" />;
              }

              const rep = reportMap.get(cell.dateStr);
              const daySess = sessionsByDate.get(cell.dateStr) ?? [];
              const isSelected = cell.dateStr === selectedDate;
              const isToday = cell.dateStr === currentStudyDate;
              const isSick = rep?.isSickDay;
              const isFinalized = rep?.status === 'finalized';
              const hasPendingSessions = !isFinalized && !isSick && daySess.length > 0;
              const totalMs = isFinalized
                ? rep.totalRecordedMs
                : daySess.reduce((s, x) => s + x.durationMs, 0);
              const hours = msToHours(totalMs);
              const metGoal = isFinalized && !isSick && totalMs >= minMs;
              const isPeakHeat = isFinalized && !isSick && hours >= Math.max(targetMs / 3600000, 9);

              let bgStyle = 'bg-white/[0.02] border-white/[0.06]';
              if (isSick) {
                bgStyle = 'bg-sky-500/15 border-sky-500/35';
              } else if (isFinalized && totalMs > 0) {
                if (hours >= 9 || totalMs >= targetMs) {
                  bgStyle = 'bg-[var(--accent)]/90 border-[var(--accent)]';
                } else if (hours >= 7.5) {
                  bgStyle = 'bg-[var(--accent)]/65 border-[var(--accent)]/80';
                } else if (hours >= 6 || totalMs >= minMs) {
                  bgStyle = 'bg-[var(--accent)]/45 border-[var(--accent)]/60';
                } else if (hours >= 3) {
                  bgStyle = 'bg-[var(--accent)]/25 border-[var(--accent)]/40';
                } else {
                  bgStyle = 'bg-[var(--accent)]/12 border-[var(--accent)]/25';
                }
              } else if (hasPendingSessions) {
                bgStyle = 'bg-amber-500/[0.08] border-amber-500/30';
              }

              return (
                <button
                  key={cell.dateStr}
                  onClick={() => setSelectedDate(cell.dateStr!)}
                  className={`relative flex h-14 sm:h-16 flex-col items-start justify-between rounded-xl border p-2 text-left transition ${bgStyle} ${
                    isSelected
                      ? 'ring-2 ring-white ring-offset-1 ring-offset-[#0d1117]'
                      : 'hover:border-white/30'
                  }`}
                >
                  <div className="flex w-full items-center justify-between">
                    <span
                      className={`text-xs font-medium ${
                        isPeakHeat
                          ? 'font-semibold text-slate-950'
                          : isToday
                            ? 'font-bold text-[var(--accent)]'
                            : 'text-slate-200'
                      }`}
                    >
                      {cell.dayNum}
                    </span>
                    {isSick && <HeartPulse className="h-3 w-3 text-sky-400" />}
                    {metGoal && !isSick && (
                      <CheckCircle2
                        className={`h-3 w-3 ${
                          isPeakHeat ? 'text-slate-950' : 'text-emerald-300'
                        }`}
                      />
                    )}
                    {hasPendingSessions && (
                      <span
                        className="h-1.5 w-1.5 rounded-full bg-amber-400"
                        title="Pending report"
                      />
                    )}
                  </div>

                  {totalMs > 0 && !isSick && (
                    <span
                      className={`font-mono-timer text-[10px] ${
                        isPeakHeat
                          ? 'font-semibold text-slate-950'
                          : 'text-slate-200'
                      }`}
                    >
                      {formatDurationHM(totalMs)}
                    </span>
                  )}
                  {isSick && (
                    <span className="font-mono-timer text-[10px] text-sky-300">
                      {totalMs > 0 ? formatDurationHM(totalMs) : 'Sick'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Heatmap Legend */}
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.06] pt-4 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5">
              <span>0h</span>
              <span className="h-3 w-3 rounded bg-white/[0.03] border border-white/10" title="0h" />
              <span className="h-3 w-3 rounded bg-[var(--accent)]/12 border border-[var(--accent)]/25" title="< 3h" />
              <span className="h-3 w-3 rounded bg-[var(--accent)]/25 border border-[var(--accent)]/40" title="3h – 6h" />
              <span className="h-3 w-3 rounded bg-[var(--accent)]/45 border border-[var(--accent)]/60" title="6h – 7.5h" />
              <span className="h-3 w-3 rounded bg-[var(--accent)]/65 border border-[var(--accent)]/80" title="7.5h – 9h" />
              <span className="h-3 w-3 rounded bg-[var(--accent)]/90 border border-[var(--accent)]" title="9h+" />
              <span>9h+</span>
            </div>
            <div className="flex items-center gap-4">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-amber-500/40 bg-amber-500/20" />
                Pending
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded border border-sky-500/40 bg-sky-500/20" />
                Sick Day
              </span>
            </div>
          </div>
        </div>

        {/* Selected Day Details */}
        <div className="surface-card flex flex-col justify-between p-6 xl:col-span-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-xs uppercase tracking-wider text-zinc-500">
                  Selected Date
                </div>
                <h3 className="font-display mt-0.5 text-xl text-zinc-100">
                  {formatStudyDateLong(selectedDate)}
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  selectedReport?.isSickDay
                    ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30'
                    : selectedReport?.status === 'finalized'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                      : selectedReport?.status === 'draft'
                        ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30'
                        : 'bg-zinc-800 text-zinc-400 border border-white/10'
                }`}
              >
                {selectedReport?.isSickDay
                  ? 'Sick Day'
                  : selectedReport?.status === 'finalized'
                    ? 'Finalized'
                    : selectedReport?.status === 'draft'
                      ? 'Draft'
                      : 'Pending'}
              </span>
            </div>

            {selectedReport?.isSickDay && (
              <div className="rounded-xl border border-sky-500/25 bg-sky-500/10 p-4 text-sm text-sky-200">
                <div className="font-medium">Marked as Sick / Recovery Day</div>
                <p className="mt-1 text-xs text-sky-300/80">
                  {selectedReport.sickDayReason ||
                    'Exempt from daily goals while preserving streak continuity and recording actual study time.'}
                </p>
              </div>
            )}

            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-4">
              <div className="text-xs text-zinc-400">
                {selectedReport?.status === 'finalized'
                  ? 'Finalized Total Study Time'
                  : 'Recorded Session Time (Pending Finalization)'}
              </div>
              <div className="font-mono-timer mt-1 text-2xl font-semibold text-zinc-100">
                {formatDurationHM(
                  selectedReport?.status === 'finalized'
                    ? selectedReport.totalRecordedMs
                    : selectedSessionTotalMs
                )}
              </div>
            </div>

            {/* Breakdown / Entries */}
            {selectedReport && selectedReport.entries.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Report Breakdown
                </h4>
                <div className="space-y-2">
                  {selectedReport.entries.map((entry) => {
                    const sub = subjectMap.get(entry.subjectId);
                    return (
                      <div
                        key={entry.id}
                        className="rounded-xl border border-white/[0.06] bg-white/[0.02] px-3.5 py-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-2 font-medium text-zinc-200">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: sub?.color ?? '#a1a1aa' }}
                            />
                            {sub?.name ?? entry.subjectNameSnapshot}
                          </span>
                          <span className="font-mono-timer text-zinc-300">
                            {formatDurationHM(entry.recordedMs)}
                          </span>
                        </div>
                        {entry.notes && (
                          <p className="mt-1 text-zinc-400">{entry.notes}</p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Daily Drills summary for selected day */}
            {selectedReport?.miniTasks &&
              selectedReport.miniTasks.some((t) => t.completed || t.notes) && (
                <div>
                  <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                    Daily Mandatory Drills (
                    {selectedReport.miniTasks.filter((t) => t.completed).length}
                    /{selectedReport.miniTasks.length})
                  </h4>
                  <div className="space-y-1.5">
                    {selectedReport.miniTasks
                      .filter((t) => t.completed || t.notes)
                      .map((t) => (
                        <div
                          key={t.id}
                          className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-slate-200">
                              {t.completed ? '✓ ' : ''}
                              {t.title}
                            </span>
                            <span className="font-mono-timer text-slate-400">
                              {t.completed ? `+${t.minutes}m` : '0m'}
                            </span>
                          </div>
                          {t.notes && (
                            <p className="mt-0.5 text-slate-400">{t.notes}</p>
                          )}
                        </div>
                      ))}
                  </div>
                </div>
              )}

            {/* Raw Sessions for Selected Day */}
            {selectedSessions.length > 0 && (
              <div>
                <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-zinc-400">
                  Individual Sessions ({selectedSessions.length})
                </h4>
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {selectedSessions.map((sess) => {
                    const sub = subjectMap.get(sess.subjectId);
                    return (
                      <div
                        key={sess.id}
                        className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-black/20 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: sub?.color ?? '#64748b' }}
                            />
                            <span className="font-medium text-slate-200">
                              {sub?.name ?? 'Subject'}
                            </span>
                            <span className="font-mono-timer text-[11px] text-slate-400">
                              {formatTimeRange(sess.startedAt, sess.endedAt)}
                            </span>
                          </div>
                          {sess.notes && (
                            <div className="mt-0.5 truncate pl-4 text-[11px] text-slate-400">
                              {sess.notes}
                            </div>
                          )}
                        </div>
                        <span className="font-mono-timer ml-2 shrink-0 font-medium text-slate-300">
                          {formatDurationHM(sess.durationMs)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {!selectedReport && selectedSessions.length === 0 && (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 py-8 text-center">
                <Clock className="mb-2 h-5 w-5 text-zinc-600" />
                <p className="text-xs text-zinc-400">
                  No recorded sessions or report for {selectedDate}.
                </p>
              </div>
            )}
          </div>

          <div className="mt-5 flex flex-wrap gap-2.5 border-t border-white/[0.07] pt-4">
            <button
              onClick={() => onOpenReportModal(selectedDate)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-zinc-950 transition hover:bg-[var(--accent-hover)]"
            >
              <FileEdit className="h-3.5 w-3.5" />
              {selectedReport?.status === 'finalized'
                ? 'Inspect / Controlled Edit'
                : 'Open & Submit Report'}
            </button>

            {selectedReport?.status === 'finalized' && (
              <button
                onClick={() => onOpenShareCard(selectedReport)}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/10"
                title="Open clean screenshot-ready summary card"
              >
                <Camera className="h-3.5 w-3.5 text-[var(--accent)]" />
                Share Card
              </button>
            )}

            <button
              onClick={() =>
                onToggleSickDay(
                  selectedDate,
                  !selectedReport?.isSickDay,
                  'Retrospective recovery day'
                )
              }
              className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-500/30 bg-sky-500/10 px-3.5 py-2.5 text-xs font-medium text-sky-300 transition hover:bg-sky-500/20"
            >
              <HeartPulse className="h-3.5 w-3.5" />
              {selectedReport?.isSickDay ? 'Unmark Sick' : 'Mark Sick Day'}
            </button>
          </div>
        </div>
      </div>

      {/* Searchable Historical Records */}
      <div className="surface-card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-zinc-100">
            Searchable Historical Records
          </h2>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search date, subject, or notes..."
                className="w-60 rounded-xl border border-white/10 bg-zinc-900/70 py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div className="flex rounded-xl border border-white/10 bg-zinc-900/60 p-0.5 text-xs">
              {(['all', 'finalized', 'pending', 'sick'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setStatusFilter(f)}
                  className={`rounded-lg px-2.5 py-1 capitalize transition ${
                    statusFilter === f
                      ? 'bg-white/10 text-zinc-100 font-medium'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        {historicalRecords.length === 0 ? (
          <div className="py-8 text-center text-xs text-zinc-500">
            No matching historical study records found.
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {historicalRecords.slice(0, 30).map((item) => (
              <div
                key={item.dateStr}
                onClick={() => {
                  setSelectedDate(item.dateStr);
                  const d = parseLocalDateString(item.dateStr);
                  setViewYear(d.getFullYear());
                  setViewMonth(d.getMonth());
                }}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-3 py-3 text-sm transition hover:bg-white/[0.02] px-2 rounded-lg"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-timer text-xs font-medium text-zinc-200">
                      {item.dateStr}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                        item.status === 'sick'
                          ? 'bg-sky-500/15 text-sky-300'
                          : item.status === 'finalized'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.subjectNames.length > 0 && (
                      <span className="text-xs text-zinc-400">
                        {item.subjectNames.join(', ')}
                      </span>
                    )}
                  </div>
                  {item.notesJoined && (
                    <p className="mt-0.5 truncate text-xs text-zinc-500">
                      {item.notesJoined}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono-timer text-xs font-semibold text-zinc-200">
                    {item.totalMs > 0
                      ? formatDurationHM(item.totalMs)
                      : item.status === 'sick'
                        ? 'Sick Day'
                        : '0m'}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenReportModal(item.dateStr);
                    }}
                    className="rounded-lg border border-white/10 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-white/5"
                  >
                    Open
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

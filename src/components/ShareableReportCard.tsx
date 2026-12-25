import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  CheckSquare,
  Copy,
  HeartPulse,
  Radar,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { computeMiniTasksDurationMs } from '../db/database';
import { AppSettings, DailyReport, Subject } from '../types/models';
import {
  formatDurationHM,
  formatStudyDateLong,
  msToHours,
  parseLocalDateString,
} from '../utils/dateBoundary';

interface ShareableReportCardProps {
  report: DailyReport;
  subjects: Subject[];
  settings: AppSettings;
  onOpenScreenshotModal?: () => void;
  compact?: boolean;
}

export function getFlightRating(
  totalMs: number,
  minDailyHours: number,
  targetDailyHours: number,
  isSickDay: boolean,
  allMiniTasksDone = false
): {
  label: string;
  stars: number;
  bonusAwarded: boolean;
  badgeClass: string;
} {
  if (isSickDay) {
    return {
      label: 'Recovery / Sick Day',
      stars: 0,
      bonusAwarded: false,
      badgeClass: 'border-sky-500/35 bg-sky-500/15 text-sky-300',
    };
  }
  const hours = msToHours(totalMs);
  let baseStars = 0;
  let label = 'No Hours Logged';
  let badgeClass = 'border-white/15 bg-white/5 text-slate-300';

  if (hours >= targetDailyHours) {
    baseStars = 5;
    label = 'Full Flight Cleared';
    badgeClass = 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300';
  } else if (hours >= (minDailyHours + targetDailyHours) / 2) {
    baseStars = 4;
    label = 'Strong Sector';
    badgeClass =
      'border-[var(--accent)]/40 bg-[var(--accent-soft)] text-[var(--accent-text)]';
  } else if (hours >= minDailyHours) {
    baseStars = 3;
    label = 'Minimum Cleared';
    badgeClass =
      'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]';
  } else if (hours >= minDailyHours * 0.5) {
    baseStars = 2;
    label = 'Partial Flight';
    badgeClass = 'border-amber-500/35 bg-amber-500/15 text-amber-300';
  } else if (hours > 0) {
    baseStars = 1;
    label = 'Opening Sortie';
  }

  const bonusAwarded = allMiniTasksDone && hours > 6;
  const stars = bonusAwarded ? Math.min(5, baseStars + 1) : baseStars;

  return {
    label: bonusAwarded && baseStars === 5 ? 'Ace Flight · All Drills' : label,
    stars,
    bonusAwarded,
    badgeClass,
  };
}

export const ShareableReportCard: React.FC<ShareableReportCardProps> = ({
  report,
  subjects,
  settings,
  onOpenScreenshotModal,
  compact = false,
}) => {
  const [copied, setCopied] = useState(false);

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const dateObj = useMemo(
    () => parseLocalDateString(report.studyDate),
    [report.studyDate]
  );
  const weekdayName = dateObj.toLocaleDateString('en-US', { weekday: 'long' });

  const sortedEntries = useMemo(
    () =>
      [...report.entries]
        .filter((e) => e.recordedMs > 0 || e.notes.trim().length > 0)
        .sort((a, b) => b.recordedMs - a.recordedMs),
    [report.entries]
  );

  const miniTasks = report.miniTasks ?? [];
  const miniTasksMs = useMemo(
    () => computeMiniTasksDurationMs(miniTasks),
    [miniTasks]
  );
  const completedMiniTasks = useMemo(
    () => miniTasks.filter((t) => t.completed),
    [miniTasks]
  );
  const allMiniTasksDone =
    miniTasks.length > 0 && completedMiniTasks.length === miniTasks.length;

  const rating = useMemo(
    () =>
      getFlightRating(
        report.totalRecordedMs,
        settings.minDailyHours,
        settings.targetDailyHours,
        report.isSickDay,
        allMiniTasksDone
      ),
    [
      report.totalRecordedMs,
      settings.minDailyHours,
      settings.targetDailyHours,
      report.isSickDay,
      allMiniTasksDone,
    ]
  );

  const targetPct = useMemo(() => {
    const targetMs = settings.targetDailyHours * 3600000;
    if (targetMs <= 0) return 0;
    return Math.min(100, Math.round((report.totalRecordedMs / targetMs) * 100));
  }, [report.totalRecordedMs, settings.targetDailyHours]);

  const handleCopyText = async () => {
    const lines = [
      `FlightHours · ATC — Daily Study Report`,
      `${formatStudyDateLong(report.studyDate)}`,
      report.isSickDay
        ? `Status: Sick / Recovery Day${report.sickDayReason ? ` (${report.sickDayReason})` : ''} · Studied: ${formatDurationHM(report.totalRecordedMs)}`
        : `Total: ${formatDurationHM(report.totalRecordedMs)} (${targetPct}% of ${settings.targetDailyHours}h target) · ${rating.label}${rating.bonusAwarded ? ' (+1 Drills Bonus ★)' : ''}`,
      '',
      ...sortedEntries.map((e) => {
        const name = subjectMap.get(e.subjectId)?.name ?? e.subjectNameSnapshot;
        const topicPart = e.notes ? `\n  Topics: ${e.notes}` : '';
        return `• ${name} — ${formatDurationHM(e.recordedMs)}${topicPart}`;
      }),
      ...(completedMiniTasks.length > 0
        ? [
            '',
            `Daily Mandatory Drills (+${Math.round(miniTasksMs / 60000)}m):`,
            ...completedMiniTasks.map(
              (t) =>
                `✓ ${t.title} (+${t.minutes}m)${t.notes ? ` — ${t.notes}` : ''}`
            ),
          ]
        : []),
      ...(report.dayNotes ? ['', `Reflection: ${report.dayNotes}`] : []),
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  return (
    <div className="atc-radar-grid relative overflow-hidden rounded-2xl border border-white/12 bg-gradient-to-b from-[#0f1620] to-[#090d13] p-6 shadow-xl">
      {/* Top Header: Brand + Date & Day + Rating */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.08] pb-5">
        <div>
          <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--accent)]">
            <Radar className="h-3.5 w-3.5" />
            <span>FlightHours · ATC · Daily Study Summary</span>
          </div>
          <h3 className="font-display mt-1.5 text-2xl font-semibold tracking-tight text-slate-50">
            {formatStudyDateLong(report.studyDate)}
          </h3>
          <div className="mt-0.5 text-xs text-slate-400">
            {weekdayName} · Official Finalized Flight Log
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-center justify-end gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${rating.badgeClass}`}
            >
              {report.isSickDay ? (
                <HeartPulse className="h-3.5 w-3.5" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {rating.label}
            </span>

            {rating.bonusAwarded && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#e5a93c]/45 bg-[#e5a93c]/15 px-2.5 py-1 text-[11px] font-semibold text-[#fde68a]">
                <Sparkles className="h-3 w-3" />
                +1 Drills Bonus
              </span>
            )}
          </div>

          {!report.isSickDay && (
            <div
              className="flex items-center gap-1"
              aria-label={`Rating ${rating.stars} out of 5`}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`h-3.5 w-3.5 ${
                    n <= rating.stars
                      ? 'fill-[#e5a93c] text-[#e5a93c]'
                      : 'text-slate-700'
                  }`}
                />
              ))}
              <span className="font-mono-timer ml-1.5 text-[11px] text-slate-400">
                {rating.stars}/5{rating.bonusAwarded ? ' ★' : ''}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Time Overview + Stacked Subject Bar Chart */}
      {report.isSickDay && (
        <div className="mt-5 rounded-xl border border-sky-500/25 bg-sky-500/10 p-4 text-sm text-sky-200">
          <div className="font-medium">
            Sick / Recovery Day Logged (Goal-Exempt · Time Recorded)
          </div>
          {report.sickDayReason && (
            <p className="mt-1 text-xs text-sky-300/80">
              {report.sickDayReason}
            </p>
          )}
        </div>
      )}

      <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
                Total Focused Time
              </div>
              <div className="font-mono-timer mt-1 text-4xl font-semibold tracking-tight text-slate-50">
                {formatDurationHM(report.totalRecordedMs)}
              </div>
              {miniTasksMs > 0 && (
                <div className="mt-0.5 text-[11px] text-[var(--accent-text)]">
                  Includes +{Math.round(miniTasksMs / 60000)}m from{' '}
                  {completedMiniTasks.length}/{miniTasks.length} daily drills
                </div>
              )}
            </div>

            <div className="text-right">
              <div className="text-[11px] uppercase tracking-[0.14em] text-slate-400">
                Daily Target Progress
              </div>
              <div className="font-mono-timer mt-1 text-lg font-semibold text-[var(--accent-text)]">
                {targetPct}%{' '}
                <span className="text-xs font-normal text-slate-400">
                  of {settings.targetDailyHours}h target ({settings.minDailyHours}h min)
                </span>
              </div>
            </div>
          </div>

          {/* Horizontal Subject + Drills Time Chart */}
          {(sortedEntries.length > 0 || miniTasksMs > 0) &&
            report.totalRecordedMs > 0 && (
              <div className="mt-5">
                <div className="mb-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>Time Distribution</span>
                  <span className="font-mono-timer">
                    {sortedEntries.length}{' '}
                    {sortedEntries.length === 1 ? 'subject' : 'subjects'}
                    {miniTasksMs > 0 ? ' + drills' : ''}
                  </span>
                </div>
                <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-800/90">
                  {sortedEntries.map((entry) => {
                    const pct =
                      (entry.recordedMs / report.totalRecordedMs) * 100;
                    if (pct <= 0) return null;
                    const sub = subjectMap.get(entry.subjectId);
                    return (
                      <div
                        key={entry.id}
                        style={{
                          width: `${pct}%`,
                          backgroundColor: sub?.color ?? '#2ec486',
                        }}
                        title={`${sub?.name ?? entry.subjectNameSnapshot}: ${formatDurationHM(entry.recordedMs)} (${Math.round(pct)}%)`}
                      />
                    );
                  })}
                  {miniTasksMs > 0 && (
                    <div
                      style={{
                        width: `${(miniTasksMs / report.totalRecordedMs) * 100}%`,
                        backgroundColor: '#e5a93c',
                      }}
                      title={`Daily Drills: ${formatDurationHM(miniTasksMs)}`}
                    />
                  )}
                </div>
              </div>
            )}

          {/* Subjects + Time + Topics Studied */}
          <div className="mt-6 space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>Subjects &amp; Topics Studied</span>
            </div>

            {sortedEntries.length === 0 ? (
              <div className="rounded-xl border border-dashed border-white/10 py-6 text-center text-xs text-slate-500">
                No subject entries logged in this report.
              </div>
            ) : (
              <div
                className={`grid grid-cols-1 gap-3 ${
                  compact ? 'sm:grid-cols-2' : ''
                }`}
              >
                {sortedEntries.map((entry) => {
                  const sub = subjectMap.get(entry.subjectId);
                  const share =
                    report.totalRecordedMs > 0
                      ? Math.round(
                          (entry.recordedMs / report.totalRecordedMs) * 100
                        )
                      : 0;
                  return (
                    <div
                      key={entry.id}
                      className="rounded-xl border border-white/[0.08] bg-white/[0.025] p-3.5"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{
                              backgroundColor: sub?.color ?? '#2ec486',
                            }}
                          />
                          <span className="text-sm font-semibold text-slate-100">
                            {sub?.name ?? entry.subjectNameSnapshot}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono-timer text-sm font-semibold text-slate-100">
                            {formatDurationHM(entry.recordedMs)}
                          </span>
                          <span className="font-mono-timer rounded bg-white/[0.06] px-1.5 py-0.5 text-[10px] text-slate-400">
                            {share}%
                          </span>
                        </div>
                      </div>

                      <div className="mt-2 border-t border-white/[0.05] pt-2 text-xs leading-relaxed text-slate-300">
                        {entry.notes?.trim() ? (
                          <span>{entry.notes}</span>
                        ) : (
                          <span className="italic text-slate-500">
                            No topic notes recorded
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Completed Daily Mandatory Drills */}
          {miniTasks.length > 0 && (
            <div className="mt-5 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-medium uppercase tracking-[0.14em] text-slate-400">
                <span className="flex items-center gap-1.5">
                  <CheckSquare className="h-3.5 w-3.5 text-[#e5a93c]" />
                  Daily Mandatory Drills
                </span>
                <span className="font-mono-timer text-slate-300">
                  {completedMiniTasks.length}/{miniTasks.length} Done (+
                  {Math.round(miniTasksMs / 60000)}m)
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {miniTasks.map((task) => (
                  <div
                    key={task.id}
                    className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                      task.completed
                        ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)]/30'
                        : 'border-white/[0.06] bg-white/[0.015] opacity-60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 font-medium text-slate-100">
                        <span
                          className={`inline-flex h-4 w-4 items-center justify-center rounded border ${
                            task.completed
                              ? 'border-[var(--accent)] bg-[var(--accent)] text-slate-950'
                              : 'border-slate-600'
                          }`}
                        >
                          {task.completed && <Check className="h-3 w-3" />}
                        </span>
                        {task.title}
                      </span>
                      <span className="font-mono-timer text-[11px] text-slate-300">
                        {task.completed ? `+${task.minutes}m` : '0m'}
                      </span>
                    </div>
                    {task.notes && (
                      <p className="mt-1.5 pl-6 text-[11px] text-slate-300">
                        {task.notes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </>

      {/* Daily Reflection Note */}
      {report.dayNotes && (
        <div className="mt-5 rounded-xl border border-white/[0.07] bg-black/25 px-4 py-3 text-xs text-slate-300">
          <span className="font-semibold text-slate-200">Reflection: </span>
          {report.dayNotes}
        </div>
      )}

      {/* Footer Actions */}
      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4 text-[11px] text-slate-500">
        <span>AAI ATC Preparation Log</span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:bg-white/[0.09] hover:text-white"
          >
            {copied ? (
              <>
                <Check className="h-3 w-3 text-emerald-400" /> Copied
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" /> Copy Text
              </>
            )}
          </button>

          {onOpenScreenshotModal && (
            <button
              type="button"
              onClick={onOpenScreenshotModal}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent)]/35 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent-text)] transition hover:bg-[var(--accent)]/25"
            >
              <Camera className="h-3 w-3" />
              Screenshot View
            </button>
          )}
        </div>
      </div>
    </div>
  );
};

interface ShareableReportModalProps {
  report: DailyReport | null;
  subjects: Subject[];
  settings: AppSettings;
  onEditReport?: (studyDate: string) => void;
  onClose: () => void;
}

export const ShareableReportModal: React.FC<ShareableReportModalProps> = ({
  report,
  subjects,
  settings,
  onEditReport,
  onClose,
}) => {
  if (!report) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#05070a]/95 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl space-y-3 py-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-1 text-xs text-slate-400">
          <span>Clean Screenshot Studio · Ready to capture &amp; share</span>
          <div className="flex items-center gap-2">
            {onEditReport && (
              <button
                onClick={() => {
                  const d = report.studyDate;
                  onClose();
                  onEditReport(d);
                }}
                className="rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-slate-300 hover:bg-white/10"
              >
                Edit Report
              </button>
            )}
            <button
              onClick={onClose}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1 text-slate-200 hover:bg-white/10"
            >
              <X className="h-3.5 w-3.5" />
              Close
            </button>
          </div>
        </div>

        <ShareableReportCard
          report={report}
          subjects={subjects}
          settings={settings}
        />
      </div>
    </div>
  );
};

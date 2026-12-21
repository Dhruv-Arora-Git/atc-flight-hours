import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FileText,
  HeartPulse,
  History,
  Plus,
  Save,
  ShieldCheck,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildReportEntriesForDate,
  computeMiniTasksDurationMs,
  getMiniTasksForDate,
  makeId,
} from '../db/database';
import {
  ActiveTimerState,
  AppSettings,
  DailyMiniTaskItem,
  DailyReport,
  ReportEntry,
  StudySession,
  Subject,
} from '../types/models';
import { formatDurationHM, formatStudyDateLong } from '../utils/dateBoundary';

interface ReportModalProps {
  isOpen: boolean;
  studyDate: string;
  subjects: Subject[];
  sessions: StudySession[];
  existingReport?: DailyReport;
  activeTimer?: ActiveTimerState;
  activeTimerElapsedMs: number;
  settings: AppSettings;
  onStopActiveTimer: () => Promise<StudySession[]>;
  onSaveReport: (params: {
    studyDate: string;
    status: 'draft' | 'finalized';
    isSickDay: boolean;
    sickDayReason?: string;
    entries: ReportEntry[];
    miniTasks?: DailyMiniTaskItem[];
    dayNotes?: string;
    editReason?: string;
  }) => Promise<{ report: DailyReport; newlyUnlockedMilestones: string[] }>;
  onClose: () => void;
  onOpenShareCard?: (report: DailyReport) => void;
  onFinalized?: (report: DailyReport, newlyUnlockedIds: string[]) => void;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  isOpen,
  studyDate,
  subjects,
  sessions,
  existingReport,
  activeTimer,
  activeTimerElapsedMs,
  settings,
  onStopActiveTimer,
  onSaveReport,
  onClose,
  onOpenShareCard,
  onFinalized,
}) => {
  const [entries, setEntries] = useState<ReportEntry[]>([]);
  const [miniTasks, setMiniTasks] = useState<DailyMiniTaskItem[]>([]);
  const [isSickDay, setIsSickDay] = useState(false);
  const [sickDayReason, setSickDayReason] = useState('');
  const [dayNotes, setDayNotes] = useState('');
  const [editReason, setEditReason] = useState('');
  const [isEditingFinalized, setIsEditingFinalized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [addingSubjectId, setAddingSubjectId] = useState('');

  const isAlreadyFinalized = existingReport?.status === 'finalized';
  const readOnly = isAlreadyFinalized && !isEditingFinalized;

  const hasRunningForThisDate =
    Boolean(activeTimer) && activeTimer?.studyDate === studyDate;

  useEffect(() => {
    if (!isOpen) return;
    const built = buildReportEntriesForDate(
      studyDate,
      sessions,
      subjects,
      existingReport
    );
    setEntries(built);
    setMiniTasks(getMiniTasksForDate(settings, existingReport));
    setIsSickDay(existingReport?.isSickDay ?? false);
    setSickDayReason(existingReport?.sickDayReason ?? '');
    setDayNotes(existingReport?.dayNotes ?? '');
    setEditReason('');
    setIsEditingFinalized(false);
    setSaveError(null);
    const activeSubs = subjects.filter((s) => !s.archived);
    if (activeSubs.length > 0) {
      setAddingSubjectId(activeSubs[0].id);
    }
  }, [isOpen, studyDate, existingReport, sessions, subjects]);

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const miniTasksMs = useMemo(
    () => computeMiniTasksDurationMs(miniTasks),
    [miniTasks]
  );

  const totalMs = useMemo(
    () =>
      entries.reduce((sum, e) => sum + Math.max(0, e.recordedMs), 0) +
      miniTasksMs,
    [entries, miniTasksMs]
  );

  if (!isOpen) return null;

  const minMs = settings.minDailyHours * 3600000;
  const targetMs = settings.targetDailyHours * 3600000;

  const handleStopRunningAndSync = async () => {
    setSaveError(null);
    setSaving(true);
    try {
      const saved = await onStopActiveTimer();
      const updatedSessions = [...sessions, ...saved];
      const rebuilt = buildReportEntriesForDate(
        studyDate,
        updatedSessions,
        subjects,
        existingReport
      );
      setEntries(rebuilt);
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Failed to stop & save active timer to Supabase.'
      );
    } finally {
      setSaving(false);
    }
  };

  const updateEntryMinutes = (
    entryId: string,
    hoursPart: number,
    minsPart: number
  ) => {
    const safeH = Math.max(
      0,
      Math.min(24, Number.isFinite(hoursPart) ? hoursPart : 0)
    );
    const safeM = Math.max(
      0,
      Math.min(59, Number.isFinite(minsPart) ? minsPart : 0)
    );
    const ms = (safeH * 60 + safeM) * 60000;
    setEntries((prev) =>
      prev.map((e) => (e.id === entryId ? { ...e, recordedMs: ms } : e))
    );
  };

  const updateEntryNotes = (entryId: string, notes: string) => {
    setEntries((prev) =>
      prev.map((e) => (e.id === entryId ? { ...e, notes } : e))
    );
  };

  const removeEntry = (entryId: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== entryId));
  };

  const handleAddEntry = () => {
    if (!addingSubjectId) return;
    const sub = subjectMap.get(addingSubjectId);
    if (!sub) return;
    setEntries((prev) => [
      ...prev,
      {
        id: makeId('ent'),
        subjectId: sub.id,
        subjectNameSnapshot: sub.name,
        recordedMs: 30 * 60000,
        timerRecordedMs: 0,
        notes: '',
        isManual: true,
      },
    ]);
  };

  const handleSave = async (status: 'draft' | 'finalized') => {
    setSaving(true);
    setSaveError(null);
    try {
      let finalEntries = entries;
      if (status === 'finalized' && hasRunningForThisDate) {
        const saved = await onStopActiveTimer();
        if (saved.length > 0) {
          const mergedSessions = [...sessions, ...saved];
          finalEntries = buildReportEntriesForDate(
            studyDate,
            mergedSessions,
            subjects,
            {
              ...(existingReport ?? {
                studyDate,
                status: 'draft',
                isSickDay,
                entries: [],
                totalRecordedMs: 0,
                editHistory: [],
                createdAt: Date.now(),
                updatedAt: Date.now(),
              }),
              entries,
            }
          );
        }
      }

      const { report, newlyUnlockedMilestones } = await onSaveReport({
        studyDate,
        status,
        isSickDay,
        sickDayReason,
        entries: finalEntries,
        miniTasks,
        dayNotes,
        editReason: isAlreadyFinalized ? editReason : undefined,
      });

      if (status === 'finalized' && onFinalized) {
        onFinalized(report, newlyUnlockedMilestones);
      }
      onClose();
    } catch (err) {
      setSaveError(
        err instanceof Error
          ? err.message
          : 'Failed to save report to Supabase. Please retry.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
      <div className="surface-card flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden border border-white/10 bg-[#0d1117] shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-white/[0.07] px-6 py-5">
          <div>
            <div className="flex items-center gap-2.5">
              <FileText className="h-5 w-5 text-[var(--accent)]" />
              <h2 className="font-display text-2xl font-semibold tracking-tight text-slate-100">
                Daily Study Report
              </h2>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  isSickDay
                    ? 'border border-sky-500/30 bg-sky-500/15 text-sky-300'
                    : existingReport?.status === 'finalized'
                      ? 'border border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                      : existingReport?.status === 'draft'
                        ? 'border border-amber-500/30 bg-amber-500/15 text-amber-300'
                        : 'border border-white/10 bg-slate-800 text-slate-300'
                }`}
              >
                {isSickDay
                  ? 'Sick Day'
                  : existingReport?.status === 'finalized'
                    ? 'Finalized'
                    : existingReport?.status === 'draft'
                      ? 'Draft'
                      : 'Pending'}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-400">
              {formatStudyDateLong(studyDate)}
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
            aria-label="Close report modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {saveError && (
            <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              <span>
                <strong>Not saved:</strong> {saveError}
              </span>
            </div>
          )}

          {hasRunningForThisDate && !readOnly && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--accent)]/30 bg-[var(--accent-soft)] px-4 py-3 text-sm">
              <div className="flex items-center gap-2.5 text-slate-200">
                <span className="h-2 w-2 rounded-full bg-[var(--accent)] animate-live-dot" />
                <span>
                  A timer for{' '}
                  <strong>
                    {subjectMap.get(activeTimer!.subjectId)?.name ?? 'Subject'}
                  </strong>{' '}
                  is currently active ({formatDurationHM(activeTimerElapsedMs)}).
                  Finalizing will stop & save it to Supabase.
                </span>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={handleStopRunningAndSync}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/15 disabled:opacity-50"
              >
                <Square className="h-3.5 w-3.5" />
                Stop & Sync Now
              </button>
            </div>
          )}

          {isAlreadyFinalized && !isEditingFinalized && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-sm">
              <div className="flex items-center gap-2 text-emerald-200">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                <span>
                  This report is finalized and locked into official cloud analytics & milestones.
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {existingReport && onOpenShareCard && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenShareCard(existingReport);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-[var(--accent-hover)]"
                  >
                    <Camera className="h-3.5 w-3.5" />
                    View Shareable Card
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsEditingFinalized(true)}
                  className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/10"
                >
                  Enable Controlled Edit
                </button>
              </div>
            </div>
          )}

          {isEditingFinalized && (
            <div className="space-y-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-4 text-sm">
              <div className="flex items-center gap-2 font-medium text-amber-200">
                <AlertTriangle className="h-4 w-4" />
                Controlled Edit Mode — Analytics & milestones will recalculate on save
              </div>
              <input
                type="text"
                value={editReason}
                onChange={(e) => setEditReason(e.target.value)}
                placeholder="Optional reason for editing this finalized report"
                className="w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          )}

          {/* Sick Day Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/10 text-sky-400">
                <HeartPulse className="h-4 w-4" />
              </div>
              <div>
                <div className="text-sm font-medium text-slate-200">
                  Mark as Sick / Recovery Day
                </div>
                <div className="text-xs text-slate-400">
                  Exempts from daily goals and preserves your streak without counting as a goal day.
                </div>
              </div>
            </div>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => setIsSickDay((v) => !v)}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                isSickDay ? 'bg-sky-500' : 'bg-slate-700'
              } ${readOnly ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  isSickDay ? 'translate-x-6' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {isSickDay && (
            <div>
              <label className="mb-1.5 block text-xs font-medium text-sky-300">
                Recovery / Sick Day Note (optional — study time below is still recorded)
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={sickDayReason}
                onChange={(e) => setSickDayReason(e.target.value)}
                placeholder="e.g., Fever & rest — studied lightly"
                className="w-full rounded-xl border border-sky-500/30 bg-[#07090d] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-sky-400 focus:outline-none disabled:opacity-60"
              />
            </div>
          )}

          <>
              <div className="overflow-hidden rounded-xl border border-white/[0.08]">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/[0.07] bg-white/[0.03] text-xs uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="px-4 py-3 font-medium">Subject</th>
                      <th className="px-4 py-3 font-medium">Recorded Time</th>
                      <th className="px-4 py-3 font-medium">Study Notes</th>
                      {!readOnly && <th className="w-10 px-2 py-3" />}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {entries.length === 0 ? (
                      <tr>
                        <td
                          colSpan={readOnly ? 3 : 4}
                          className="px-4 py-8 text-center text-sm text-slate-500"
                        >
                          No recorded sessions for this study day yet. Add a subject entry below or run a timer first.
                        </td>
                      </tr>
                    ) : (
                      entries.map((entry) => {
                        const sub = subjectMap.get(entry.subjectId);
                        const totalMins = Math.round(entry.recordedMs / 60000);
                        const h = Math.floor(totalMins / 60);
                        const m = totalMins % 60;
                        return (
                          <tr
                            key={entry.id}
                            className="bg-transparent transition hover:bg-white/[0.015]"
                          >
                            <td className="px-4 py-3 align-middle">
                              <div className="flex items-center gap-2.5">
                                <span
                                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                                  style={{
                                    backgroundColor: sub?.color ?? '#94a3b8',
                                  }}
                                />
                                <span className="font-medium text-slate-100">
                                  {sub?.name ?? entry.subjectNameSnapshot}
                                </span>
                                {entry.isManual && (
                                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-400">
                                    Manual
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3 align-middle">
                              {readOnly ? (
                                <span className="font-mono-timer text-slate-200">
                                  {formatDurationHM(entry.recordedMs)}
                                </span>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="number"
                                    min={0}
                                    max={23}
                                    value={h}
                                    onChange={(e) =>
                                      updateEntryMinutes(
                                        entry.id,
                                        Number(e.target.value),
                                        m
                                      )
                                    }
                                    className="font-mono-timer w-14 rounded-lg border border-white/10 bg-[#07090d] px-2 py-1 text-center text-xs text-slate-100 focus:border-[var(--accent)] focus:outline-none"
                                    aria-label="Hours"
                                  />
                                  <span className="text-xs text-slate-500">h</span>
                                  <input
                                    type="number"
                                    min={0}
                                    max={59}
                                    value={m}
                                    onChange={(e) =>
                                      updateEntryMinutes(
                                        entry.id,
                                        h,
                                        Number(e.target.value)
                                      )
                                    }
                                    className="font-mono-timer w-14 rounded-lg border border-white/10 bg-[#07090d] px-2 py-1 text-center text-xs text-slate-100 focus:border-[var(--accent)] focus:outline-none"
                                    aria-label="Minutes"
                                  />
                                  <span className="text-xs text-slate-500">m</span>
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 align-middle">
                              {readOnly ? (
                                <span className="text-xs text-slate-300">
                                  {entry.notes || '—'}
                                </span>
                              ) : (
                                <input
                                  type="text"
                                  value={entry.notes}
                                  onChange={(e) =>
                                    updateEntryNotes(entry.id, e.target.value)
                                  }
                                  placeholder="Topics covered, chapters, key takeaways..."
                                  className="w-full rounded-lg border border-white/10 bg-[#07090d] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none"
                                />
                              )}
                            </td>
                            {!readOnly && (
                              <td className="px-2 py-3 text-right align-middle">
                                <button
                                  type="button"
                                  onClick={() => removeEntry(entry.id)}
                                  className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400"
                                  title="Remove entry"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {!readOnly && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <select
                    value={addingSubjectId}
                    onChange={(e) => setAddingSubjectId(e.target.value)}
                    className="rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-200 focus:border-[var(--accent)] focus:outline-none"
                  >
                    {subjects
                      .filter((s) => !s.archived)
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleAddEntry}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Subject Entry
                  </button>
                </div>
              )}

              {/* Daily Mandatory Drills */}
              {miniTasks.length > 0 && (
                <div className="space-y-2.5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold uppercase tracking-wider text-slate-300">
                      Daily Mandatory Drills
                    </span>
                    <span className="font-mono-timer text-[var(--accent-text)]">
                      {miniTasks.filter((t) => t.completed).length}/
                      {miniTasks.length} (+{Math.round(miniTasksMs / 60000)}m)
                    </span>
                  </div>
                  <div className="space-y-2">
                    {miniTasks.map((task) => (
                      <div
                        key={task.id}
                        className="flex flex-col gap-2 rounded-lg border border-white/[0.06] bg-[#07090d]/70 p-2.5 sm:flex-row sm:items-center"
                      >
                        <label className="flex min-w-[190px] cursor-pointer items-center gap-2.5 text-xs text-slate-200">
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={task.completed}
                            onChange={() =>
                              setMiniTasks((prev) =>
                                prev.map((t) =>
                                  t.id === task.id
                                    ? { ...t, completed: !t.completed }
                                    : t
                                )
                              )
                            }
                            className="h-4 w-4 rounded border-white/20 bg-[#07090d] accent-[var(--accent)]"
                          />
                          <span>{task.title}</span>
                        </label>
                        <label className="flex shrink-0 cursor-text items-center gap-1 rounded-lg border border-white/10 bg-[#0d1117] px-2 py-1 focus-within:border-[var(--accent)]/60">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={3}
                            disabled={readOnly}
                            value={task.minutes || ''}
                            placeholder="0"
                            onChange={(e) => {
                              const digits = e.target.value.replace(/\D/g, '');
                              const mins = Math.max(
                                0,
                                Math.min(240, Number(digits) || 0)
                              );
                              setMiniTasks((prev) =>
                                prev.map((t) =>
                                  t.id === task.id
                                    ? { ...t, minutes: mins }
                                    : t
                                )
                              );
                            }}
                            aria-label={`Minutes for ${task.title}`}
                            className="font-mono-timer w-8 bg-transparent text-right text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none disabled:opacity-60"
                          />
                          <span className="text-[11px] text-slate-400">m</span>
                        </label>
                        <input
                          type="text"
                          disabled={readOnly}
                          value={task.notes}
                          onChange={(e) => {
                            const val = e.target.value;
                            setMiniTasks((prev) =>
                              prev.map((t) =>
                                t.id === task.id ? { ...t, notes: val } : t
                              )
                            );
                          }}
                          placeholder="What did you actually practice?"
                          className="flex-1 rounded-lg border border-white/10 bg-[#0d1117] px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-600 focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-400">
                  Daily Reflection / Summary Note (optional)
                </label>
                <textarea
                  rows={2}
                  disabled={readOnly}
                  value={dayNotes}
                  onChange={(e) => setDayNotes(e.target.value)}
                  placeholder="How did today's focus feel? Any blockers or wins?"
                  className="w-full rounded-xl border border-white/10 bg-[#07090d] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-[var(--accent)] focus:outline-none disabled:opacity-60"
                />
              </div>
          </>

          {existingReport && existingReport.editHistory.length > 0 && (
            <div className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3.5">
              <div className="mb-2 flex items-center gap-1.5 text-xs font-medium text-slate-400">
                <History className="h-3.5 w-3.5" />
                Controlled Edit Audit Log
              </div>
              <div className="space-y-1.5 text-xs text-slate-400">
                {existingReport.editHistory.map((log, i) => (
                  <div key={i} className="flex items-center justify-between gap-2">
                    <span>
                      {new Date(log.editedAt).toLocaleString()} — {log.reason}
                    </span>
                    <span className="font-mono-timer text-slate-300">
                      {formatDurationHM(log.previousTotalMs)} →{' '}
                      {formatDurationHM(log.newTotalMs)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] bg-white/[0.015] px-6 py-4">
          <div className="flex items-center gap-4">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-slate-500">
                Total Study Time
              </div>
              <div className="font-mono-timer text-xl font-semibold text-slate-100">
                {formatDurationHM(totalMs)}
              </div>
              {miniTasksMs > 0 && (
                <div className="text-[11px] text-[var(--accent-text)]">
                  Includes +{Math.round(miniTasksMs / 60000)}m daily drills
                </div>
              )}
            </div>
            {isSickDay ? (
              <div className="text-xs text-sky-300">
                Sick Day (goal-exempt · time recorded)
              </div>
            ) : (
              <div className="text-xs text-slate-400">
                {totalMs >= targetMs ? (
                  <span className="text-emerald-400">Target goal achieved</span>
                ) : totalMs >= minMs ? (
                  <span className="text-[var(--accent-text)]">
                    Minimum goal met ({formatDurationHM(targetMs - totalMs)} to target)
                  </span>
                ) : (
                  <span>
                    {formatDurationHM(minMs - totalMs)} short of minimum goal
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-300 transition hover:bg-white/5"
            >
              {readOnly ? 'Close' : 'Cancel'}
            </button>

            {!readOnly && (
              <>
                {!isAlreadyFinalized && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => handleSave('draft')}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 disabled:opacity-50"
                  >
                    <Save className="h-4 w-4" />
                    {saving ? 'Saving...' : 'Save as Draft'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave('finalized')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  {saving
                    ? 'Saving to Cloud...'
                    : isAlreadyFinalized
                      ? 'Save Controlled Edit'
                      : 'Submit & Finalize'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

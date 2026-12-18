import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Clock,
  Maximize2,
  Pause,
  Play,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { makeId } from '../db/database';
import { ActiveTimerState, StudySession, Subject } from '../types/models';
import {
  formatDurationHM,
  formatDurationHMS,
  formatTimeRange,
} from '../utils/dateBoundary';

interface FocusTimerViewProps {
  currentStudyDate: string;
  subjects: Subject[];
  sessions: StudySession[];
  activeTimer?: ActiveTimerState;
  activeTimerElapsedMs: number;
  timerBusy?: boolean;
  todaySubjectTotals: Map<string, number>;
  onStartTimer: (subjectId: string, notes?: string) => Promise<unknown>;
  onPauseTimer: () => Promise<unknown>;
  onResumeTimer: () => Promise<unknown>;
  onStopTimer: (notes?: string) => Promise<unknown>;
  onUpdateNotes: (notes: string) => void;
  onAddManualSession: (session: StudySession) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onEnterFullFocus: () => void;
}

export const FocusTimerView: React.FC<FocusTimerViewProps> = ({
  currentStudyDate,
  subjects,
  sessions,
  activeTimer,
  activeTimerElapsedMs,
  timerBusy = false,
  todaySubjectTotals,
  onStartTimer,
  onPauseTimer,
  onResumeTimer,
  onStopTimer,
  onUpdateNotes,
  onAddManualSession,
  onDeleteSession,
  onEnterFullFocus,
}) => {
  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived),
    [subjects]
  );

  const [selectedSubjectId, setSelectedSubjectId] = useState<string>('');
  const [notesInput, setNotesInput] = useState('');
  const [showManualAdd, setShowManualAdd] = useState(false);
  const [manualMins, setManualMins] = useState(30);
  const [manualNotes, setManualNotes] = useState('');
  const [actionBusy, setActionBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTimer?.subjectId) {
      setSelectedSubjectId(activeTimer.subjectId);
      setNotesInput(activeTimer.notes ?? '');
    } else if (!selectedSubjectId && activeSubjects.length > 0) {
      setSelectedSubjectId(activeSubjects[0].id);
    }
  }, [activeTimer, activeSubjects, selectedSubjectId]);

  const currentSubject = useMemo(
    () =>
      subjects.find(
        (s) => s.id === (activeTimer?.subjectId ?? selectedSubjectId)
      ),
    [subjects, activeTimer?.subjectId, selectedSubjectId]
  );

  const subjectMap = useMemo(
    () => new Map(subjects.map((s) => [s.id, s])),
    [subjects]
  );

  const todaySessions = useMemo(
    () =>
      sessions
        .filter((s) => s.studyDate === currentStudyDate)
        .sort((a, b) => b.startedAt - a.startedAt),
    [sessions, currentStudyDate]
  );

  const isCurrentSubjectActive =
    Boolean(activeTimer) && activeTimer?.subjectId === currentSubject?.id;
  const isRunning = isCurrentSubjectActive && activeTimer?.status === 'running';

  const isBusy = actionBusy || timerBusy;

  const runAction = async (fn: () => Promise<unknown>) => {
    if (isBusy) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await fn();
    } catch (err) {
      setActionError(
        err instanceof Error
          ? err.message
          : 'Failed to sync action with Supabase.'
      );
    } finally {
      setActionBusy(false);
    }
  };

  const handleManualAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSubject || manualMins <= 0) return;
    const now = Date.now();
    const durationMs = manualMins * 60000;
    await runAction(async () => {
      await onAddManualSession({
        id: makeId('sess'),
        subjectId: currentSubject.id,
        studyDate: currentStudyDate,
        startedAt: now - durationMs,
        endedAt: now,
        durationMs,
        notes: manualNotes.trim(),
        source: 'manual',
        createdAt: now,
        updatedAt: now,
      });
      setManualNotes('');
      setShowManualAdd(false);
    });
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
            Single-Focus Telemetry
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-slate-50">
            Focus Timer
          </h1>
        </div>

        {activeTimer && (
          <button
            onClick={onEnterFullFocus}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.09] active:scale-[0.98]"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[var(--accent)]" />
            Distraction-Free Mode
          </button>
        )}
      </div>

      {actionError && (
        <div className="flex items-center gap-2 rounded-xl border border-red-500/35 bg-red-500/15 px-4 py-3 text-xs text-red-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
          <span>
            <strong>Not saved:</strong> {actionError}
          </span>
        </div>
      )}

      {/* Main Timer Console */}
      <div className="surface-card atc-radar-grid relative overflow-hidden p-8 text-center">
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/[0.04]">
          {isRunning && (
            <div
              className="animate-radar-sweep h-full w-full rounded-full opacity-20"
              style={{
                background:
                  'conic-gradient(from 0deg, transparent 0deg, var(--accent) 30deg, transparent 50deg)',
              }}
            />
          )}
        </div>

        {/* Subject Selector */}
        <div className="relative mx-auto mb-6 flex max-w-2xl flex-wrap items-center justify-center gap-2">
          {activeSubjects.map((sub) => {
            const isSelected = sub.id === currentSubject?.id;
            const isRunningThis =
              activeTimer?.subjectId === sub.id &&
              activeTimer.status === 'running';
            return (
              <button
                key={sub.id}
                disabled={isBusy}
                onClick={() => {
                  setSelectedSubjectId(sub.id);
                  if (activeTimer && activeTimer.subjectId !== sub.id) {
                    runAction(() => onStartTimer(sub.id));
                  }
                }}
                className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-xs font-medium transition active:scale-[0.97] disabled:opacity-50 ${
                  isSelected
                    ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-slate-100'
                    : 'border-white/[0.08] bg-white/[0.02] text-slate-400 hover:border-white/20 hover:text-slate-200'
                }`}
              >
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: sub.color }}
                />
                <span>{sub.name}</span>
                {isRunningThis && (
                  <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-live-dot" />
                )}
              </button>
            );
          })}
        </div>

        {/* Clock */}
        <div className="relative">
          <div className="text-xs uppercase tracking-[0.16em] text-slate-400">
            {currentSubject?.name ?? 'Select a Subject'} · Today:{' '}
            <span className="font-mono-timer text-slate-200">
              {formatDurationHM(
                currentSubject
                  ? todaySubjectTotals.get(currentSubject.id) ?? 0
                  : 0
              )}
            </span>
          </div>

          <div className="font-mono-timer my-5 text-6xl font-semibold tracking-tight text-slate-50 sm:text-7xl">
            {isCurrentSubjectActive
              ? formatDurationHMS(activeTimerElapsedMs)
              : '00:00:00'}
          </div>

          <div className="flex flex-wrap items-center justify-center gap-3">
            {!isCurrentSubjectActive ? (
              <button
                disabled={!currentSubject || isBusy}
                onClick={() =>
                  currentSubject &&
                  runAction(() => onStartTimer(currentSubject.id, notesInput))
                }
                className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-7 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-40"
              >
                <Play className="h-4 w-4" />
                {isBusy ? 'Starting...' : `Start ${currentSubject?.name ?? 'Timer'}`}
              </button>
            ) : (
              <>
                {activeTimer?.status === 'running' ? (
                  <button
                    disabled={isBusy}
                    onClick={() => runAction(() => onPauseTimer())}
                    className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.08] px-6 py-3.5 text-sm font-semibold text-slate-100 transition hover:bg-white/[0.14] active:scale-[0.98] disabled:opacity-50"
                  >
                    <Pause className="h-4 w-4" />
                    Pause
                  </button>
                ) : (
                  <button
                    disabled={isBusy}
                    onClick={() => runAction(() => onResumeTimer())}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-6 py-3.5 text-sm font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] active:scale-[0.98] disabled:opacity-50"
                  >
                    <Play className="h-4 w-4" />
                    Resume
                  </button>
                )}

                <button
                  disabled={isBusy}
                  onClick={() =>
                    runAction(async () => {
                      await onStopTimer(notesInput);
                      setNotesInput('');
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-2xl border border-red-500/25 bg-red-500/10 px-6 py-3.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/20 active:scale-[0.98] disabled:opacity-50"
                >
                  <Square className="h-4 w-4" />
                  {isBusy ? 'Saving to Cloud...' : 'Stop & Save Session'}
                </button>
              </>
            )}
          </div>

          {/* Session Notes */}
          <div className="mx-auto mt-7 max-w-lg">
            <input
              type="text"
              value={notesInput}
              onChange={(e) => {
                setNotesInput(e.target.value);
                if (isCurrentSubjectActive) onUpdateNotes(e.target.value);
              }}
              placeholder="Optional session notes (topics, derivations, mock review)..."
              className="w-full rounded-xl border border-white/[0.08] bg-black/30 px-4 py-2.5 text-center text-sm text-slate-200 placeholder:text-slate-500 focus:border-[var(--accent)]/60 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Today's Recorded Sessions Log */}
      <div className="surface-card p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Today&apos;s Cloud-Verified Sessions
            </h2>
            <p className="text-xs text-slate-400">
              Only sessions confirmed by Supabase PostgreSQL appear here
            </p>
          </div>
          <button
            onClick={() => setShowManualAdd((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" />
            Log Offline Session
          </button>
        </div>

        {showManualAdd && (
          <form
            onSubmit={handleManualAdd}
            className="mb-5 flex flex-wrap items-end gap-3 rounded-xl border border-white/10 bg-white/[0.02] p-4"
          >
            <div>
              <label className="mb-1 block text-xs text-slate-400">Subject</label>
              <select
                value={selectedSubjectId}
                onChange={(e) => setSelectedSubjectId(e.target.value)}
                className="rounded-lg border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-100"
              >
                {activeSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-slate-400">Minutes</label>
              <input
                type="number"
                min={1}
                max={600}
                value={manualMins}
                onChange={(e) => setManualMins(Number(e.target.value))}
                className="font-mono-timer w-24 rounded-lg border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <div className="min-w-[200px] flex-1">
              <label className="mb-1 block text-xs text-slate-400">Notes</label>
              <input
                type="text"
                value={manualNotes}
                onChange={(e) => setManualNotes(e.target.value)}
                placeholder="Offline textbook / practice..."
                className="w-full rounded-lg border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-100"
              />
            </div>
            <button
              type="submit"
              disabled={actionBusy}
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-[var(--accent-hover)] disabled:opacity-50"
            >
              {actionBusy ? 'Saving...' : 'Add Session'}
            </button>
          </form>
        )}

        {todaySessions.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-white/10 py-10 text-center">
            <Clock className="mb-2 h-6 w-6 text-slate-600" />
            <p className="text-sm text-slate-400">
              No saved sessions yet today.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {todaySessions.map((sess) => {
              const sub = subjectMap.get(sess.subjectId);
              return (
                <div
                  key={sess.id}
                  className="flex items-center justify-between gap-4 py-3 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: sub?.color ?? '#64748b' }}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-slate-100">
                          {sub?.name ?? 'Subject'}
                        </span>
                        <span className="font-mono-timer text-xs text-slate-400">
                          {formatTimeRange(sess.startedAt, sess.endedAt)}
                        </span>
                      </div>
                      {sess.notes && (
                        <p className="truncate text-xs text-slate-400">
                          {sess.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="font-mono-timer text-sm font-medium text-slate-200">
                      {formatDurationHM(sess.durationMs)}
                    </span>
                    <button
                      disabled={actionBusy}
                      onClick={() => runAction(() => onDeleteSession(sess.id))}
                      className="rounded-lg p-1.5 text-slate-500 transition hover:bg-red-500/10 hover:text-red-400 disabled:opacity-40"
                      title="Delete session"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { Loader2, Minimize2, Pause, Play, Square } from 'lucide-react';
import { ActiveTimerState, Subject } from '../types/models';
import { formatDurationHMS } from '../utils/dateBoundary';

interface FocusModeOverlayProps {
  isOpen: boolean;
  activeTimer?: ActiveTimerState;
  activeTimerElapsedMs: number;
  timerBusy?: boolean;
  subject?: Subject;
  onPause: () => Promise<unknown> | void;
  onResume: () => Promise<unknown> | void;
  onStop: () => Promise<unknown> | void;
  onUpdateNotes: (notes: string) => void;
  onClose: () => void;
}

export const FocusModeOverlay: React.FC<FocusModeOverlayProps> = ({
  isOpen,
  activeTimer,
  activeTimerElapsedMs,
  timerBusy = false,
  subject,
  onPause,
  onResume,
  onStop,
  onUpdateNotes,
  onClose,
}) => {
  const [notesDraft, setNotesDraft] = useState(activeTimer?.notes ?? '');

  useEffect(() => {
    setNotesDraft(activeTimer?.notes ?? '');
  }, [activeTimer?.subjectId, activeTimer?.sessionStartTimestamp]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (
        e.code === 'Space' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        document.activeElement?.tagName !== 'INPUT'
      ) {
        e.preventDefault();
        if (activeTimer?.status === 'running') onPause();
        else if (activeTimer?.status === 'paused') onResume();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, activeTimer?.status, onClose, onPause, onResume]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#070709] px-6 py-8 text-zinc-100">
      {/* Subtle ambient glow */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          background: `radial-gradient(circle at 50% 42%, ${subject?.color ?? 'var(--accent)'}33, transparent 58%)`,
        }}
      />

      {/* Top Bar */}
      <div className="relative z-10 mx-auto flex w-full max-w-4xl items-center justify-between">
        <div className="flex items-center gap-2.5 text-xs uppercase tracking-[0.2em] text-zinc-500">
          <span
            className={`h-2 w-2 rounded-full ${
              activeTimer?.status === 'running'
                ? 'bg-[var(--accent)] animate-live-dot'
                : 'bg-zinc-600'
            }`}
          />
          <span>Deep Focus Mode</span>
        </div>

        <button
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-300 transition hover:bg-white/[0.08] hover:text-white"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          Exit Focus Mode
        </button>
      </div>

      {/* Center Stage */}
      <div className="relative z-10 mx-auto flex w-full max-w-2xl flex-col items-center text-center">
        <div className="mb-4 inline-flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.03] px-4 py-1.5">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: subject?.color ?? 'var(--accent)' }}
          />
          <span className="text-sm font-medium text-zinc-200">
            {subject?.name ?? 'No Subject Active'}
          </span>
        </div>

        <div className="font-mono-timer my-4 text-6xl font-semibold tracking-tight text-zinc-50 sm:text-8xl">
          {formatDurationHMS(activeTimerElapsedMs)}
        </div>

        <p className="mb-8 text-xs tracking-wide text-zinc-500">
          {activeTimer?.status === 'running'
            ? 'Session in progress · Press Space to pause'
            : activeTimer?.status === 'paused'
              ? 'Session paused · Press Space to resume'
              : 'Session ended'}
        </p>

        {/* Controls */}
        {activeTimer && (
          <div className="flex items-center gap-4">
            {activeTimer.status === 'running' ? (
              <button
                disabled={timerBusy}
                onClick={onPause}
                className="inline-flex items-center gap-2.5 rounded-2xl border border-white/15 bg-white/[0.07] px-7 py-3.5 text-sm font-semibold text-zinc-100 transition hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Pause className="h-4 w-4" />
                Pause
              </button>
            ) : (
              <button
                disabled={timerBusy}
                onClick={onResume}
                className="inline-flex items-center gap-2.5 rounded-2xl bg-[var(--accent)] px-7 py-3.5 text-sm font-semibold text-zinc-950 transition hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Play className="h-4 w-4" />
                Resume
              </button>
            )}

            <button
              disabled={timerBusy}
              onClick={async () => {
                try {
                  await onStop();
                  onClose();
                } catch {
                  // Error displayed by top cloud banner; stay open rather than discarding
                }
              }}
              className="inline-flex items-center gap-2.5 rounded-2xl border border-red-500/25 bg-red-500/10 px-7 py-3.5 text-sm font-semibold text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {timerBusy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Square className="h-4 w-4" />
              )}
              {timerBusy ? 'Saving...' : 'Stop & Save'}
            </button>
          </div>
        )}

        {/* Optional Session Notes */}
        {activeTimer && (
          <div className="mt-10 w-full max-w-lg">
            <textarea
              rows={2}
              value={notesDraft}
              onChange={(e) => {
                setNotesDraft(e.target.value);
                onUpdateNotes(e.target.value);
              }}
              placeholder="Optional session notes (e.g., Chapter 4 problems, Electrochemistry derivations)..."
              className="w-full resize-none rounded-2xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 text-center text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-[var(--accent)]/50 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Bottom Whisper */}
      <div className="relative z-10 text-center text-xs text-zinc-600">
        Timestamp-anchored timer · Resilient to sleep and refresh · Esc to exit
      </div>
    </div>
  );
};

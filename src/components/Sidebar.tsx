import React from 'react';
import {
  AlertTriangle,
  Award,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock,
  CloudOff,
  LayoutDashboard,
  Loader2,
  LogOut,
  Maximize2,
  Pause,
  Play,
  Radar,
  RefreshCw,
  Settings,
  Square,
} from 'lucide-react';
import { SyncStatus } from '../hooks/useStudyStore';
import { ActiveTimerState, NavTab, Subject } from '../types/models';
import { formatDurationHMS } from '../utils/dateBoundary';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  activeTimer?: ActiveTimerState;
  activeTimerElapsedMs: number;
  timerBusy: boolean;
  activeSubject?: Subject;
  pendingPastCount: number;
  backupDue: boolean;
  syncStatus: SyncStatus;
  syncError: string | null;
  lastSavedAt: number | null;
  userEmail?: string;
  onRetrySync: () => void;
  onSignOut: () => void;
  onTogglePauseResume: () => void;
  onStopTimer: () => void;
  onEnterFullFocus: () => void;
}

const NAV_ITEMS: {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'focus', label: 'Focus Timer', icon: Clock },
  { id: 'history', label: 'History', icon: CalendarDays },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'achievements', label: 'Milestones', icon: Award },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onSelectTab,
  activeTimer,
  activeTimerElapsedMs,
  timerBusy,
  activeSubject,
  pendingPastCount,
  backupDue,
  syncStatus,
  syncError,
  lastSavedAt,
  userEmail,
  onRetrySync,
  onSignOut,
  onTogglePauseResume,
  onStopTimer,
  onEnterFullFocus,
}) => {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-white/[0.07] bg-[#0a0d12] px-4 py-6 lg:flex">
        {/* Brand */}
        <div className="mb-6 flex items-center gap-3 px-2">
          <div className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]">
            <Radar className="h-4 w-4" />
          </div>
          <div>
            <div className="font-display whitespace-nowrap text-[17px] font-semibold leading-none tracking-tight text-zinc-100">
              FlightHours · ATC
            </div>
            <div className="mt-1 text-[10px] font-medium uppercase tracking-[0.16em] text-slate-400">
              AAI Prep · Cloud
            </div>
          </div>
        </div>

        {/* Cloud Sync Indicator */}
        <div className="mb-5 px-1">
          <div
            className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
              syncStatus === 'failed'
                ? 'border-red-500/35 bg-red-500/10 text-red-200'
                : syncStatus === 'saving'
                  ? 'border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                  : syncStatus === 'offline'
                    ? 'border-amber-500/30 bg-amber-500/10 text-amber-200'
                    : 'border-white/[0.07] bg-white/[0.02] text-slate-300'
            }`}
            title={syncError ?? undefined}
          >
            <span className="flex items-center gap-2 truncate">
              {syncStatus === 'saving' && (
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]" />
              )}
              {syncStatus === 'online' && (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              )}
              {syncStatus === 'failed' && (
                <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-red-400" />
              )}
              {syncStatus === 'offline' && (
                <CloudOff className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              )}
              <span className="truncate font-medium">
                {syncStatus === 'saving'
                  ? 'Saving to cloud...'
                  : syncStatus === 'failed'
                    ? 'Save failed'
                    : syncStatus === 'offline'
                      ? 'Offline'
                      : 'Online · Synced'}
              </span>
            </span>

            {syncStatus === 'failed' ? (
              <button
                onClick={onRetrySync}
                className="inline-flex shrink-0 items-center gap-1 rounded-md bg-red-500/20 px-2 py-0.5 text-[10px] font-semibold text-red-100 hover:bg-red-500/30"
              >
                <RefreshCw className="h-2.5 w-2.5" />
                Retry
              </button>
            ) : (
              lastSavedAt &&
              syncStatus === 'online' && (
                <span className="font-mono-timer text-[10px] text-slate-500">
                  {new Date(lastSavedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              )
            )}
          </div>
        </div>

        {/* Nav Links */}
        <nav className="flex-1 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`group flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-sm font-medium transition active:scale-[0.98] ${
                  active
                    ? 'border border-[var(--accent)]/30 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'border border-transparent text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`h-4 w-4 transition ${
                      active
                        ? 'text-[var(--accent)]'
                        : 'text-slate-500 group-hover:text-slate-300'
                    }`}
                  />
                  {item.label}
                </span>

                {item.id === 'history' && pendingPastCount > 0 && (
                  <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    {pendingPastCount}
                  </span>
                )}
                {item.id === 'settings' && backupDue && (
                  <span
                    className="h-2 w-2 rounded-full bg-amber-400"
                    title="Backup recommended"
                  />
                )}
                {item.id === 'focus' && activeTimer && (
                  <span
                    className={`h-2 w-2 rounded-full ${
                      activeTimer.status === 'running'
                        ? 'bg-[var(--accent)] animate-live-dot'
                        : 'bg-slate-500'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* Live Active Timer Telemetry Card */}
        {activeTimer && (
          <div className="mt-4 rounded-2xl border border-white/[0.08] bg-[#11161f] p-3.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{
                    backgroundColor: activeSubject?.color ?? 'var(--accent)',
                  }}
                />
                <span className="max-w-[120px] truncate text-xs font-medium text-slate-200">
                  {activeSubject?.name ?? 'Active Sector'}
                </span>
              </div>
              <span className="text-[10px] font-medium uppercase tracking-wider text-slate-400">
                {activeTimer.status === 'running' ? 'Live' : 'Hold'}
              </span>
            </div>

            <div className="font-mono-timer mt-2 text-2xl font-semibold tracking-tight text-slate-50">
              {formatDurationHMS(activeTimerElapsedMs)}
            </div>

            <div className="mt-3 flex items-center gap-2">
              <button
                disabled={timerBusy}
                onClick={onTogglePauseResume}
                className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-white/[0.07] py-1.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.12] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {activeTimer.status === 'running' ? (
                  <>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" /> Resume
                  </>
                )}
              </button>
              <button
                disabled={timerBusy}
                onClick={onStopTimer}
                className="flex items-center justify-center rounded-lg border border-red-500/25 bg-red-500/10 p-1.5 text-red-300 transition hover:bg-red-500/20 disabled:cursor-not-allowed disabled:opacity-50"
                title={timerBusy ? 'Saving to Cloud...' : 'Stop & Log Session'}
              >
                {timerBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Square className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                onClick={onEnterFullFocus}
                className="flex items-center justify-center rounded-lg border border-white/10 p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
                title="Open distraction-free Focus Mode"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* User Footer */}
        {userEmail && (
          <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.06] pt-3 text-[11px] text-slate-400">
            <span className="truncate" title={userEmail}>
              {userEmail}
            </span>
            <button
              onClick={onSignOut}
              className="rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-slate-100"
              title="Sign out"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </aside>

      {/* Mobile Bottom Navigation */}
      <div className="fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-white/[0.08] bg-[#0a0d12]/95 px-2 py-2 backdrop-blur-md lg:hidden">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-medium transition ${
                active ? 'text-[var(--accent)]' : 'text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="max-w-[58px] truncate">
                {item.label.split(' ')[0]}
              </span>
            </button>
          );
        })}
      </div>
    </>
  );
};

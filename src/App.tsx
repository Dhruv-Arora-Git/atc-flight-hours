import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  CloudOff,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { FocusModeOverlay } from './components/FocusModeOverlay';
import { ReportModal } from './components/ReportModal';
import { ShareableReportModal } from './components/ShareableReportCard';
import { Sidebar } from './components/Sidebar';
import { useStudyData } from './hooks/useStudyStore';
import { DailyReport, NavTab } from './types/models';
import { MILESTONE_DEFINITIONS } from './utils/achievements';
import { AchievementsView } from './views/AchievementsView';
import { AnalyticsView } from './views/AnalyticsView';
import { FocusTimerView } from './views/FocusTimerView';
import { HistoryView } from './views/HistoryView';
import { OverviewView } from './views/OverviewView';
import { SettingsView } from './views/SettingsView';

export function App() {
  const {
    isSupabaseConfigured,
    authReady,
    user,
    ready,
    loadError,
    refreshFromCloud,
    syncStatus,
    syncError,
    lastSavedAt,
    pendingRetryCount,
    retryFailedSaves,
    timerBusy,
    subjects,
    sessions,
    activeTimer,
    activeTimerElapsedMs,
    dailyReports,
    settings,
    currentStudyDate,
    todaySubjectTotals,
    todayMiniTasks,
    todayMiniTasksMs,
    todayTotalMs,
    streaks,
    milestonesSummary,
    pendingPastDates,
    backupDue,
    actions,
  } = useStudyData();

  const [activeTab, setActiveTab] = useState<NavTab>('overview');
  const [reportModalDate, setReportModalDate] = useState<string | null>(null);
  const [shareCardReport, setShareCardReport] = useState<DailyReport | null>(
    null
  );
  const [fullFocusOpen, setFullFocusOpen] = useState(false);
  const [unlockedToastIds, setUnlockedToastIds] = useState<string[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', settings.accentColor);
  }, [settings.accentColor]);

  useEffect(() => {
    if (unlockedToastIds.length === 0) return;
    const t = window.setTimeout(() => setUnlockedToastIds([]), 7000);
    return () => window.clearTimeout(t);
  }, [unlockedToastIds]);

  const activeSubject = useMemo(
    () => subjects.find((s) => s.id === activeTimer?.subjectId),
    [subjects, activeTimer?.subjectId]
  );

  const reportModalExisting = useMemo(
    () => dailyReports.find((r) => r.studyDate === reportModalDate),
    [dailyReports, reportModalDate]
  );

  const unlockedToastTitles = useMemo(
    () =>
      unlockedToastIds
        .map((id) => MILESTONE_DEFINITIONS.find((m) => m.id === id)?.title)
        .filter((t): t is string => Boolean(t)),
    [unlockedToastIds]
  );

  if (!authReady) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07090d] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-800 border-t-[var(--accent)]" />
          <p className="text-xs font-medium uppercase tracking-[0.2em]">
            Verifying Session
          </p>
        </div>
      </div>
    );
  }

  if (!isSupabaseConfigured || !user) {
    return <AuthGate />;
  }

  if (loadError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07090d] px-4 text-slate-100">
        <div className="surface-card max-w-md space-y-4 p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-red-400" />
          <h2 className="font-display text-xl font-semibold">
            Unable to Load Cloud Data
          </h2>
          <p className="text-xs text-slate-400">{loadError}</p>
          <div className="flex justify-center gap-3">
            <button
              onClick={refreshFromCloud}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry Connection
            </button>
            <button
              onClick={actions.signOut}
              className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#07090d] text-slate-400">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-800 border-t-[var(--accent)]" />
          <p className="text-xs font-medium uppercase tracking-[0.2em]">
            Loading Cloud Flight Deck
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-[#07090d] text-slate-100">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        activeTimer={activeTimer}
        activeTimerElapsedMs={activeTimerElapsedMs}
        timerBusy={timerBusy}
        activeSubject={activeSubject}
        pendingPastCount={pendingPastDates.length}
        backupDue={backupDue}
        syncStatus={syncStatus}
        syncError={syncError}
        lastSavedAt={lastSavedAt}
        userEmail={user.email}
        onRetrySync={retryFailedSaves}
        onSignOut={actions.signOut}
        onTogglePauseResume={() => {
          if (!activeTimer) return;
          if (activeTimer.status === 'running') {
            actions.pauseTimer().catch(() => {});
          } else {
            actions.resumeTimer().catch(() => {});
          }
        }}
        onStopTimer={() => {
          actions.stopTimer().catch(() => {});
        }}
        onEnterFullFocus={() => setFullFocusOpen(true)}
      />

      <main className="min-w-0 flex-1 overflow-y-auto px-4 py-5 pb-24 sm:px-6 lg:px-7 lg:py-7 lg:pb-8">
        {/* Mobile & Failed-Save Cloud Status Banner */}
        {(syncStatus === 'failed' || syncStatus === 'offline') && (
          <div
            className={`mx-auto mb-4 flex max-w-[1440px] flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
              syncStatus === 'failed'
                ? 'border-red-500/35 bg-red-500/15 text-red-200'
                : 'border-amber-500/30 bg-amber-500/10 text-amber-200'
            }`}
          >
            <span className="flex items-center gap-2">
              {syncStatus === 'failed' ? (
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
              ) : (
                <CloudOff className="h-4 w-4 shrink-0 text-amber-400" />
              )}
              <span>
                {syncStatus === 'failed'
                  ? `Cloud save failed (${pendingRetryCount} pending): ${syncError ?? 'Network error'}`
                  : 'You are currently offline. Changes cannot be confirmed in Supabase until reconnected.'}
              </span>
            </span>
            {syncStatus === 'failed' && (
              <button
                onClick={retryFailedSaves}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-500/25 px-3 py-1 font-semibold text-red-100 hover:bg-red-500/35"
              >
                <RefreshCw className="h-3 w-3" />
                Retry Save
              </button>
            )}
          </div>
        )}

        {/* Mobile Compact Online / Saving Bar */}
        <div className="mx-auto mb-4 flex max-w-[1440px] items-center justify-between rounded-xl border border-white/[0.06] bg-[#0a0d12] px-3 py-2 text-[11px] lg:hidden">
          <span className="font-display font-semibold text-slate-200">
            FlightHours · ATC
          </span>
          <span className="flex items-center gap-1.5 text-slate-300">
            {syncStatus === 'saving' && (
              <>
                <Loader2 className="h-3 w-3 animate-spin text-[var(--accent)]" />
                Saving...
              </>
            )}
            {syncStatus === 'online' && (
              <>
                <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                Online · Synced
              </>
            )}
            {syncStatus === 'failed' && (
              <button
                onClick={retryFailedSaves}
                className="font-semibold text-red-300 underline"
              >
                Save Failed · Retry
              </button>
            )}
            {syncStatus === 'offline' && (
              <span className="text-amber-300">Offline</span>
            )}
          </span>
        </div>

        <div key={activeTab} className="animate-page-enter mx-auto max-w-[1440px]">
          {activeTab === 'overview' && (
            <OverviewView
              currentStudyDate={currentStudyDate}
              subjects={subjects}
              todaySubjectTotals={todaySubjectTotals}
              todayMiniTasks={todayMiniTasks}
              todayMiniTasksMs={todayMiniTasksMs}
              todayTotalMs={todayTotalMs}
              activeTimer={activeTimer}
              activeTimerElapsedMs={activeTimerElapsedMs}
              timerBusy={timerBusy}
              dailyReports={dailyReports}
              settings={settings}
              streaks={streaks}
              pendingPastDates={pendingPastDates}
              backupDue={backupDue}
              onStartTimer={(id) => {
                actions.startTimer(id).catch(() => {});
              }}
              onPauseTimer={() => {
                actions.pauseTimer().catch(() => {});
              }}
              onResumeTimer={() => {
                actions.resumeTimer().catch(() => {});
              }}
              onStopTimer={() => {
                actions.stopTimer().catch(() => {});
              }}
              onEnterFullFocus={() => setFullFocusOpen(true)}
              onOpenReportModal={(dateStr) => setReportModalDate(dateStr)}
              onOpenShareCard={(rep) => setShareCardReport(rep)}
              onSaveMiniTasks={(tasks) =>
                actions.saveMiniTasksForDate(currentStudyDate, tasks)
              }
              onNavigate={setActiveTab}
            />
          )}

          {activeTab === 'focus' && (
            <FocusTimerView
              currentStudyDate={currentStudyDate}
              subjects={subjects}
              sessions={sessions}
              activeTimer={activeTimer}
              activeTimerElapsedMs={activeTimerElapsedMs}
              timerBusy={timerBusy}
              todaySubjectTotals={todaySubjectTotals}
              onStartTimer={(id, notes) => actions.startTimer(id, notes)}
              onPauseTimer={() => actions.pauseTimer()}
              onResumeTimer={() => actions.resumeTimer()}
              onStopTimer={(notes) => actions.stopTimer(notes)}
              onUpdateNotes={(notes) => actions.updateNotes(notes)}
              onAddManualSession={actions.addManualSession}
              onDeleteSession={actions.deleteSession}
              onEnterFullFocus={() => setFullFocusOpen(true)}
            />
          )}

          {activeTab === 'history' && (
            <HistoryView
              currentStudyDate={currentStudyDate}
              subjects={subjects}
              sessions={sessions}
              dailyReports={dailyReports}
              settings={settings}
              onOpenReportModal={(dateStr) => setReportModalDate(dateStr)}
              onOpenShareCard={(rep) => setShareCardReport(rep)}
              onToggleSickDay={actions.toggleSickDay}
            />
          )}

          {activeTab === 'analytics' && (
            <AnalyticsView
              currentStudyDate={currentStudyDate}
              subjects={subjects}
              sessions={sessions}
              dailyReports={dailyReports}
              settings={settings}
            />
          )}

          {activeTab === 'achievements' && (
            <AchievementsView
              milestonesSummary={milestonesSummary}
              newlyUnlockedIds={unlockedToastIds}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              currentStudyDate={currentStudyDate}
              settings={settings}
              subjects={subjects}
              sessions={sessions}
              dailyReports={dailyReports}
              activeTimer={activeTimer}
              userEmail={user.email}
              onStopTimer={() => actions.stopTimer()}
              onUpdateSettings={actions.updateSettings}
              onSaveSubject={actions.saveSubject}
              onDeleteSubject={actions.deleteSubject}
              onToggleSickDay={actions.toggleSickDay}
              onExportBackup={actions.exportBackup}
              onImportBackup={actions.importBackup}
              onSignOut={actions.signOut}
            />
          )}
        </div>
      </main>

      {/* Milestone Unlock Toast */}
      {unlockedToastTitles.length > 0 && (
        <div className="animate-milestone-unlock fixed bottom-20 right-5 z-50 flex max-w-sm items-start gap-3 rounded-2xl border border-[var(--accent)]/50 bg-[#0d141c] p-4 shadow-2xl lg:bottom-6">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
            <Award className="h-5 w-5" />
          </div>
          <div className="flex-1 text-xs">
            <div className="font-semibold text-[var(--accent-text)]">
              ATC Flight Milestone Cleared
            </div>
            <div className="mt-0.5 text-slate-200">
              {unlockedToastTitles.join(' · ')}
            </div>
            <button
              onClick={() => {
                setActiveTab('achievements');
                setUnlockedToastIds([]);
              }}
              className="mt-1.5 font-medium text-[var(--accent)] hover:underline"
            >
              View Flight Milestones →
            </button>
          </div>
          <button
            onClick={() => setUnlockedToastIds([])}
            className="text-slate-500 hover:text-slate-200"
            aria-label="Dismiss milestone notification"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Report Submission & Editing Modal */}
      {reportModalDate && (
        <ReportModal
          isOpen={Boolean(reportModalDate)}
          studyDate={reportModalDate}
          subjects={subjects}
          sessions={sessions}
          existingReport={reportModalExisting}
          activeTimer={activeTimer}
          activeTimerElapsedMs={activeTimerElapsedMs}
          settings={settings}
          onStopActiveTimer={() => actions.stopTimer()}
          onSaveReport={actions.saveReport}
          onClose={() => setReportModalDate(null)}
          onOpenShareCard={(rep) => setShareCardReport(rep)}
          onFinalized={(report, newlyUnlocked) => {
            setShareCardReport(report);
            if (newlyUnlocked.length > 0) {
              setUnlockedToastIds(newlyUnlocked);
            }
            if (
              settings.notificationsEnabled &&
              'Notification' in window &&
              Notification.permission === 'granted'
            ) {
              new Notification('Daily Study Report Finalized', {
                body: `Report for ${reportModalDate} logged to official ATC flight records.`,
              });
            }
          }}
        />
      )}

      {/* Shareable Screenshot-Ready Daily Report Studio */}
      <ShareableReportModal
        report={shareCardReport}
        subjects={subjects}
        settings={settings}
        onEditReport={(dateStr) => setReportModalDate(dateStr)}
        onClose={() => setShareCardReport(null)}
      />

      {/* Distraction-Free Fullscreen Focus Mode */}
      <FocusModeOverlay
        isOpen={fullFocusOpen}
        activeTimer={activeTimer}
        activeTimerElapsedMs={activeTimerElapsedMs}
        timerBusy={timerBusy}
        subject={activeSubject}
        onPause={() => actions.pauseTimer().catch(() => {})}
        onResume={() => actions.resumeTimer().catch(() => {})}
        onStop={() => actions.stopTimer()}
        onUpdateNotes={(notes) => actions.updateNotes(notes)}
        onClose={() => setFullFocusOpen(false)}
      />
    </div>
  );
}

export default App;

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Bell,
  Check,
  CheckCircle2,
  Cloud,
  Download,
  Edit3,
  FileSpreadsheet,
  HeartPulse,
  LogOut,
  Palette,
  Plus,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { DEFAULT_MINI_TASK_TEMPLATES, makeId } from '../db/database';
import {
  AccentColor,
  ActiveTimerState,
  AppSettings,
  BackupPayloadV1,
  DailyReport,
  MiniTaskTemplate,
  StudySession,
  Subject,
} from '../types/models';
import {
  BackupValidationResult,
  ImportReport,
  generateAnalyticsCsv,
  validateBackupJson,
} from '../utils/backupEngine';

const SUBJECT_COLOR_PALETTE = [
  '#FF7A7A', // Coral Red
  '#FB923C', // Tangerine Orange
  '#FACC15', // Canary Yellow
  '#4ADE80', // Mint Green
  '#22D3EE', // Aqua Cyan
  '#C084FC', // Orchid Purple
  '#F472B6', // Bright Rose
  '#60A5FA', // Cobalt Blue
];

interface SettingsViewProps {
  currentStudyDate: string;
  settings: AppSettings;
  subjects: Subject[];
  sessions: StudySession[];
  dailyReports: DailyReport[];
  activeTimer?: ActiveTimerState;
  userEmail?: string;
  onStopTimer: () => Promise<unknown>;
  onUpdateSettings: (patch: Partial<AppSettings>) => Promise<unknown>;
  onSaveSubject: (subject: Subject) => Promise<void>;
  onDeleteSubject: (subjectId: string) => Promise<void>;
  onToggleSickDay: (
    studyDate: string,
    isSickDay: boolean,
    reason?: string
  ) => Promise<unknown>;
  onExportBackup: () => Promise<BackupPayloadV1>;
  onImportBackup: (
    payload: BackupPayloadV1,
    mode: 'merge' | 'replace'
  ) => Promise<ImportReport>;
  onSignOut: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  currentStudyDate,
  settings,
  subjects,
  sessions,
  dailyReports,
  activeTimer,
  userEmail,
  onStopTimer,
  onUpdateSettings,
  onSaveSubject,
  onDeleteSubject,
  onToggleSickDay,
  onExportBackup,
  onImportBackup,
  onSignOut,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [sickDateInput, setSickDateInput] = useState(currentStudyDate);
  const [sickReasonInput, setSickReasonInput] = useState('');
  const [sickStatusMsg, setSickStatusMsg] = useState('');

  const [validation, setValidation] = useState<BackupValidationResult | null>(
    null
  );
  const [importResult, setImportResult] = useState<ImportReport | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Subject CRUD state
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [subName, setSubName] = useState('');
  const [subColor, setSubColor] = useState(SUBJECT_COLOR_PALETTE[0]);
  const [subWeeklyHours, setSubWeeklyHours] = useState(8);
  const [subDailyMins, setSubDailyMins] = useState(90);

  // Daily Mandatory Drills Templates state
  const [drillTemplates, setDrillTemplates] = useState<MiniTaskTemplate[]>(() =>
    settings.miniTaskTemplates && settings.miniTaskTemplates.length > 0
      ? settings.miniTaskTemplates
      : DEFAULT_MINI_TASK_TEMPLATES
  );
  const [drillsSavedMsg, setDrillsSavedMsg] = useState('');

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.archived),
    [subjects]
  );
  const archivedSubjects = useMemo(
    () => subjects.filter((s) => s.archived),
    [subjects]
  );

  const updateSetting = async (patch: Partial<AppSettings>) => {
    setErrorBanner(null);
    try {
      await onUpdateSettings(patch);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to save settings.'
      );
    }
  };

  const handleToggleNotifications = async () => {
    if (!settings.notificationsEnabled && 'Notification' in window) {
      const perm = await Notification.requestPermission();
      await updateSetting({ notificationsEnabled: perm === 'granted' });
    } else {
      await updateSetting({
        notificationsEnabled: !settings.notificationsEnabled,
      });
    }
  };

  const openCreateSubject = () => {
    setEditingSubjectId(null);
    setSubName('');
    setSubColor(
      SUBJECT_COLOR_PALETTE[activeSubjects.length % SUBJECT_COLOR_PALETTE.length]
    );
    setSubWeeklyHours(8);
    setSubDailyMins(90);
    setShowSubjectForm(true);
  };

  const openEditSubject = (sub: Subject) => {
    setEditingSubjectId(sub.id);
    setSubName(sub.name);
    setSubColor(sub.color);
    setSubWeeklyHours(Math.round((sub.weeklyTargetMinutes / 60) * 10) / 10);
    setSubDailyMins(sub.dailyTargetMinutes);
    setShowSubjectForm(true);
  };

  const handleSaveSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = subName.trim();
    if (!trimmed) return;
    setErrorBanner(null);
    const now = Date.now();
    const weeklyTargetMinutes = Math.max(0, Math.round(subWeeklyHours * 60));

    try {
      if (editingSubjectId) {
        const existing = subjects.find((s) => s.id === editingSubjectId);
        if (!existing) return;
        await onSaveSubject({
          ...existing,
          name: trimmed,
          color: subColor,
          weeklyTargetMinutes,
          dailyTargetMinutes: Math.max(0, subDailyMins),
          updatedAt: now,
        });
      } else {
        await onSaveSubject({
          id: makeId('sub'),
          name: trimmed,
          color: subColor,
          weeklyTargetMinutes,
          dailyTargetMinutes: Math.max(0, subDailyMins),
          archived: false,
          sortOrder: subjects.length,
          createdAt: now,
          updatedAt: now,
        });
      }
      setShowSubjectForm(false);
      setEditingSubjectId(null);
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to save subject.'
      );
    }
  };

  const handleDeleteOrArchiveSubject = async (sub: Subject) => {
    setErrorBanner(null);
    try {
      if (activeTimer?.subjectId === sub.id) {
        await onStopTimer();
      }
      const hasHistory = sessions.some((s) => s.subjectId === sub.id);
      if (hasHistory) {
        await onSaveSubject({
          ...sub,
          archived: true,
          updatedAt: Date.now(),
        });
      } else {
        await onDeleteSubject(sub.id);
      }
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to update subject.'
      );
    }
  };

  const handleRestoreSubject = async (sub: Subject) => {
    setErrorBanner(null);
    try {
      await onSaveSubject({
        ...sub,
        archived: false,
        updatedAt: Date.now(),
      });
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to restore subject.'
      );
    }
  };

  const handleExportJson = async () => {
    setBusy(true);
    setErrorBanner(null);
    try {
      const payload = await onExportBackup();
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `flighthours-atc-backup-${currentStudyDate}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusBanner('JSON backup exported and checksummed successfully.');
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to export JSON backup.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    const csv = generateAnalyticsCsv(dailyReports, subjects);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `flighthours-atc-analytics-${currentStudyDate}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusBanner('Finalized analytics CSV exported.');
  };

  const handleFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = validateBackupJson(text);
    setValidation(res);
    setImportResult(null);
    e.target.value = '';
  };

  const executeImport = async (mode: 'merge' | 'replace') => {
    if (!validation?.valid || !validation.payload) return;
    setBusy(true);
    setErrorBanner(null);
    try {
      const report = await onImportBackup(validation.payload, mode);
      setImportResult(report);
      setValidation(null);
      setStatusBanner(
        `Cloud restore (${mode}) complete: ${report.sessionsAdded} sessions added, ${report.sessionsSkippedDuplicates} duplicates skipped.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Cloud backup restore failed.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleMarkSickDay = async () => {
    setErrorBanner(null);
    const existing = dailyReports.find((r) => r.studyDate === sickDateInput);
    const nextState = !existing?.isSickDay;
    try {
      await onToggleSickDay(
        sickDateInput,
        nextState,
        sickReasonInput || 'Rest & recovery'
      );
      setSickStatusMsg(
        nextState
          ? `${sickDateInput} marked as a Sick Day (streak preserved).`
          : `${sickDateInput} unmarked as Sick Day.`
      );
    } catch (err) {
      setErrorBanner(
        err instanceof Error ? err.message : 'Failed to update sick day.'
      );
    }
  };

  const selectedDateIsSick = Boolean(
    dailyReports.find((r) => r.studyDate === sickDateInput)?.isSickDay
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-400">
            Goals, Subjects & Cloud Account
          </p>
          <h1 className="font-display mt-1 text-3xl font-semibold tracking-tight text-slate-50">
            Settings
          </h1>
        </div>

        {userEmail && (
          <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2 text-xs">
            <span className="text-slate-300">{userEmail}</span>
            <button
              onClick={onSignOut}
              className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1 text-slate-200 hover:bg-white/10"
            >
              <LogOut className="h-3 w-3" />
              Sign Out
            </button>
          </div>
        )}
      </div>

      {statusBanner && (
        <div className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-400" />
            {statusBanner}
          </span>
          <button
            onClick={() => setStatusBanner(null)}
            className="text-emerald-300 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorBanner && (
        <div className="flex items-center justify-between rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            {errorBanner}
          </span>
          <button
            onClick={() => setErrorBanner(null)}
            className="text-red-300 hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Goals & Theme */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Daily Goals & Study Day Boundary */}
        <div className="surface-card space-y-5 p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Goals & Study-Day Boundary
            </h2>
            <p className="text-xs text-slate-400">
              AAI ATC defaults: 6h minimum clearance, 9h full-flight target
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1.5 block text-xs text-slate-400">
                Min Daily (hrs)
              </label>
              <input
                type="number"
                step="0.5"
                min={0.5}
                max={16}
                value={settings.minDailyHours}
                onChange={(e) =>
                  updateSetting({
                    minDailyHours: Math.max(0.5, Number(e.target.value)),
                  })
                }
                className="font-mono-timer w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-400">
                Target Daily (hrs)
              </label>
              <input
                type="number"
                step="0.5"
                min={1}
                max={18}
                value={settings.targetDailyHours}
                onChange={(e) =>
                  updateSetting({
                    targetDailyHours: Math.max(1, Number(e.target.value)),
                  })
                }
                className="font-mono-timer w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs text-slate-400">
                Weekly Target (hrs)
              </label>
              <input
                type="number"
                step="1"
                min={1}
                max={110}
                value={settings.weeklyTargetHours}
                onChange={(e) =>
                  updateSetting({
                    weeklyTargetHours: Math.max(1, Number(e.target.value)),
                  })
                }
                className="font-mono-timer w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 border-t border-white/[0.06] pt-4 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs text-slate-400">
                Day Boundary Hour
              </label>
              <select
                value={settings.dayBoundaryHour}
                onChange={(e) =>
                  updateSetting({ dayBoundaryHour: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-sm text-slate-100"
              >
                {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                  <option key={h} value={h}>
                    {h}:00 AM – {(h + 23) % 24}:59{' '}
                    {h === 4 ? '(Default)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs text-slate-400">
                Daily Reset Mode
              </label>
              <select
                value={settings.resetMode}
                onChange={(e) =>
                  updateSetting({
                    resetMode: e.target.value as 'auto' | 'manual',
                  })
                }
                className="w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-sm text-slate-100"
              >
                <option value="auto">
                  Automatic (New day at {settings.dayBoundaryHour}:00 AM)
                </option>
                <option value="manual">
                  Manual (New day after report submission)
                </option>
              </select>
            </div>
          </div>
        </div>

        {/* Appearance & Notifications */}
        <div className="surface-card space-y-5 p-6">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Appearance & Notifications
            </h2>
            <p className="text-xs text-slate-400">
              ATC accent palette and report reminder preferences
            </p>
          </div>

          <div>
            <label className="mb-2 flex items-center gap-1.5 text-xs text-slate-400">
              <Palette className="h-3.5 w-3.5" />
              Accent Signal
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: 'radar', label: 'Radar Green', swatch: '#2ec486' },
                  { id: 'teal', label: 'Aviation Teal', swatch: '#2dd4bf' },
                  { id: 'amber', label: 'Approach Amber', swatch: '#e5a93c' },
                ] as { id: AccentColor; label: string; swatch: string }[]
              ).map((item) => (
                <button
                  key={item.id}
                  onClick={() => updateSetting({ accentColor: item.id })}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-medium transition ${
                    settings.accentColor === item.id ||
                    (item.id === 'amber' && settings.accentColor === 'gold')
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-slate-100'
                      : 'border-white/10 bg-white/[0.02] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: item.swatch }}
                  />
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-white/[0.06] pt-4">
            <div className="flex items-center gap-2.5">
              <Bell className="h-4 w-4 text-slate-400" />
              <div>
                <div className="text-xs font-medium text-slate-200">
                  Browser Notifications
                </div>
                <div className="text-[11px] text-slate-500">
                  Notify when daily study reports are finalized
                </div>
              </div>
            </div>
            <button
              onClick={handleToggleNotifications}
              className={`relative inline-flex h-6 w-11 items-center rounded-full transition ${
                settings.notificationsEnabled
                  ? 'bg-[var(--accent)]'
                  : 'bg-slate-700'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                  settings.notificationsEnabled
                    ? 'translate-x-6'
                    : 'translate-x-1'
                }`}
              />
            </button>
          </div>
        </div>
      </div>

      {/* Subject Management */}
      <div className="surface-card space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Subjects & Weekly Targets
            </h2>
            <p className="text-xs text-slate-400">
              Stored directly in Supabase PostgreSQL
            </p>
          </div>
          <button
            onClick={openCreateSubject}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Subject
          </button>
        </div>

        {showSubjectForm && (
          <form
            onSubmit={handleSaveSubject}
            className="space-y-4 rounded-xl border border-[var(--accent)]/35 bg-[#07090d]/70 p-4"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-200">
                {editingSubjectId ? 'Edit Subject' : 'New Subject'}
              </span>
              <button
                type="button"
                onClick={() => setShowSubjectForm(false)}
                className="text-slate-400 hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Name
                </label>
                <input
                  type="text"
                  required
                  value={subName}
                  onChange={(e) => setSubName(e.target.value)}
                  placeholder="e.g., Physics"
                  className="w-full rounded-lg border border-white/10 bg-[#0d1117] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Weekly Target (Hours)
                </label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={80}
                  value={subWeeklyHours}
                  onChange={(e) => setSubWeeklyHours(Number(e.target.value))}
                  className="font-mono-timer w-full rounded-lg border border-white/10 bg-[#0d1117] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-slate-400">
                  Daily Target (Minutes)
                </label>
                <input
                  type="number"
                  min={0}
                  max={720}
                  value={subDailyMins}
                  onChange={(e) => setSubDailyMins(Number(e.target.value))}
                  className="font-mono-timer w-full rounded-lg border border-white/10 bg-[#0d1117] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Color:</span>
                {SUBJECT_COLOR_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setSubColor(c)}
                    className={`h-5 w-5 rounded-full transition ${
                      subColor === c
                        ? 'ring-2 ring-white ring-offset-2 ring-offset-[#07090d]'
                        : ''
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-[var(--accent-hover)]"
              >
                <Check className="h-3.5 w-3.5" />
                {editingSubjectId ? 'Save Changes' : 'Create Subject'}
              </button>
            </div>
          </form>
        )}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {activeSubjects.map((sub) => {
            const hasHistory = sessions.some((s) => s.subjectId === sub.id);
            return (
              <div
                key={sub.id}
                className="flex items-center justify-between rounded-xl border border-white/[0.07] bg-white/[0.02] px-4 py-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: sub.color }}
                    />
                    <span className="truncate text-sm font-medium text-slate-100">
                      {sub.name}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    Target:{' '}
                    {Math.round((sub.weeklyTargetMinutes / 60) * 10) / 10}
                    h/wk · {sub.dailyTargetMinutes}m/day
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => openEditSubject(sub)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-white/5 hover:text-slate-100"
                    title="Edit subject"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteOrArchiveSubject(sub)}
                    className="rounded-lg p-1.5 text-slate-400 hover:bg-red-500/10 hover:text-red-400"
                    title={
                      hasHistory
                        ? 'Archive subject (preserves history)'
                        : 'Delete subject'
                    }
                  >
                    {hasHistory ? (
                      <Archive className="h-3.5 w-3.5" />
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {archivedSubjects.length > 0 && (
          <div className="border-t border-white/[0.06] pt-3">
            <div className="mb-2 text-[11px] uppercase tracking-wider text-slate-500">
              Archived Subjects
            </div>
            <div className="flex flex-wrap gap-2">
              {archivedSubjects.map((sub) => (
                <div
                  key={sub.id}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.02] px-3 py-1 text-xs text-slate-300"
                >
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: sub.color }}
                  />
                  <span>{sub.name}</span>
                  <button
                    onClick={() => handleRestoreSubject(sub)}
                    className="font-medium text-[var(--accent)] hover:underline"
                  >
                    Restore
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Daily Mandatory Drills Configuration */}
      <div className="surface-card space-y-4 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Daily Mandatory Drills
            </h2>
            <p className="text-xs text-slate-400">
              Customize drill titles (e.g., 5 vocab words → 7 vocab words, 15× table → 16× table) and optional default minutes (leave 0 to enter actual time spent each day)
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setDrillTemplates((prev) => [
                ...prev,
                {
                  id: makeId('drill'),
                  title: 'New daily drill',
                  minutes: 0,
                },
              ])
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08]"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Drill
          </button>
        </div>

        <div className="space-y-2.5">
          {drillTemplates.map((tpl, idx) => (
            <div
              key={tpl.id}
              className="flex flex-wrap items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"
            >
              <input
                type="text"
                value={tpl.title}
                onChange={(e) => {
                  const val = e.target.value;
                  setDrillTemplates((prev) =>
                    prev.map((item, i) =>
                      i === idx ? { ...item, title: val } : item
                    )
                  );
                }}
                placeholder="Drill description..."
                className="min-w-[200px] flex-1 rounded-lg border border-white/10 bg-[#07090d] px-3 py-1.5 text-sm text-slate-100"
              />
              <div className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#07090d] px-2.5 py-1.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={3}
                  value={tpl.minutes || ''}
                  placeholder="0"
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '');
                    const parsed = digits === '' ? 0 : parseInt(digits, 10);
                    const mins = Number.isFinite(parsed)
                      ? Math.max(0, Math.min(240, parsed))
                      : 0;
                    setDrillTemplates((prev) =>
                      prev.map((item, i) =>
                        i === idx ? { ...item, minutes: mins } : item
                      )
                    );
                  }}
                  className="font-mono-timer w-10 bg-transparent text-right text-xs text-slate-100 placeholder:text-slate-600 focus:outline-none"
                />
                <span className="text-xs text-slate-400">min</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  setDrillTemplates((prev) => prev.filter((_, i) => i !== idx))
                }
                className="rounded-lg p-1.5 text-slate-500 hover:bg-red-500/10 hover:text-red-400"
                title="Remove drill"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-xs text-emerald-300">{drillsSavedMsg}</span>
          <button
            type="button"
            onClick={async () => {
              const cleaned = drillTemplates
                .map((d) => ({ ...d, title: d.title.trim() }))
                .filter((d) => d.title.length > 0);
              setDrillTemplates(cleaned);
              await updateSetting({ miniTaskTemplates: cleaned });
              setDrillsSavedMsg('Daily drills updated in Supabase.');
              window.setTimeout(() => setDrillsSavedMsg(''), 3000);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-[var(--accent-hover)]"
          >
            <Check className="h-3.5 w-3.5" />
            Save Daily Drills
          </button>
        </div>
      </div>

      {/* Sick-Day Retrospective Management */}
      <div className="surface-card p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-500/10 text-sky-400">
            <HeartPulse className="h-5 w-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Sick-Day Exemption (Current or Retrospective)
            </h2>
            <p className="text-xs text-slate-400">
              Exempt any date from daily goals while preserving streak continuity
            </p>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label className="mb-1 block text-xs text-slate-400">
              Study Date
            </label>
            <input
              type="date"
              value={sickDateInput}
              onChange={(e) => setSickDateInput(e.target.value)}
              className="rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs text-slate-400">
              Reason / Note (optional)
            </label>
            <input
              type="text"
              value={sickReasonInput}
              onChange={(e) => setSickReasonInput(e.target.value)}
              placeholder="e.g., Rest day..."
              className="w-full rounded-xl border border-white/10 bg-[#07090d] px-3 py-2 text-xs text-slate-100"
            />
          </div>
          <button
            onClick={handleMarkSickDay}
            className="rounded-xl border border-sky-500/30 bg-sky-500/15 px-4 py-2 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25"
          >
            {selectedDateIsSick ? 'Unmark Sick Day' : 'Mark as Sick Day'}
          </button>
        </div>
        {sickStatusMsg && (
          <p className="mt-2 text-xs text-sky-300">{sickStatusMsg}</p>
        )}
      </div>

      {/* Cloud Database & Manual JSON Backup / Restore */}
      <div className="surface-card space-y-5 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Cloud Database & Independent JSON Backups
            </h2>
            <p className="text-xs text-slate-400">
              Primary database: Supabase PostgreSQL (RLS protected) · Last
              manual export:{' '}
              <span className="text-slate-200">
                {settings.lastBackupAt
                  ? new Date(settings.lastBackupAt).toLocaleString()
                  : 'Never exported'}
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>Remind every</span>
            <input
              type="number"
              min={1}
              max={60}
              value={settings.backupReminderDays}
              onChange={(e) =>
                updateSetting({
                  backupReminderDays: Math.max(1, Number(e.target.value)),
                })
              }
              className="font-mono-timer w-14 rounded-lg border border-white/10 bg-[#07090d] px-2 py-1 text-center text-xs text-slate-100"
            />
            <span>days</span>
          </div>
        </div>

        <div className="flex items-start gap-3 rounded-xl border border-[var(--accent)]/20 bg-[var(--accent-soft)]/50 px-4 py-3 text-xs text-slate-200">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]" />
          <span>
            <strong>Zero browser storage:</strong> No study data is stored in
            IndexedDB or localStorage. All records persist directly in Supabase
            PostgreSQL; use JSON export anytime for an independent portable
            backup.
          </span>
        </div>

        <div className="flex flex-wrap gap-3">
          <button
            disabled={busy}
            onClick={handleExportJson}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--accent)] px-4 py-2.5 text-xs font-semibold text-slate-950 transition hover:bg-[var(--accent-hover)] disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export Full JSON Backup
          </button>

          <button
            disabled={busy}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            <FileSpreadsheet className="h-4 w-4" />
            Export Analytics CSV
          </button>

          <button
            disabled={busy}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-xs font-medium text-slate-200 transition hover:bg-white/[0.08]"
          >
            <Upload className="h-4 w-4" />
            Import / Restore JSON
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={handleFileSelected}
            className="hidden"
          />
        </div>

        {validation && !validation.valid && (
          <div className="flex items-center gap-2 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-xs text-red-200">
            <AlertTriangle className="h-4 w-4 text-red-400" />
            {validation.error}
          </div>
        )}

        {validation?.valid && validation.summary && (
          <div className="space-y-3 rounded-xl border border-[var(--accent)]/35 bg-[var(--accent-soft)]/40 p-4 text-xs">
            <div className="font-semibold text-slate-100">
              Validated Backup Ready to Restore to Supabase
            </div>
            <div className="text-slate-300">
              Contains {validation.summary.subjectsCount} subjects,{' '}
              {validation.summary.sessionsCount} sessions, and{' '}
              {validation.summary.reportsCount} daily reports.
            </div>
            <div className="flex flex-wrap gap-2.5">
              <button
                disabled={busy}
                onClick={() => executeImport('merge')}
                className="rounded-lg bg-[var(--accent)] px-3.5 py-2 font-semibold text-slate-950 hover:bg-[var(--accent-hover)] disabled:opacity-50"
              >
                {busy ? 'Importing...' : 'Merge (Duplicate-Safe)'}
              </button>
              <button
                disabled={busy}
                onClick={() => executeImport('replace')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-red-500/15 px-3.5 py-2 font-medium text-red-200 hover:bg-red-500/25 disabled:opacity-50"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Replace All Cloud Data
              </button>
              <button
                disabled={busy}
                onClick={() => setValidation(null)}
                className="rounded-lg border border-white/10 px-3 py-2 text-slate-300 hover:bg-white/5"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {importResult && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            Import ({importResult.mode}) summary: +{importResult.subjectsAdded}{' '}
            subjects, +{importResult.sessionsAdded} sessions (
            {importResult.sessionsSkippedDuplicates} duplicate sessions skipped),{' '}
            {importResult.reportsImported} reports updated.
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-4 text-[11px] text-slate-500">
          <span className="flex items-center gap-1.5">
            <Cloud className="h-3.5 w-3.5" />
            Supabase PostgreSQL · Schema v{settings.schemaVersion}
          </span>
          <span>GitHub Pages Static Host</span>
        </div>
      </div>
    </div>
  );
};

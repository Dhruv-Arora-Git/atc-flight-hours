import {
  AppSettings,
  DailyReport,
  MilestoneCategory,
  StudySession,
  Subject,
} from '../types/models';
import { MILESTONE_DEFINITIONS } from './achievements';
import {
  addDays,
  getDateRangeList,
  getWeekBounds,
  msToHours,
} from './dateBoundary';

export interface StreakStats {
  currentStreak: number;
  longestStreak: number;
  totalGoalDays: number;
  totalTargetDays: number;
  totalSickDays: number;
}

export interface OverallAnalytics {
  totalMs: number;
  calendarDayAverageMs: number;
  activeDayAverageMs: number;
  effectiveCalendarDays: number;
  activeStudyDays: number;
  sickDaysCount: number;
  goalAchievedDays: number;
  targetAchievedDays: number;
  goalCompletionPct: number;
  highestDay: { studyDate: string; ms: number } | null;
  lowestDay: { studyDate: string; ms: number } | null;
  streaks: StreakStats;
  dailySeries: {
    studyDate: string;
    hours: number;
    targetHours: number;
    minHours: number;
    isSickDay: boolean;
    isFinalized: boolean;
    status: 'pending' | 'draft' | 'finalized';
    bySubjectHours: Record<string, number>;
  }[];
  subjectBreakdown: {
    subjectId: string;
    name: string;
    color: string;
    totalMs: number;
    sharePct: number;
    weeklyTargetMinutes: number;
  }[];
}

export interface SubjectAnalytics {
  subjectId: string;
  subjectName: string;
  color: string;
  totalMs: number;
  calendarDailyAvgMs: number;
  activeDailyAvgMs: number;
  weeklyAvgMs: number;
  monthlyAvgMs: number;
  activeDays: number;
  sessionCount: number;
  highestDay: { studyDate: string; ms: number } | null;
  lowestDay: { studyDate: string; ms: number } | null;
  consistencyPct: number;
  trendSeries: { studyDate: string; hours: number }[];
}

export interface WeeklyReviewSummary {
  weekStart: string;
  weekEnd: string;
  totalMs: number;
  weeklyTargetMs: number;
  completionPct: number;
  calendarDailyAvgMs: number;
  activeDailyAvgMs: number;
  activeDays: number;
  goalDays: number;
  sickDays: number;
  strongestSubject: { name: string; color: string; ms: number } | null;
  weakestSubject: { name: string; color: string; ms: number } | null;
  plannedVsActual: {
    subjectId: string;
    name: string;
    color: string;
    plannedMinutes: number;
    actualMinutes: number;
    completionPct: number;
  }[];
}

export interface MilestoneProgressItem {
  id: string;
  title: string;
  description: string;
  category: MilestoneCategory;
  targetValue: number;
  unit: string;
  currentValue: number;
  progressPct: number;
  unlocked: boolean;
  completedDate?: string;
  icon: string;
  subjectName?: string;
}

export interface MilestonesSummary {
  milestones: MilestoneProgressItem[];
  unlockedCount: number;
  totalCount: number;
  totalFinalizedHours: number;
  nextMilestone: MilestoneProgressItem | null;
}

export function getFinalizedReportsMap(
  reports: DailyReport[]
): Map<string, DailyReport> {
  const map = new Map<string, DailyReport>();
  for (const r of reports) {
    if (r.status === 'finalized') {
      map.set(r.studyDate, r);
    }
  }
  return map;
}

export function getAllReportsMap(
  reports: DailyReport[]
): Map<string, DailyReport> {
  const map = new Map<string, DailyReport>();
  for (const r of reports) {
    map.set(r.studyDate, r);
  }
  return map;
}

/**
 * Computes official streaks strictly from finalized reports.
 * Sick days preserve streak continuity without incrementing goal-achieved count.
 */
export function computeStreaks(
  reports: DailyReport[],
  settings: AppSettings,
  currentStudyDate: string
): StreakStats {
  const finalized = getFinalizedReportsMap(reports);
  const minMs = settings.minDailyHours * 3600000;
  const targetMs = settings.targetDailyHours * 3600000;

  let totalGoalDays = 0;
  let totalTargetDays = 0;
  let totalSickDays = 0;

  const dates = Array.from(finalized.keys()).sort();
  if (dates.length === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      totalGoalDays: 0,
      totalTargetDays: 0,
      totalSickDays: 0,
    };
  }

  for (const d of dates) {
    const r = finalized.get(d)!;
    if (r.isSickDay) {
      totalSickDays++;
    } else {
      if (r.totalRecordedMs >= minMs) totalGoalDays++;
      if (r.totalRecordedMs >= targetMs) totalTargetDays++;
    }
  }

  const earliest = dates[0];
  const latest =
    dates[dates.length - 1] > currentStudyDate
      ? dates[dates.length - 1]
      : currentStudyDate;
  const span = getDateRangeList(earliest, latest);

  let longestStreak = 0;
  let running = 0;
  for (const d of span) {
    const r = finalized.get(d);
    if (!r) {
      running = 0;
      continue;
    }
    if (r.isSickDay) {
      continue;
    }
    if (r.totalRecordedMs >= minMs) {
      running += 1;
      if (running > longestStreak) longestStreak = running;
    } else {
      running = 0;
    }
  }

  let currentStreak = 0;
  const todayReport = finalized.get(currentStudyDate);
  let cursor = currentStudyDate;

  if (todayReport) {
    if (!todayReport.isSickDay && todayReport.totalRecordedMs < minMs) {
      return {
        currentStreak: 0,
        longestStreak,
        totalGoalDays,
        totalTargetDays,
        totalSickDays,
      };
    }
  } else {
    cursor = addDays(currentStudyDate, -1);
  }

  let guard = 0;
  while (cursor >= earliest && guard < 2000) {
    const r = finalized.get(cursor);
    if (!r) break;
    if (r.isSickDay) {
      cursor = addDays(cursor, -1);
      guard++;
      continue;
    }
    if (r.totalRecordedMs >= minMs) {
      currentStreak += 1;
      cursor = addDays(cursor, -1);
    } else {
      break;
    }
    guard++;
  }

  return {
    currentStreak,
    longestStreak,
    totalGoalDays,
    totalTargetDays,
    totalSickDays,
  };
}

export function computeOverallAnalytics(
  reports: DailyReport[],
  subjects: Subject[],
  settings: AppSettings,
  startDate: string,
  endDate: string,
  currentStudyDate: string
): OverallAnalytics {
  const finalizedMap = getFinalizedReportsMap(reports);
  const allReportsMap = getAllReportsMap(reports);
  const effectiveEnd = endDate > currentStudyDate ? currentStudyDate : endDate;
  const dates = getDateRangeList(
    startDate,
    effectiveEnd >= startDate ? effectiveEnd : startDate
  );

  const minMs = settings.minDailyHours * 3600000;
  const targetMs = settings.targetDailyHours * 3600000;

  let totalMs = 0;
  let sickDaysCount = 0;
  let activeStudyDays = 0;
  let goalAchievedDays = 0;
  let targetAchievedDays = 0;
  let highestDay: { studyDate: string; ms: number } | null = null;
  let lowestDay: { studyDate: string; ms: number } | null = null;

  const subjectTotals = new Map<string, number>();
  for (const s of subjects) {
    subjectTotals.set(s.id, 0);
  }

  const dailySeries = dates.map((studyDate) => {
    const fin = finalizedMap.get(studyDate);
    const anyRep = allReportsMap.get(studyDate);
    const bySubjectHours: Record<string, number> = {};

    if (fin) {
      totalMs += fin.totalRecordedMs;
      for (const entry of fin.entries) {
        subjectTotals.set(
          entry.subjectId,
          (subjectTotals.get(entry.subjectId) ?? 0) + entry.recordedMs
        );
        bySubjectHours[entry.subjectId] =
          (bySubjectHours[entry.subjectId] ?? 0) +
          Number(msToHours(entry.recordedMs).toFixed(2));
      }

      if (fin.isSickDay) {
        sickDaysCount += 1;
      } else {
        if (fin.totalRecordedMs > 0) {
          activeStudyDays += 1;
          if (!highestDay || fin.totalRecordedMs > highestDay.ms) {
            highestDay = { studyDate, ms: fin.totalRecordedMs };
          }
          if (!lowestDay || fin.totalRecordedMs < lowestDay.ms) {
            lowestDay = { studyDate, ms: fin.totalRecordedMs };
          }
        }
        if (fin.totalRecordedMs >= minMs) goalAchievedDays += 1;
        if (fin.totalRecordedMs >= targetMs) targetAchievedDays += 1;
      }
    }

    return {
      studyDate,
      hours: fin ? Number(msToHours(fin.totalRecordedMs).toFixed(2)) : 0,
      targetHours: settings.targetDailyHours,
      minHours: settings.minDailyHours,
      isSickDay: fin?.isSickDay ?? anyRep?.isSickDay ?? false,
      isFinalized: Boolean(fin),
      status: fin ? 'finalized' : anyRep?.status ?? 'pending',
      bySubjectHours,
    };
  });

  const effectiveCalendarDays = Math.max(1, dates.length - sickDaysCount);
  const calendarDayAverageMs = totalMs / effectiveCalendarDays;
  const activeDayAverageMs = activeStudyDays > 0 ? totalMs / activeStudyDays : 0;
  const goalCompletionPct =
    effectiveCalendarDays > 0
      ? Math.round((goalAchievedDays / effectiveCalendarDays) * 100)
      : 0;

  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const subjectBreakdown = Array.from(subjectTotals.entries())
    .map(([subjectId, subMs]) => {
      const sub = subjectMap.get(subjectId);
      return {
        subjectId,
        name: sub?.name ?? 'Removed Subject',
        color: sub?.color ?? '#64748b',
        totalMs: subMs,
        sharePct: totalMs > 0 ? Math.round((subMs / totalMs) * 100) : 0,
        weeklyTargetMinutes: sub?.weeklyTargetMinutes ?? 0,
      };
    })
    .filter((item) => item.totalMs > 0 || !subjectMap.get(item.subjectId)?.archived)
    .sort((a, b) => b.totalMs - a.totalMs);

  const streaks = computeStreaks(reports, settings, currentStudyDate);

  return {
    totalMs,
    calendarDayAverageMs,
    activeDayAverageMs,
    effectiveCalendarDays,
    activeStudyDays,
    sickDaysCount,
    goalAchievedDays,
    targetAchievedDays,
    goalCompletionPct,
    highestDay,
    lowestDay,
    streaks,
    dailySeries,
    subjectBreakdown,
  };
}

export function computeSubjectAnalytics(
  subject: Subject,
  reports: DailyReport[],
  sessions: StudySession[],
  startDate: string,
  endDate: string,
  currentStudyDate: string
): SubjectAnalytics {
  const finalizedMap = getFinalizedReportsMap(reports);
  const effectiveEnd = endDate > currentStudyDate ? currentStudyDate : endDate;
  const dates = getDateRangeList(
    startDate,
    effectiveEnd >= startDate ? effectiveEnd : startDate
  );

  let totalMs = 0;
  let activeDays = 0;
  let sickDays = 0;
  let highestDay: { studyDate: string; ms: number } | null = null;
  let lowestDay: { studyDate: string; ms: number } | null = null;

  const trendSeries = dates.map((studyDate) => {
    const fin = finalizedMap.get(studyDate);
    if (fin?.isSickDay) {
      sickDays += 1;
    }
    const ms =
      fin?.entries
        .filter((e) => e.subjectId === subject.id)
        .reduce((sum, e) => sum + e.recordedMs, 0) ?? 0;

    if (ms > 0) {
      totalMs += ms;
      if (!fin?.isSickDay) {
        activeDays += 1;
        if (!highestDay || ms > highestDay.ms) highestDay = { studyDate, ms };
        if (!lowestDay || ms < lowestDay.ms) lowestDay = { studyDate, ms };
      }
    }
    return {
      studyDate,
      hours: Number(msToHours(ms).toFixed(2)),
    };
  });

  const finalizedDatesSet = new Set(
    dates.filter((d) => finalizedMap.has(d))
  );
  const sessionCount = sessions.filter(
    (s) => s.subjectId === subject.id && finalizedDatesSet.has(s.studyDate)
  ).length;

  const effectiveDays = Math.max(1, dates.length - sickDays);
  const weeksInRange = Math.max(1, effectiveDays / 7);
  const monthsInRange = Math.max(1, effectiveDays / 30);

  return {
    subjectId: subject.id,
    subjectName: subject.name,
    color: subject.color,
    totalMs,
    calendarDailyAvgMs: totalMs / effectiveDays,
    activeDailyAvgMs: activeDays > 0 ? totalMs / activeDays : 0,
    weeklyAvgMs: totalMs / weeksInRange,
    monthlyAvgMs: totalMs / monthsInRange,
    activeDays,
    sessionCount,
    highestDay,
    lowestDay,
    consistencyPct: Math.round((activeDays / effectiveDays) * 100),
    trendSeries,
  };
}

export function computeWeeklyReview(
  reports: DailyReport[],
  subjects: Subject[],
  settings: AppSettings,
  referenceDate: string,
  currentStudyDate: string
): WeeklyReviewSummary {
  const { startDate, endDate } = getWeekBounds(referenceDate);
  const overall = computeOverallAnalytics(
    reports,
    subjects,
    settings,
    startDate,
    endDate,
    currentStudyDate
  );

  const activeSubjects = subjects.filter((s) => !s.archived);
  const totalsBySubject = new Map<string, number>();
  for (const b of overall.subjectBreakdown) {
    totalsBySubject.set(b.subjectId, b.totalMs);
  }

  const ranked = activeSubjects
    .map((s) => ({
      id: s.id,
      name: s.name,
      color: s.color,
      ms: totalsBySubject.get(s.id) ?? 0,
    }))
    .sort((a, b) => b.ms - a.ms);

  const strongestSubject = ranked.length > 0 && ranked[0].ms > 0 ? ranked[0] : null;
  const weakestSubject = ranked.length > 1 ? ranked[ranked.length - 1] : null;

  const plannedVsActual = activeSubjects.map((s) => {
    const actualMs = totalsBySubject.get(s.id) ?? 0;
    const actualMinutes = Math.round(actualMs / 60000);
    const plannedMinutes = s.weeklyTargetMinutes || 0;
    const completionPct =
      plannedMinutes > 0
        ? Math.min(200, Math.round((actualMinutes / plannedMinutes) * 100))
        : actualMinutes > 0
          ? 100
          : 0;
    return {
      subjectId: s.id,
      name: s.name,
      color: s.color,
      plannedMinutes,
      actualMinutes,
      completionPct,
    };
  });

  const weeklyTargetMs = settings.weeklyTargetHours * 3600000;
  const completionPct =
    weeklyTargetMs > 0
      ? Math.min(200, Math.round((overall.totalMs / weeklyTargetMs) * 100))
      : 0;

  return {
    weekStart: startDate,
    weekEnd: endDate,
    totalMs: overall.totalMs,
    weeklyTargetMs,
    completionPct,
    calendarDailyAvgMs: overall.calendarDayAverageMs,
    activeDailyAvgMs: overall.activeDayAverageMs,
    activeDays: overall.activeStudyDays,
    goalDays: overall.goalAchievedDays,
    sickDays: overall.sickDaysCount,
    strongestSubject,
    weakestSubject,
    plannedVsActual,
  };
}

/**
 * Computes ATC Flight Milestones strictly from finalized reports.
 * Walks finalized reports chronologically to determine exact completion dates
 * and recalculates cleanly whenever reports are edited or unmarked.
 */
export function computeMilestonesSummary(
  reports: DailyReport[],
  subjects: Subject[],
  settings: AppSettings,
  currentStudyDate: string
): MilestonesSummary {
  const finalizedMap = getFinalizedReportsMap(reports);
  const finalizedDates = Array.from(finalizedMap.keys()).sort();
  const streaks = computeStreaks(reports, settings, currentStudyDate);

  const subjectIdToName = new Map(subjects.map((s) => [s.id, s.name]));
  const minDailyHours = settings.minDailyHours;

  let cumulativeHours = 0;
  let maxDayHours = 0;
  let finalizedActiveDays = 0;
  let maxWeekHours = 0;
  let maxWeekMinDays = 0;
  let maxAnySubjectHours = 0;

  const subjectHoursMap = new Map<string, number>();
  const weeklyHoursMap = new Map<string, number>();
  const weeklyMinDaysMap = new Map<string, number>();
  const completedDateMap = new Map<string, string>();

  const markCompleted = (id: string, date: string) => {
    if (!completedDateMap.has(id)) {
      completedDateMap.set(id, date);
    }
  };

  // Walk calendar span from earliest finalized date to detect exact 7-day streak completion date
  if (finalizedDates.length > 0) {
    const earliest = finalizedDates[0];
    const latest = finalizedDates[finalizedDates.length - 1];
    const allSpan = getDateRangeList(earliest, latest);
    let runningStreak = 0;

    for (const d of allSpan) {
      const r = finalizedMap.get(d);
      if (!r) {
        runningStreak = 0;
        continue;
      }
      const dayHours = msToHours(r.totalRecordedMs);

      if (r.isSickDay) {
        // Sick day preserves streak continuity & still credits any recorded study hours toward lifetime/subject totals
        if (dayHours > 0) {
          finalizedActiveDays += 1;
          markCompleted('first-clearance', d);
        }
        cumulativeHours += dayHours;
        if (cumulativeHours >= 25) markCompleted('lifetime-25', d);
        if (cumulativeHours >= 100) markCompleted('lifetime-100', d);
        if (cumulativeHours >= 250) markCompleted('lifetime-250', d);
        if (cumulativeHours >= 500) markCompleted('lifetime-500', d);
        if (cumulativeHours >= 1000) markCompleted('lifetime-1000', d);

        const { startDate: wkStart } = getWeekBounds(d);
        const nextWkHours = (weeklyHoursMap.get(wkStart) ?? 0) + dayHours;
        weeklyHoursMap.set(wkStart, nextWkHours);
        if (nextWkHours > maxWeekHours) maxWeekHours = nextWkHours;
        if (nextWkHours >= settings.weeklyTargetHours) {
          markCompleted('weekly-controller', d);
        }

        for (const entry of r.entries) {
          const name = (
            subjectIdToName.get(entry.subjectId) ?? entry.subjectNameSnapshot
          )
            .trim()
            .toLowerCase();
          const nextSubHrs =
            (subjectHoursMap.get(name) ?? 0) + msToHours(entry.recordedMs);
          subjectHoursMap.set(name, nextSubHrs);
          if (nextSubHrs > maxAnySubjectHours) maxAnySubjectHours = nextSubHrs;
          if (name === 'physics' && nextSubHrs >= 100) {
            markCompleted('subject-physics-100', d);
          }
          if (name === 'mathematics' && nextSubHrs >= 100) {
            markCompleted('subject-math-100', d);
          }
          if (name === 'english' && nextSubHrs >= 50) {
            markCompleted('subject-english-50', d);
          }
          if (nextSubHrs >= 100) {
            markCompleted('subject-mastery-100', d);
          }
        }
        continue;
      }
      if (dayHours > 0) {
        finalizedActiveDays += 1;
        markCompleted('first-clearance', d);
      }
      if (dayHours > maxDayHours) maxDayHours = dayHours;
      if (dayHours >= 6) markCompleted('minimum-clearance', d);
      if (dayHours >= 9) markCompleted('full-flight', d);

      cumulativeHours += dayHours;
      if (cumulativeHours >= 25) markCompleted('lifetime-25', d);
      if (cumulativeHours >= 100) markCompleted('lifetime-100', d);
      if (cumulativeHours >= 250) markCompleted('lifetime-250', d);
      if (cumulativeHours >= 500) markCompleted('lifetime-500', d);
      if (cumulativeHours >= 1000) markCompleted('lifetime-1000', d);

      if (dayHours >= minDailyHours) {
        runningStreak += 1;
        if (runningStreak >= 7) {
          markCompleted('seven-day-runway', d);
        }
      } else {
        runningStreak = 0;
      }

      const { startDate: wkStart } = getWeekBounds(d);
      const nextWkHours = (weeklyHoursMap.get(wkStart) ?? 0) + dayHours;
      weeklyHoursMap.set(wkStart, nextWkHours);
      if (nextWkHours > maxWeekHours) maxWeekHours = nextWkHours;
      if (nextWkHours >= settings.weeklyTargetHours) {
        markCompleted('weekly-controller', d);
      }

      if (dayHours >= minDailyHours) {
        const nextWkDays = (weeklyMinDaysMap.get(wkStart) ?? 0) + 1;
        weeklyMinDaysMap.set(wkStart, nextWkDays);
        if (nextWkDays > maxWeekMinDays) maxWeekMinDays = nextWkDays;
        if (nextWkDays >= 5) {
          markCompleted('consistent-operations', d);
        }
      }

      for (const entry of r.entries) {
        const name = (
          subjectIdToName.get(entry.subjectId) ?? entry.subjectNameSnapshot
        )
          .trim()
          .toLowerCase();
        const nextSubHrs =
          (subjectHoursMap.get(name) ?? 0) + msToHours(entry.recordedMs);
        subjectHoursMap.set(name, nextSubHrs);
        if (nextSubHrs > maxAnySubjectHours) maxAnySubjectHours = nextSubHrs;
        if (name === 'physics' && nextSubHrs >= 100) {
          markCompleted('subject-physics-100', d);
        }
        if (name === 'mathematics' && nextSubHrs >= 100) {
          markCompleted('subject-math-100', d);
        }
        if (name === 'english' && nextSubHrs >= 50) {
          markCompleted('subject-english-50', d);
        }
        if (nextSubHrs >= 100) {
          markCompleted('subject-mastery-100', d);
        }
      }
    }
  }

  const milestones: MilestoneProgressItem[] = MILESTONE_DEFINITIONS.map(
    (def) => {
      let currentValue = 0;
      let targetValue = def.targetValue;

      switch (def.id) {
        case 'first-clearance':
          currentValue = finalizedActiveDays > 0 ? 1 : 0;
          break;
        case 'minimum-clearance':
        case 'full-flight':
          currentValue = Number(maxDayHours.toFixed(1));
          break;
        case 'weekly-controller':
          targetValue = settings.weeklyTargetHours;
          currentValue = Number(maxWeekHours.toFixed(1));
          break;
        case 'consistent-operations':
          currentValue = maxWeekMinDays;
          break;
        case 'seven-day-runway':
          currentValue = streaks.longestStreak;
          break;
        case 'subject-physics-100':
          currentValue = Number((subjectHoursMap.get('physics') ?? 0).toFixed(1));
          break;
        case 'subject-math-100':
          currentValue = Number(
            (subjectHoursMap.get('mathematics') ?? 0).toFixed(1)
          );
          break;
        case 'subject-english-50':
          currentValue = Number((subjectHoursMap.get('english') ?? 0).toFixed(1));
          break;
        case 'subject-mastery-100':
          currentValue = Number(maxAnySubjectHours.toFixed(1));
          break;
        default:
          currentValue = Number(cumulativeHours.toFixed(1));
          break;
      }

      const unlocked = completedDateMap.has(def.id) && currentValue >= targetValue;
      const progressPct =
        targetValue > 0
          ? Math.min(100, Math.round((currentValue / targetValue) * 100))
          : 0;

      return {
        ...def,
        targetValue,
        currentValue,
        progressPct,
        unlocked,
        completedDate: unlocked ? completedDateMap.get(def.id) : undefined,
      };
    }
  );

  const unlockedCount = milestones.filter((m) => m.unlocked).length;
  const nextMilestone =
    milestones
      .filter((m) => !m.unlocked)
      .sort((a, b) => b.progressPct - a.progressPct)[0] ?? null;

  return {
    milestones,
    unlockedCount,
    totalCount: milestones.length,
    totalFinalizedHours: Number(cumulativeHours.toFixed(1)),
    nextMilestone,
  };
}

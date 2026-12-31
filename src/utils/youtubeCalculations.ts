/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  Employee,
  YouTubeEmployeeConfig,
  YouTubeProductionEntry,
  YouTubeProductivitySummary,
  YouTubeScheduleOption,
} from '../types';

/**
 * Checks if an employee or department belongs strictly to the YouTube Automation department.
 */
export function isYouTubeDepartment(departmentId?: string, departmentName?: string): boolean {
  if (
    departmentId === 'dept-youtube' ||
    departmentId === 'dept-shujabad-yt' ||
    departmentId === 'dept-multan-yt'
  ) {
    return true;
  }
  if (departmentId && departmentId.toLowerCase().includes('youtube')) return true;
  if (departmentName && departmentName.toLowerCase().includes('youtube')) return true;
  return false;
}

/**
 * Calculates YouTube Automation productivity metrics and salary breakdown.
 *
 * Rules:
 * - Rate is calculated internally using Monthly Base Salary / Monthly Target Minutes.
 * - Below 100% target: proportionately reduced salary.
 * - At 100% target: full monthly base salary paid.
 * - Above 100% target: full base salary + extra minutes as productivity bonus.
 * - Rate and division details are kept internal and never exposed to workers.
 */
export function calculateYouTubeProductivity(
  employee: Employee,
  month: string, // "YYYY-MM"
  entries: YouTubeProductionEntry[] | Record<string, YouTubeProductionEntry> | undefined,
  config?: YouTubeEmployeeConfig
): YouTubeProductivitySummary {
  const targetMinutes = config?.targetMinutes && config.targetMinutes > 0 ? config.targetMinutes : 150;
  const monthlyBaseSalary = Math.max(0, employee.monthlySalary || 0);

  // Deterministic unique record key per employee per payroll month
  const recordKey = `${employee.id}_${month}`;
  let singleEntry: YouTubeProductionEntry | undefined;

  if (entries) {
    if (Array.isArray(entries)) {
      const filtered = entries.filter((e) => e.employeeId === employee.id && e.month === month);
      singleEntry = filtered.find((e) => e.id === recordKey) || filtered[filtered.length - 1];
    } else {
      singleEntry = entries[recordKey] || Object.values(entries).find((e) => e.employeeId === employee.id && e.month === month);
    }
  }

  // Exactly ONE current monthly completed-minutes value (never sum/accumulate entries)
  const completedMinutes = singleEntry ? Math.max(0, Number(singleEntry.minutes) || 0) : 0;

  // Internal per-minute rate: Base Salary / Target Minutes
  const internalPerMinuteRate = targetMinutes > 0 ? monthlyBaseSalary / targetMinutes : 0;

  let calculatedSalary = 0;
  let remainingMinutes = 0;
  let extraMinutes = 0;
  let extraMinutesBonus = 0;

  if (completedMinutes <= targetMinutes) {
    // Proportional salary earned up to target
    calculatedSalary = targetMinutes > 0
      ? Math.round((completedMinutes / targetMinutes) * monthlyBaseSalary * 100) / 100
      : 0;
    remainingMinutes = Math.max(0, targetMinutes - completedMinutes);
    extraMinutes = 0;
    extraMinutesBonus = 0;
  } else {
    // 100% target reached/exceeded: full base salary + extra minutes bonus
    calculatedSalary = monthlyBaseSalary;
    remainingMinutes = 0;
    extraMinutes = completedMinutes - targetMinutes;
    extraMinutesBonus = Math.round(extraMinutes * internalPerMinuteRate * 100) / 100;
  }

  const completionPercentage = targetMinutes > 0
    ? Math.round((completedMinutes / targetMinutes) * 1000) / 10
    : 0;

  const totalProductivityEarnings = Math.round((calculatedSalary + extraMinutesBonus) * 100) / 100;

  return {
    employeeId: employee.id,
    month,
    targetMinutes,
    completedMinutes,
    remainingMinutes,
    completionPercentage,
    calculatedSalary,
    extraMinutes,
    extraMinutesBonus,
    totalProductivityEarnings,
    internalPerMinuteRate,
    entriesCount: singleEntry ? 1 : 0,
    currentEntry: singleEntry,
  };
}

/**
 * Returns suggested period labels for the Owner's selected update schedule.
 */
export function getRecommendedPeriodsForSchedule(
  schedule: YouTubeScheduleOption
): string[] {
  switch (schedule) {
    case 'weekly':
      return [
        'Week 1 (1st - 7th)',
        'Week 2 (8th - 14th)',
        'Week 3 (15th - 21st)',
        'Week 4 (22nd - 28th)',
        'Week 5 (29th - End of Month)',
      ];
    case 'fortnightly':
      return [
        '1st Fortnight (1st - 15th)',
        '2nd Fortnight (16th - End of Month)',
      ];
    case 'monthly':
    default:
      return ['Full Monthly Production Review'];
  }
}

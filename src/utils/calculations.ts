/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AttendanceRecord,
  AttendanceStatus,
  CalculatedPayrollRecord,
  Department,
  Employee,
  EmployeeMonthlySnapshotDoc,
  EmployeePayrollSummary,
  MonthlyLeaveRecord,
  MonthlyMinutesRecord,
  MonthlyPayrollLock,
  OfficeSettings,
  SalaryAdjustment,
  SalaryCalculationRules,
  SalaryPayment,
  SalaryPaymentStatus,
  StaffTargetConfig,
  YouTubeEmployeeConfig,
  YouTubeProductionEntry,
} from '../types';
import { getDatesForMonth, getDayOfWeekName, getDayOfWeekShort, isWeekendDay } from './dateUtils';
import { getEffectiveShiftForEmployee, isShujabadDepartment } from './departmentRules';
import { isYouTubeDepartment } from './youtubeCalculations';

const ZERO_DEFAULT_RULES: SalaryCalculationRules = {
  extraMinuteBonusRate: 0,
  shortageMinuteDeductionRate: 0,
  lateDeductionMode: 'fixed_per_late',
  lateDeductionRate: 0,
  lateGracePeriodMinutes: 15,
  absenceDeductionMode: 'fixed_amount',
  absenceDeductionAmount: 0,
  halfDayDeductionAmount: 0,
  defaultMonthlyTargetMinutes: 0,
  ratesConfiguredByOwner: false,
};

function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/**
 * Safely migrates any legacy checkpoint-based MonthlyMinutesRecord
 * (`period1CompletedMinutes` + `period2CompletedMinutes`) into a single unified
 * `completedMinutes` monthly total without losing any previously entered minutes.
 */
export function normalizeMonthlyMinutesRecord(
  raw: unknown,
  fallbackId?: string
): MonthlyMinutesRecord {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = String(src.id || fallbackId || '');
  let employeeId = String(src.employeeId || '');
  let month = String(src.month || '');

  if ((!employeeId || !month) && id.includes('_')) {
    const lastUnderscore = id.lastIndexOf('_');
    if (lastUnderscore > 0) {
      employeeId = employeeId || id.slice(0, lastUnderscore);
      month = month || id.slice(lastUnderscore + 1);
    }
  }

  const directRaw = Number(src.completedMinutes);
  const legacyP1 = Number(src.period1CompletedMinutes);
  const legacyP2 = Number(src.period2CompletedMinutes);
  const legacySum =
    (Number.isFinite(legacyP1) && legacyP1 > 0 ? legacyP1 : 0) +
    (Number.isFinite(legacyP2) && legacyP2 > 0 ? legacyP2 : 0);

  const completedMinutes =
    Number.isFinite(directRaw) && directRaw > 0
      ? Math.round(directRaw)
      : legacySum > 0
      ? Math.round(legacySum)
      : Math.max(0, Math.round(Number.isFinite(directRaw) ? directRaw : 0));

  return {
    id: id || `${employeeId}_${month}`,
    employeeId,
    departmentId: String(src.departmentId || ''),
    month,
    completedMinutes,
    notes: typeof src.notes === 'string' ? src.notes : '',
    updatedAt:
      typeof src.updatedAt === 'string' && src.updatedAt
        ? src.updatedAt
        : new Date().toISOString(),
    updatedBy:
      typeof src.updatedBy === 'string' && src.updatedBy ? src.updatedBy : 'System',
  };
}

/**
 * Removes duplicates and excludes Saturday and Sunday from leave dates.
 */
export function filterWeekdayLeaveDates(dates?: string[]): string[] {
  if (!Array.isArray(dates) || dates.length === 0) return [];
  const unique = new Set<string>();
  dates.forEach((d) => {
    const clean = String(d || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(clean) && !isWeekendDay(clean)) {
      unique.add(clean);
    }
  });
  return Array.from(unique).sort();
}

/**
 * Normalizes a MonthlyLeaveRecord safely while enforcing Sat/Sun exclusion when leaveDates are present.
 */
export function normalizeMonthlyLeaveRecord(
  raw: unknown,
  fallbackId?: string
): MonthlyLeaveRecord {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const id = String(src.id || fallbackId || '');
  let employeeId = String(src.employeeId || '');
  let month = String(src.month || '');

  if ((!employeeId || !month) && id.includes('_')) {
    const lastUnderscore = id.lastIndexOf('_');
    if (lastUnderscore > 0) {
      employeeId = employeeId || id.slice(0, lastUnderscore);
      month = month || id.slice(lastUnderscore + 1);
    }
  }

  const hasLeaveDates = Array.isArray(src.leaveDates) && src.leaveDates.length > 0;
  const weekdayDates = hasLeaveDates ? filterWeekdayLeaveDates(src.leaveDates as string[]) : [];
  const rawLeaveDays = Number(src.leaveDays);
  const leaveDays = hasLeaveDates
    ? weekdayDates.length
    : Number.isFinite(rawLeaveDays) && rawLeaveDays > 0
      ? round2(rawLeaveDays)
      : 0;

  const rec: MonthlyLeaveRecord = {
    id: id || `${employeeId}_${month}`,
    employeeId,
    departmentId: String(src.departmentId || ''),
    month,
    leaveDays,
    notes: typeof src.notes === 'string' ? src.notes : '',
    updatedAt:
      typeof src.updatedAt === 'string' && src.updatedAt
        ? src.updatedAt
        : new Date().toISOString(),
    updatedBy:
      typeof src.updatedBy === 'string' && src.updatedBy ? src.updatedBy : 'System',
  };

  if (weekdayDates.length > 0) {
    rec.leaveDates = weekdayDates;
  }
  if (typeof src.linkedUid === 'string' && src.linkedUid.trim()) {
    rec.linkedUid = src.linkedUid.trim();
  }

  return rec;
}

/**
 * Calculates Leave Salary Deduction for monthly extra leave days (Saturday & Sunday already excluded).
 * Uses Owner's fixed per-day override only when mode === 'fixed_amount' and amount > 0;
 * otherwise prorates Monthly Basic Salary / calculationBasisDays (default 30).
 */
export function calculateMonthlyLeaveDeduction(
  basicSalary: number,
  leaveDays: number,
  settings: OfficeSettings,
  salaryRules?: SalaryCalculationRules
): number {
  const cleanBasic = Math.max(0, Number(basicSalary) || 0);
  const cleanLeaveDays = Math.max(0, Number(leaveDays) || 0);
  if (cleanLeaveDays <= 0) return 0;

  const rules = salaryRules || ZERO_DEFAULT_RULES;
  const calculationBasisDays = settings.calculationBasisDays > 0 ? settings.calculationBasisDays : 30;
  const fixedAmount = Number(rules.absenceDeductionAmount) || 0;

  if (rules.absenceDeductionMode === 'fixed_amount' && fixedAmount > 0) {
    return round2(cleanLeaveDays * fixedAmount);
  }

  return round2(cleanLeaveDays * (cleanBasic / calculationBasisDays));
}

export function computeWorkerPaymentTotals(
  salaryPayments: SalaryPayment[] | undefined,
  employeeId: string,
  month: string,
  estimatedPayableSalary: number
): { paidAmount: number; remainingPayableBalance: number } {
  const paidAmount = round2(
    (salaryPayments || [])
      .filter((p) => p.employeeId === employeeId && p.month === month && p.status === 'paid')
      .reduce((sum, p) => sum + (Number(p.paidAmount) || 0), 0)
  );
  const remainingPayableBalance = Math.max(0, round2((Number(estimatedPayableSalary) || 0) - paidAmount));
  return { paidAmount, remainingPayableBalance };
}

/**
 * Shared deterministic monthly attendance grid builder used across all modules
 * (AppContext, Payroll Console, Employees Ledger, Employee Portal, Reports, Batch Recalc)
 * so every screen feeds the exact same attendance day-grid into calculateMonthlyEmployeePayroll.
 */
export function buildMonthAttendanceRecordsForEmployee(
  employee: Employee,
  month: string,
  attendanceMap: Record<string, AttendanceRecord> | undefined,
  departments?: Department[],
  specialWorkingDates?: Record<string, boolean>,
  departmentName?: string
): AttendanceRecord[] {
  const monthDates = getDatesForMonth(month);
  const empIsShujabad = isShujabadDepartment(employee.departmentId, departmentName, departments);
  const map = attendanceMap || {};

  return monthDates.map((date) => {
    const recordId = `${employee.id}_${date}`;
    const existing = map[recordId];
    if (existing) return existing;

    const isWeekend = isWeekendDay(date);
    const isSpecialWork = specialWorkingDates?.[date] === true;

    if (!empIsShujabad && isWeekend && !isSpecialWork) {
      return {
        id: recordId,
        employeeId: employee.id,
        departmentId: employee.departmentId,
        date,
        dayName: getDayOfWeekName(date),
        status: 'weekly_off' as AttendanceStatus,
        checkInTime: null,
        checkOutTime: null,
        actualLateMinutes: 0,
        chargeableLateMinutes: 0,
        actualEarlyMinutes: 0,
        chargeableEarlyMinutes: 0,
        overtimeMinutes: 0,
        lateDeduction: 0,
        earlyDeduction: 0,
        absenceDeduction: 0,
        halfDayDeduction: 0,
        unpaidLeaveDeduction: 0,
        totalDeduction: 0,
        overtimeEarnings: 0,
        deductionReason: 'Weekly Holiday (Saturday/Sunday - Rs. 0 deduction)',
        updatedAt: '',
        updatedBy: 'System (Weekly Off)',
      };
    }

    return {
      id: recordId,
      employeeId: employee.id,
      departmentId: employee.departmentId,
      date,
      dayName: getDayOfWeekName(date),
      status: 'not_marked' as AttendanceStatus,
      checkInTime: null,
      checkOutTime: null,
      actualLateMinutes: 0,
      chargeableLateMinutes: 0,
      actualEarlyMinutes: 0,
      chargeableEarlyMinutes: 0,
      overtimeMinutes: 0,
      lateDeduction: 0,
      earlyDeduction: 0,
      absenceDeduction: 0,
      halfDayDeduction: 0,
      unpaidLeaveDeduction: 0,
      totalDeduction: 0,
      overtimeEarnings: 0,
      deductionReason: 'Unmarked (No deduction applied)',
      updatedAt: '',
      updatedBy: '',
    };
  });
}

/**
 * Dynamic Salary & Automatic Extra Minutes Formula (All 4 Departments, Workers & Dept Admins):
 * - Per Minute Rate = Monthly Basic Salary / Target Minutes
 * - Eligible Base Minutes = MIN(Completed Minutes, Target Minutes)
 * - Earned Basic Salary = Monthly Basic Salary * (Eligible Base Minutes / Target Minutes)
 * - Shortage Salary Reduction = MAX(0, Monthly Basic Salary - Earned Basic Salary)
 * - Extra Minutes = MAX(0, Completed Minutes - Target Minutes)
 * - Extra Minutes Bonus = Extra Minutes * Per Minute Rate
 */
export function calculateAutomaticExtraMinutesBonus(
  basicSalary: number,
  targetMinutes: number,
  completedMinutes: number
): {
  targetMinutes: number;
  completedMinutes: number;
  eligibleBaseMinutes: number;
  earnedBasicSalary: number;
  shortageSalaryReduction: number;
  extraMinutes: number;
  shortageMinutes: number;
  perMinuteRate: number;
  rawPerMinuteRate: number;
  extraMinuteBonus: number;
} {
  const cleanSalary = Math.max(0, Number(basicSalary) || 0);
  const cleanTarget = Math.max(0, Math.round(Number(targetMinutes) || 0));
  const cleanCompleted = Math.max(0, Math.round(Number(completedMinutes) || 0));

  const eligibleBaseMinutes = cleanTarget > 0 ? Math.min(cleanCompleted, cleanTarget) : 0;
  const earnedBasicSalary =
    cleanTarget > 0 ? round2(cleanSalary * (eligibleBaseMinutes / cleanTarget)) : round2(cleanSalary);
  const shortageSalaryReduction = round2(Math.max(0, cleanSalary - earnedBasicSalary));

  const extraMinutes = cleanTarget > 0 ? Math.max(0, cleanCompleted - cleanTarget) : 0;
  const shortageMinutes = cleanTarget > 0 ? Math.max(0, cleanTarget - cleanCompleted) : 0;
  const rawPerMinuteRate = cleanTarget > 0 && cleanSalary > 0 ? cleanSalary / cleanTarget : 0;
  const perMinuteRate = round2(rawPerMinuteRate);
  const extraMinuteBonus =
    extraMinutes > 0 && rawPerMinuteRate > 0 ? round2(extraMinutes * rawPerMinuteRate) : 0;

  return {
    targetMinutes: cleanTarget,
    completedMinutes: cleanCompleted,
    eligibleBaseMinutes,
    earnedBasicSalary,
    shortageSalaryReduction,
    extraMinutes,
    shortageMinutes,
    perMinuteRate,
    rawPerMinuteRate,
    extraMinuteBonus,
  };
}

/**
 * Parses "HH:mm" time string into total minutes from start of day (00:00)
 */
export function timeToMinutes(timeStr: string): number {
  if (!timeStr) return 0;
  const [hours, minutes] = timeStr.split(':').map((val) => parseInt(val, 10));
  if (isNaN(hours) || isNaN(minutes)) return 0;
  return hours * 60 + minutes;
}

/**
 * Calculates late, early, absence, half-day, and unpaid leave deductions for a single day attendance record
 * using Owner-configured SalaryCalculationRules (zero assumed non-zero rates when unconfigured).
 */
export function calculateAttendanceRecordDeductions(
  employee: Employee,
  status: AttendanceStatus,
  checkInTime: string | null,
  checkOutTime: string | null,
  settings: OfficeSettings,
  salaryRules?: SalaryCalculationRules,
  manualLateMinutes?: number,
  departmentName?: string
): {
  actualLateMinutes: number;
  chargeableLateMinutes: number;
  actualEarlyMinutes: number;
  chargeableEarlyMinutes: number;
  overtimeMinutes: number;
  lateDeduction: number;
  earlyDeduction: number;
  absenceDeduction: number;
  halfDayDeduction: number;
  unpaidLeaveDeduction: number;
  totalDeduction: number;
  overtimeEarnings: number;
  deductionReason: string;
} {
  const rules = salaryRules || ZERO_DEFAULT_RULES;
  const calculationBasisDays = settings.calculationBasisDays > 0 ? settings.calculationBasisDays : 30;
  const effectiveSettings =
    settings.shujabadBreakDurationMinutes !== undefined || rules.shujabadBreakDurationMinutes === undefined
      ? settings
      : { ...settings, shujabadBreakDurationMinutes: rules.shujabadBreakDurationMinutes };
  const effectiveShift = getEffectiveShiftForEmployee(employee, effectiveSettings, undefined, departmentName);
  const workingHours = effectiveShift.dailyWorkingHours;
  const lateGracePeriod =
    rules.lateGracePeriodMinutes >= 0
      ? rules.lateGracePeriodMinutes
      : settings.lateGracePeriodMinutes >= 0
        ? settings.lateGracePeriodMinutes
        : 15;
  const earlyGracePeriod =
    settings.earlyDepartureGracePeriodMinutes >= 0 ? settings.earlyDepartureGracePeriodMinutes : 0;
  const overtimeMultiplier = settings.overtimeMultiplier > 0 ? settings.overtimeMultiplier : 1.25;

  const dailyRate = (employee.monthlySalary || 0) / calculationBasisDays;
  const hourlyRate = dailyRate / workingHours;
  const perMinuteRate = hourlyRate / 60;

  let actualLateMinutes = 0;
  let chargeableLateMinutes = 0;
  let actualEarlyMinutes = 0;
  let chargeableEarlyMinutes = 0;
  let overtimeMinutes = 0;

  let lateDeduction = 0;
  let earlyDeduction = 0;
  let absenceDeduction = 0;
  let halfDayDeduction = 0;
  let unpaidLeaveDeduction = 0;
  let overtimeEarnings = 0;
  let deductionReason = 'None';

  const shiftStartMin = timeToMinutes(effectiveShift.shiftStartTime);
  const shiftEndMin = timeToMinutes(effectiveShift.shiftEndTime);

  const computeLateFee = (chargeableMins: number, explicitLateStatus: boolean): number => {
    const rate = Math.max(0, Number(rules.lateDeductionRate) || 0);
    if (rules.lateDeductionMode === 'fixed_per_late') {
      return explicitLateStatus || chargeableMins > 0 ? round2(rate) : 0;
    }
    if (rules.lateDeductionMode === 'per_minute') {
      const rate = Math.max(0, Number(rules.lateDeductionRate) || 0);
      return round2(chargeableMins * rate);
    }
    // 'prorated_basic'
    return round2(chargeableMins * perMinuteRate);
  };

  switch (status) {
    case 'present':
    case 'late':
    case 'special_work':
    case 'half_day': {
      if (checkInTime) {
        const inMin = timeToMinutes(checkInTime);
        if (inMin > shiftStartMin) {
          actualLateMinutes = inMin - shiftStartMin;
          chargeableLateMinutes = Math.max(0, actualLateMinutes - lateGracePeriod);
        }
      }

      if (status === 'late' && (manualLateMinutes || 0) > 0) {
        actualLateMinutes = Math.max(actualLateMinutes, Math.round(manualLateMinutes || 0));
        chargeableLateMinutes = Math.max(0, actualLateMinutes - lateGracePeriod);
      }

      const isExplicitLate = status === 'late';
      lateDeduction = computeLateFee(chargeableLateMinutes, isExplicitLate);

      if (checkOutTime && status !== 'half_day') {
        const outMin = timeToMinutes(checkOutTime);
        if (outMin < shiftEndMin) {
          actualEarlyMinutes = shiftEndMin - outMin;
          chargeableEarlyMinutes = Math.max(0, actualEarlyMinutes - earlyGracePeriod);
          if (rules.lateDeductionMode === 'prorated_basic') {
            earlyDeduction = round2(chargeableEarlyMinutes * perMinuteRate);
          } else if (rules.lateDeductionMode === 'per_minute') {
            earlyDeduction = round2(chargeableEarlyMinutes * Math.max(0, Number(rules.lateDeductionRate) || 0));
          }
        } else if (outMin > shiftEndMin && rules.ratesConfiguredByOwner) {
          overtimeMinutes = outMin - shiftEndMin;
          overtimeEarnings = round2((overtimeMinutes / 60) * hourlyRate * overtimeMultiplier);
        }
      }

      if (status === 'half_day') {
        if (rules.absenceDeductionMode === 'prorated_basic') {
          halfDayDeduction = round2(0.5 * dailyRate);
        } else {
          halfDayDeduction = round2(
            Math.max(0, Number(rules.halfDayDeductionAmount ?? (rules.absenceDeductionAmount || 0) * 0.5) || 0)
          );
        }
      }

      const reasons: string[] = [];
      if (lateDeduction > 0) {
        reasons.push(
          isExplicitLate
            ? `Marked Late: Rs. ${lateDeduction} deduction`
            : `Late arrival (${chargeableLateMinutes}m over grace): Rs. ${lateDeduction} deduction`
        );
      } else if (isExplicitLate) {
        reasons.push('Marked Late (Deduction rate Rs. 0)');
      } else if (actualLateMinutes > 0) {
        reasons.push(`Arrived ${actualLateMinutes}m late (Within ${lateGracePeriod}m grace: Rs. 0 deduction)`);
      }

      if (earlyDeduction > 0) {
        reasons.push(`Early departure (${chargeableEarlyMinutes}m): Rs. ${earlyDeduction}`);
      }
      if (status === 'half_day') {
        reasons.push(`Half-day departure: Rs. ${halfDayDeduction}`);
      }
      if (status === 'special_work') {
        reasons.push('Special Weekend Duty declared by Owner');
      }

      deductionReason = reasons.length > 0 ? reasons.join(' · ') : 'On-Time (Rs. 0 deduction)';
      break;
    }

    case 'absent': {
      absenceDeduction =
        rules.absenceDeductionMode === 'prorated_basic'
          ? round2(dailyRate)
          : round2(Math.max(0, Number(rules.absenceDeductionAmount) || 0));
      deductionReason =
        absenceDeduction > 0
          ? `Full-day absence: Rs. ${absenceDeduction} deducted`
          : 'Full-day absence recorded (Absence rate Rs. 0)';
      break;
    }

    case 'unpaid_leave': {
      unpaidLeaveDeduction =
        rules.absenceDeductionMode === 'prorated_basic'
          ? round2(dailyRate)
          : round2(Math.max(0, Number(rules.absenceDeductionAmount) || 0));
      deductionReason =
        unpaidLeaveDeduction > 0
          ? `Unpaid leave: Rs. ${unpaidLeaveDeduction} deducted`
          : 'Unpaid leave recorded (Deduction rate Rs. 0)';
      break;
    }

    case 'weekly_off': {
      deductionReason = 'Weekly Off / Official Weekend Holiday (Rs. 0 deduction)';
      break;
    }

    case 'paid_leave': {
      deductionReason = 'Approved Paid Leave (Rs. 0 deduction)';
      break;
    }

    case 'holiday': {
      deductionReason = 'Official Approved Public Holiday (Rs. 0 deduction)';
      break;
    }

    case 'not_marked': {
      deductionReason = 'Unmarked (No deduction applied)';
      break;
    }
  }

  const totalDeduction = round2(
    lateDeduction + earlyDeduction + absenceDeduction + halfDayDeduction + unpaidLeaveDeduction
  );

  return {
    actualLateMinutes,
    chargeableLateMinutes,
    actualEarlyMinutes,
    chargeableEarlyMinutes,
    overtimeMinutes,
    lateDeduction,
    earlyDeduction,
    absenceDeduction,
    halfDayDeduction,
    unpaidLeaveDeduction,
    totalDeduction,
    overtimeEarnings,
    deductionReason,
  };
}

export interface MonthlyPayrollCalculationOptions {
  salaryRules?: SalaryCalculationRules;
  staffTargets?: Record<string, StaffTargetConfig>;
  monthlyMinutes?: Record<string, MonthlyMinutesRecord>;
  monthlyLeaves?: Record<string, MonthlyLeaveRecord>;
  payrollLocks?: Record<string, MonthlyPayrollLock>;
  employeeSnapshots?: Record<string, EmployeeMonthlySnapshotDoc>;
  salaryPayments?: SalaryPayment[];
}

/**
 * Computes monthly payroll summary for a Worker or Department Admin across all 4 departments.
 *
 * Exact Live Formula:
 * Earned Basic Salary = Monthly Basic Salary * (MIN(Completed, Target) / Target)  [or Basic Salary when Target == 0]
 * Estimated Salary = Earned Basic Salary + Extra Minute Bonus + Performance Bonus + Other Approved Bonuses
 *                    - Late Deductions - Absence Deductions - Other Approved Deductions
 */
export function calculateMonthlyEmployeePayroll(
  employee: Employee,
  month: string, // "YYYY-MM"
  attendanceRecords: AttendanceRecord[],
  adjustments: SalaryAdjustment[],
  settings: OfficeSettings,
  departmentName: string,
  specialWorkingDates?: Record<string, boolean>,
  youtubeProduction?: Record<string, YouTubeProductionEntry> | YouTubeProductionEntry[],
  youtubeConfigs?: Record<string, YouTubeEmployeeConfig>,
  options?: MonthlyPayrollCalculationOptions
): EmployeePayrollSummary {
  const lock = options?.payrollLocks?.[month];
  const isMonthFinalized = Boolean(
    lock && (lock.isFinalized || lock.status === 'approved' || lock.status === 'paid')
  );
  const frozenSnapshot = options?.employeeSnapshots?.[`${month}_${employee.id}`];

  // Preserve finalized month values using the immutable monthly snapshot unless Owner explicitly corrected/reopened
  if (isMonthFinalized && frozenSnapshot?.summary) {
    const frozenEarned =
      frozenSnapshot.summary.earnedBasicSalary ?? frozenSnapshot.summary.basicSalary;
    const frozenShortageReduction =
      frozenSnapshot.summary.minutesDeduction ??
      frozenSnapshot.summary.shortageSalaryReduction ??
      round2(Math.max(0, frozenSnapshot.summary.basicSalary - frozenEarned));
    const frozenLeaveDays = frozenSnapshot.summary.monthlyLeaveDays ?? 0;
    const frozenLeaveDeduction = frozenSnapshot.summary.leaveDeduction ?? 0;
    const frozenFinal =
      frozenSnapshot.summary.finalRemainingSalary ?? frozenSnapshot.summary.estimatedPayableSalary;
    const paymentTotals = computeWorkerPaymentTotals(
      options?.salaryPayments,
      employee.id,
      month,
      frozenFinal
    );
    return {
      ...frozenSnapshot.summary,
      monthlyLeaveDays: frozenLeaveDays,
      leaveDeduction: frozenLeaveDeduction,
      minutesDeduction: frozenShortageReduction,
      finalRemainingSalary: frozenFinal,
      earnedBasicSalary: frozenEarned,
      shortageSalaryReduction: frozenShortageReduction,
      paidAmount: paymentTotals.paidAmount,
      remainingPayableBalance: paymentTotals.remainingPayableBalance,
      staffType: frozenSnapshot.summary.staffType || employee.staffType || 'worker',
      month,
      isFinalized: true,
      finalizedAt: frozenSnapshot.finalizedAt,
      finalizedBy: frozenSnapshot.finalizedBy,
      correctionReason: frozenSnapshot.correctionReason || null,
    };
  }

  const rules = options?.salaryRules || ZERO_DEFAULT_RULES;
  const calculationBasisDays = settings.calculationBasisDays > 0 ? settings.calculationBasisDays : 30;
  const isShujabad = isShujabadDepartment(employee.departmentId, departmentName);
  const effectiveSettings =
    settings.shujabadBreakDurationMinutes !== undefined || rules.shujabadBreakDurationMinutes === undefined
      ? settings
      : { ...settings, shujabadBreakDurationMinutes: rules.shujabadBreakDurationMinutes };
  const effectiveShift = getEffectiveShiftForEmployee(employee, effectiveSettings, undefined, departmentName);
  const workingHours = effectiveShift.dailyWorkingHours;

  const basicSalary = Math.max(0, Number(employee.monthlySalary) || 0);
  const dailyRate = round2(basicSalary / calculationBasisDays);
  const hourlyRate = round2(dailyRate / workingHours);
  const perMinuteRate = Math.round((hourlyRate / 60) * 10000) / 10000;

  // Attendance-based calculations are removed per simplified salary policy.
  // ONLY Monthly Extra Leave Days (Saturday & Sunday excluded) and Total Monthly Minutes affect salary.
  const leaveRecordKey = `${employee.id}_${month}`;
  const rawLeaveDoc = options?.monthlyLeaves?.[leaveRecordKey];
  const normalizedLeaveDoc = rawLeaveDoc
    ? normalizeMonthlyLeaveRecord(rawLeaveDoc, leaveRecordKey)
    : undefined;
  const monthlyLeaveDays = normalizedLeaveDoc ? normalizedLeaveDoc.leaveDays : 0;
  const leaveDeduction = calculateMonthlyLeaveDeduction(
    basicSalary,
    monthlyLeaveDays,
    effectiveSettings,
    rules
  );

  // Neutralize attendance counters & deductions (preserved only for backwards-compatible schema shape)
  const scheduledWorkingDays = 0;
  const presentDays = 0;
  const absentDays = 0;
  const lateDays = 0;
  const paidLeaveDays = 0;
  const unpaidLeaveDays = monthlyLeaveDays;
  let halfDays = 0;
  let weeklyOffDays = 0;
  const specialWorkingDays = 0;
  const holidays = 0;
  const unmarkedDays = 0;
  const totalLateArrivalsCount = 0;
  const totalActualLateMinutes = 0;
  const totalChargeableLateMinutes = 0;
  const totalChargeableEarlyMinutes = 0;
  const totalOvertimeMinutes = 0;
  const lateDeductions = 0;
  const earlyDeductions = 0;
  const absenceDeductions = 0;
  const halfDayDeductions = 0;
  const unpaidLeaveDeductions = 0;
  const attendanceOvertimeEarnings = 0;
  const dailyDeductionRecords: EmployeePayrollSummary['dailyDeductionRecords'] = [];
  void attendanceRecords;
  void specialWorkingDates;
  void isShujabad;

  // Minutes Calculation (Universal for ALL 4 departments, Workers & Department Admins)
  const staffTargetDoc = options?.staffTargets?.[employee.id];
  const legacyYtCfg = youtubeConfigs
    ? Array.isArray(youtubeConfigs)
      ? youtubeConfigs.find((c) => c.employeeId === employee.id)
      : youtubeConfigs[employee.id]
    : undefined;

  const targetMinutes = Math.max(
    0,
    Math.round(
      staffTargetDoc?.targetMinutes ??
        legacyYtCfg?.targetMinutes ??
        rules.defaultMonthlyTargetMinutes ??
        0
    )
  );

  const minutesRecordKey = `${employee.id}_${month}`;
  const monthlyMinDoc = options?.monthlyMinutes?.[minutesRecordKey];
  let legacyYtEntry: YouTubeProductionEntry | undefined;
  if (youtubeProduction) {
    if (Array.isArray(youtubeProduction)) {
      legacyYtEntry = youtubeProduction.find(
        (e) => e.id === minutesRecordKey || (e.employeeId === employee.id && e.month === month)
      );
    } else {
      legacyYtEntry =
        youtubeProduction[minutesRecordKey] ||
        Object.values(youtubeProduction).find(
          (e) => e.employeeId === employee.id && e.month === month
        );
    }
  }

  const normalizedMinDoc = monthlyMinDoc
    ? normalizeMonthlyMinutesRecord(monthlyMinDoc, minutesRecordKey)
    : undefined;
  const completedMinutes = Math.max(
    0,
    Math.round(
      normalizedMinDoc && normalizedMinDoc.completedMinutes > 0
        ? normalizedMinDoc.completedMinutes
        : legacyYtEntry?.minutes ?? normalizedMinDoc?.completedMinutes ?? 0
    )
  );

  const autoBonusCalc = calculateAutomaticExtraMinutesBonus(
    basicSalary,
    targetMinutes,
    completedMinutes
  );
  const earnedBasicSalary = autoBonusCalc.earnedBasicSalary;
  const shortageSalaryReduction = autoBonusCalc.shortageSalaryReduction;
  const extraMinutes = autoBonusCalc.extraMinutes;
  const shortageMinutes = autoBonusCalc.shortageMinutes;
  const remainingMinutes = shortageMinutes;
  const completionPercentage =
    targetMinutes > 0 ? Math.round((completedMinutes / targetMinutes) * 1000) / 10 : 0;

  const extraMinuteRate = autoBonusCalc.perMinuteRate;
  const extraMinuteBonus = autoBonusCalc.extraMinuteBonus;
  // Short minutes are reflected directly via proportional earnedBasicSalary (never double-deducted)
  const shortageMinuteDeductions = 0;

  const minutesDeduction = shortageSalaryReduction;

  // Keep advance outstanding balance strictly for historical reference (does NOT modify Final Remaining Salary)
  let advanceOutstandingBalance = 0;
  let salaryAdvances = 0;
  adjustments.forEach((adj) => {
    if (adj.employeeId !== employee.id || adj.status === 'cancelled') return;
    if (adj.type === 'advance' && adj.status === 'active') {
      advanceOutstandingBalance += adj.amount;
      if (adj.month === month) salaryAdvances += adj.amount;
    }
  });

  // Strict Two-Factor Salary Formula:
  // ONLY Monthly Extra Leave Days (Sat/Sun excluded) and Total Monthly Minutes affect salary.
  // Final Remaining Salary = Basic Salary - Leave Salary Deduction - Minutes Deduction + Extra Minute Bonus
  const totalBonuses = round2(extraMinuteBonus);
  const totalDeductions = round2(leaveDeduction + minutesDeduction);
  const finalRemainingSalary = round2(
    Math.max(0, basicSalary - leaveDeduction - minutesDeduction + extraMinuteBonus)
  );
  const estimatedPayableSalary = finalRemainingSalary;

  const paymentTotals = computeWorkerPaymentTotals(
    options?.salaryPayments,
    employee.id,
    month,
    finalRemainingSalary
  );

  const isYT = isYouTubeDepartment(employee.departmentId, departmentName);

  // Silence unused local declarations cleanly
  void halfDays;
  void weeklyOffDays;
  void attendanceOvertimeEarnings;
  void lateDeductions;
  void earlyDeductions;
  void absenceDeductions;
  void halfDayDeductions;
  void unpaidLeaveDeductions;
  halfDays = 0;
  weeklyOffDays = 0;

  return {
    employeeId: employee.id,
    employeeName: employee.name,
    employeeCode: employee.id,
    staffType: employee.staffType || 'worker',
    departmentId: employee.departmentId,
    departmentName,
    month,
    basicSalary,
    monthlyLeaveDays,
    leaveDeduction,
    minutesDeduction,
    finalRemainingSalary,
    earnedBasicSalary,
    shortageSalaryReduction,
    grossSalary: basicSalary,
    dailyRate,
    hourlyRate,
    perMinuteRate,
    extraMinuteRate,
    targetMinutes,
    completedMinutes,
    remainingMinutes,
    extraMinutes,
    shortageMinutes,
    completionPercentage,
    scheduledWorkingDays,
    presentDays,
    absentDays,
    lateDays,
    paidLeaveDays,
    unpaidLeaveDays,
    halfDays,
    weeklyOffDays,
    specialWorkingDays,
    holidays,
    unmarkedDays,
    totalWorkingDaysInMonth: calculationBasisDays,
    totalLateArrivalsCount,
    totalActualLateMinutes,
    totalChargeableLateMinutes,
    totalChargeableEarlyMinutes,
    totalOvertimeMinutes,
    lateDeductions: 0,
    earlyDeductions: 0,
    absenceDeductions: 0,
    halfDayDeductions: 0,
    unpaidLeaveDeductions: 0,
    totalAttendanceDeductions: 0,
    extraMinuteBonus,
    performanceBonus: 0,
    otherApprovedBonuses: 0,
    totalBonuses,
    shortageMinuteDeductions: minutesDeduction,
    otherApprovedDeductions: 0,
    manualDeductions: 0,
    salaryAdvances: 0,
    totalDeductions,
    bonuses: totalBonuses,
    otherAllowances: 0,
    overtimeEarnings: 0,
    estimatedPayableSalary,
    netPayableSalary: finalRemainingSalary,
    paidAmount: paymentTotals.paidAmount,
    remainingPayableBalance: paymentTotals.remainingPayableBalance,
    isNegativeBalance: basicSalary - leaveDeduction - minutesDeduction + extraMinuteBonus < 0,
    advanceOutstandingBalance: Math.max(0, advanceOutstandingBalance - salaryAdvances),
    isFinalized: false,
    finalizedAt: null,
    finalizedBy: null,
    correctionReason: null,
    formulaBreakdown: {
      basicSalary,
      monthlyLeaveDays,
      leaveDeduction,
      minutesDeduction,
      finalRemainingSalary,
      earnedBasicSalary,
      shortageSalaryReduction,
      extraMinuteRate,
      extraMinutesBonus: extraMinuteBonus,
      performanceBonus: 0,
      otherApprovedBonuses: 0,
      totalBonuses,
      lateDeductions: 0,
      absenceDeductions: leaveDeduction,
      shortageMinuteDeductions: minutesDeduction,
      otherApprovedDeductions: 0,
      totalDeductions,
      estimatedSalary: finalRemainingSalary,
      ratesConfiguredByOwner: Boolean(rules.ratesConfiguredByOwner),
    },
    youtubeProductivity: isYT
      ? {
          isYouTubeDepartment: true,
          targetMinutes,
          completedMinutes,
          remainingMinutes,
          completionPercentage,
          calculatedSalary: earnedBasicSalary,
          extraMinutes,
          extraMinutesBonus: extraMinuteBonus,
          internalPerMinuteRate: extraMinuteRate,
        }
      : undefined,
    scheduleInfo: {
      shiftStartTime: effectiveShift.shiftStartTime,
      shiftEndTime: effectiveShift.shiftEndTime,
      elapsedShiftMinutes: effectiveShift.elapsedShiftMinutes,
      breakDurationMinutes: effectiveShift.breakDurationMinutes,
      netWorkingMinutes: effectiveShift.netWorkingMinutes,
      dailyWorkingHours: effectiveShift.dailyWorkingHours,
      isShujabad: effectiveShift.isShujabad,
    },
    dailyDeductionRecords,
  };
}

/**
 * Converts a computed EmployeePayrollSummary into a centralized, Firestore-safe CalculatedPayrollRecord
 * (`calculatedPayrolls/${month}_${employeeId}`) with zero undefined properties.
 */
export function summaryToCalculatedPayrollRecord(
  summary: EmployeePayrollSummary,
  employee?: Pick<Employee, 'id' | 'linkedUid'>,
  updatedBy: string = 'System',
  calculatedAt: string = new Date().toISOString()
): CalculatedPayrollRecord {
  const paidAmount = round2(summary.paidAmount || 0);
  const netPayable = round2(summary.netPayableSalary);
  const remaining = Math.max(0, round2(summary.remainingPayableBalance ?? netPayable - paidAmount));
  const paymentStatus: SalaryPaymentStatus =
    remaining <= 0 ? 'paid' : 'unpaid';

  const record: CalculatedPayrollRecord = {
    id: `${summary.month}_${summary.employeeId}`,
    month: summary.month,
    employeeId: summary.employeeId,
    employeeName: summary.employeeName,
    employeeCode: summary.employeeCode || summary.employeeId,
    staffType: summary.staffType || 'worker',
    departmentId: summary.departmentId,
    departmentName: summary.departmentName,
    basicSalary: round2(summary.basicSalary),
    monthlyLeaveDays: round2(summary.monthlyLeaveDays || 0),
    leaveDeduction: round2(summary.leaveDeduction || 0),
    minutesDeduction: round2(summary.minutesDeduction ?? summary.shortageSalaryReduction ?? 0),
    finalRemainingSalary: round2(summary.finalRemainingSalary ?? summary.netPayableSalary),
    earnedBasicSalary: round2(summary.earnedBasicSalary),
    shortageSalaryReduction: round2(summary.shortageSalaryReduction),
    targetMinutes: Math.max(0, Math.round(summary.targetMinutes || 0)),
    completedMinutes: Math.max(0, Math.round(summary.completedMinutes || 0)),
    extraMinutes: Math.max(0, Math.round(summary.extraMinutes || 0)),
    shortageMinutes: Math.max(0, Math.round(summary.shortageMinutes || 0)),
    perMinuteRate: Number(summary.perMinuteRate) || 0,
    extraMinuteRate: Number(summary.extraMinuteRate) || 0,
    totalActualLateMinutes: Math.max(0, Math.round(summary.totalActualLateMinutes || 0)),
    totalChargeableLateMinutes: Math.max(0, Math.round(summary.totalChargeableLateMinutes || 0)),
    lateDeductions: round2(summary.lateDeductions),
    absenceDeductions: round2(summary.absenceDeductions),
    totalAttendanceDeductions: round2(summary.totalAttendanceDeductions),
    otherApprovedDeductions: round2(summary.otherApprovedDeductions),
    totalDeductions: round2(summary.totalDeductions),
    extraMinuteBonus: round2(summary.extraMinuteBonus),
    performanceBonus: round2(summary.performanceBonus),
    otherApprovedBonuses: round2(summary.otherApprovedBonuses),
    totalBonuses: round2(summary.totalBonuses),
    estimatedPayableSalary: round2(summary.estimatedPayableSalary),
    netPayableSalary: netPayable,
    paidAmount,
    remainingPayableBalance: remaining,
    paymentStatus,
    isFinalized: Boolean(summary.isFinalized),
    calculatedAt,
    updatedBy: updatedBy || 'System',
    summary,
  };

  if (employee?.linkedUid) {
    record.linkedUid = employee.linkedUid;
  }

  return record;
}

/**
 * Centralized company-wide batch calculator producing identical EmployeePayrollSummary[] and CalculatedPayrollRecord[].
 */
export function buildAllEmployeeMonthlyPayrolls(params: {
  employees: Employee[];
  month: string;
  attendance: Record<string, AttendanceRecord>;
  adjustments: SalaryAdjustment[];
  settings: OfficeSettings;
  departments: Department[];
  specialWorkingDates?: Record<string, boolean>;
  youtubeProduction?: Record<string, YouTubeProductionEntry> | YouTubeProductionEntry[];
  youtubeConfigs?: Record<string, YouTubeEmployeeConfig>;
  options?: MonthlyPayrollCalculationOptions;
  updatedBy?: string;
}): {
  summaries: EmployeePayrollSummary[];
  records: CalculatedPayrollRecord[];
} {
  const deptMap: Record<string, string> = {};
  params.departments.forEach((d) => {
    deptMap[d.id] = d.name;
  });

  const calculatedAt = new Date().toISOString();
  const summaries: EmployeePayrollSummary[] = [];
  const records: CalculatedPayrollRecord[] = [];

  params.employees.forEach((employee) => {
    const deptName = deptMap[employee.departmentId] || 'Department';
    const recs = buildMonthAttendanceRecordsForEmployee(
      employee,
      params.month,
      params.attendance,
      params.departments,
      params.specialWorkingDates,
      deptName
    );
    const summary = calculateMonthlyEmployeePayroll(
      employee,
      params.month,
      recs,
      params.adjustments,
      params.settings,
      deptName,
      params.specialWorkingDates,
      params.youtubeProduction,
      params.youtubeConfigs,
      params.options
    );
    summaries.push(summary);
    records.push(
      summaryToCalculatedPayrollRecord(
        summary,
        employee,
        params.updatedBy || params.settings.ownerName || 'Owner',
        calculatedAt
      )
    );
  });

  return { summaries, records };
}

/**
 * Format currency with PKR or Rs. prefix and thousand separators
 */
export function formatPKR(amount: number, prefix: string = 'Rs.'): string {
  if (isNaN(amount) || amount === null || amount === undefined) return `${prefix} 0`;
  const formatted = Math.abs(amount).toLocaleString('en-PK', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
  if (amount < 0) {
    return `-${prefix} ${formatted}`;
  }
  return `${prefix} ${formatted}`;
}

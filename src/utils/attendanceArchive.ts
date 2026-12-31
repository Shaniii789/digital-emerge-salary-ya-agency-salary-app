/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  ArchivedAttendanceEmployeeSummary,
  ArchivedAttendanceRecord,
  ArchivedPayrollEmployeeSummary,
  ArchivedPayrollMonthTotal,
  AttendanceArchiveDoc,
  AttendanceArchiveSummaryTotals,
  AttendanceRecord,
  Department,
  Employee,
  EmployeeMonthlySnapshotDoc,
  MonthlyMinutesRecord,
  MonthlyPayrollLock,
  OfficeSettings,
  PayrollArchiveDoc,
  PayrollMonthSnapshotDoc,
  PayrollStatus,
  SalaryAdjustment,
  SalaryCalculationRules,
  SalaryChangeRequest,
  SalaryPayment,
  StaffTargetConfig,
  YouTubeEmployeeConfig,
  YouTubeProductionEntry,
} from '../types';
import { calculateMonthlyEmployeePayroll, timeToMinutes } from './calculations';

/**
 * Computes net worked minutes between checkInTime and checkOutTime for a single attendance log.
 */
export function calculateWorkedMinutesForRecord(rec: Pick<AttendanceRecord, 'status' | 'checkInTime' | 'checkOutTime'>): number {
  if (
    rec.status !== 'present' &&
    rec.status !== 'late' &&
    rec.status !== 'half_day' &&
    rec.status !== 'special_work'
  ) {
    return 0;
  }
  if (!rec.checkInTime || !rec.checkOutTime) {
    return 0;
  }
  const inMins = timeToMinutes(rec.checkInTime);
  const outMins = timeToMinutes(rec.checkOutTime);
  if (outMins <= inMins) {
    return 0;
  }
  return outMins - inMins;
}

/**
 * Safely converts an unknown numeric value to a finite number, preserving numeric zero (0).
 */
export function toSafeFiniteNumber(val: unknown, fallback = 0): number {
  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : fallback;
  }
  if (typeof val === 'string' && val.trim() !== '') {
    const parsed = Number(val);
    return Number.isFinite(parsed) ? parsed : fallback;
  }
  return fallback;
}

/**
 * Recursively sanitizes any payload for Firestore:
 * - Removes object properties whose values are undefined.
 * - Recurses into arrays and nested objects (omitting undefined array items).
 * - Preserves valid 0, false, "", null, valid arrays/objects, and Date values.
 */
export function sanitizeForFirestore<T>(value: T): T {
  if (value === undefined) {
    return undefined as T;
  }
  if (value === null) {
    return null as T;
  }
  if (value instanceof Date) {
    return (Number.isNaN(value.getTime()) ? null : value.toISOString()) as unknown as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (typeof value === 'string' || typeof value === 'boolean') {
    return value;
  }
  if (Array.isArray(value)) {
    const sanitizedArray: unknown[] = [];
    for (const item of value) {
      if (item === undefined) continue;
      const cleanedItem = sanitizeForFirestore(item);
      if (cleanedItem !== undefined) {
        sanitizedArray.push(cleanedItem);
      }
    }
    return sanitizedArray as unknown as T;
  }
  if (typeof value === 'object') {
    const sanitizedObj: Record<string, unknown> = {};
    for (const [key, entryVal] of Object.entries(value as Record<string, unknown>)) {
      if (entryVal === undefined) {
        continue;
      }
      const cleanedVal = sanitizeForFirestore(entryVal);
      if (cleanedVal !== undefined) {
        sanitizedObj[key] = cleanedVal;
      }
    }
    return sanitizedObj as T;
  }
  return value;
}

/**
 * Deeply validates that a Firestore payload contains ZERO undefined values or non-finite numbers
 * anywhere in objects or nested arrays before calling setDoc/batch.set.
 */
export function assertNoUndefinedDeep(value: unknown, currentPath = 'root'): void {
  if (value === undefined) {
    throw new Error(`Invalid Firestore payload: undefined value at "${currentPath}".`);
  }
  if (typeof value === 'number' && !Number.isFinite(value)) {
    throw new Error(`Invalid Firestore payload: non-finite number (${value}) at "${currentPath}".`);
  }
  if (value === null || typeof value !== 'object' || value instanceof Date) {
    return;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      assertNoUndefinedDeep(value[i], `${currentPath}[${i}]`);
    }
    return;
  }
  for (const [key, entryVal] of Object.entries(value as Record<string, unknown>)) {
    assertNoUndefinedDeep(entryVal, `${currentPath}.${key}`);
  }
}

/**
 * Computes a deterministic 16-char hex signature for idempotent archive IDs
 * so retrying after a failed reset attempt never creates duplicate archives.
 */
export function computeStableArchiveSignature(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

/**
 * Validates an AttendanceArchiveDoc payload strictly before Firestore setDoc().
 */
export function validateAttendanceArchivePayload(
  archive: AttendanceArchiveDoc,
  expectedOwnerUid?: string
): AttendanceArchiveDoc {
  const sanitized = sanitizeForFirestore(archive);
  assertNoUndefinedDeep(sanitized, `attendanceArchives/${archive?.id || 'unknown'}`);

  if (!sanitized.id || !/^[a-zA-Z0-9_\-]+$/.test(sanitized.id) || sanitized.id.length > 128) {
    throw new Error(`Invalid attendance archive ID: "${sanitized.id || ''}".`);
  }
  if (!sanitized.month || !/^\d{4}-\d{2}$/.test(sanitized.month)) {
    throw new Error(`Invalid attendance archive month: "${sanitized.month || ''}".`);
  }
  if (!sanitized.archivedAt || sanitized.archivedAt.length > 64) {
    throw new Error('Attendance archive missing valid archivedAt timestamp.');
  }
  if (!sanitized.archivedBy || sanitized.archivedBy.length > 120) {
    throw new Error('Attendance archive missing valid archivedBy label.');
  }
  if (!sanitized.archivedByUid || (expectedOwnerUid && sanitized.archivedByUid !== expectedOwnerUid)) {
    throw new Error('Attendance archive owner UID verification mismatch.');
  }
  if (typeof sanitized.reason !== 'string' || sanitized.reason.length > 500) {
    throw new Error('Attendance archive reason exceeds 500 characters or is invalid.');
  }
  if (
    sanitized.periodLabel !== undefined &&
    (typeof sanitized.periodLabel !== 'string' || sanitized.periodLabel.length > 120)
  ) {
    throw new Error('Attendance archive periodLabel is invalid.');
  }
  if (!Number.isInteger(sanitized.recordCount) || sanitized.recordCount < 0 || sanitized.recordCount > 5000) {
    throw new Error(`Invalid attendance archive recordCount: ${sanitized.recordCount}.`);
  }
  if (
    !Number.isInteger(sanitized.totalStaffAffected) ||
    sanitized.totalStaffAffected < 0 ||
    sanitized.totalStaffAffected > 500
  ) {
    throw new Error(`Invalid attendance archive totalStaffAffected: ${sanitized.totalStaffAffected}.`);
  }
  if (!Array.isArray(sanitized.records) || sanitized.records.length > 5000) {
    throw new Error('Attendance archive records array is invalid or exceeds 5000 entries.');
  }
  if (!Array.isArray(sanitized.employeeSummaries) || sanitized.employeeSummaries.length > 500) {
    throw new Error('Attendance archive employeeSummaries array is invalid.');
  }
  if (!sanitized.summaryTotals || typeof sanitized.summaryTotals !== 'object') {
    throw new Error('Attendance archive summaryTotals map is missing.');
  }

  return sanitized;
}

/**
 * Validates a PayrollArchiveDoc payload strictly before Firestore setDoc().
 */
export function validatePayrollArchivePayload(
  archive: PayrollArchiveDoc,
  expectedOwnerUid?: string
): PayrollArchiveDoc {
  const sanitized = sanitizeForFirestore(archive);
  assertNoUndefinedDeep(sanitized, `payrollArchives/${archive?.id || 'unknown'}`);

  if (!sanitized.id || !/^[a-zA-Z0-9_\-]+$/.test(sanitized.id) || sanitized.id.length > 128) {
    throw new Error(`Invalid payroll archive ID: "${sanitized.id || ''}".`);
  }
  if (!sanitized.periodLabel || typeof sanitized.periodLabel !== 'string' || sanitized.periodLabel.length > 120) {
    throw new Error('Payroll archive periodLabel is invalid.');
  }
  if (!Array.isArray(sanitized.months) || sanitized.months.length > 60) {
    throw new Error('Payroll archive months list is invalid or exceeds 60 months.');
  }
  if (!sanitized.newCycleStartMonth || !/^\d{4}-\d{2}$/.test(sanitized.newCycleStartMonth)) {
    throw new Error(`Invalid payroll archive newCycleStartMonth: "${sanitized.newCycleStartMonth || ''}".`);
  }
  if (!sanitized.archivedAt || sanitized.archivedAt.length > 64) {
    throw new Error('Payroll archive missing valid archivedAt timestamp.');
  }
  if (!sanitized.archivedBy || sanitized.archivedBy.length > 120) {
    throw new Error('Payroll archive missing valid archivedBy label.');
  }
  if (!sanitized.archivedByUid || (expectedOwnerUid && sanitized.archivedByUid !== expectedOwnerUid)) {
    throw new Error('Payroll archive owner UID verification mismatch.');
  }
  if (typeof sanitized.reason !== 'string' || sanitized.reason.length > 500) {
    throw new Error('Payroll archive reason exceeds 500 characters or is invalid.');
  }
  if (!Array.isArray(sanitized.employeeSummaries) || sanitized.employeeSummaries.length > 2000) {
    throw new Error('Payroll archive employeeSummaries array is invalid.');
  }
  if (!Array.isArray(sanitized.monthTotals) || sanitized.monthTotals.length > 60) {
    throw new Error('Payroll archive monthTotals array is invalid.');
  }
  if (!sanitized.clearedCounts || typeof sanitized.clearedCounts !== 'object') {
    throw new Error('Payroll archive clearedCounts map is missing.');
  }
  if (
    !Number.isInteger(sanitized.preservedPaymentsCount) ||
    sanitized.preservedPaymentsCount < 0 ||
    typeof sanitized.preservedPaymentsTotal !== 'number' ||
    sanitized.preservedPaymentsTotal < 0
  ) {
    throw new Error('Payroll archive preserved payment metadata is invalid.');
  }

  return sanitized;
}

/**
 * Strips bulky editHistory arrays and undefined optional fields from archived attendance entries
 * so the snapshot contains zero undefined values, preserves numeric zeros, and fits comfortably under 1 MiB.
 */
export function toCompactArchivedRecord(rec: AttendanceRecord): ArchivedAttendanceRecord {
  const safeEmpId = typeof rec.employeeId === 'string' ? rec.employeeId : '';
  const safeDate = typeof rec.date === 'string' ? rec.date : '';
  const safeId =
    typeof rec.id === 'string' && rec.id.trim().length > 0
      ? rec.id.trim()
      : `${safeEmpId || 'emp'}_${safeDate || 'unknown'}`;

  const compact: ArchivedAttendanceRecord = {
    id: safeId,
    employeeId: safeEmpId,
    date: safeDate,
    status: rec.status || 'present',
    checkInTime: typeof rec.checkInTime === 'string' ? rec.checkInTime : null,
    checkOutTime: typeof rec.checkOutTime === 'string' ? rec.checkOutTime : null,
    actualLateMinutes: toSafeFiniteNumber(rec.actualLateMinutes, 0),
    chargeableLateMinutes: toSafeFiniteNumber(rec.chargeableLateMinutes, 0),
    actualEarlyMinutes: toSafeFiniteNumber(rec.actualEarlyMinutes, 0),
    chargeableEarlyMinutes: toSafeFiniteNumber(rec.chargeableEarlyMinutes, 0),
    overtimeMinutes: toSafeFiniteNumber(rec.overtimeMinutes, 0),
    lateDeduction: toSafeFiniteNumber(rec.lateDeduction, 0),
    earlyDeduction: toSafeFiniteNumber(rec.earlyDeduction, 0),
    absenceDeduction: toSafeFiniteNumber(rec.absenceDeduction, 0),
    halfDayDeduction: toSafeFiniteNumber(rec.halfDayDeduction, 0),
    unpaidLeaveDeduction: toSafeFiniteNumber(rec.unpaidLeaveDeduction, 0),
    totalDeduction: toSafeFiniteNumber(rec.totalDeduction, 0),
    overtimeEarnings: toSafeFiniteNumber(rec.overtimeEarnings, 0),
    updatedAt: typeof rec.updatedAt === 'string' ? rec.updatedAt : '',
    updatedBy: typeof rec.updatedBy === 'string' ? rec.updatedBy : '',
  };

  if (typeof rec.departmentId === 'string' && rec.departmentId.length > 0) {
    compact.departmentId = rec.departmentId;
  }
  if (typeof rec.dayName === 'string' && rec.dayName.length > 0) {
    compact.dayName = rec.dayName;
  }
  if (typeof rec.manualLateMinutes === 'number' && Number.isFinite(rec.manualLateMinutes)) {
    compact.manualLateMinutes = rec.manualLateMinutes;
  }
  if (typeof rec.deductionReason === 'string' && rec.deductionReason.length > 0) {
    compact.deductionReason = rec.deductionReason;
  }
  if (typeof rec.notes === 'string' && rec.notes.length > 0) {
    compact.notes = rec.notes;
  }
  if (typeof rec.isSpecialWorkingDay === 'boolean') {
    compact.isSpecialWorkingDay = rec.isSpecialWorkingDay;
  }
  if (typeof rec.isCorrected === 'boolean') {
    compact.isCorrected = rec.isCorrected;
  }
  if (typeof rec.correctionReason === 'string' && rec.correctionReason.length > 0) {
    compact.correctionReason = rec.correctionReason;
  }
  if (typeof rec.lastEditedBy === 'string' && rec.lastEditedBy.length > 0) {
    compact.lastEditedBy = rec.lastEditedBy;
  }
  if (typeof rec.lastEditedByRole === 'string' && rec.lastEditedByRole.length > 0) {
    compact.lastEditedByRole = rec.lastEditedByRole;
  }
  if (typeof rec.lastEditedAt === 'string' && rec.lastEditedAt.length > 0) {
    compact.lastEditedAt = rec.lastEditedAt;
  }

  return compact;
}

/**
 * Removes only attendance records belonging to `targetMonth` ("YYYY-MM") while preserving
 * all other months' attendance records untouched.
 */
export function filterOutMonthAttendanceRecords(
  attendanceMap: Record<string, AttendanceRecord>,
  targetMonth: string
): {
  remaining: Record<string, AttendanceRecord>;
  removedRecords: AttendanceRecord[];
  removedIds: string[];
} {
  const remaining: Record<string, AttendanceRecord> = {};
  const removedRecords: AttendanceRecord[] = [];
  const removedIds: string[] = [];
  const prefix = `${targetMonth}-`;

  Object.entries(attendanceMap || {}).forEach(([key, rec]) => {
    if (!rec) return;
    if (rec.date && rec.date.startsWith(prefix)) {
      removedRecords.push(rec);
      removedIds.push(rec.id || key);
    } else {
      remaining[key] = rec;
    }
  });

  return { remaining, removedRecords, removedIds };
}

/**
 * Removes only special working dates belonging to `targetMonth` ("YYYY-MM")
 * while keeping other months' special working day declarations intact.
 */
export function filterOutMonthSpecialWorkingDates(
  specialDates: Record<string, boolean> | undefined,
  targetMonth: string
): {
  remaining: Record<string, boolean>;
  clearedDates: string[];
} {
  const remaining: Record<string, boolean> = {};
  const clearedDates: string[] = [];
  const prefix = `${targetMonth}-`;

  Object.entries(specialDates || {}).forEach(([dateKey, active]) => {
    if (!active) return;
    if (dateKey.startsWith(prefix)) {
      clearedDates.push(dateKey);
    } else {
      remaining[dateKey] = true;
    }
  });

  clearedDates.sort();
  return { remaining, clearedDates };
}

/**
 * Builds an immutable monthly attendance archive document containing per-employee summaries,
 * aggregate totals (worked hours, overtime, late minutes, deductions), and compact daily records.
 */
export function buildMonthlyAttendanceArchive(params: {
  month: string;
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  periodLabel?: string;
  records: AttendanceRecord[];
  employees: Employee[];
  departments: Department[];
  specialWorkingDatesCleared?: string[];
  archiveId?: string;
  archivedAt?: string;
}): AttendanceArchiveDoc {
  const {
    month,
    archivedBy,
    archivedByUid,
    reason,
    periodLabel,
    records,
    employees,
    departments,
    specialWorkingDatesCleared = [],
  } = params;

  const archivedAt = params.archivedAt || new Date().toISOString();
  const timestampSuffix = Date.now();
  const safeArchiveId = (params.archiveId || `${month}_${timestampSuffix}`).replace(/[^a-zA-Z0-9_\-]/g, '_');

  const prefix = `${month}-`;
  const monthRecords = records
    .filter((r) => Boolean(r && r.date && r.date.startsWith(prefix) && r.status !== 'not_marked'))
    .sort((a, b) => a.date.localeCompare(b.date) || a.employeeId.localeCompare(b.employeeId));

  const empMap = new Map<string, Employee>();
  employees.forEach((e) => empMap.set(e.id, e));

  const deptNameMap = new Map<string, string>();
  departments.forEach((d) => deptNameMap.set(d.id, d.name));

  const perEmp = new Map<string, ArchivedAttendanceEmployeeSummary>();

  const totals: AttendanceArchiveSummaryTotals = {
    totalStaffAffected: 0,
    recordCount: monthRecords.length,
    presentDays: 0,
    absentDays: 0,
    lateDays: 0,
    halfDays: 0,
    paidLeaveDays: 0,
    unpaidLeaveDays: 0,
    totalActualLateMinutes: 0,
    totalChargeableLateMinutes: 0,
    totalWorkedMinutes: 0,
    totalOvertimeMinutes: 0,
    totalAttendanceDeductions: 0,
  };

  monthRecords.forEach((rec) => {
    const emp = empMap.get(rec.employeeId);
    const deptId = rec.departmentId || emp?.departmentId || '';
    const deptName = deptNameMap.get(deptId) || 'Department';

    let entry = perEmp.get(rec.employeeId);
    if (!entry) {
      entry = {
        employeeId: rec.employeeId,
        employeeName: emp?.name || rec.employeeId,
        departmentId: deptId,
        departmentName: deptName,
        staffType: emp?.staffType || 'worker',
        presentDays: 0,
        absentDays: 0,
        lateDays: 0,
        halfDays: 0,
        paidLeaveDays: 0,
        unpaidLeaveDays: 0,
        weeklyOffDays: 0,
        holidays: 0,
        totalActualLateMinutes: 0,
        totalChargeableLateMinutes: 0,
        totalWorkedMinutes: 0,
        totalOvertimeMinutes: 0,
        totalAttendanceDeductions: 0,
        recordCount: 0,
      };
      perEmp.set(rec.employeeId, entry);
    }

    entry.recordCount += 1;
    const workedMins = calculateWorkedMinutesForRecord(rec);
    const actualLate = Math.max(
      Number(rec.actualLateMinutes) || 0,
      Number(rec.manualLateMinutes) || 0
    );
    const chargeableLate = Number(rec.chargeableLateMinutes) || 0;
    const overtimeMins = Number(rec.overtimeMinutes) || 0;
    const attDed = Number(rec.totalDeduction) || 0;

    entry.totalWorkedMinutes += workedMins;
    entry.totalActualLateMinutes += actualLate;
    entry.totalChargeableLateMinutes += chargeableLate;
    entry.totalOvertimeMinutes += overtimeMins;
    entry.totalAttendanceDeductions = Math.round((entry.totalAttendanceDeductions + attDed) * 100) / 100;

    totals.totalWorkedMinutes += workedMins;
    totals.totalActualLateMinutes += actualLate;
    totals.totalChargeableLateMinutes += chargeableLate;
    totals.totalOvertimeMinutes += overtimeMins;
    totals.totalAttendanceDeductions = Math.round((totals.totalAttendanceDeductions + attDed) * 100) / 100;

    if (rec.status === 'present' || rec.status === 'special_work') {
      entry.presentDays += 1;
      totals.presentDays += 1;
      if (chargeableLate > 0) {
        entry.lateDays += 1;
        totals.lateDays += 1;
      }
    } else if (rec.status === 'late') {
      entry.presentDays += 1;
      entry.lateDays += 1;
      totals.presentDays += 1;
      totals.lateDays += 1;
    } else if (rec.status === 'absent') {
      entry.absentDays += 1;
      totals.absentDays += 1;
    } else if (rec.status === 'half_day') {
      entry.halfDays += 1;
      totals.halfDays += 1;
    } else if (rec.status === 'paid_leave') {
      entry.paidLeaveDays += 1;
      totals.paidLeaveDays += 1;
    } else if (rec.status === 'unpaid_leave') {
      entry.unpaidLeaveDays += 1;
      totals.unpaidLeaveDays += 1;
    } else if (rec.status === 'weekly_off') {
      entry.weeklyOffDays += 1;
    } else if (rec.status === 'holiday') {
      entry.holidays += 1;
    }
  });

  const employeeSummaries = Array.from(perEmp.values()).sort((a, b) =>
    a.employeeName.localeCompare(b.employeeName)
  );
  totals.totalStaffAffected = employeeSummaries.length;

  return sanitizeForFirestore({
    id: safeArchiveId,
    month,
    ...(periodLabel && periodLabel.trim() ? { periodLabel: periodLabel.trim().slice(0, 120) } : {}),
    archivedAt,
    archivedBy: (archivedBy || 'Owner').trim().slice(0, 120) || 'Owner',
    archivedByUid: (archivedByUid || '').trim(),
    reason: (reason?.trim() || `Manual monthly attendance reset for ${month}`).slice(0, 500),
    recordCount: monthRecords.length,
    totalStaffAffected: employeeSummaries.length,
    ...(specialWorkingDatesCleared.length > 0
      ? { specialWorkingDatesCleared: [...specialWorkingDatesCleared] }
      : {}),
    summaryTotals: totals,
    employeeSummaries,
    records: monthRecords.slice(0, 5000).map(toCompactArchivedRecord),
  });
}

export interface GlobalAttendancePreviewStats {
  totalRecords: number;
  rawRecordCount: number;
  distinctMonths: string[];
  staffAffected: number;
  presentDays: number;
  lateDays: number;
  absentDays: number;
  halfDays: number;
  leaveDays: number;
  totalWorkedMinutes: number;
  totalActualLateMinutes: number;
  totalOvertimeMinutes: number;
  totalAttendanceDeductions: number;
  specialDatesCount: number;
}

/**
 * Summarizes all existing attendance records across all dates/months
 * for the Owner-Only "Reset All Attendance" confirmation preview.
 */
export function computeGlobalAttendancePreviewStats(
  attendanceMap: Record<string, AttendanceRecord> | undefined,
  specialWorkingDates?: Record<string, boolean>
): GlobalAttendancePreviewStats {
  const allEntries = Object.values(attendanceMap || {}).filter(Boolean);
  const markedRecords = allEntries.filter((r) => r.status !== 'not_marked');
  const monthSet = new Set<string>();
  const staffSet = new Set<string>();

  let presentDays = 0;
  let lateDays = 0;
  let absentDays = 0;
  let halfDays = 0;
  let leaveDays = 0;
  let totalWorkedMinutes = 0;
  let totalActualLateMinutes = 0;
  let totalOvertimeMinutes = 0;
  let totalAttendanceDeductions = 0;

  markedRecords.forEach((rec) => {
    if (rec.date && /^\d{4}-\d{2}/.test(rec.date)) {
      monthSet.add(rec.date.slice(0, 7));
    }
    if (rec.employeeId) {
      staffSet.add(rec.employeeId);
    }

    totalWorkedMinutes += calculateWorkedMinutesForRecord(rec);
    totalActualLateMinutes += Math.max(
      Number(rec.actualLateMinutes) || 0,
      Number(rec.manualLateMinutes) || 0
    );
    totalOvertimeMinutes += Number(rec.overtimeMinutes) || 0;
    totalAttendanceDeductions =
      Math.round((totalAttendanceDeductions + (Number(rec.totalDeduction) || 0)) * 100) / 100;

    if (rec.status === 'present' || rec.status === 'special_work') {
      presentDays += 1;
      if ((Number(rec.chargeableLateMinutes) || 0) > 0) {
        lateDays += 1;
      }
    } else if (rec.status === 'late') {
      presentDays += 1;
      lateDays += 1;
    } else if (rec.status === 'absent') {
      absentDays += 1;
    } else if (rec.status === 'half_day') {
      halfDays += 1;
    } else if (
      rec.status === 'paid_leave' ||
      rec.status === 'unpaid_leave' ||
      rec.status === 'weekly_off' ||
      rec.status === 'holiday'
    ) {
      leaveDays += 1;
    }
  });

  const activeSpecialDates = Object.entries(specialWorkingDates || {})
    .filter(([, active]) => Boolean(active))
    .map(([d]) => d);
  activeSpecialDates.forEach((d) => {
    if (/^\d{4}-\d{2}/.test(d)) {
      monthSet.add(d.slice(0, 7));
    }
  });

  return {
    totalRecords: markedRecords.length,
    rawRecordCount: allEntries.length,
    distinctMonths: Array.from(monthSet).sort(),
    staffAffected: staffSet.size,
    presentDays,
    lateDays,
    absentDays,
    halfDays,
    leaveDays,
    totalWorkedMinutes,
    totalActualLateMinutes,
    totalOvertimeMinutes,
    totalAttendanceDeductions,
    specialDatesCount: activeSpecialDates.length,
  };
}

/**
 * Groups all existing marked attendance records (and active special working dates)
 * into immutable per-month AttendanceArchiveDoc backups before clearing all attendance.
 */
export function buildAllAttendanceBackupArchives(params: {
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  periodLabel?: string;
  records: AttendanceRecord[];
  employees: Employee[];
  departments: Department[];
  specialWorkingDates?: Record<string, boolean>;
  fallbackMonth?: string;
  archivedAt?: string;
}): {
  archiveDocs: AttendanceArchiveDoc[];
  distinctMonths: string[];
  clearedSpecialDates: string[];
} {
  const {
    archivedBy,
    archivedByUid,
    reason,
    periodLabel,
    records,
    employees,
    departments,
    specialWorkingDates,
    fallbackMonth,
  } = params;

  const archivedAt = params.archivedAt || new Date().toISOString();
  const defaultMonth =
    fallbackMonth && /^\d{4}-\d{2}$/.test(fallbackMonth)
      ? fallbackMonth
      : archivedAt.slice(0, 7);

  const markedRecords = (records || []).filter((r) => Boolean(r && r.status !== 'not_marked'));
  const recordsByMonth = new Map<string, AttendanceRecord[]>();

  markedRecords.forEach((rec) => {
    const monthKey =
      rec.date && /^\d{4}-\d{2}/.test(rec.date) ? rec.date.slice(0, 7) : defaultMonth;
    const normalizedRec =
      rec.date && rec.date.startsWith(`${monthKey}-`)
        ? rec
        : { ...rec, date: `${monthKey}-01` };
    const list = recordsByMonth.get(monthKey) || [];
    list.push(normalizedRec);
    recordsByMonth.set(monthKey, list);
  });

  const specialDatesByMonth = new Map<string, string[]>();
  const clearedSpecialDates: string[] = [];
  Object.entries(specialWorkingDates || {}).forEach(([dateKey, active]) => {
    if (!active) return;
    clearedSpecialDates.push(dateKey);
    const monthKey = /^\d{4}-\d{2}/.test(dateKey) ? dateKey.slice(0, 7) : defaultMonth;
    const list = specialDatesByMonth.get(monthKey) || [];
    list.push(dateKey);
    specialDatesByMonth.set(monthKey, list);
  });
  clearedSpecialDates.sort();

  const allMonthKeys = Array.from(
    new Set([...recordsByMonth.keys(), ...specialDatesByMonth.keys()])
  ).sort();

  const archiveDocs: AttendanceArchiveDoc[] = [];
  const cleanReason =
    reason?.trim() || 'Owner global test attendance reset (Reset All Attendance)';

  allMonthKeys.forEach((monthKey) => {
    const monthRecs = recordsByMonth.get(monthKey) || [];
    const monthSpecialDates = (specialDatesByMonth.get(monthKey) || []).sort();

    if (monthRecs.length === 0 && monthSpecialDates.length === 0) {
      return;
    }

    // Respect Firestore rule limit of <= 5000 records per archive doc & compute deterministic IDs
    const chunkSize = 5000;
    const totalChunks = Math.max(1, Math.ceil(monthRecs.length / chunkSize));
    for (let chunkIdx = 0; chunkIdx < totalChunks; chunkIdx++) {
      const slice = monthRecs.slice(chunkIdx * chunkSize, (chunkIdx + 1) * chunkSize);
      const specialChunk = chunkIdx === 0 ? monthSpecialDates : [];
      const sliceSignatureInput = JSON.stringify({
        month: monthKey,
        periodLabel: periodLabel || '',
        archivedByUid,
        chunkIdx,
        specialDates: specialChunk,
        records: slice
          .map(
            (r) =>
              `${r.id || ''}|${r.employeeId}|${r.date}|${r.status}|${r.checkInTime || ''}|${r.checkOutTime || ''}|${toSafeFiniteNumber(r.totalDeduction, 0)}|${r.updatedAt || ''}`
          )
          .sort(),
      });
      const sig = computeStableArchiveSignature(sliceSignatureInput);
      const archiveId =
        totalChunks === 1
          ? `${monthKey}_all_${sig}`
          : `${monthKey}_all_${sig}_${chunkIdx + 1}`;
      archiveDocs.push(
        buildMonthlyAttendanceArchive({
          month: monthKey,
          archivedBy,
          archivedByUid,
          reason: cleanReason,
          periodLabel,
          records: slice,
          employees,
          departments,
          specialWorkingDatesCleared: specialChunk,
          archiveId,
          archivedAt,
        })
      );
    }
  });

  return {
    archiveDocs,
    distinctMonths: allMonthKeys,
    clearedSpecialDates,
  };
}

export interface CompleteTestDataPreviewStats {
  attendance: GlobalAttendancePreviewStats;
  distinctTestMonths: string[];
  adjustmentsCount: number;
  adjustmentsTotalAmount: number;
  monthlyMinutesCount: number;
  youtubeProductionCount: number;
  payrollLocksCount: number;
  finalizedMonthsCount: number;
  payrollSnapshotsCount: number;
  employeeSnapshotsCount: number;
  salaryChangeRequestsCount: number;
  salaryRequestNotesCount: number;
  preservedPaymentsCount: number;
  preservedPaymentsTotal: number;
  totalStaffPreserved: number;
  totalDepartmentsPreserved: number;
}

/**
 * Summarizes ALL testing-period attendance and payroll data that will be archived & cleared
 * versus permanent/payment data that will be preserved during a Complete Owner-Only Test Data Reset.
 */
export function computeCompleteTestDataPreviewStats(params: {
  attendance?: Record<string, AttendanceRecord>;
  specialWorkingDates?: Record<string, boolean>;
  adjustments?: SalaryAdjustment[];
  monthlyMinutes?: Record<string, MonthlyMinutesRecord>;
  youtubeProduction?: Record<string, YouTubeProductionEntry>;
  payrollLocks?: Record<string, MonthlyPayrollLock>;
  payrollSnapshots?: Record<string, PayrollMonthSnapshotDoc>;
  employeeSnapshots?: Record<string, EmployeeMonthlySnapshotDoc>;
  salaryChangeRequests?: SalaryChangeRequest[];
  salaryRequestNotes?: Record<string, unknown>;
  salaryPayments?: SalaryPayment[];
  employeesCount?: number;
  departmentsCount?: number;
}): CompleteTestDataPreviewStats {
  const attendanceStats = computeGlobalAttendancePreviewStats(
    params.attendance,
    params.specialWorkingDates
  );
  const monthSet = new Set<string>(attendanceStats.distinctMonths);

  const adjustments = params.adjustments || [];
  let adjustmentsTotalAmount = 0;
  adjustments.forEach((adj) => {
    if (adj?.month && /^\d{4}-\d{2}$/.test(adj.month)) monthSet.add(adj.month);
    adjustmentsTotalAmount = Math.round((adjustmentsTotalAmount + (Number(adj?.amount) || 0)) * 100) / 100;
  });

  const monthlyMinutesList = Object.values(params.monthlyMinutes || {}).filter(Boolean);
  monthlyMinutesList.forEach((m) => {
    if (m.month && /^\d{4}-\d{2}$/.test(m.month)) monthSet.add(m.month);
  });

  const ytList = Object.values(params.youtubeProduction || {}).filter(Boolean);
  ytList.forEach((y) => {
    if (y.month && /^\d{4}-\d{2}$/.test(y.month)) monthSet.add(y.month);
  });

  const lockEntries = Object.entries(params.payrollLocks || {});
  let finalizedMonthsCount = 0;
  lockEntries.forEach(([m, lock]) => {
    if (/^\d{4}-\d{2}$/.test(m)) monthSet.add(m);
    if (lock && (lock.isFinalized || lock.status !== 'draft')) {
      finalizedMonthsCount += 1;
    }
  });

  const payrollSnapKeys = Object.keys(params.payrollSnapshots || {});
  payrollSnapKeys.forEach((m) => {
    if (/^\d{4}-\d{2}$/.test(m)) monthSet.add(m);
  });

  const empSnaps = Object.values(params.employeeSnapshots || {}).filter(Boolean);
  empSnaps.forEach((s) => {
    if (s.month && /^\d{4}-\d{2}$/.test(s.month)) monthSet.add(s.month);
  });

  const salaryReqs = params.salaryChangeRequests || [];
  salaryReqs.forEach((r) => {
    if (r?.requestDate && /^\d{4}-\d{2}/.test(r.requestDate)) {
      monthSet.add(r.requestDate.slice(0, 7));
    }
  });

  const payments = params.salaryPayments || [];
  const preservedPaymentsTotal =
    Math.round(
      payments.reduce((sum, p) => sum + (Number(p?.paidAmount) || 0), 0) * 100
    ) / 100;

  return {
    attendance: attendanceStats,
    distinctTestMonths: Array.from(monthSet).sort(),
    adjustmentsCount: adjustments.length,
    adjustmentsTotalAmount,
    monthlyMinutesCount: monthlyMinutesList.length,
    youtubeProductionCount: ytList.length,
    payrollLocksCount: lockEntries.length,
    finalizedMonthsCount,
    payrollSnapshotsCount: payrollSnapKeys.length,
    employeeSnapshotsCount: empSnaps.length,
    salaryChangeRequestsCount: salaryReqs.length,
    salaryRequestNotesCount: Object.keys(params.salaryRequestNotes || {}).length,
    preservedPaymentsCount: payments.length,
    preservedPaymentsTotal,
    totalStaffPreserved: params.employeesCount ?? 0,
    totalDepartmentsPreserved: params.departmentsCount ?? 0,
  };
}

/**
 * Builds an immutable PayrollArchiveDoc clearly labeled "Previous Testing Period"
 * capturing calculated per-staff & per-month payroll totals before resetting all test data.
 */
export function buildPreviousTestingPayrollArchive(params: {
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  newCycleStartMonth: string;
  employees: Employee[];
  departments: Department[];
  attendanceRecords: AttendanceRecord[];
  specialWorkingDates?: Record<string, boolean>;
  adjustments: SalaryAdjustment[];
  monthlyMinutes: Record<string, MonthlyMinutesRecord>;
  staffTargets: Record<string, StaffTargetConfig>;
  salaryRules: SalaryCalculationRules;
  settings: OfficeSettings;
  payrollLocks: Record<string, MonthlyPayrollLock>;
  payrollSnapshots: Record<string, PayrollMonthSnapshotDoc>;
  employeeSnapshots: Record<string, EmployeeMonthlySnapshotDoc>;
  youtubeProduction?: Record<string, YouTubeProductionEntry>;
  youtubeConfigs?: Record<string, YouTubeEmployeeConfig>;
  salaryChangeRequestsCount?: number;
  salaryRequestNotesCount?: number;
  preservedPayments?: SalaryPayment[];
  fallbackMonth?: string;
  archivedAt?: string;
  archiveId?: string;
  lastTestResetAt?: string;
}): PayrollArchiveDoc {
  const archivedAt = params.archivedAt || new Date().toISOString();

  const monthSet = new Set<string>();
  params.attendanceRecords.forEach((r) => {
    if (r?.date && /^\d{4}-\d{2}/.test(r.date) && r.status !== 'not_marked') {
      monthSet.add(r.date.slice(0, 7));
    }
  });
  params.adjustments.forEach((a) => {
    if (a?.month && /^\d{4}-\d{2}$/.test(a.month)) monthSet.add(a.month);
  });
  Object.values(params.monthlyMinutes || {}).forEach((m) => {
    if (m?.month && /^\d{4}-\d{2}$/.test(m.month)) monthSet.add(m.month);
  });
  Object.values(params.youtubeProduction || {}).forEach((y) => {
    if (y?.month && /^\d{4}-\d{2}$/.test(y.month)) monthSet.add(y.month);
  });
  Object.keys(params.payrollLocks || {}).forEach((m) => {
    if (/^\d{4}-\d{2}$/.test(m)) monthSet.add(m);
  });
  Object.keys(params.payrollSnapshots || {}).forEach((m) => {
    if (/^\d{4}-\d{2}$/.test(m)) monthSet.add(m);
  });
  Object.values(params.employeeSnapshots || {}).forEach((s) => {
    if (s?.month && /^\d{4}-\d{2}$/.test(s.month)) monthSet.add(s.month);
  });

  if (monthSet.size === 0) {
    const fallback =
      params.fallbackMonth && /^\d{4}-\d{2}$/.test(params.fallbackMonth)
        ? params.fallbackMonth
        : archivedAt.slice(0, 7);
    monthSet.add(fallback);
  }

  const months = Array.from(monthSet).sort().slice(0, 60);
  const deptNameMap = new Map<string, string>();
  params.departments.forEach((d) => deptNameMap.set(d.id, d.name));

  const employeeSummaries: ArchivedPayrollEmployeeSummary[] = [];
  const monthTotals: ArchivedPayrollMonthTotal[] = [];

  for (const month of months) {
    const monthAtt = params.attendanceRecords.filter((r) => r.date?.startsWith(`${month}-`));
    const lock = params.payrollLocks[month];
    const payrollStatus: PayrollStatus = lock?.status || 'draft';

    let mBasic = 0;
    let mBonuses = 0;
    let mDeductions = 0;
    let mNet = 0;

    for (const emp of params.employees) {
      const deptName = deptNameMap.get(emp.departmentId) || 'Department';
      const empAtt = monthAtt.filter((r) => r.employeeId === emp.id);
      const summary = calculateMonthlyEmployeePayroll(
        emp,
        month,
        empAtt,
        params.adjustments,
        params.settings,
        deptName,
        params.specialWorkingDates,
        params.youtubeProduction,
        params.youtubeConfigs,
        {
          salaryRules: params.salaryRules,
          staffTargets: params.staffTargets,
          monthlyMinutes: params.monthlyMinutes,
          payrollLocks: params.payrollLocks,
          employeeSnapshots: params.employeeSnapshots,
        }
      );

      mBasic = Math.round((mBasic + toSafeFiniteNumber(summary.basicSalary, 0)) * 100) / 100;
      mBonuses = Math.round((mBonuses + toSafeFiniteNumber(summary.totalBonuses, 0)) * 100) / 100;
      mDeductions = Math.round((mDeductions + toSafeFiniteNumber(summary.totalDeductions, 0)) * 100) / 100;
      mNet = Math.round((mNet + toSafeFiniteNumber(summary.estimatedPayableSalary, 0)) * 100) / 100;

      if (employeeSummaries.length < 2000) {
        employeeSummaries.push({
          month,
          employeeId: emp.id || '',
          employeeName: emp.name || emp.id || 'Staff',
          departmentId: emp.departmentId || '',
          departmentName: deptName,
          staffType: emp.staffType === 'dept_admin' ? 'dept_admin' : 'worker',
          basicSalary: toSafeFiniteNumber(summary.basicSalary, 0),
          earnedBasicSalary: toSafeFiniteNumber(summary.earnedBasicSalary ?? summary.basicSalary, 0),
          shortageSalaryReduction: toSafeFiniteNumber(summary.shortageSalaryReduction, 0),
          targetMinutes: toSafeFiniteNumber(summary.targetMinutes, 0),
          completedMinutes: toSafeFiniteNumber(summary.completedMinutes, 0),
          extraMinutes: toSafeFiniteNumber(summary.extraMinutes, 0),
          shortageMinutes: toSafeFiniteNumber(summary.shortageMinutes, 0),
          extraMinuteBonus: toSafeFiniteNumber(summary.extraMinuteBonus, 0),
          performanceBonus: toSafeFiniteNumber(summary.performanceBonus, 0),
          otherApprovedBonuses: toSafeFiniteNumber(summary.otherApprovedBonuses, 0),
          totalBonuses: toSafeFiniteNumber(summary.totalBonuses, 0),
          lateDeductions: toSafeFiniteNumber(summary.lateDeductions, 0),
          absenceDeductions: toSafeFiniteNumber(summary.absenceDeductions, 0),
          shortageMinuteDeductions: toSafeFiniteNumber(summary.shortageMinuteDeductions, 0),
          otherApprovedDeductions: toSafeFiniteNumber(summary.otherApprovedDeductions, 0),
          totalDeductions: toSafeFiniteNumber(summary.totalDeductions, 0),
          estimatedPayableSalary: toSafeFiniteNumber(summary.estimatedPayableSalary, 0),
          presentDays: toSafeFiniteNumber(summary.presentDays, 0),
          absentDays: toSafeFiniteNumber(summary.absentDays, 0),
          lateDays: toSafeFiniteNumber(summary.lateDays, 0),
          wasFinalized: Boolean(summary.isFinalized),
        });
      }
    }

    monthTotals.push({
      month,
      staffCount: params.employees.length,
      totalBasicSalary: mBasic,
      totalBonuses: mBonuses,
      totalDeductions: mDeductions,
      totalEstimatedPayroll: mNet,
      payrollStatus,
    });
  }

  const preservedPayments = params.preservedPayments || [];
  const preservedPaymentsTotal = Math.max(
    0,
    Math.round(
      preservedPayments.reduce((sum, p) => sum + toSafeFiniteNumber(p?.paidAmount, 0), 0) * 100
    ) / 100
  );

  const clearedCounts = {
    adjustments: params.adjustments.length,
    monthlyMinutes: Object.keys(params.monthlyMinutes || {}).length,
    youtubeProduction: Object.keys(params.youtubeProduction || {}).length,
    payrollLocks: Object.keys(params.payrollLocks || {}).length,
    payrollSnapshots: Object.keys(params.payrollSnapshots || {}).length,
    employeeSnapshots: Object.keys(params.employeeSnapshots || {}).length,
    salaryChangeRequests: params.salaryChangeRequestsCount ?? 0,
    salaryRequestNotes: params.salaryRequestNotesCount ?? 0,
  };

  const payrollSig = computeStableArchiveSignature(
    JSON.stringify({
      newCycleStartMonth: params.newCycleStartMonth,
      archivedByUid: params.archivedByUid,
      months,
      summaries: employeeSummaries.map(
        (s) =>
          `${s.month}|${s.employeeId}|${s.basicSalary}|${s.completedMinutes}|${s.totalBonuses}|${s.totalDeductions}|${s.estimatedPayableSalary}|${s.presentDays}|${s.absentDays}`
      ),
      clearedCounts,
      preservedPaymentsCount: preservedPayments.length,
      preservedPaymentsTotal,
      lastTestResetAt: params.lastTestResetAt || '',
    })
  );

  const archiveId = (params.archiveId || `payroll_test_${params.newCycleStartMonth}_${payrollSig}`).replace(
    /[^a-zA-Z0-9_\-]/g,
    '_'
  );

  return sanitizeForFirestore({
    id: archiveId,
    periodLabel: 'Previous Testing Period',
    months,
    newCycleStartMonth: params.newCycleStartMonth,
    archivedAt,
    archivedBy: (params.archivedBy || 'Owner').trim().slice(0, 120) || 'Owner',
    archivedByUid: (params.archivedByUid || '').trim(),
    reason: (
      params.reason?.trim() ||
      `Complete Owner-Only Test Data Reset — Fresh cycle from ${params.newCycleStartMonth}`
    ).slice(0, 500),
    employeeSummaries,
    monthTotals,
    clearedCounts,
    preservedPaymentsCount: preservedPayments.length,
    preservedPaymentsTotal,
  });
}

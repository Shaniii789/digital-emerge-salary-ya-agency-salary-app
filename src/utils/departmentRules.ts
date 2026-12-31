/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AttendanceStatus,
  Department,
  Employee,
  OfficeSettings,
} from '../types';
import { normalizeDepartmentKey } from './storage';

export const SHUJABAD_DEPT_ID = 'dept-shujabad-yt';
export const SHUJABAD_DEPT_NAME = 'Shujabad YouTube Automation';
export const SHUJABAD_OFFICIAL_SHIFT_START = '08:00'; // 08:00 AM
export const SHUJABAD_OFFICIAL_SHIFT_END = '17:00'; // 05:00 PM
export const SHUJABAD_ELAPSED_SHIFT_MINUTES = 540; // Strictly 08:00 AM - 05:00 PM = 9 hours = 540 mins (never 11h)
export const SHUJABAD_DAILY_WORKING_HOURS = 9;
export const SHUJABAD_WORKING_DAYS_PER_WEEK = 7;

export function sanitizeBreakDurationMinutes(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return 0;
  return Math.max(0, Math.min(240, Math.round(num)));
}

export const SHUJABAD_ALLOWED_STATUSES: AttendanceStatus[] = [
  'present',
  'late',
  'absent',
];

export const DEFAULT_DEPT_ADMIN_ALLOWED_STATUSES: AttendanceStatus[] = [
  'present',
  'late',
  'absent',
  'half_day',
  'paid_leave',
  'unpaid_leave',
];

export const DEFAULT_OWNER_ALLOWED_STATUSES: AttendanceStatus[] = [
  'present',
  'late',
  'half_day',
  'weekly_off',
  'absent',
  'paid_leave',
  'unpaid_leave',
  'holiday',
  'special_work',
];

export interface DepartmentAttendancePolicy {
  isShujabad: boolean;
  officialShiftStart: string;
  officialShiftEnd: string;
  elapsedShiftMinutes: number;
  breakDurationMinutes: number;
  netWorkingMinutes: number;
  dailyWorkingHours: number;
  workingDaysPerWeek: number;
  weeklyOffEnabled: boolean;
  leaveOptionsEnabled: boolean;
  ownerAllowedStatuses: AttendanceStatus[];
  deptAdminAllowedStatuses: AttendanceStatus[];
}

/**
 * Parses "HH:mm" time string into minutes since 00:00.
 */
export function parseTimeHHMMToMinutes(timeStr?: string | null): number {
  if (!timeStr) return 0;
  const parts = timeStr.trim().split(':');
  if (parts.length < 2) return 0;
  const hours = parseInt(parts[0], 10);
  const minutes = parseInt(parts[1], 10);
  if (isNaN(hours) || isNaN(minutes)) return 0;
  return hours * 60 + minutes;
}

/**
 * Determines whether a department is the Shujabad YouTube Automation department
 * (whose rules disable weekly holidays/leaves and enforce 08:00 AM - 05:00 PM shift).
 */
export function isShujabadDepartment(
  departmentId?: string,
  departmentName?: string,
  departments?: Department[]
): boolean {
  if (departmentId === SHUJABAD_DEPT_ID) return true;
  if (normalizeDepartmentKey(departmentName) === normalizeDepartmentKey(SHUJABAD_DEPT_NAME)) {
    return true;
  }
  if (departments && departmentId) {
    const found = departments.find((d) => d.id === departmentId);
    if (
      found &&
      (normalizeDepartmentKey(found.name) === normalizeDepartmentKey(SHUJABAD_DEPT_NAME) ||
        found.code?.trim().toUpperCase() === 'SYT')
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Returns authoritative working-hours, weekly-off, leave, and status policy per department.
 */
export function getDepartmentAttendancePolicy(
  departmentId?: string,
  settings?: Partial<OfficeSettings>,
  departments?: Department[],
  departmentName?: string
): DepartmentAttendancePolicy {
  const isShujabad = isShujabadDepartment(departmentId, departmentName, departments);
  if (isShujabad) {
    const breakDurationMinutes = sanitizeBreakDurationMinutes(
      settings?.shujabadBreakDurationMinutes ?? 0
    );
    const netWorkingMinutes = Math.max(60, SHUJABAD_ELAPSED_SHIFT_MINUTES - breakDurationMinutes);
    const dailyWorkingHours = Math.round((netWorkingMinutes / 60) * 100) / 100;
    return {
      isShujabad: true,
      officialShiftStart: SHUJABAD_OFFICIAL_SHIFT_START,
      officialShiftEnd: SHUJABAD_OFFICIAL_SHIFT_END,
      elapsedShiftMinutes: SHUJABAD_ELAPSED_SHIFT_MINUTES,
      breakDurationMinutes,
      netWorkingMinutes,
      dailyWorkingHours,
      workingDaysPerWeek: SHUJABAD_WORKING_DAYS_PER_WEEK,
      weeklyOffEnabled: false,
      leaveOptionsEnabled: false,
      ownerAllowedStatuses: SHUJABAD_ALLOWED_STATUSES,
      deptAdminAllowedStatuses: SHUJABAD_ALLOWED_STATUSES,
    };
  }

  const officialStart = settings?.defaultShiftStart || '09:00';
  const officialEnd = settings?.defaultShiftEnd || '17:00';
  const dailyHrs = settings?.dailyWorkingHours || 8;
  const elapsedMinutes = Math.max(
    60,
    parseTimeHHMMToMinutes(officialEnd) - parseTimeHHMMToMinutes(officialStart) || Math.round(dailyHrs * 60)
  );

  return {
    isShujabad: false,
    officialShiftStart: officialStart,
    officialShiftEnd: officialEnd,
    elapsedShiftMinutes: elapsedMinutes,
    breakDurationMinutes: 0,
    netWorkingMinutes: Math.max(60, Math.round(dailyHrs * 60)),
    dailyWorkingHours: dailyHrs,
    workingDaysPerWeek: 5,
    weeklyOffEnabled: true,
    leaveOptionsEnabled: true,
    ownerAllowedStatuses: DEFAULT_OWNER_ALLOWED_STATUSES,
    deptAdminAllowedStatuses: DEFAULT_DEPT_ADMIN_ALLOWED_STATUSES,
  };
}

/**
 * Resolves effective scheduled shift timings for a worker/admin.
 * Shujabad YouTube Automation enforces 08:00 AM - 05:00 PM (540m elapsed minus configurable break, 7 days/week).
 * Other three departments preserve configured shift/office defaults.
 */
export function getEffectiveShiftForEmployee(
  employee: Pick<
    Employee,
    'departmentId' | 'shiftStartTime' | 'shiftEndTime' | 'dailyWorkingHours' | 'workingDaysPerWeek'
  >,
  settings?: Partial<OfficeSettings>,
  departments?: Department[],
  departmentName?: string
): {
  isShujabad: boolean;
  shiftStartTime: string;
  shiftEndTime: string;
  elapsedShiftMinutes: number;
  breakDurationMinutes: number;
  netWorkingMinutes: number;
  dailyWorkingHours: number;
  workingDaysPerWeek: number;
} {
  const policy = getDepartmentAttendancePolicy(
    employee.departmentId,
    settings,
    departments,
    departmentName
  );
  if (policy.isShujabad) {
    return {
      isShujabad: true,
      shiftStartTime: SHUJABAD_OFFICIAL_SHIFT_START,
      shiftEndTime: SHUJABAD_OFFICIAL_SHIFT_END,
      elapsedShiftMinutes: policy.elapsedShiftMinutes,
      breakDurationMinutes: policy.breakDurationMinutes,
      netWorkingMinutes: policy.netWorkingMinutes,
      dailyWorkingHours: policy.dailyWorkingHours,
      workingDaysPerWeek: SHUJABAD_WORKING_DAYS_PER_WEEK,
    };
  }

  const effStart = employee.shiftStartTime || policy.officialShiftStart;
  const effEnd = employee.shiftEndTime || policy.officialShiftEnd;
  const effHours =
    employee.dailyWorkingHours && employee.dailyWorkingHours > 0
      ? employee.dailyWorkingHours
      : policy.dailyWorkingHours;
  const rawSpan = parseTimeHHMMToMinutes(effEnd) - parseTimeHHMMToMinutes(effStart);
  const elapsedShiftMinutes = rawSpan > 0 ? rawSpan : Math.max(60, Math.round(effHours * 60));

  return {
    isShujabad: false,
    shiftStartTime: effStart,
    shiftEndTime: effEnd,
    elapsedShiftMinutes,
    breakDurationMinutes: 0,
    netWorkingMinutes: Math.max(60, Math.round(effHours * 60)),
    dailyWorkingHours: effHours,
    workingDaysPerWeek: employee.workingDaysPerWeek || 5,
  };
}

/**
 * Computes late minutes by comparing "HH:mm" checkInTime against shiftStartTime ("HH:mm").
 */
export function computeLateMinutesFromCheckIn(
  checkInTime: string | null | undefined,
  shiftStartTime: string
): number {
  if (!checkInTime || !/^\d{1,2}:\d{2}$/.test(checkInTime.trim())) return 0;
  const inMin = parseTimeHHMMToMinutes(checkInTime);
  const startMin = parseTimeHHMMToMinutes(shiftStartTime);
  return Math.max(0, inMin - startMin);
}

/**
 * Formats "HH:mm" 24-hour string into readable 12-hour format (e.g. "08:00" -> "08:00 AM").
 */
export function formatShiftTime12h(timeStr: string): string {
  const [hStr, mStr] = (timeStr || '09:00').split(':');
  const h = parseInt(hStr, 10);
  const m = parseInt(mStr, 10);
  if (isNaN(h) || isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${String(h12).padStart(2, '0')}:${String(m).padStart(2, '0')} ${period}`;
}

/**
 * Server/client domain guard validating attendance submission against department & role policies.
 */
export function validateDepartmentAttendanceInput(params: {
  employee: Pick<
    Employee,
    'departmentId' | 'shiftStartTime' | 'shiftEndTime' | 'dailyWorkingHours' | 'workingDaysPerWeek'
  >;
  status: AttendanceStatus;
  checkInTime?: string | null;
  manualLateMinutes?: number;
  settings?: Partial<OfficeSettings>;
  departments?: Department[];
  departmentName?: string;
  role: 'owner' | 'dept_admin';
}): {
  valid: boolean;
  error?: string;
  effectiveCheckInTime: string | null;
  effectiveLateMinutes?: number;
} {
  const policy = getDepartmentAttendancePolicy(
    params.employee.departmentId,
    params.settings,
    params.departments,
    params.departmentName
  );
  const allowedList =
    params.role === 'owner' ? policy.ownerAllowedStatuses : policy.deptAdminAllowedStatuses;

  if (!allowedList.includes(params.status)) {
    return {
      valid: false,
      error: policy.isShujabad
        ? 'Weekly holidays and leave options (Paid Leave, Unpaid Leave, Half Day, Holiday) are disabled for Shujabad YouTube Automation. Allowed statuses: Present, Late, Absent.'
        : 'Selected attendance status is not permitted for this role.',
      effectiveCheckInTime: null,
    };
  }

  const effectiveShift = getEffectiveShiftForEmployee(
    params.employee,
    params.settings,
    params.departments,
    params.departmentName
  );

  if (params.status === 'absent' || params.status === 'paid_leave' || params.status === 'unpaid_leave' || params.status === 'weekly_off' || params.status === 'holiday') {
    return {
      valid: true,
      effectiveCheckInTime: null,
      effectiveLateMinutes: 0,
    };
  }

  const cleanCheckIn = params.checkInTime?.trim() || null;
  const computedLate = computeLateMinutesFromCheckIn(cleanCheckIn, effectiveShift.shiftStartTime);
  const explicitManual = Math.max(0, Math.round(Number(params.manualLateMinutes) || 0));
  const resolvedLateMinutes = Math.max(computedLate, explicitManual);

  if (policy.isShujabad && params.status === 'late') {
    if (!cleanCheckIn || !/^\d{1,2}:\d{2}$/.test(cleanCheckIn)) {
      return {
        valid: false,
        error: 'For Shujabad YouTube Automation, Check-In Time must be recorded when marking Late.',
        effectiveCheckInTime: null,
      };
    }
    if (resolvedLateMinutes <= 0) {
      return {
        valid: false,
        error: `For Shujabad YouTube Automation (08:00 AM shift), Late Minutes must be greater than 0 when marking Late.`,
        effectiveCheckInTime: cleanCheckIn,
      };
    }
  }

  if (policy.isShujabad && params.status === 'present' && (!cleanCheckIn || !/^\d{1,2}:\d{2}$/.test(cleanCheckIn))) {
    return {
      valid: false,
      error: 'Please record a valid Check-In Time for Shujabad YouTube Automation attendance.',
      effectiveCheckInTime: null,
    };
  }

  return {
    valid: true,
    effectiveCheckInTime: cleanCheckIn,
    effectiveLateMinutes: params.status === 'late' ? resolvedLateMinutes : undefined,
  };
}

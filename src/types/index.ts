/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type DepartmentId = string;

export interface Department {
  id: DepartmentId;
  name: string;
  code: string; // e.g. "EC", "FB", "YT"
  location?: string; // e.g. "Shujabad", "Multan"
  color: string;
  description?: string;
  isActive: boolean;
  createdAt: string;
}

export type EmploymentStatus = 'active' | 'inactive' | 'on_leave';
export type PaymentMethod = 'Bank Transfer' | 'JazzCash' | 'Easypaisa' | 'Cash';
export type UserRole = 'owner' | 'admin' | 'mini_admin' | 'dept_admin' | 'employee';
export type StaffType = 'worker' | 'dept_admin';

export interface UserAccount {
  uid: string;
  username: string;
  role: UserRole;
  email?: string;
  phone?: string;
  linkedEmployeeId?: string; // Set for employees (and optional legacy dept_admin record)
  assignedDepartmentId?: string; // Legacy single department scope for admin / mini_admin / dept_admin
  assignedDepartmentIds?: string[]; // Owner-assigned departments (primary IDs: dept-shujabad-yt, dept-youtube, dept-ecommerce)
  canViewSalary?: boolean; // Employees only: read-only own salary. Always false for mini_admin / dept_admin
  canViewPersonalSalary?: boolean; // Deprecated legacy flag; ignored for mini_admin / dept_admin
  canAddStaff?: boolean; // Owner-controlled toggle allowing a mini_admin to add new zero-salary staff profiles
  canDeactivateStaff?: boolean; // Owner-controlled toggle allowing an admin to deactivate (never permanently delete) staff in assigned departments
  passwordHash?: string; // Optional legacy hash
  salt?: string;
  isActive: boolean;
  createdAt: string;
  lastLoginAt?: string;
  mustChangePassword?: boolean;
}

export interface EmployeeContact {
  phone?: string;
  email?: string;
  emergencyContact?: string;
  cnic?: string; // National ID e.g. 35201-1234567-8
  paymentMethod: PaymentMethod;
  accountTitle?: string;
  accountNumber?: string;
}

export interface Employee {
  id: string; // e.g. "DES-EC-001"
  name: string;
  departmentId: DepartmentId;
  staffType?: StaffType; // 'worker' (default) or 'dept_admin'
  monthlySalary: number; // Basic salary in PKR
  joiningDate: string; // YYYY-MM-DD
  shiftStartTime: string; // HH:mm (e.g. "09:00")
  shiftEndTime: string; // HH:mm (e.g. "17:00")
  dailyWorkingHours: number; // default 8
  workingDaysPerWeek: number; // default 5 (Mon-Fri)
  status: EmploymentStatus;
  contact: EmployeeContact;
  loginAccountStatus?: 'no_account' | 'active' | 'suspended';
  linkedUsername?: string;
  linkedUid?: string;
  canViewSalary?: boolean; // Owner-controlled read-only permission for worker portal (defaults to true)
  photoUrl?: string; // Profile photo URL or compressed square data URL
  notes?: string;
  deactivatedAt?: string;
  deactivatedBy?: string;
  deactivatedByUid?: string;
  deactivatedByRole?: UserRole;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
}

/**
 * Non-salary staff directory projection stored in /employeeProfiles/{employeeId}
 * so Dept Admins can manage their own department's worker roster & attendance without accessing other workers' salaries.
 */
export interface EmployeeProfileProjection {
  id: string;
  name: string;
  departmentId: DepartmentId;
  staffType?: StaffType;
  joiningDate: string;
  shiftStartTime: string;
  shiftEndTime: string;
  dailyWorkingHours: number;
  workingDaysPerWeek: number;
  status: EmploymentStatus;
  loginAccountStatus?: 'no_account' | 'active' | 'suspended';
  linkedUsername?: string;
  linkedUid?: string;
  canViewSalary?: boolean;
  photoUrl?: string;
  deactivatedAt?: string;
  deactivatedBy?: string;
  deactivatedByUid?: string;
  deactivatedByRole?: UserRole;
  updatedAt: string;
}

export type AttendanceStatus =
  | 'present'
  | 'absent'
  | 'late'
  | 'paid_leave'
  | 'unpaid_leave'
  | 'half_day'
  | 'weekly_off'
  | 'holiday'
  | 'special_work'
  | 'not_marked';

export interface AttendanceEditEntry {
  editedAt: string;
  editedBy: string;
  editedByUid?: string;
  editedByRole: UserRole;
  reason?: string;
  oldValue: string;
  newValue: string;
}

export interface AttendanceRecord {
  id: string; // `${employeeId}_${date}`
  employeeId: string;
  departmentId?: string;
  date: string; // YYYY-MM-DD
  dayName?: string; // "Monday", "Saturday", etc.
  status: AttendanceStatus;
  checkInTime: string | null; // "09:20" or null
  checkOutTime: string | null; // "17:00" or null
  manualLateMinutes?: number; // Explicit late minutes when status is 'late'
  actualLateMinutes: number;
  chargeableLateMinutes: number; // Max(0, actual - grace)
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
  deductionReason?: string;
  notes?: string;
  isSpecialWorkingDay?: boolean; // When owner declares Sat/Sun as working
  isCorrected?: boolean;
  correctionReason?: string;
  submittedByUid?: string;
  lastEditedBy?: string;
  lastEditedByUid?: string;
  lastEditedByRole?: UserRole;
  lastEditedAt?: string;
  editHistory?: AttendanceEditEntry[];
  updatedAt: string;
  updatedBy: string;
}

export type AdjustmentType =
  | 'advance'
  | 'bonus'
  | 'performance_bonus'
  | 'allowance'
  | 'manual_deduction'
  | 'overtime_manual';

export interface SalaryAdjustment {
  id: string;
  employeeId: string;
  departmentId?: string;
  date: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  type: AdjustmentType;
  amount: number; // in PKR
  description: string;
  paymentMethod: PaymentMethod;
  status: 'active' | 'repaid' | 'cancelled';
  createdAt: string;
  createdBy: string;
}

export type SalaryPaymentStatus = 'paid' | 'unpaid';

export interface SalaryPayment {
  id: string;
  employeeId: string;
  employeeName: string;
  departmentId: string;
  month: string; // YYYY-MM
  grossSalary: number;
  netPayable: number;
  paidAmount: number;
  status: SalaryPaymentStatus;
  paymentDate: string; // YYYY-MM-DD
  paymentMethod: PaymentMethod;
  referenceNumber?: string;
  notes?: string;
  recordedBy: string;
  recordedByUid: string;
  createdAt: string;
  updatedAt: string;
}

export type SalaryRequestStatus = 'pending' | 'approved' | 'rejected';

export interface SalaryChangeRequest {
  id: string;
  employeeId: string;
  workerName: string;
  departmentId: string;
  departmentName?: string;
  currentSalary: number | null; // null if dept admin did not have salary view permission when submitting
  proposedSalary: number;
  reason: string;
  requestDate: string; // YYYY-MM-DD
  status: SalaryRequestStatus;
  requestedByUid: string;
  requestedByName: string;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewedAt?: string;
  approvedSalary?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SalaryRequestPrivateNote {
  requestId: string;
  note: string;
  updatedAt: string;
  updatedByUid: string;
}

export interface SalaryAuditLogEntry {
  id: string;
  userUid: string;
  performedBy: string;
  action: string;
  employeeId?: string;
  employeeName?: string;
  month?: string;
  oldValue: string;
  newValue: string;
  reason?: string;
  timestamp: string; // ISO
}

export type PayrollStatus = 'draft' | 'approved' | 'paid';

export type LateDeductionMode = 'fixed_per_late' | 'per_minute' | 'prorated_basic';
export type AbsenceDeductionMode = 'fixed_amount' | 'prorated_basic';

/**
 * Owner-configured salary calculation rates and rules.
 * Rates default to 0 (no assumed bonus or deduction rates) until explicitly set by the Owner.
 */
export interface SalaryCalculationRules {
  extraMinuteBonusRate: number; // PKR per Extra Minute (> Target)
  shortageMinuteDeductionRate: number; // PKR per Shortage Minute (< Target)
  lateDeductionMode: LateDeductionMode;
  lateDeductionRate: number; // PKR per late incident OR PKR per chargeable late minute
  lateGracePeriodMinutes: number; // e.g., 15
  absenceDeductionMode: AbsenceDeductionMode;
  absenceDeductionAmount: number; // PKR per absent day when mode === 'fixed_amount'
  halfDayDeductionAmount?: number; // Optional fixed PKR for half-day (0 = prorated 0.5 day if mode === prorated_basic, else 0)
  defaultMonthlyTargetMinutes: number; // Fallback target minutes when staff-specific target is not set
  shujabadBreakDurationMinutes?: number; // Configurable break duration for Shujabad (08:00 AM - 05:00 PM = 540m elapsed - break)
  ratesConfiguredByOwner: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface StaffTargetConfig {
  employeeId: string;
  departmentId: string;
  targetMinutes: number;
  updateSchedule?: YouTubeScheduleOption;
  updatedAt: string;
  updatedBy?: string;
}

/**
 * Single editable monthly completed-minutes record per staff member per month (`${employeeId}_${month}`).
 * Replaces previous value whenever updated (never summed).
 */
export interface MonthlyMinutesRecord {
  id: string; // `${employeeId}_${month}`
  employeeId: string;
  departmentId: string;
  month: string; // "YYYY-MM"
  completedMinutes: number;
  notes?: string;
  updatedAt: string;
  updatedBy: string;
}



/**
 * Monthly extra leave days record per employee per month (`${employeeId}_${month}`).
 * Saturday and Sunday are always excluded from leave counting.
 */
export interface MonthlyLeaveRecord {
  id: string; // `${employeeId}_${month}`
  employeeId: string;
  departmentId: string;
  month: string; // "YYYY-MM"
  leaveDays: number; // Extra leave days excluding Sat & Sun
  leaveDates?: string[]; // Optional selected YYYY-MM-DD dates (auto-filtered to exclude Sat & Sun)
  notes?: string;
  linkedUid?: string; // Allows query-safe self read in Firestore rules
  updatedAt: string;
  updatedBy: string;
}

export interface SalaryFormulaBreakdown {
  basicSalary: number;
  monthlyLeaveDays: number;
  leaveDeduction: number;
  minutesDeduction: number;
  finalRemainingSalary: number;
  earnedBasicSalary?: number;
  shortageSalaryReduction?: number;
  extraMinuteRate?: number;
  extraMinutesBonus: number;
  performanceBonus: number;
  otherApprovedBonuses: number;
  totalBonuses: number;
  lateDeductions: number;
  absenceDeductions: number;
  shortageMinuteDeductions: number;
  otherApprovedDeductions: number;
  totalDeductions: number;
  estimatedSalary: number;
  ratesConfiguredByOwner: boolean;
}

export interface EmployeePayrollSummary {
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  staffType: StaffType;
  departmentId: string;
  departmentName: string;
  month: string;

  // Core Salary & Live Estimate
  basicSalary: number;
  earnedBasicSalary: number; // Dynamic: Monthly Basic Salary * (MIN(Completed, Target) / Target)
  shortageSalaryReduction: number; // Unearned portion of Basic Salary due to short minutes (Basic - Earned)
  grossSalary: number; // Alias matching basicSalary for legacy views
  dailyRate: number;
  hourlyRate: number;
  perMinuteRate: number;
  extraMinuteRate: number; // Automatic: Basic Salary / Target Minutes

  // Simplified Leave & Minutes Salary Fields (Only Extra Leave Days [excl. Sat/Sun] & Minutes affect salary)
  monthlyLeaveDays: number;
  leaveDeduction: number;
  minutesDeduction: number;
  finalRemainingSalary: number;

  // Minutes & Productivity (Works for ALL 4 departments, Workers & Admins)
  targetMinutes: number;
  completedMinutes: number;
  remainingMinutes: number;
  extraMinutes: number; // MAX(0, Completed - Target)
  shortageMinutes: number; // MAX(0, Target - Completed)
  completionPercentage: number;

  // Attendance Counts
  scheduledWorkingDays: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  halfDays: number;
  weeklyOffDays: number;
  specialWorkingDays: number;
  holidays: number;
  unmarkedDays: number;
  totalWorkingDaysInMonth: number;

  // Late / Early / Overtime Minutes
  totalLateArrivalsCount: number;
  totalActualLateMinutes: number;
  totalChargeableLateMinutes: number;
  totalChargeableEarlyMinutes: number;
  totalOvertimeMinutes: number;

  // Attendance Deductions Breakdown
  lateDeductions: number;
  earlyDeductions: number;
  absenceDeductions: number;
  halfDayDeductions: number;
  unpaidLeaveDeductions: number;
  totalAttendanceDeductions: number;

  // Minutes & Approved Bonuses / Deductions Breakdown
  extraMinuteBonus: number;
  performanceBonus: number;
  otherApprovedBonuses: number;
  totalBonuses: number;

  shortageMinuteDeductions: number;
  otherApprovedDeductions: number;
  manualDeductions: number;
  salaryAdvances: number;
  totalDeductions: number;

  bonuses: number; // Combined bonuses total
  otherAllowances: number;
  overtimeEarnings: number;

  // Final Net / Estimated Payable Salary & Live Payment Tracking
  estimatedPayableSalary: number;
  netPayableSalary: number;
  paidAmount?: number;
  remainingPayableBalance?: number;
  isNegativeBalance: boolean;
  advanceOutstandingBalance: number;

  // Payroll Finalization Snapshot State
  isFinalized: boolean;
  finalizedAt?: string | null;
  finalizedBy?: string | null;
  correctionReason?: string | null;
  formulaBreakdown: SalaryFormulaBreakdown;

  // Legacy YouTube Productivity view compatibility
  youtubeProductivity?: {
    isYouTubeDepartment: boolean;
    targetMinutes: number;
    completedMinutes: number;
    remainingMinutes: number;
    completionPercentage: number;
    calculatedSalary: number;
    extraMinutes: number;
    extraMinutesBonus: number;
    internalPerMinuteRate: number;
  };



  // Effective Schedule & Configurable Break Metadata
  scheduleInfo?: {
    shiftStartTime: string;
    shiftEndTime: string;
    elapsedShiftMinutes: number;
    breakDurationMinutes: number;
    netWorkingMinutes: number;
    dailyWorkingHours: number;
    isShujabad: boolean;
  };

  // Daily Deductions Breakdown list
  dailyDeductionRecords: Array<{
    date: string;
    dayName: string;
    status: AttendanceStatus;
    checkInTime: string | null;
    checkOutTime: string | null;
    chargeableLateMinutes: number;
    earlyMinutes: number;
    deductionAmount: number;
    reason: string;
  }>;
}

export interface MonthlyPayrollLock {
  month: string; // YYYY-MM
  status: PayrollStatus;
  isFinalized?: boolean;
  lockedAt: string | null;
  lockedBy: string | null;
  approvedAt: string | null;
  approvedBy: string | null;
  paidAt: string | null;
  notes?: string;
}

/**
 * Per-employee frozen monthly snapshot doc stored at /employeePayrollSnapshots/{month}_{employeeId}
 */
export interface EmployeeMonthlySnapshotDoc {
  id: string; // `${month}_${employeeId}`
  month: string;
  employeeId: string;
  departmentId: string;
  linkedUid?: string;
  summary: EmployeePayrollSummary;
  finalizedAt: string;
  finalizedBy: string;
  finalizedByUid: string;
  correctionReason?: string;
  correctedAt?: string;
}

/**
 * Owner company-wide monthly snapshot header stored at /payrollSnapshots/{month}
 */
export interface PayrollMonthSnapshotDoc {
  month: string;
  status: 'finalized' | 'corrected';
  finalizedAt: string;
  finalizedBy: string;
  finalizedByUid: string;
  totalEmployees: number;
  totalBasicSalary: number;
  totalBonuses: number;
  totalDeductions: number;
  totalEstimatedPayroll: number;
  correctionReason?: string;
  correctedAt?: string;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO
  category: 'attendance' | 'salary' | 'employee' | 'department' | 'payroll' | 'settings' | 'advance' | 'auth';
  action: string;
  performedBy: string;
  performedByUid?: string;
  performedByRole?: UserRole;
  departmentId?: string;
  details: string;
  previousValue?: string;
  newValue?: string;
}

export interface OfficeSettings {
  officeName: string;
  ownerName: string;
  currencyCode: 'PKR' | 'Rs.';
  calculationBasisDays: number; // default 30
  dailyWorkingHours: number; // default 8
  lateGracePeriodMinutes: number; // default 15
  earlyDepartureGracePeriodMinutes: number; // default 0
  overtimeMultiplier: number; // default 1.25
  defaultShiftStart: string; // "09:00"
  defaultShiftEnd: string; // "17:00"
  shujabadBreakDurationMinutes?: number; // Configurable break in minutes for Shujabad (08:00 AM - 05:00 PM)
  adminPin: string; // default "1234"
  timezone: string; // "Asia/Karachi"
  enableCloudSync: boolean;
  firebaseProjectId?: string;
  darkMode: boolean;
  activeCycleMonth?: string; // Overrides default initial month when Owner starts a fresh cycle (e.g. "2026-12")
  lastTestResetAt?: string; // ISO timestamp of last Complete Owner-Only Test Data Reset
}

export interface OwnerConfig {
  ownerUid: string;
  ownerEmail: string;
  ownerPhone?: string; // Contact purposes only (not SMS-verified)
  isRegistered: boolean;
  registeredAt: string;
  updatedAt: string;
}

export type YouTubeScheduleOption = 'weekly' | 'fortnightly' | 'monthly';

export interface YouTubeProductionEditHistory {
  timestamp: string;
  previousMinutes: number;
  newMinutes: number;
  editedBy: string;
  notes?: string;
}

export interface YouTubeProductionEntry {
  id: string; // Deterministic record ID `${employeeId}_${month}` e.g. "EMP-001_2026-11"
  employeeId: string;
  month: string; // "YYYY-MM"
  date: string; // "YYYY-MM-DD" last edit date
  periodLabel: string; // e.g. "Monthly Completed Production Minutes"
  minutes: number; // Current single monthly completed production minutes value
  notes?: string;
  createdAt: string;
  createdBy: string;
  updatedAt?: string;
  updatedBy?: string;
  history?: YouTubeProductionEditHistory[];
}

export interface YouTubeEmployeeConfig {
  employeeId: string;
  targetMinutes: number; // monthly target in minutes (default 150)
  updateSchedule: YouTubeScheduleOption; // 'weekly' | 'fortnightly' | 'monthly'
  updatedAt: string;
}

export interface YouTubeProductivitySummary {
  employeeId: string;
  month: string;
  targetMinutes: number;
  completedMinutes: number;
  remainingMinutes: number;
  completionPercentage: number;
  calculatedSalary: number;
  extraMinutes: number;
  extraMinutesBonus: number;
  totalProductivityEarnings: number;
  internalPerMinuteRate: number; // Kept hidden from worker dashboard!
  entriesCount: number;
  currentEntry?: YouTubeProductionEntry;
}

export interface ArchivedAttendanceRecord {
  id: string;
  employeeId: string;
  departmentId?: string;
  date: string;
  dayName?: string;
  status: AttendanceStatus;
  checkInTime: string | null;
  checkOutTime: string | null;
  manualLateMinutes?: number;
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
  deductionReason?: string;
  notes?: string;
  isSpecialWorkingDay?: boolean;
  isCorrected?: boolean;
  correctionReason?: string;
  lastEditedBy?: string;
  lastEditedByRole?: UserRole;
  lastEditedAt?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface ArchivedAttendanceEmployeeSummary {
  employeeId: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  staffType: StaffType;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  weeklyOffDays: number;
  holidays: number;
  totalActualLateMinutes: number;
  totalChargeableLateMinutes: number;
  totalWorkedMinutes: number;
  totalOvertimeMinutes: number;
  totalAttendanceDeductions: number;
  recordCount: number;
}

export interface AttendanceArchiveSummaryTotals {
  totalStaffAffected: number;
  recordCount: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  totalActualLateMinutes: number;
  totalChargeableLateMinutes: number;
  totalWorkedMinutes: number;
  totalOvertimeMinutes: number;
  totalAttendanceDeductions: number;
}

export interface AttendanceArchiveDoc {
  id: string; // e.g. `${month}_${timestampMs}`
  month: string; // "YYYY-MM"
  periodLabel?: string; // e.g. "Previous Testing Period"
  archivedAt: string; // ISO
  archivedBy: string;
  archivedByUid: string;
  reason: string;
  recordCount: number;
  totalStaffAffected: number;
  specialWorkingDatesCleared?: string[];
  summaryTotals: AttendanceArchiveSummaryTotals;
  employeeSummaries: ArchivedAttendanceEmployeeSummary[];
  records: ArchivedAttendanceRecord[];
}

export interface ArchivedPayrollEmployeeSummary {
  month: string;
  employeeId: string;
  employeeName: string;
  departmentId: string;
  departmentName: string;
  staffType: StaffType;
  basicSalary: number;
  earnedBasicSalary?: number;
  shortageSalaryReduction?: number;
  targetMinutes: number;
  completedMinutes: number;
  extraMinutes: number;
  shortageMinutes: number;
  extraMinuteBonus: number;
  performanceBonus: number;
  otherApprovedBonuses: number;
  totalBonuses: number;
  lateDeductions: number;
  absenceDeductions: number;
  shortageMinuteDeductions: number;
  otherApprovedDeductions: number;
  totalDeductions: number;
  estimatedPayableSalary: number;
  presentDays: number;
  absentDays: number;
  lateDays: number;
  wasFinalized: boolean;
}

export interface ArchivedPayrollMonthTotal {
  month: string;
  staffCount: number;
  totalBasicSalary: number;
  totalBonuses: number;
  totalDeductions: number;
  totalEstimatedPayroll: number;
  payrollStatus: PayrollStatus;
}

export interface PayrollArchiveDoc {
  id: string; // e.g. `payroll_reset_${timestampMs}`
  periodLabel: string; // "Previous Testing Period"
  months: string[];
  newCycleStartMonth: string; // e.g. "2026-12"
  archivedAt: string; // ISO
  archivedBy: string;
  archivedByUid: string;
  reason: string;
  employeeSummaries: ArchivedPayrollEmployeeSummary[];
  monthTotals: ArchivedPayrollMonthTotal[];
  clearedCounts: {
    adjustments: number;
    monthlyMinutes: number;
    youtubeProduction: number;
    payrollLocks: number;
    payrollSnapshots: number;
    employeeSnapshots: number;
    salaryChangeRequests: number;
    salaryRequestNotes: number;
  };
  preservedPaymentsCount: number;
  preservedPaymentsTotal: number;
}

export interface CalculatedPayrollRecord {
  id: string; // `${month}_${employeeId}`
  month: string; // "YYYY-MM"
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  staffType: StaffType;
  departmentId: string;
  departmentName: string;
  linkedUid?: string;
  basicSalary: number;
  monthlyLeaveDays: number;
  leaveDeduction: number;
  minutesDeduction: number;
  finalRemainingSalary: number;
  earnedBasicSalary: number;
  shortageSalaryReduction: number;
  targetMinutes: number;
  completedMinutes: number;
  extraMinutes: number;
  shortageMinutes: number;
  perMinuteRate: number;
  extraMinuteRate: number;
  totalActualLateMinutes: number;
  totalChargeableLateMinutes: number;
  lateDeductions: number;
  absenceDeductions: number;
  totalAttendanceDeductions: number;
  otherApprovedDeductions: number;
  totalDeductions: number;
  extraMinuteBonus: number;
  performanceBonus: number;
  otherApprovedBonuses: number;
  totalBonuses: number;
  estimatedPayableSalary: number;
  netPayableSalary: number;
  paidAmount: number;
  remainingPayableBalance: number;
  paymentStatus: SalaryPaymentStatus;
  isFinalized: boolean;
  calculatedAt: string;
  updatedBy: string;
  summary: EmployeePayrollSummary;
}

export interface AppStateData {
  departments: Department[];
  employees: Employee[];
  employeeProfiles?: EmployeeProfileProjection[];
  attendance: Record<string, AttendanceRecord>; // key: `${employeeId}_${date}`
  attendanceArchives?: Record<string, AttendanceArchiveDoc>; // key: archive.id
  payrollArchives?: Record<string, PayrollArchiveDoc>; // key: archive.id
  adjustments: SalaryAdjustment[];
  salaryPayments?: SalaryPayment[];
  salaryChangeRequests?: SalaryChangeRequest[];
  salaryRequestNotes?: Record<string, SalaryRequestPrivateNote>;
  salaryAuditLogs?: SalaryAuditLogEntry[];
  salaryRules: SalaryCalculationRules;
  staffTargets: Record<string, StaffTargetConfig>; // key: employeeId
  monthlyMinutes: Record<string, MonthlyMinutesRecord>; // key: `${employeeId}_${month}`
  monthlyLeaves?: Record<string, MonthlyLeaveRecord>; // key: `${employeeId}_${month}`
  calculatedPayrolls?: Record<string, CalculatedPayrollRecord>; // key: `${month}_${employeeId}`
  payrollSnapshots?: Record<string, PayrollMonthSnapshotDoc>; // key: month
  employeeSnapshots?: Record<string, EmployeeMonthlySnapshotDoc>; // key: `${month}_${employeeId}`
  payrollLocks: Record<string, MonthlyPayrollLock>; // key: "YYYY-MM"
  specialWorkingDates?: Record<string, boolean>; // key: "YYYY-MM-DD"
  userAccounts?: Record<string, UserAccount>; // key: username.toLowerCase()
  youtubeProduction?: Record<string, YouTubeProductionEntry>; // legacy fallback key: entry.id
  youtubeConfigs?: Record<string, YouTubeEmployeeConfig>; // legacy fallback key: employeeId
  ownerConfig?: OwnerConfig | null;
  auditLogs: AuditLogEntry[];
  settings: OfficeSettings;
  version: number;
}

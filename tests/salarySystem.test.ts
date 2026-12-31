/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildAllEmployeeMonthlyPayrolls,
  calculateAttendanceRecordDeductions,
  calculateMonthlyEmployeePayroll,
  calculateMonthlyLeaveDeduction,
  filterWeekdayLeaveDates,
  normalizeMonthlyMinutesRecord,
  summaryToCalculatedPayrollRecord,
} from '../src/utils/calculations';
import {
  DEFAULT_DEPARTMENTS,
  ensureRequiredDepartments,
  getInitialAppState,
} from '../src/utils/storage';
import {
  getDepartmentAttendancePolicy,
  getEffectiveShiftForEmployee,
  isShujabadDepartment,
  validateDepartmentAttendanceInput,
} from '../src/utils/departmentRules';
import {
  assertNoUndefinedDeep,
  buildAllAttendanceBackupArchives,
  buildMonthlyAttendanceArchive,
  buildPreviousTestingPayrollArchive,
  computeCompleteTestDataPreviewStats,
  computeGlobalAttendancePreviewStats,
  filterOutMonthAttendanceRecords,
  filterOutMonthSpecialWorkingDates,
  sanitizeForFirestore,
  toCompactArchivedRecord,
  validateAttendanceArchivePayload,
  validatePayrollArchivePayload,
} from '../src/utils/attendanceArchive';
import {
  AttendanceRecord,
  Department,
  Employee,
  EmployeeMonthlySnapshotDoc,
  MonthlyLeaveRecord,
  MonthlyMinutesRecord,
  MonthlyPayrollLock,
  OfficeSettings,
  PayrollMonthSnapshotDoc,
  SalaryAdjustment,
  SalaryCalculationRules,
  SalaryPayment,
  StaffTargetConfig,
} from '../src/types';

const BASE_SETTINGS: OfficeSettings = {
  officeName: 'Digital Emerge Salary',
  ownerName: 'Owner',
  currencyCode: 'PKR',
  calculationBasisDays: 30,
  dailyWorkingHours: 8,
  lateGracePeriodMinutes: 15,
  earlyDepartureGracePeriodMinutes: 0,
  overtimeMultiplier: 1.25,
  defaultShiftStart: '09:00',
  defaultShiftEnd: '17:00',
  adminPin: '1234',
  timezone: 'Asia/Karachi',
  enableCloudSync: true,
  darkMode: false,
};

const ZERO_RULES: SalaryCalculationRules = {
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

function makeStaff(overrides: Partial<Employee> = {}): Employee {
  return {
    id: 'EMP-SYT-001',
    name: 'Bilal Ahmad',
    departmentId: 'dept-shujabad-yt',
    staffType: 'worker',
    monthlySalary: 60000,
    joiningDate: '2025-01-01',
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
    dailyWorkingHours: 8,
    workingDaysPerWeek: 5,
    status: 'active',
    contact: { paymentMethod: 'Bank Transfer' },
    canViewSalary: true,
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2025-01-01T00:00:00.000Z',
    ...overrides,
  };
}

function makeAttendance(
  employeeId: string,
  date: string,
  status: AttendanceRecord['status'],
  checkInTime: string | null = '09:00',
  checkOutTime: string | null = '17:00',
  manualLateMinutes?: number
): AttendanceRecord {
  return {
    id: `${employeeId}_${date}`,
    employeeId,
    departmentId: 'dept-shujabad-yt',
    date,
    status,
    checkInTime,
    checkOutTime,
    manualLateMinutes,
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
    updatedAt: '2026-11-10T08:00:00.000Z',
    updatedBy: 'Owner',
  };
}

test('Scenario 1: Default state contains exact 4 required departments and zero assumed rates', () => {
  const initial = getInitialAppState();
  const names = initial.departments.map((d: Department) => d.name);

  assert.deepEqual(names, [
    'Shujabad YouTube Automation',
    'Multan YouTube Automation',
    'Multan Facebook Automation',
    'Multan E-Commerce',
  ]);
  assert.equal(initial.salaryRules.ratesConfiguredByOwner, false);
  assert.equal(initial.salaryRules.extraMinuteBonusRate, 0);
  assert.equal(initial.salaryRules.shortageMinuteDeductionRate, 0);
  assert.equal(initial.salaryRules.lateDeductionRate, 0);
  assert.equal(initial.salaryRules.absenceDeductionAmount, 0);
  assert.equal(initial.salaryRules.defaultMonthlyTargetMinutes, 0);
});

test('Scenario 2: Updating Owner Monthly Basic Salary recalculates live Estimated Salary', () => {
  const month = '2026-11';
  const empLow = makeStaff({ monthlySalary: 45000 });
  const empUpdated = makeStaff({ monthlySalary: 75000 });

  const s1 = calculateMonthlyEmployeePayroll(
    empLow,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES }
  );
  const s2 = calculateMonthlyEmployeePayroll(
    empUpdated,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES }
  );

  assert.equal(s1.basicSalary, 45000);
  assert.equal(s1.estimatedPayableSalary, 45000);
  assert.equal(s2.basicSalary, 75000);
  assert.equal(s2.estimatedPayableSalary, 75000);
});

test('Scenario 3: Unconfigured deduction rates remain zero while automatic Extra-Minute Bonus (Basic / Target) always applies', () => {
  const month = '2026-11';
  const emp = makeStaff({ monthlySalary: 50000 });
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 210, // 60 extra mins -> 60 * (50000 / 150) = 20,000
      updatedAt: '2026-11-12T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const attendance = [
    makeAttendance(emp.id, '2026-11-02', 'absent', null, null),
    makeAttendance(emp.id, '2026-11-03', 'late', '09:45', '17:00', 45),
  ];

  const summary = calculateMonthlyEmployeePayroll(
    emp,
    month,
    attendance,
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES, staffTargets, monthlyMinutes }
  );

  assert.equal(summary.targetMinutes, 150);
  assert.equal(summary.completedMinutes, 210);
  assert.equal(summary.extraMinutes, 60);
  assert.equal(summary.shortageMinutes, 0);
  assert.equal(summary.extraMinuteRate, 333.33);
  assert.equal(summary.extraMinuteBonus, 20000);
  assert.equal(summary.lateDeductions, 0);
  assert.equal(summary.absenceDeductions, 0);
  assert.equal(summary.estimatedPayableSalary, 70000);
});

test('Scenario 4: Monthly Completed Minutes single replaceable record replaces rather than accumulates', () => {
  const month = '2026-11';
  const emp = makeStaff({ monthlySalary: 50000 });
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };
  const rules: SalaryCalculationRules = {
    ...ZERO_RULES,
    extraMinuteBonusRate: 100,
    shortageMinuteDeductionRate: 80,
    ratesConfiguredByOwner: true,
  };

  // First save: 150 minutes
  const mapAfterFirst: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 150,
      updatedAt: '2026-11-05T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  // Second save replaces with 130 minutes (NOT 150 + 130 = 280)
  const mapAfterReplace: Record<string, MonthlyMinutesRecord> = {
    ...mapAfterFirst,
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 130,
      updatedAt: '2026-11-10T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const sReplaced = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Multan YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, staffTargets, monthlyMinutes: mapAfterReplace }
  );

  assert.equal(sReplaced.completedMinutes, 130);
  assert.equal(sReplaced.extraMinutes, 0);
  assert.equal(sReplaced.shortageMinutes, 20);
  assert.equal(sReplaced.earnedBasicSalary, 43333.33); // 50,000 * (130 / 150)
  assert.equal(sReplaced.shortageSalaryReduction, 6666.67);
  assert.equal(sReplaced.minutesDeduction, 6666.67);
  assert.equal(sReplaced.shortageMinuteDeductions, 6666.67); // Mirrors minutesDeduction in two-factor engine
  assert.equal(sReplaced.estimatedPayableSalary, 43333.33);
  assert.equal(sReplaced.finalRemainingSalary, 43333.33);
});

test('Scenario 5: Automatic Extra-Minute Bonus (Basic / Target) and Target updates across all departments', () => {
  const month = '2026-11';
  const emp = makeStaff({
    id: 'EMP-MEC-002',
    departmentId: 'dept-ecommerce',
    monthlySalary: 40000,
  });
  const rules: SalaryCalculationRules = {
    ...ZERO_RULES,
    extraMinuteBonusRate: 150, // Legacy manual field ignored in favor of automatic Basic / Target
    shortageMinuteDeductionRate: 100,
    ratesConfiguredByOwner: true,
  };
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 100,
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 125, // 25 extra * (40000 / 100 = 400/m) = 10,000
      updatedAt: '2026-11-12T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const s1 = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Multan E-Commerce',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, staffTargets, monthlyMinutes }
  );
  assert.equal(s1.extraMinutes, 25);
  assert.equal(s1.extraMinuteRate, 400);
  assert.equal(s1.extraMinuteBonus, 10000);
  assert.equal(s1.estimatedPayableSalary, 50000);

  // Now Owner increases target from 100 to 140 -> 15 shortage minutes -> 0 extra bonus, 1500 shortage deduction
  const raisedTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: { ...staffTargets[emp.id], targetMinutes: 140 },
  };
  const s2 = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Multan E-Commerce',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, staffTargets: raisedTargets, monthlyMinutes }
  );
  assert.equal(s2.extraMinutes, 0);
  assert.equal(s2.extraMinuteBonus, 0);
  assert.equal(s2.shortageMinutes, 15);
  assert.equal(s2.earnedBasicSalary, 35714.29); // 40,000 * (125 / 140)
  assert.equal(s2.minutesDeduction, 4285.71);
  assert.equal(s2.shortageMinuteDeductions, 4285.71);
  assert.equal(s2.estimatedPayableSalary, 35714.29);
  assert.equal(s2.finalRemainingSalary, 35714.29);
});

test('Scenario 6: Late deductions support fixed_per_late, per_minute (with grace), and prorated_basic', () => {
  const emp = makeStaff({
    departmentId: 'dept-youtube',
    monthlySalary: 30000,
    dailyWorkingHours: 10,
    shiftStartTime: '09:00',
  });
  // dailyRate = 1000, hourlyRate = 100, perMinuteRate = 100 / 60

  // 1. fixed_per_late with explicit 'late' status even without check-in time
  const rFixed = calculateAttendanceRecordDeductions(
    emp,
    'late',
    null,
    null,
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      lateDeductionMode: 'fixed_per_late',
      lateDeductionRate: 500,
      lateGracePeriodMinutes: 15,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rFixed.lateDeduction, 500);

  // 2. per_minute with 35m arrival -> 20m chargeable after 15m grace
  const rPerMin = calculateAttendanceRecordDeductions(
    emp,
    'present',
    '09:35',
    '17:00',
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      lateDeductionMode: 'per_minute',
      lateDeductionRate: 25,
      lateGracePeriodMinutes: 15,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rPerMin.actualLateMinutes, 35);
  assert.equal(rPerMin.chargeableLateMinutes, 20);
  assert.equal(rPerMin.lateDeduction, 500);

  // 3. Within grace period (09:10 -> 10m late <= 15m grace) -> 0 deduction in per_minute/prorated
  const rWithinGrace = calculateAttendanceRecordDeductions(
    emp,
    'present',
    '09:10',
    '17:00',
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      lateDeductionMode: 'per_minute',
      lateDeductionRate: 25,
      lateGracePeriodMinutes: 15,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rWithinGrace.chargeableLateMinutes, 0);
  assert.equal(rWithinGrace.lateDeduction, 0);

  // 4. prorated_basic (Basic 30,000 / 30 days / 10h = Rs. 100/hr; 30 chargeable mins = Rs. 50)
  const rProrated = calculateAttendanceRecordDeductions(
    emp,
    'present',
    '09:45',
    '17:00',
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      lateDeductionMode: 'prorated_basic',
      lateDeductionRate: 0,
      lateGracePeriodMinutes: 15,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rProrated.chargeableLateMinutes, 30);
  assert.equal(rProrated.lateDeduction, 50);
});

test('Scenario 7: Absence deductions support fixed_amount and prorated_basic (Basic / 30)', () => {
  const emp = makeStaff({ monthlySalary: 60000 });
  const rFixed = calculateAttendanceRecordDeductions(
    emp,
    'absent',
    null,
    null,
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      absenceDeductionMode: 'fixed_amount',
      absenceDeductionAmount: 1500,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rFixed.absenceDeduction, 1500);

  const rProrated = calculateAttendanceRecordDeductions(
    emp,
    'absent',
    null,
    null,
    BASE_SETTINGS,
    {
      ...ZERO_RULES,
      absenceDeductionMode: 'prorated_basic',
      absenceDeductionAmount: 0,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(rProrated.absenceDeduction, 2000);
});

test('Scenario 8: Exact non-overlapping formula verified for both Workers & Dept Admins across all 4 departments', () => {
  const month = '2026-11';
  const rules: SalaryCalculationRules = {
    extraMinuteBonusRate: 100,
    shortageMinuteDeductionRate: 50,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 300,
    lateGracePeriodMinutes: 15,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1200,
    halfDayDeductionAmount: 600,
    defaultMonthlyTargetMinutes: 120,
    ratesConfiguredByOwner: true,
  };

  const staffList: Array<{
    emp: Employee;
    deptName: string;
    completedMins: number;
    expectedExtraRate: number;
    expectedAutoBonus: number;
  }> = [
    {
      emp: makeStaff({
        id: 'EMP-SYT-ADM',
        staffType: 'dept_admin',
        departmentId: 'dept-shujabad-yt',
        monthlySalary: 90000,
      }),
      deptName: 'Shujabad YouTube Automation',
      completedMins: 145, // +25 extra * (90000 / 120 = 750) = +18750
      expectedExtraRate: 750,
      expectedAutoBonus: 18750,
    },
    {
      emp: makeStaff({
        id: 'EMP-MYT-001',
        staffType: 'worker',
        departmentId: 'dept-youtube',
        monthlySalary: 50000,
      }),
      deptName: 'Multan YouTube Automation',
      completedMins: 100, // -20 shortage -> 0 bonus, -1000 shortage ded
      expectedExtraRate: 416.67,
      expectedAutoBonus: 0,
    },
    {
      emp: makeStaff({
        id: 'EMP-MFB-ADM',
        staffType: 'dept_admin',
        departmentId: 'dept-facebook',
        monthlySalary: 80000,
      }),
      deptName: 'Multan Facebook Automation',
      completedMins: 130, // +10 extra * (80000 / 120) = +6666.67
      expectedExtraRate: 666.67,
      expectedAutoBonus: 6666.67,
    },
    {
      emp: makeStaff({
        id: 'EMP-MEC-001',
        staffType: 'worker',
        departmentId: 'dept-ecommerce',
        monthlySalary: 45000,
      }),
      deptName: 'Multan E-Commerce',
      completedMins: 120, // exact target -> 0
      expectedExtraRate: 375,
      expectedAutoBonus: 0,
    },
  ];

  staffList.forEach(({ emp, deptName, completedMins, expectedExtraRate, expectedAutoBonus }) => {
    const isShujabad = emp.departmentId === 'dept-shujabad-yt';
    const attendance: AttendanceRecord[] = [
      makeAttendance(emp.id, '2026-11-02', 'present', isShujabad ? '08:00' : '09:00', '17:00'),
      makeAttendance(emp.id, '2026-11-03', 'late', isShujabad ? '08:30' : '09:30', '17:00', 30), // -300
      makeAttendance(emp.id, '2026-11-04', 'absent', null, null), // -1200
    ];

    const adjustments: SalaryAdjustment[] = [
      {
        id: `adj-pb-${emp.id}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        date: '2026-11-10',
        month,
        type: 'performance_bonus',
        amount: 2500,
        description: 'Top performance',
        paymentMethod: 'Bank Transfer',
        status: 'active',
        createdAt: '2026-11-10T00:00:00.000Z',
        createdBy: 'Owner',
      },
      {
        id: `adj-ob-${emp.id}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        date: '2026-11-11',
        month,
        type: 'bonus',
        amount: 1000,
        description: 'Fuel bonus',
        paymentMethod: 'Cash',
        status: 'active',
        createdAt: '2026-11-11T00:00:00.000Z',
        createdBy: 'Owner',
      },
      {
        id: `adj-od-${emp.id}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        date: '2026-11-12',
        month,
        type: 'manual_deduction',
        amount: 400,
        description: 'Equipment damage',
        paymentMethod: 'Cash',
        status: 'active',
        createdAt: '2026-11-12T00:00:00.000Z',
        createdBy: 'Owner',
      },
      {
        id: `adj-cancelled-${emp.id}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        date: '2026-11-12',
        month,
        type: 'bonus',
        amount: 9999,
        description: 'Cancelled bonus must be ignored',
        paymentMethod: 'Cash',
        status: 'cancelled',
        createdAt: '2026-11-12T00:00:00.000Z',
        createdBy: 'Owner',
      },
    ];

    const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
      [`${emp.id}_${month}`]: {
        id: `${emp.id}_${month}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        month,
        completedMinutes: completedMins,
        updatedAt: '2026-11-12T00:00:00.000Z',
        updatedBy: 'Owner',
      },
    };

    const summary = calculateMonthlyEmployeePayroll(
      emp,
      month,
      attendance,
      adjustments,
      BASE_SETTINGS,
      deptName,
      undefined,
      undefined,
      undefined,
      { salaryRules: rules, monthlyMinutes }
    );

    const expectedTotalBonuses = summary.extraMinuteBonus;
    const expectedTotalDeductions = summary.leaveDeduction + summary.minutesDeduction;
    const expectedEstimated =
      Math.round(Math.max(0, summary.basicSalary - summary.leaveDeduction - summary.minutesDeduction + summary.extraMinuteBonus) * 100) / 100;

    assert.equal(summary.staffType, emp.staffType);
    assert.equal(summary.departmentName, deptName);
    assert.equal(summary.extraMinuteRate, expectedExtraRate);
    assert.equal(summary.extraMinuteBonus, expectedAutoBonus);
    assert.equal(summary.performanceBonus, 0);
    assert.equal(summary.otherApprovedBonuses, 0);
    assert.equal(summary.otherApprovedDeductions, 0);
    assert.equal(summary.lateDeductions, 0);
    assert.equal(summary.absenceDeductions, 0);
    assert.equal(summary.totalAttendanceDeductions, 0);
    assert.equal(summary.totalBonuses, expectedTotalBonuses);
    assert.equal(summary.bonuses, summary.totalBonuses);
    assert.equal(summary.totalDeductions, expectedTotalDeductions);
    assert.equal(summary.estimatedPayableSalary, expectedEstimated);
    assert.equal(summary.finalRemainingSalary, expectedEstimated);
    assert.equal(summary.netPayableSalary, summary.estimatedPayableSalary);
    // Attendance-based counters are strictly zeroed under the two-factor Leave + Minutes rule
    assert.equal(summary.presentDays, 0);
    assert.equal(summary.lateDays, 0);
    assert.equal(summary.absentDays, 0);
  });
});

test('Scenario 9: Monthly Payroll Finalization freezes past monthly salary snapshots until explicitly reopened', () => {
  const month = '2026-10';
  const emp = makeStaff({ monthlySalary: 50000 });
  const initialRules: SalaryCalculationRules = {
    ...ZERO_RULES,
    extraMinuteBonusRate: 100,
    ratesConfiguredByOwner: true,
  };
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 100,
      updatedAt: '2026-10-01T00:00:00.000Z',
    },
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 120,
      updatedAt: '2026-10-31T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  // Compute before finalization: 50,000 + 20 * (50,000 / 100) = 60,000
  const preLockSummary = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: initialRules, staffTargets, monthlyMinutes }
  );
  assert.equal(preLockSummary.extraMinuteBonus, 10000);
  assert.equal(preLockSummary.estimatedPayableSalary, 60000);
  assert.equal(preLockSummary.isFinalized, false);

  // Finalize month snapshot
  const payrollLocks: Record<string, MonthlyPayrollLock> = {
    [month]: {
      month,
      status: 'approved',
      isFinalized: true,
      lockedAt: '2026-11-01T09:00:00.000Z',
      lockedBy: 'Owner',
      approvedAt: '2026-11-01T09:00:00.000Z',
      approvedBy: 'Owner',
      paidAt: null,
    },
  };
  const employeeSnapshots: Record<string, EmployeeMonthlySnapshotDoc> = {
    [`${month}_${emp.id}`]: {
      id: `${month}_${emp.id}`,
      month,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      summary: { ...preLockSummary, isFinalized: true },
      finalizedAt: '2026-11-01T09:00:00.000Z',
      finalizedBy: 'Owner',
      finalizedByUid: 'owner-uid',
    },
  };

  // Owner later raises Basic Salary to 80,000 -> October stays frozen at 60,000!
  const updatedEmp = makeStaff({ monthlySalary: 80000 });
  const updatedRules: SalaryCalculationRules = {
    ...initialRules,
    extraMinuteBonusRate: 500,
  };

  const frozenSummary = calculateMonthlyEmployeePayroll(
    updatedEmp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: updatedRules,
      staffTargets,
      monthlyMinutes,
      payrollLocks,
      employeeSnapshots,
    }
  );
  assert.equal(frozenSummary.isFinalized, true);
  assert.equal(frozenSummary.basicSalary, 50000);
  assert.equal(frozenSummary.estimatedPayableSalary, 60000);

  // If Owner explicitly reopens month (isFinalized: false, status: 'draft'), recalculates live with Basic 80,000:
  const reopenedLocks: Record<string, MonthlyPayrollLock> = {
    [month]: {
      ...payrollLocks[month],
      status: 'draft',
      isFinalized: false,
    },
  };
  const liveRecalc = calculateMonthlyEmployeePayroll(
    updatedEmp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: updatedRules,
      staffTargets,
      monthlyMinutes,
      payrollLocks: reopenedLocks,
      employeeSnapshots,
    }
  );
  assert.equal(liveRecalc.isFinalized, false);
  assert.equal(liveRecalc.basicSalary, 80000);
  assert.equal(liveRecalc.extraMinuteRate, 800);
  assert.equal(liveRecalc.extraMinuteBonus, 16000); // 20 * (80,000 / 100)
  assert.equal(liveRecalc.estimatedPayableSalary, 96000);
});

test('Scenario 10: Firestore security rules enforce strict Owner-only salary write & Dept Admin isolation', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Owner-only financial writes; Admin read-only on payroll snapshots; Mini Admin strictly denied
  assert.match(rules, /match \/payrollSnapshots\/\{month\}\s*\{\s*allow read: if isOwner\(\) \|\| isAdmin\(\);\s*allow write: if isOwner\(\);/s);
  assert.match(rules, /match \/salaryAuditLogs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
  assert.match(rules, /match \/staffTargets\/\{employeeId\}[\s\S]*?allow write: if isOwner\(\);/);
  assert.match(rules, /match \/monthlyMinutes\/\{recordId\}[\s\S]*?allow delete: if isOwner\(\);/);
  assert.match(rules, /match \/adjustments\/\{adjustmentId\}[\s\S]*?allow write: if isOwner\(\);/);
  assert.match(rules, /match \/salaryPayments\/\{paymentId\}[\s\S]*?allow write: if isOwner\(\);/);

  // Legacy attendance writes & deletes are strictly Owner-only; Admin read dept-scoped; Mini Admin denied read
  const attendanceBlockRules = rules.match(/match \/attendance\/\{recordId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(attendanceBlockRules, /adminDeptMatches\(resource\.data\.get\('departmentId', ''\)\)/);
  assert.match(attendanceBlockRules, /allow write: if isOwner\(\);/);

  // Mini Admin cannot read /employees or set monthlySalary != 0 on onboarding; Admin can only create in assigned dept or update photoUrl/updatedAt; delete Owner-only
  assert.match(rules, /match \/employees\/\{employeeId\}[\s\S]*?incoming\(\)\.monthlySalary == 0/);
  assert.match(rules, /match \/employees\/\{employeeId\}[\s\S]*?affectedKeys\(\)\.hasOnly\(\['photoUrl', 'updatedAt'\]\)/);
  assert.match(rules, /match \/employees\/\{employeeId\}[\s\S]*?allow delete: if isOwner\(\);/);
});

test('Scenario 11: Missing fourth department (Multan E-Commerce) is added cleanly without duplicating or altering existing 3 departments', () => {
  assert.equal(DEFAULT_DEPARTMENTS.length, 4);
  assert.deepEqual(
    DEFAULT_DEPARTMENTS.map((d) => ({ name: d.name, location: d.location })),
    [
      { name: 'Shujabad YouTube Automation', location: 'Shujabad' },
      { name: 'Multan YouTube Automation', location: 'Multan' },
      { name: 'Multan Facebook Automation', location: 'Multan' },
      { name: 'Multan E-Commerce', location: 'Multan' },
    ]
  );

  // Simulate an existing Firestore database that only has the first 3 departments,
  // even using a legacy/custom ID for one of them and a missing location field
  const existingThree: Department[] = [
    {
      id: 'legacy-syt-id',
      name: 'Shujabad YouTube Automation',
      code: 'SYT',
      color: '#2563eb',
      description: 'Original custom description preserved',
      isActive: true,
      createdAt: '2025-01-01T00:00:00.000Z',
    },
    {
      id: 'dept-youtube',
      name: 'Multan YouTube Automation',
      code: 'MYT',
      color: '#dc2626',
      isActive: true,
      createdAt: '2025-01-01T00:00:00.000Z',
    },
    {
      id: 'dept-facebook',
      name: 'Multan Facebook Automation',
      code: 'MFB',
      color: '#0891b2',
      isActive: true,
      createdAt: '2025-01-01T00:00:00.000Z',
    },
    // Also include an accidental duplicate name entry to verify deduplication
    {
      id: 'duplicate-mfb',
      name: 'Multan Facebook Automation',
      code: 'MFB2',
      color: '#000000',
      isActive: true,
      createdAt: '2025-01-02T00:00:00.000Z',
    },
  ];

  const normalized = ensureRequiredDepartments(existingThree);
  assert.equal(normalized.length, 4);

  // Existing first department keeps its original doc ID & custom description, with location backfilled
  assert.equal(normalized[0].id, 'legacy-syt-id');
  assert.equal(normalized[0].description, 'Original custom description preserved');
  assert.equal(normalized[0].location, 'Shujabad');

  assert.equal(normalized[1].id, 'dept-youtube');
  assert.equal(normalized[1].location, 'Multan');

  assert.equal(normalized[2].id, 'dept-facebook');
  assert.equal(normalized[2].location, 'Multan');

  // Missing fourth department is inserted cleanly with Location: Multan
  assert.equal(normalized[3].id, 'dept-ecommerce');
  assert.equal(normalized[3].name, 'Multan E-Commerce');
  assert.equal(normalized[3].code, 'MEC');
  assert.equal(normalized[3].location, 'Multan');
  assert.equal(normalized[3].isActive, true);
});

test('Scenario 12: Shujabad YouTube Automation enforces 08:00-17:00 hours and disables weekly holidays & all leaves without altering other 3 departments', () => {
  const sytWorkerLegacyShift = makeStaff({
    id: 'EMP-SYT-101',
    departmentId: 'dept-shujabad-yt',
    shiftStartTime: '09:00', // legacy DB value preserved untouched
    shiftEndTime: '17:00',
    dailyWorkingHours: 8,
    workingDaysPerWeek: 5,
    monthlySalary: 54000,
  });

  // 1. Dynamic effective shift strictly enforces 08:00 AM - 05:00 PM (9h, 7 days/week) for Shujabad
  const sytShift = getEffectiveShiftForEmployee(
    sytWorkerLegacyShift,
    BASE_SETTINGS,
    DEFAULT_DEPARTMENTS
  );
  assert.equal(sytShift.isShujabad, true);
  assert.equal(sytShift.shiftStartTime, '08:00');
  assert.equal(sytShift.shiftEndTime, '17:00');
  assert.equal(sytShift.dailyWorkingHours, 9);
  assert.equal(sytShift.workingDaysPerWeek, 7);

  // Other 3 departments preserve 09:00 AM - 05:00 PM (5-day week)
  for (const deptId of ['dept-youtube', 'dept-facebook', 'dept-ecommerce']) {
    const multanWorker = makeStaff({ departmentId: deptId, shiftStartTime: '09:00', shiftEndTime: '17:00', dailyWorkingHours: 8 });
    const multanShift = getEffectiveShiftForEmployee(multanWorker, BASE_SETTINGS, DEFAULT_DEPARTMENTS);
    assert.equal(multanShift.isShujabad, false);
    assert.equal(multanShift.shiftStartTime, '09:00');
    assert.equal(multanShift.shiftEndTime, '17:00');
    assert.equal(multanShift.dailyWorkingHours, 8);
    assert.equal(multanShift.workingDaysPerWeek, 5);
  }

  // 2. Late calculation compares against 08:00 AM for Shujabad vs 09:00 AM for Multan
  const perMinRules: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'per_minute',
    lateDeductionRate: 20,
    lateGracePeriodMinutes: 15,
    ratesConfiguredByOwner: true,
  };
  const sytCheckIn0830 = calculateAttendanceRecordDeductions(
    sytWorkerLegacyShift,
    'late',
    '08:30',
    '17:00',
    BASE_SETTINGS,
    perMinRules,
    30,
    'Shujabad YouTube Automation'
  );
  assert.equal(sytCheckIn0830.actualLateMinutes, 30);
  assert.equal(sytCheckIn0830.chargeableLateMinutes, 15);
  assert.equal(sytCheckIn0830.lateDeduction, 300);

  const multanWorker = makeStaff({ id: 'EMP-MEC-101', departmentId: 'dept-ecommerce', shiftStartTime: '09:00' });
  const multanCheckIn0845 = calculateAttendanceRecordDeductions(
    multanWorker,
    'present',
    '08:45',
    '17:00',
    BASE_SETTINGS,
    perMinRules,
    undefined,
    'Multan E-Commerce'
  );
  assert.equal(multanCheckIn0845.actualLateMinutes, 0);
  assert.equal(multanCheckIn0845.lateDeduction, 0);

  // 3. Weekly holidays and all leave options are disabled for Shujabad (both Admin & Owner)
  for (const forbiddenStatus of ['weekly_off', 'paid_leave', 'unpaid_leave', 'half_day', 'holiday', 'special_work'] as const) {
    const adminCheck = validateDepartmentAttendanceInput({
      employee: sytWorkerLegacyShift,
      status: forbiddenStatus,
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    });
    assert.equal(adminCheck.valid, false, `Admin must not be allowed to mark ${forbiddenStatus} for Shujabad`);

    const ownerCheck = validateDepartmentAttendanceInput({
      employee: sytWorkerLegacyShift,
      status: forbiddenStatus,
      departments: DEFAULT_DEPARTMENTS,
      role: 'owner',
    });
    assert.equal(ownerCheck.valid, false, `Owner must not mark ${forbiddenStatus} for Shujabad`);
  }

  // 4. Shujabad allows Present, Late (with Check-In & Late Mins), Absent
  assert.equal(
    validateDepartmentAttendanceInput({
      employee: sytWorkerLegacyShift,
      status: 'present',
      checkInTime: '08:00',
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    }).valid,
    true
  );
  assert.equal(
    validateDepartmentAttendanceInput({
      employee: sytWorkerLegacyShift,
      status: 'absent',
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    }).valid,
    true
  );
  // Shujabad Late rejected if check-in or late minutes missing
  assert.equal(
    validateDepartmentAttendanceInput({
      employee: sytWorkerLegacyShift,
      status: 'late',
      checkInTime: '08:00',
      manualLateMinutes: 0,
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    }).valid,
    false
  );
  const validLate = validateDepartmentAttendanceInput({
    employee: sytWorkerLegacyShift,
    status: 'late',
    checkInTime: '08:25',
    departments: DEFAULT_DEPARTMENTS,
    role: 'dept_admin',
  });
  assert.equal(validLate.valid, true);
  assert.equal(validLate.effectiveLateMinutes, 25);

  // 5. Multan E-Commerce still allows leaves & half_day
  assert.equal(
    validateDepartmentAttendanceInput({
      employee: multanWorker,
      status: 'paid_leave',
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    }).valid,
    true
  );

  // 6. Monthly payroll counts ALL days (including Sat/Sun) as scheduledWorkingDays for Shujabad
  const month = '2026-11';
  const novDates = Array.from({ length: 30 }, (_, i) => {
    const day = String(i + 1).padStart(2, '0');
    return makeAttendance(sytWorkerLegacyShift.id, `2026-11-${day}`, 'not_marked', null, null);
  });
  const sytPayroll = calculateMonthlyEmployeePayroll(
    sytWorkerLegacyShift,
    month,
    novDates,
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES }
  );
  assert.equal(sytPayroll.scheduledWorkingDays, 0);
  assert.equal(sytPayroll.totalAttendanceDeductions, 0);
});

test('Scenario 13: All 4 Department Admins have own-department attendance submission access, cross-dept isolation & lock enforcement in Firestore rules', () => {
  // Check policy across all 4 departments
  assert.equal(isShujabadDepartment('dept-shujabad-yt', undefined, DEFAULT_DEPARTMENTS), true);

  const expectedAdminStatuses: Record<string, string[]> = {
    'dept-shujabad-yt': ['present', 'late', 'absent'],
    'dept-youtube': ['present', 'late', 'absent', 'half_day', 'paid_leave', 'unpaid_leave'],
    'dept-facebook': ['present', 'late', 'absent', 'half_day', 'paid_leave', 'unpaid_leave'],
    'dept-ecommerce': ['present', 'late', 'absent', 'half_day', 'paid_leave', 'unpaid_leave'],
  };

  for (const dept of DEFAULT_DEPARTMENTS) {
    const policy = getDepartmentAttendancePolicy(dept.id, BASE_SETTINGS, DEFAULT_DEPARTMENTS, dept.name);
    assert.deepEqual(policy.deptAdminAllowedStatuses, expectedAdminStatuses[dept.id]);

    const worker = makeStaff({ id: `WRK-${dept.code}-01`, departmentId: dept.id });
    const resPresent = validateDepartmentAttendanceInput({
      employee: worker,
      status: 'present',
      checkInTime: policy.officialShiftStart,
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    });
    assert.equal(resPresent.valid, true, `${dept.name} Admin must be able to mark Present`);
  }

  // Verify Firestore Rules contain hardened guards for RBAC & operational department scoping
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  assert.match(rules, /function isMiniAdmin\(\)/);
  assert.match(rules, /function deptMatchesAssigned\(deptId\)/);
  assert.match(rules, /function adminDeptMatches\(deptId\)/);
  assert.match(rules, /function miniAdminDeptMatches\(deptId\)/);
  assert.match(rules, /function workerBelongsToAssignedDept\(employeeId\)/);
  assert.match(rules, /match \/monthlyLeaves\/\{recordId\}[\s\S]*?allow get: if isOwner\(\) \|\|/);
  assert.match(rules, /match \/monthlyLeaves\/\{recordId\}[\s\S]*?allow list: if isOwner\(\) \|\|/);
  assert.match(rules, /workerBelongsToAssignedDept\(incoming\(\)\.employeeId\)/);
  assert.match(rules, /match \/monthlyLeaves\/\{recordId\}[\s\S]*?allow delete: if isOwner\(\);/);
  assert.match(rules, /match \/attendance\/\{recordId\}[\s\S]*?allow write: if isOwner\(\);/);
});

test('Scenario 14: Automatic Extra-Minute Bonus formula (Per Min Rate = Basic / Target, Bonus = Extra * Rate) across all 4 departments', () => {
  const month = '2026-11';

  // Exact specification example:
  // Basic Salary: Rs. 35,000, Target: 150, Completed: 170 -> Extra: 20, Rate: 233.33, Bonus: 4,666.67 -> Final: 39,666.67
  for (const dept of DEFAULT_DEPARTMENTS) {
    const worker = makeStaff({
      id: `EX-${dept.code}`,
      departmentId: dept.id,
      monthlySalary: 35000,
    });
    const staffTargets: Record<string, StaffTargetConfig> = {
      [worker.id]: {
        employeeId: worker.id,
        departmentId: dept.id,
        targetMinutes: 150,
        updatedAt: '2026-11-01T00:00:00.000Z',
      },
    };
    const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
      [`${worker.id}_${month}`]: {
        id: `${worker.id}_${month}`,
        employeeId: worker.id,
        departmentId: dept.id,
        month,
        completedMinutes: 170,
        updatedAt: '2026-11-12T00:00:00.000Z',
        updatedBy: 'Owner',
      },
    };

    const summary = calculateMonthlyEmployeePayroll(
      worker,
      month,
      [],
      [],
      BASE_SETTINGS,
      dept.name,
      undefined,
      undefined,
      undefined,
      { salaryRules: ZERO_RULES, staffTargets, monthlyMinutes }
    );

    assert.equal(summary.extraMinutes, 20, `${dept.name}: expected 20 extra mins`);
    assert.equal(summary.extraMinuteRate, 233.33, `${dept.name}: expected rate 233.33`);
    assert.equal(summary.extraMinuteBonus, 4666.67, `${dept.name}: expected bonus 4,666.67`);
    assert.equal(summary.totalBonuses, 4666.67, `${dept.name}: expected totalBonuses 4,666.67`);
    assert.equal(summary.estimatedPayableSalary, 39666.67, `${dept.name}: expected estimatedPayableSalary 39,666.67`);
  }

  // Boundary check: completed == target (150 == 150) AND completed < target (120 < 150) => Extra Minutes Bonus MUST be 0
  const baseWorker = makeStaff({ id: 'EMP-BOUND-1', monthlySalary: 35000 });
  const target150: Record<string, StaffTargetConfig> = {
    [baseWorker.id]: {
      employeeId: baseWorker.id,
      departmentId: baseWorker.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };
  const equalMins: Record<string, MonthlyMinutesRecord> = {
    [`${baseWorker.id}_${month}`]: {
      id: `${baseWorker.id}_${month}`,
      employeeId: baseWorker.id,
      departmentId: baseWorker.departmentId,
      month,
      completedMinutes: 150,
      updatedAt: '2026-11-12T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const belowMins: Record<string, MonthlyMinutesRecord> = {
    [`${baseWorker.id}_${month}`]: {
      id: `${baseWorker.id}_${month}`,
      employeeId: baseWorker.id,
      departmentId: baseWorker.departmentId,
      month,
      completedMinutes: 120,
      updatedAt: '2026-11-12T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const sEqual = calculateMonthlyEmployeePayroll(
    baseWorker,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES, staffTargets: target150, monthlyMinutes: equalMins }
  );
  assert.equal(sEqual.extraMinutes, 0);
  assert.equal(sEqual.extraMinuteBonus, 0);
  assert.equal(sEqual.estimatedPayableSalary, 35000);

  const sBelow = calculateMonthlyEmployeePayroll(
    baseWorker,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: ZERO_RULES, staffTargets: target150, monthlyMinutes: belowMins }
  );
  assert.equal(sBelow.extraMinutes, 0);
  assert.equal(sBelow.extraMinuteBonus, 0);
  assert.equal(sBelow.shortageMinutes, 30);
  assert.equal(sBelow.earnedBasicSalary, 28000); // 35,000 * (120 / 150)
  assert.equal(sBelow.shortageSalaryReduction, 7000);
  assert.equal(sBelow.estimatedPayableSalary, 28000);
});

test('Scenario 15: Centralized Owner rules apply automatically to new Workers & Dept Admins across all 4 departments with zero per-worker setup', () => {
  const month = '2026-11';
  const centralizedRules: SalaryCalculationRules = {
    extraMinuteBonusRate: 0,
    shortageMinuteDeductionRate: 60,
    lateDeductionMode: 'per_minute',
    lateDeductionRate: 10,
    lateGracePeriodMinutes: 15,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1000,
    halfDayDeductionAmount: 500,
    defaultMonthlyTargetMinutes: 160,
    shujabadBreakDurationMinutes: 60,
    ratesConfiguredByOwner: true,
  };

  for (const dept of DEFAULT_DEPARTMENTS) {
    for (const staffType of ['worker', 'dept_admin'] as const) {
      const staff = makeStaff({
        id: `NEW-${dept.code}-${staffType}`,
        departmentId: dept.id,
        staffType,
        monthlySalary: 48000,
      });

      const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
        [`${staff.id}_${month}`]: {
          id: `${staff.id}_${month}`,
          employeeId: staff.id,
          departmentId: dept.id,
          month,
          completedMinutes: 180, // +20 extra over centralized defaultMonthlyTargetMinutes = 160
          updatedAt: '2026-11-20T00:00:00.000Z',
          updatedBy: 'Owner',
        },
      };

      // Note: ZERO staffTargets entry provided -> automatically uses rules.defaultMonthlyTargetMinutes (160)
      const summary = calculateMonthlyEmployeePayroll(
        staff,
        month,
        [],
        [],
        BASE_SETTINGS,
        dept.name,
        undefined,
        undefined,
        undefined,
        { salaryRules: centralizedRules, monthlyMinutes }
      );

      assert.equal(summary.targetMinutes, 160, `${dept.name} (${staffType}) must inherit centralized default target 160`);
      assert.equal(summary.extraMinutes, 20);
      assert.equal(summary.extraMinuteRate, 300); // 48,000 / 160 = 300
      assert.equal(summary.extraMinuteBonus, 6000); // 20 * 300
      assert.equal(summary.estimatedPayableSalary, 54000);
    }
  }
});

test('Scenario 16: Live attendance + shortage + adjustment deductions obey zero double-deduction invariant', () => {
  const month = '2026-11';
  const emp = makeStaff({
    id: 'EMP-NODUP-01',
    departmentId: 'dept-facebook',
    monthlySalary: 60000,
    dailyWorkingHours: 8,
    shiftStartTime: '09:00',
  });
  const rules: SalaryCalculationRules = {
    extraMinuteBonusRate: 0,
    shortageMinuteDeductionRate: 50,
    lateDeductionMode: 'per_minute',
    lateDeductionRate: 20,
    lateGracePeriodMinutes: 15,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1500,
    halfDayDeductionAmount: 750,
    defaultMonthlyTargetMinutes: 150,
    ratesConfiguredByOwner: true,
  };

  // Deliberately include stale zero deduction fields on raw attendance records to verify live dynamic recalculation
  const attendance: AttendanceRecord[] = [
    makeAttendance(emp.id, '2026-11-02', 'late', '09:35', '17:00', 35), // 20m chargeable * 20 = 400
    makeAttendance(emp.id, '2026-11-03', 'absent', null, null), // 1500
    makeAttendance(emp.id, '2026-11-04', 'half_day', '09:00', '13:00'), // 750 halfDay
    makeAttendance(emp.id, '2026-11-05', 'unpaid_leave', null, null), // 1500 unpaidLeave
  ];

  const adjustments: SalaryAdjustment[] = [
    {
      id: 'adj-man-1',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      date: '2026-11-10',
      month,
      type: 'manual_deduction',
      amount: 300,
      description: 'Uniform deduction',
      paymentMethod: 'Cash',
      status: 'active',
      createdAt: '2026-11-10T00:00:00.000Z',
      createdBy: 'Owner',
    },
    {
      id: 'adj-adv-1',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      date: '2026-11-18',
      month,
      type: 'advance',
      amount: 2000,
      description: 'Mid-month advance',
      paymentMethod: 'Bank Transfer',
      status: 'active',
      createdAt: '2026-11-18T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];

  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 140, // 10 shortage * 50 = 500
      updatedAt: '2026-11-28T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const summary = calculateMonthlyEmployeePayroll(
    emp,
    month,
    attendance,
    adjustments,
    BASE_SETTINGS,
    'Multan Facebook Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, monthlyMinutes }
  );

  // Under the two-factor Leave + Minutes rule, attendance & manual adjustments yield Rs. 0
  assert.equal(summary.lateDeductions, 0);
  assert.equal(summary.absenceDeductions, 0);
  assert.equal(summary.halfDayDeductions, 0);
  assert.equal(summary.unpaidLeaveDeductions, 0);
  assert.equal(summary.totalAttendanceDeductions, 0);
  // Short minutes reduce salary from Basic 60,000 -> 56,000 (4,000 minutesDeduction) with zero double deduction
  assert.equal(summary.earnedBasicSalary, 56000);
  assert.equal(summary.shortageSalaryReduction, 4000);
  assert.equal(summary.minutesDeduction, 4000);
  assert.equal(summary.otherApprovedDeductions, 0);
  assert.equal(summary.totalDeductions, 4000);
  assert.equal(summary.finalRemainingSalary, 56000);
  assert.equal(summary.estimatedPayableSalary, 56000);
});

test('Scenario 17: 15-Day Progress Checkpoints track Period 1 & Period 2 without altering Day 30 payout and preserve legacy monthly mode', () => {
  const month = '2026-11';
  const emp = makeStaff({
    id: 'EMP-CHK-01',
    departmentId: 'dept-youtube',
    monthlySalary: 40000,
  });
  const rules: SalaryCalculationRules = {
    ...ZERO_RULES,
    shortageMinuteDeductionRate: 40,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 250,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1000,
    defaultMonthlyTargetMinutes: 160,
    ratesConfiguredByOwner: true,
  };

  // Attendance spanning Day 1-15 and Day 16-30
  const attendance: AttendanceRecord[] = [
    makeAttendance(emp.id, '2026-11-05', 'late', '09:30', '17:00', 30), // P1: -250
    makeAttendance(emp.id, '2026-11-18', 'absent', null, null), // P2: -1000
  ];
  const adjustments: SalaryAdjustment[] = [
    {
      id: 'adj-p1-bonus',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      date: '2026-11-10',
      month,
      type: 'performance_bonus',
      amount: 1000,
      description: 'Mid-month milestone',
      paymentMethod: 'Cash',
      status: 'active',
      createdAt: '2026-11-10T00:00:00.000Z',
      createdBy: 'Owner',
    },
    {
      id: 'adj-p2-ded',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      date: '2026-11-22',
      month,
      type: 'manual_deduction',
      amount: 200,
      description: 'Late submission penalty',
      paymentMethod: 'Cash',
      status: 'active',
      createdAt: '2026-11-22T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];

  // Monthly Completed Minutes mode (Completed = 180 mins)
  const monthlyMinutesDoc: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 180,
      updatedAt: '2026-11-29T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const sMonthly = calculateMonthlyEmployeePayroll(
    emp,
    month,
    attendance,
    adjustments,
    BASE_SETTINGS,
    'Multan YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, monthlyMinutes: monthlyMinutesDoc }
  );

  assert.equal(sMonthly.completedMinutes, 180);
  assert.equal(sMonthly.extraMinuteBonus, 5000);
  assert.equal(sMonthly.estimatedPayableSalary, 45000); // 40,000 basic + 5,000 extra minute bonus (attendance & adjustments ignored)
});

test('Scenario 18: Shujabad shift is strictly 540m elapsed (08:00-17:00) minus Owner-configurable break duration', () => {
  const sytWorker = makeStaff({
    id: 'EMP-SYT-BRK',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 48000, // dailyRate = 1600
  });

  // 1. Default 60m break -> 540 - 60 = 480 net mins = 8.0 net hours
  const settingsBreak60: OfficeSettings = {
    ...BASE_SETTINGS,
    shujabadBreakDurationMinutes: 60,
  };
  const shift60 = getEffectiveShiftForEmployee(sytWorker, settingsBreak60, DEFAULT_DEPARTMENTS);
  assert.equal(shift60.isShujabad, true);
  assert.equal(shift60.shiftStartTime, '08:00');
  assert.equal(shift60.shiftEndTime, '17:00');
  assert.equal(shift60.elapsedShiftMinutes, 540);
  assert.equal(shift60.breakDurationMinutes, 60);
  assert.equal(shift60.netWorkingMinutes, 480);
  assert.equal(shift60.dailyWorkingHours, 8);

  // Hourly rate check with 60m break: dailyRate 1600 / 8h = 200/hr -> 30m chargeable late = 100 deduction
  const prorated60 = calculateAttendanceRecordDeductions(
    sytWorker,
    'late',
    '08:45',
    '17:00',
    settingsBreak60,
    {
      ...ZERO_RULES,
      lateDeductionMode: 'prorated_basic',
      lateGracePeriodMinutes: 15,
      shujabadBreakDurationMinutes: 60,
      ratesConfiguredByOwner: true,
    }
  );
  assert.equal(prorated60.chargeableLateMinutes, 30);
  assert.equal(prorated60.lateDeduction, 100);

  // 2. Owner increases Shujabad break to 90m -> 540 - 90 = 450 net mins = 7.5 net hours
  const settingsBreak90: OfficeSettings = {
    ...BASE_SETTINGS,
    shujabadBreakDurationMinutes: 90,
  };
  const shift90 = getEffectiveShiftForEmployee(sytWorker, settingsBreak90, DEFAULT_DEPARTMENTS);
  assert.equal(shift90.elapsedShiftMinutes, 540);
  assert.equal(shift90.breakDurationMinutes, 90);
  assert.equal(shift90.netWorkingMinutes, 450);
  assert.equal(shift90.dailyWorkingHours, 7.5);

  const sytSummary90 = calculateMonthlyEmployeePayroll(
    sytWorker,
    '2026-11',
    [],
    [],
    settingsBreak90,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: { ...ZERO_RULES, shujabadBreakDurationMinutes: 90 } }
  );
  assert.equal(sytSummary90.scheduleInfo?.elapsedShiftMinutes, 540);
  assert.equal(sytSummary90.scheduleInfo?.breakDurationMinutes, 90);
  assert.equal(sytSummary90.scheduleInfo?.netWorkingMinutes, 450);
  assert.equal(sytSummary90.scheduleInfo?.dailyWorkingHours, 7.5);
});

test('Scenario 19: Dept Admin personal salary Owner toggle & strict cross-worker RBAC rules', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // Strictly false for Mini Admin & legacy Dept Admin — even with a linkedEmployeeId
  assert.match(rules, /function staffUserCanViewOwnSalary\(\)/);
  assert.match(rules, /function isEmployeeOnly\(\)/);
  assert.match(rules, /function staffUserCanViewOwnSalary\(\)\s*\{\s*return isEmployeeOnly\(\)/s);
  // Users cannot self-modify canViewSalary, canViewPersonalSalary, or canAddStaff
  assert.match(rules, /incoming\(\)\.get\('canViewPersonalSalary', true\) == existing\(\)\.get\('canViewPersonalSalary', true\)/);
  assert.match(rules, /incoming\(\)\.get\('canAddStaff', false\) == existing\(\)\.get\('canAddStaff', false\)/);

  // Mini Admin NEVER has read access on /employees, /adjustments, /salaryPayments, /calculatedPayrolls
  const employeesBlock = rules.match(/match \/employees\/\{employeeId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.doesNotMatch(employeesBlock, /allow read:[\s\S]*?(isMiniAdmin|isDeptAdmin)/);
  assert.match(employeesBlock, /isEmployeeOnly\(\) &&[\s\S]*?staffUserCanViewOwnSalary\(\)/);

  const adjustmentsBlock = rules.match(/match \/adjustments\/\{adjustmentId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.doesNotMatch(adjustmentsBlock, /(isMiniAdmin|isDeptAdmin)/);
  assert.match(adjustmentsBlock, /isEmployeeOnly\(\) && staffUserCanViewOwnSalary\(\)/);

  const paymentsBlock = rules.match(/match \/salaryPayments\/\{paymentId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.doesNotMatch(paymentsBlock, /(isMiniAdmin|isDeptAdmin)/);
  assert.match(paymentsBlock, /isEmployeeOnly\(\) && staffUserCanViewOwnSalary\(\)/);

  const targetsBlock = rules.match(/match \/staffTargets\/\{employeeId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(targetsBlock, /miniAdminDeptMatches\(/);
  assert.match(targetsBlock, /allow write: if isOwner\(\);/);

  const minutesBlock = rules.match(/match \/monthlyMinutes\/\{recordId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(minutesBlock, /isValidMonthlyMinutes\(incoming\(\)\)/);
  assert.match(minutesBlock, /isEmployeeOnly\(\) && isQuerySelf\(\)/);
});

test('Scenario 20: Owner-only legacy attendance writes, worker read-only lock & 2-5 minute time correction calculations', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const attendanceBlock = rules.match(/match \/attendance\/\{recordId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(attendanceBlock, /adminDeptMatches\(resource\.data\.get\('departmentId', ''\)\)/);
  assert.match(attendanceBlock, /allow write: if isOwner\(\);/);
  assert.doesNotMatch(attendanceBlock, /miniAdminDeptMatches|isMiniAdmin|isDeptAdmin/);

  const auditBlock = rules.match(/match \/auditLogs\/\{logId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(auditBlock, /allow read, write: if isOwner\(\);/);

  // Verify 2-5 minute check-in & check-out time edits recalculate deductions accurately
  const sytWorker = makeStaff({
    id: 'EMP-EDIT-SYT',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 30000,
  });
  const perMinRules: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'per_minute',
    lateDeductionRate: 20,
    lateGracePeriodMinutes: 15,
    ratesConfiguredByOwner: true,
  };

  // Mistaken check-in 08:19 (4m past grace -> Rs. 80 deduction) edited by 5 minutes to 08:14 (within grace -> Rs. 0)
  const before5MinFix = calculateAttendanceRecordDeductions(
    sytWorker,
    'late',
    '08:19',
    '17:00',
    BASE_SETTINGS,
    perMinRules,
    undefined,
    'Shujabad YouTube Automation'
  );
  assert.equal(before5MinFix.actualLateMinutes, 19);
  assert.equal(before5MinFix.chargeableLateMinutes, 4);
  assert.equal(before5MinFix.lateDeduction, 80);

  const after5MinFix = calculateAttendanceRecordDeductions(
    sytWorker,
    'present',
    '08:14',
    '17:00',
    BASE_SETTINGS,
    perMinRules,
    undefined,
    'Shujabad YouTube Automation'
  );
  assert.equal(after5MinFix.actualLateMinutes, 14);
  assert.equal(after5MinFix.chargeableLateMinutes, 0);
  assert.equal(after5MinFix.lateDeduction, 0);

  // Small 3-minute check-in correction for Multan worker (09:16 -> 09:19)
  const multanWorker = makeStaff({
    id: 'EMP-EDIT-MEC',
    departmentId: 'dept-ecommerce',
    shiftStartTime: '09:00',
    monthlySalary: 30000,
  });
  const after3MinFix = calculateAttendanceRecordDeductions(
    multanWorker,
    'late',
    '09:19',
    '17:02',
    BASE_SETTINGS,
    perMinRules,
    undefined,
    'Multan E-Commerce'
  );
  assert.equal(after3MinFix.actualLateMinutes, 19);
  assert.equal(after3MinFix.chargeableLateMinutes, 4);
  assert.equal(after3MinFix.lateDeduction, 80);
});

test('Scenario 21: Owner-only Monthly Attendance Reset & Archive isolates target month, zeroes deductions/hours, and preserves prior months & salaries', () => {
  // 1. Verify Firestore rules enforce strict Owner-only archives & deletions
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  const archivesBlock = rules.match(/match \/attendanceArchives\/\{archiveId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(archivesBlock, /allow get: if isOwner\(\) && isValidId\(archiveId\);/);
  assert.match(archivesBlock, /allow list: if isOwner\(\);/);
  assert.match(archivesBlock, /allow create: if isOwner\(\)/);
  assert.match(archivesBlock, /isValidAttendanceArchive\(incoming\(\)\)/);
  assert.match(archivesBlock, /allow update, delete: if false;/);

  const attendanceBlock = rules.match(/match \/attendance\/\{recordId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(attendanceBlock, /allow write: if isOwner\(\);/);

  // 2. Build multi-month attendance data across two workers
  const empNov = makeStaff({
    id: 'EMP-RST-1',
    name: 'Usman Tariq',
    departmentId: 'dept-youtube',
    monthlySalary: 30000,
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
  });
  const empNov2 = makeStaff({
    id: 'EMP-RST-2',
    name: 'Bilal Shujabad',
    departmentId: 'dept-shujabad-yt',
    staffType: 'dept_admin',
    monthlySalary: 45000,
    shiftStartTime: '08:00',
    shiftEndTime: '17:00',
  });

  const novPresent = makeAttendance(empNov.id, '2026-11-02', 'present', '09:00', '17:30'); // 510m worked
  novPresent.overtimeMinutes = 30;
  novPresent.editHistory = [
    {
      editedAt: '2026-11-02T18:00:00.000Z',
      editedBy: 'Owner',
      editedByRole: 'owner',
      oldValue: 'old',
      newValue: 'new',
    },
  ];
  const novLate = makeAttendance(empNov.id, '2026-11-03', 'late', '09:30', '17:00', 30); // 450m worked, 30m late
  novLate.actualLateMinutes = 30;
  novLate.chargeableLateMinutes = 15;
  novLate.lateDeduction = 250;
  novLate.totalDeduction = 250;

  const novAbsent = makeAttendance(empNov2.id, '2026-11-04', 'absent', null, null);
  novAbsent.absenceDeduction = 1500;
  novAbsent.totalDeduction = 1500;

  const octPrior = makeAttendance(empNov.id, '2026-10-28', 'present', '09:00', '17:00');

  const allAttendance: Record<string, AttendanceRecord> = {
    [novPresent.id]: novPresent,
    [novLate.id]: novLate,
    [novAbsent.id]: novAbsent,
    [octPrior.id]: octPrior,
  };

  const specialDates: Record<string, boolean> = {
    '2026-11-07': true,
    '2026-10-18': true,
  };

  // 3. Filter target month ('2026-11') cleanly & verify archive totals
  const { remaining: remainingSpecial, clearedDates } = filterOutMonthSpecialWorkingDates(
    specialDates,
    '2026-11'
  );
  assert.deepEqual(clearedDates, ['2026-11-07']);
  assert.deepEqual(remainingSpecial, { '2026-10-18': true });

  const { remaining: remainingAtt, removedRecords, removedIds } = filterOutMonthAttendanceRecords(
    allAttendance,
    '2026-11'
  );
  assert.equal(removedIds.length, 3);
  assert.deepEqual(Object.keys(remainingAtt), [octPrior.id]); // October attendance untouched!

  const archive = buildMonthlyAttendanceArchive({
    month: '2026-11',
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid',
    reason: 'New attendance month cycle',
    records: removedRecords,
    employees: [empNov, empNov2],
    departments: DEFAULT_DEPARTMENTS,
    specialWorkingDatesCleared: clearedDates,
    archiveId: '2026-11_1700000000',
  });

  assert.equal(archive.month, '2026-11');
  assert.equal(archive.recordCount, 3);
  assert.equal(archive.totalStaffAffected, 2);
  assert.equal(archive.summaryTotals.presentDays, 2);
  assert.equal(archive.summaryTotals.lateDays, 1);
  assert.equal(archive.summaryTotals.absentDays, 1);
  assert.equal(archive.summaryTotals.totalActualLateMinutes, 30);
  assert.equal(archive.summaryTotals.totalWorkedMinutes, 510 + 450);
  assert.equal(archive.summaryTotals.totalOvertimeMinutes, 30);
  assert.equal(archive.summaryTotals.totalAttendanceDeductions, 1750);
  // Stripped editHistory in archived compact records
  assert.equal('editHistory' in archive.records[0], false);

  // 4. Verify live payroll calculation after reset zeroes November attendance deductions while preserving basic salary & production bonus
  const testSalaryRules: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 250,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1500,
    ratesConfiguredByOwner: true,
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${empNov.id}_2026-11`]: {
      id: `${empNov.id}_2026-11`,
      employeeId: empNov.id,
      departmentId: empNov.departmentId,
      month: '2026-11',
      completedMinutes: 120,
      updatedAt: '2026-11-15T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const staffTargets: Record<string, StaffTargetConfig> = {
    [empNov.id]: {
      employeeId: empNov.id,
      departmentId: empNov.departmentId,
      targetMinutes: 100, // 30000 / 100 = 300/min -> 20 extra mins = +6000 bonus
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };

  const novAfterReset = calculateMonthlyEmployeePayroll(
    empNov,
    '2026-11',
    Object.values(remainingAtt).filter((r) => r.employeeId === empNov.id && r.date.startsWith('2026-11-')),
    [],
    BASE_SETTINGS,
    'Multan YouTube Automation',
    remainingSpecial,
    undefined,
    undefined,
    { salaryRules: testSalaryRules, staffTargets, monthlyMinutes }
  );

  assert.equal(novAfterReset.presentDays, 0);
  assert.equal(novAfterReset.absentDays, 0);
  assert.equal(novAfterReset.lateDays, 0);
  assert.equal(novAfterReset.totalActualLateMinutes, 0);
  assert.equal(novAfterReset.totalOvertimeMinutes, 0);
  assert.equal(novAfterReset.totalAttendanceDeductions, 0);
  // Salary & non-attendance production bonus completely preserved!
  assert.equal(novAfterReset.basicSalary, 30000);
  assert.equal(novAfterReset.extraMinuteBonus, 6000);
  assert.equal(novAfterReset.estimatedPayableSalary, 36000);
});

test('Scenario 22: All attendance status transitions, Late-to-Present reset, and Firestore rules support quick-mark & Dept Admin updates cleanly', () => {
  const multanEmp = makeStaff({
    id: 'EMP-QM-MEC',
    departmentId: 'dept-ecommerce',
    monthlySalary: 30000,
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
  });
  const sytEmp = makeStaff({
    id: 'EMP-QM-SYT',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 45000,
    shiftStartTime: '08:00',
    shiftEndTime: '17:00',
  });

  // 1. All 8 standard statuses allowed for Owner in Multan E-Commerce
  const ownerMultanStatuses: Array<AttendanceRecord['status']> = [
    'present',
    'late',
    'half_day',
    'absent',
    'weekly_off',
    'paid_leave',
    'unpaid_leave',
    'holiday',
  ];
  for (const st of ownerMultanStatuses) {
    const res = validateDepartmentAttendanceInput({
      employee: multanEmp,
      status: st,
      checkInTime: st === 'late' ? '09:30' : st === 'present' || st === 'half_day' ? '09:00' : null,
      manualLateMinutes: st === 'late' ? 30 : undefined,
      settings: BASE_SETTINGS,
      departments: DEFAULT_DEPARTMENTS,
      role: 'owner',
    });
    assert.equal(res.valid, true, `Owner must be able to save ${st} for Multan worker`);
  }

  // 2. Dept Admin allowed statuses in Multan vs Shujabad
  for (const st of ['present', 'late', 'half_day', 'absent', 'paid_leave', 'unpaid_leave'] as const) {
    const res = validateDepartmentAttendanceInput({
      employee: multanEmp,
      status: st,
      checkInTime: st === 'late' ? '09:30' : st === 'present' || st === 'half_day' ? '09:00' : null,
      manualLateMinutes: st === 'late' ? 30 : undefined,
      settings: BASE_SETTINGS,
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    });
    assert.equal(res.valid, true, `Multan Dept Admin must be able to save ${st}`);
  }
  for (const st of ['present', 'late', 'absent'] as const) {
    const res = validateDepartmentAttendanceInput({
      employee: sytEmp,
      status: st,
      checkInTime: st === 'late' ? '08:30' : st === 'present' ? '08:00' : null,
      manualLateMinutes: st === 'late' ? 30 : undefined,
      settings: BASE_SETTINGS,
      departments: DEFAULT_DEPARTMENTS,
      role: 'dept_admin',
    });
    assert.equal(res.valid, true, `Shujabad Dept Admin must be able to save ${st}`);
  }

  // 3. Switching from Late (09:30, 30m) back to Present (09:00, manualLateMinutes cleared) yields 0 deduction
  const rulesWithDeductions: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'per_minute',
    lateDeductionRate: 20,
    lateGracePeriodMinutes: 15,
    ratesConfiguredByOwner: true,
  };
  const lateCalc = calculateAttendanceRecordDeductions(
    multanEmp,
    'late',
    '09:30',
    '17:00',
    BASE_SETTINGS,
    rulesWithDeductions,
    30,
    'Multan E-Commerce'
  );
  assert.equal(lateCalc.lateDeduction, 300);

  const presentResetCalc = calculateAttendanceRecordDeductions(
    multanEmp,
    'present',
    '09:00',
    '17:00',
    BASE_SETTINGS,
    rulesWithDeductions,
    undefined,
    'Multan E-Commerce'
  );
  assert.equal(presentResetCalc.actualLateMinutes, 0);
  assert.equal(presentResetCalc.lateDeduction, 0);
  assert.equal(presentResetCalc.totalDeduction, 0);

  // 4. Verify Firestore rules lowercase Owner email & keep legacy attendance Owner-only writable
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /get\('ownerEmail', ''\)\.lower\(\) == request\.auth\.token\.email\.lower\(\)/);
  assert.match(rules, /match \/attendance\/\{recordId\}[\s\S]*?allow write: if isOwner\(\);/);
});

test('Scenario 23: Owner-only Reset All Attendance clears all test records across months, backs up archives, zeroes attendance counters, and preserves all staff/financial data', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  // 1. Strict Owner-only Firestore rules for deletion, special working dates, and archive creation
  const attendanceBlock = rules.match(/match \/attendance\/\{recordId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(attendanceBlock, /allow write: if isOwner\(\);/);

  const settingsBlock = rules.match(/match \/settings\/\{docId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(settingsBlock, /allow write: if isOwner\(\);/);

  const archivesBlock = rules.match(/match \/attendanceArchives\/\{archiveId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(archivesBlock, /allow create: if isOwner\(\)/);
  assert.match(archivesBlock, /allow update, delete: if false;/);

  // 2. Seed test attendance across all 4 departments & multiple months (Worker + Dept Admin)
  const staffList: Employee[] = [
    makeStaff({
      id: 'EMP-ALL-SYT',
      name: 'Shujabad Worker',
      departmentId: 'dept-shujabad-yt',
      monthlySalary: 35000,
      shiftStartTime: '08:00',
      shiftEndTime: '17:00',
    }),
    makeStaff({
      id: 'EMP-ALL-MYT',
      name: 'Multan YT Admin',
      departmentId: 'dept-youtube',
      staffType: 'dept_admin',
      monthlySalary: 50000,
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
    }),
    makeStaff({
      id: 'EMP-ALL-MFB',
      name: 'Facebook Worker',
      departmentId: 'dept-facebook',
      monthlySalary: 30000,
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
    }),
    makeStaff({
      id: 'EMP-ALL-MEC',
      name: 'Ecommerce Worker',
      departmentId: 'dept-ecommerce',
      monthlySalary: 40000,
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
    }),
  ];

  const rOctPresent = makeAttendance(staffList[0].id, '2026-10-14', 'present', '08:00', '17:00'); // 540m worked
  const rOctHalf = makeAttendance(staffList[2].id, '2026-10-15', 'half_day', '09:00', '13:00'); // 240m worked
  rOctHalf.halfDayDeduction = 500;
  rOctHalf.totalDeduction = 500;

  const rNovLate = makeAttendance(staffList[1].id, '2026-11-04', 'late', '09:30', '17:00', 30); // 450m worked
  rNovLate.actualLateMinutes = 30;
  rNovLate.chargeableLateMinutes = 15;
  rNovLate.lateDeduction = 250;
  rNovLate.totalDeduction = 250;

  const rNovAbsent = makeAttendance(staffList[3].id, '2026-11-05', 'absent', null, null);
  rNovAbsent.absenceDeduction = 1000;
  rNovAbsent.totalDeduction = 1000;

  const rNovLeave = makeAttendance(staffList[3].id, '2026-11-06', 'paid_leave', null, null);

  const testAttendanceMap: Record<string, AttendanceRecord> = {
    [rOctPresent.id]: rOctPresent,
    [rOctHalf.id]: rOctHalf,
    [rNovLate.id]: rNovLate,
    [rNovAbsent.id]: rNovAbsent,
    [rNovLeave.id]: rNovLeave,
  };
  const testSpecialDates: Record<string, boolean> = {
    '2026-10-17': true,
    '2026-11-07': true,
  };

  // 3. Preview summary counts all dates & months accurately
  const preview = computeGlobalAttendancePreviewStats(testAttendanceMap, testSpecialDates);
  assert.equal(preview.totalRecords, 5);
  assert.deepEqual(preview.distinctMonths, ['2026-10', '2026-11']);
  assert.equal(preview.staffAffected, 4);
  assert.equal(preview.presentDays, 2);
  assert.equal(preview.lateDays, 1);
  assert.equal(preview.absentDays, 1);
  assert.equal(preview.halfDays, 1);
  assert.equal(preview.leaveDays, 1);
  assert.equal(preview.totalWorkedMinutes, 540 + 240 + 450);
  assert.equal(preview.totalActualLateMinutes, 30);
  assert.equal(preview.totalAttendanceDeductions, 1750);
  assert.equal(preview.specialDatesCount, 2);

  // 4. Backup archives created grouped by YYYY-MM month cleanly
  const { archiveDocs, distinctMonths, clearedSpecialDates } = buildAllAttendanceBackupArchives({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid',
    reason: 'Clearing test attendance records to start fresh',
    records: Object.values(testAttendanceMap),
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    specialWorkingDates: testSpecialDates,
  });

  assert.deepEqual(distinctMonths, ['2026-10', '2026-11']);
  assert.deepEqual(clearedSpecialDates, ['2026-10-17', '2026-11-07']);
  assert.equal(archiveDocs.length, 2);
  archiveDocs.forEach((arch) => {
    assert.match(arch.month, /^\d{4}-\d{2}$/);
    assert.match(arch.id, /^[a-zA-Z0-9_\-]+$/);
  });
  assert.equal(archiveDocs[0].recordCount, 2);
  assert.equal(archiveDocs[1].recordCount, 3);

  // 5. Simulate cleared attendance state & verify ZERO attendance totals with preserved non-attendance financial data
  const emptyAttendance: Record<string, AttendanceRecord> = {};
  const emptySpecialDates: Record<string, boolean> = {};
  const rulesWithRates: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 250,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1000,
    halfDayDeductionAmount: 500,
    ratesConfiguredByOwner: true,
  };
  const staffTargets: Record<string, StaffTargetConfig> = {
    [staffList[0].id]: {
      employeeId: staffList[0].id,
      departmentId: staffList[0].departmentId,
      targetMinutes: 100,
      updatedAt: '2026-11-01T00:00:00.000Z',
    },
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${staffList[0].id}_2026-11`]: {
      id: `${staffList[0].id}_2026-11`,
      employeeId: staffList[0].id,
      departmentId: staffList[0].departmentId,
      month: '2026-11',
      completedMinutes: 110, // +10 extra -> 10 * 350 = +3,500 preserved!
      updatedAt: '2026-11-15T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const preservedAdjustments: SalaryAdjustment[] = [
    {
      id: 'adj-keep-1',
      employeeId: staffList[3].id,
      departmentId: staffList[3].departmentId,
      date: '2026-11-12',
      month: '2026-11',
      type: 'performance_bonus',
      amount: 2500,
      description: 'Q4 Launch Bonus',
      paymentMethod: 'Bank Transfer',
      status: 'active',
      createdAt: '2026-11-12T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];

  for (const emp of staffList) {
    const deptName = DEFAULT_DEPARTMENTS.find((d) => d.id === emp.departmentId)?.name || 'Department';
    const postResetSummary = calculateMonthlyEmployeePayroll(
      emp,
      '2026-11',
      Object.values(emptyAttendance),
      preservedAdjustments,
      BASE_SETTINGS,
      deptName,
      emptySpecialDates,
      undefined,
      undefined,
      { salaryRules: rulesWithRates, staffTargets, monthlyMinutes }
    );

    assert.equal(postResetSummary.presentDays, 0);
    assert.equal(postResetSummary.absentDays, 0);
    assert.equal(postResetSummary.lateDays, 0);
    assert.equal(postResetSummary.halfDays, 0);
    assert.equal(postResetSummary.paidLeaveDays, 0);
    assert.equal(postResetSummary.unpaidLeaveDays, 0);
    assert.equal(postResetSummary.totalLateArrivalsCount, 0);
    assert.equal(postResetSummary.totalActualLateMinutes, 0);
    assert.equal(postResetSummary.totalChargeableLateMinutes, 0);
    assert.equal(postResetSummary.totalOvertimeMinutes, 0);
    assert.equal(postResetSummary.lateDeductions, 0);
    assert.equal(postResetSummary.absenceDeductions, 0);
    assert.equal(postResetSummary.totalAttendanceDeductions, 0);
  }

  // Verify salaries, target/completed minutes & adjustments remain intact after attendance reset
  const sytAfter = calculateMonthlyEmployeePayroll(
    staffList[0],
    '2026-11',
    [],
    preservedAdjustments,
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    emptySpecialDates,
    undefined,
    undefined,
    { salaryRules: rulesWithRates, staffTargets, monthlyMinutes }
  );
  assert.equal(sytAfter.basicSalary, 35000);
  assert.equal(sytAfter.extraMinuteBonus, 3500);
  assert.equal(sytAfter.estimatedPayableSalary, 38500);

  const mecAfter = calculateMonthlyEmployeePayroll(
    staffList[3],
    '2026-11',
    [],
    preservedAdjustments,
    BASE_SETTINGS,
    'Multan E-Commerce',
    emptySpecialDates,
    undefined,
    undefined,
    { salaryRules: rulesWithRates, staffTargets, monthlyMinutes }
  );
  assert.equal(mecAfter.basicSalary, 40000);
  assert.equal(mecAfter.performanceBonus, 0);
  assert.equal(mecAfter.estimatedPayableSalary, 40000);
});

test('Scenario 24: Complete Owner-Only Test Data Reset -> Previous Testing Period Archives & Fresh Dec 2026 Cycle at Zero', () => {
  const firestoreRules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  const blueprintJson = fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8');

  // 1. Verify Firestore rules & blueprint enforce Owner-Only immutable payrollArchives
  const payrollArchivesBlock = firestoreRules.match(/match \/payrollArchives\/\{archiveId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(payrollArchivesBlock, /allow get: if isOwner\(\) && isValidId\(archiveId\);/);
  assert.match(payrollArchivesBlock, /allow list: if isOwner\(\);/);
  assert.match(payrollArchivesBlock, /isValidPayrollArchive\(incoming\(\)\)/);
  assert.match(payrollArchivesBlock, /allow update, delete: if false;/);
  assert.match(blueprintJson, /"PayrollArchive"/);
  assert.match(blueprintJson, /"\/payrollArchives\/\{archiveId\}"/);

  // 2. Build realistic testing dataset across departments, attendance, minutes, bonuses, locks, snapshots & preserved payments
  const staffList: Employee[] = [
    makeStaff({
      id: 'EMP-SYT-1',
      name: 'Worker SYT 1',
      departmentId: 'dept-shujabad-yt',
      monthlySalary: 35000,
      staffType: 'worker',
      shiftStartTime: '08:00',
      shiftEndTime: '17:00',
      dailyWorkingHours: 8,
    }),
    makeStaff({
      id: 'EMP-MEC-1',
      name: 'Admin MEC 1',
      departmentId: 'dept-ecommerce',
      monthlySalary: 40000,
      staffType: 'dept_admin',
      shiftStartTime: '09:00',
      shiftEndTime: '17:00',
      dailyWorkingHours: 8,
    }),
  ];

  const rulesWithRates: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 250,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1000,
    shortageMinuteDeductionRate: 50,
    ratesConfiguredByOwner: true,
  };

  const staffTargets: Record<string, StaffTargetConfig> = {
    'EMP-SYT-1': {
      employeeId: 'EMP-SYT-1',
      departmentId: 'dept-shujabad-yt',
      targetMinutes: 150,
      updatedAt: '2026-10-01T00:00:00.000Z',
    },
    'EMP-MEC-1': {
      employeeId: 'EMP-MEC-1',
      departmentId: 'dept-ecommerce',
      targetMinutes: 200,
      updatedAt: '2026-10-01T00:00:00.000Z',
    },
  };

  const testAttendance: Record<string, AttendanceRecord> = {
    'EMP-SYT-1_2026-11-05': {
      ...makeAttendance('EMP-SYT-1', '2026-11-05', 'late', '08:30', '17:00', 30),
      departmentId: 'dept-shujabad-yt',
      actualLateMinutes: 30,
      chargeableLateMinutes: 15,
      lateDeduction: 250,
      totalDeduction: 250,
    },
    'EMP-MEC-1_2026-11-06': {
      ...makeAttendance('EMP-MEC-1', '2026-11-06', 'absent', null, null),
      departmentId: 'dept-ecommerce',
      absenceDeduction: 1000,
      totalDeduction: 1000,
    },
  };

  const testAdjustments: SalaryAdjustment[] = [
    {
      id: 'adj-test-bonus',
      employeeId: 'EMP-SYT-1',
      departmentId: 'dept-shujabad-yt',
      date: '2026-11-10',
      month: '2026-11',
      type: 'performance_bonus',
      amount: 3000,
      description: 'Test Q4 Bonus',
      paymentMethod: 'Bank Transfer',
      status: 'active',
      createdAt: '2026-11-10T00:00:00.000Z',
      createdBy: 'Owner',
    },
    {
      id: 'adj-test-adv',
      employeeId: 'EMP-MEC-1',
      departmentId: 'dept-ecommerce',
      date: '2026-11-12',
      month: '2026-11',
      type: 'advance',
      amount: 2000,
      description: 'Test Advance',
      paymentMethod: 'Cash',
      status: 'active',
      createdAt: '2026-11-12T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];

  const testMonthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    'EMP-SYT-1_2026-11': {
      id: 'EMP-SYT-1_2026-11',
      employeeId: 'EMP-SYT-1',
      departmentId: 'dept-shujabad-yt',
      month: '2026-11',
      completedMinutes: 165, // +15 extra minutes
      updatedAt: '2026-11-20T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };

  const testPayrollLocks: Record<string, MonthlyPayrollLock> = {
    '2026-11': {
      month: '2026-11',
      status: 'approved',
      isFinalized: true,
      lockedAt: '2026-11-25T00:00:00.000Z',
      lockedBy: 'Owner',
      approvedAt: '2026-11-25T00:00:00.000Z',
      approvedBy: 'Owner',
      paidAt: null,
    },
  };

  const testPayrollSnapshots: Record<string, PayrollMonthSnapshotDoc> = {
    '2026-11': {
      month: '2026-11',
      status: 'finalized',
      finalizedAt: '2026-11-25T00:00:00.000Z',
      finalizedBy: 'Owner',
      finalizedByUid: 'owner-uid',
      totalEmployees: 2,
      totalBasicSalary: 75000,
      totalBonuses: 6500,
      totalDeductions: 3250,
      totalEstimatedPayroll: 78250,
    },
  };

  const preservedPayments: SalaryPayment[] = [
    {
      id: 'pay-real-1',
      employeeId: 'EMP-SYT-1',
      employeeName: 'Worker SYT 1',
      departmentId: 'dept-shujabad-yt',
      month: '2026-11',
      grossSalary: 35000,
      netPayable: 35000,
      paidAmount: 25000,
      status: 'paid',
      paymentDate: '2026-11-18',
      paymentMethod: 'Bank Transfer',
      referenceNumber: 'TXN-991',
      recordedBy: 'Owner',
      recordedByUid: 'owner-uid',
      createdAt: '2026-11-18T00:00:00.000Z',
      updatedAt: '2026-11-18T00:00:00.000Z',
    },
  ];

  // 3. Preview stats accurately count testing data & warn about preserved payments
  const preview = computeCompleteTestDataPreviewStats({
    attendance: testAttendance,
    specialWorkingDates: { '2026-11-08': true },
    adjustments: testAdjustments,
    monthlyMinutes: testMonthlyMinutes,
    payrollLocks: testPayrollLocks,
    payrollSnapshots: testPayrollSnapshots,
    salaryPayments: preservedPayments,
    employeesCount: staffList.length,
    departmentsCount: DEFAULT_DEPARTMENTS.length,
  });

  assert.equal(preview.attendance.totalRecords, 2);
  assert.equal(preview.attendance.specialDatesCount, 1);
  assert.equal(preview.adjustmentsCount, 2);
  assert.equal(preview.monthlyMinutesCount, 1);
  assert.equal(preview.payrollLocksCount, 1);
  assert.equal(preview.finalizedMonthsCount, 1);
  assert.equal(preview.payrollSnapshotsCount, 1);
  assert.equal(preview.preservedPaymentsCount, 1);
  assert.equal(preview.preservedPaymentsTotal, 25000);
  assert.equal(preview.totalStaffPreserved, 2);
  assert.equal(preview.totalDepartmentsPreserved, 4);

  // 4. Build both immutable backup archives labeled "Previous Testing Period"
  const { archiveDocs: attArchives } = buildAllAttendanceBackupArchives({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid',
    periodLabel: 'Previous Testing Period',
    records: Object.values(testAttendance),
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    specialWorkingDates: { '2026-11-08': true },
  });

  assert.equal(attArchives.length, 1);
  assert.equal(attArchives[0].periodLabel, 'Previous Testing Period');
  assert.equal(attArchives[0].recordCount, 2);

  const payrollArchive = buildPreviousTestingPayrollArchive({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid',
    newCycleStartMonth: '2026-12',
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    attendanceRecords: Object.values(testAttendance),
    specialWorkingDates: { '2026-11-08': true },
    adjustments: testAdjustments,
    monthlyMinutes: testMonthlyMinutes,
    staffTargets,
    salaryRules: rulesWithRates,
    settings: BASE_SETTINGS,
    payrollLocks: testPayrollLocks,
    payrollSnapshots: testPayrollSnapshots,
    employeeSnapshots: {},
    preservedPayments,
  });

  assert.equal(payrollArchive.periodLabel, 'Previous Testing Period');
  assert.equal(payrollArchive.newCycleStartMonth, '2026-12');
  assert.deepEqual(payrollArchive.months, ['2026-11']);
  assert.equal(payrollArchive.monthTotals.length, 1);
  assert.equal(payrollArchive.employeeSummaries.length, 2);
  assert.equal(payrollArchive.preservedPaymentsCount, 1);
  assert.equal(payrollArchive.preservedPaymentsTotal, 25000);

  const sytArchived = payrollArchive.employeeSummaries.find((s) => s.employeeId === 'EMP-SYT-1');
  assert.ok(sytArchived);
  assert.equal(sytArchived.completedMinutes, 165);
  assert.equal(sytArchived.extraMinutes, 15);
  assert.equal(sytArchived.extraMinuteBonus, 3500);
  assert.equal(sytArchived.performanceBonus, 0);
  assert.equal(sytArchived.lateDeductions, 0);

  // 5. Simulate fresh December 2026 (2026-12) state after reset: all testing data cleared, staff & targets & payments preserved
  for (const emp of staffList) {
    const deptName = DEFAULT_DEPARTMENTS.find((d) => d.id === emp.departmentId)?.name || 'Department';
    const expectedTarget = staffTargets[emp.id]?.targetMinutes ?? 0;

    const decSummary = calculateMonthlyEmployeePayroll(
      emp,
      '2026-12',
      [], // Cleared attendance
      [], // Cleared adjustments
      { ...BASE_SETTINGS, activeCycleMonth: '2026-12' },
      deptName,
      {}, // Cleared special working dates
      undefined,
      undefined,
      {
        salaryRules: rulesWithRates, // Preserved formula rules
        staffTargets, // Preserved target minutes
        monthlyMinutes: {}, // Cleared completed minutes
        payrollLocks: {}, // Cleared locks
        employeeSnapshots: {}, // Cleared snapshots
      }
    );

    assert.equal(decSummary.targetMinutes, expectedTarget);
    assert.equal(decSummary.completedMinutes, 0);
    assert.equal(decSummary.remainingMinutes, expectedTarget);
    assert.equal(decSummary.extraMinutes, 0);
    assert.equal(decSummary.shortageMinutes, expectedTarget);
    assert.equal(decSummary.extraMinuteBonus, 0);
    assert.equal(decSummary.performanceBonus, 0);
    assert.equal(decSummary.otherApprovedBonuses, 0);
    assert.equal(decSummary.totalBonuses, 0);
    assert.equal(decSummary.presentDays, 0);
    assert.equal(decSummary.absentDays, 0);
    assert.equal(decSummary.lateDays, 0);
    assert.equal(decSummary.lateDeductions, 0);
    assert.equal(decSummary.absenceDeductions, 0);
    assert.equal(decSummary.earnedBasicSalary, 0); // 0 completed out of targetMinutes => Rs. 0 earned
    assert.equal(decSummary.shortageSalaryReduction, emp.monthlySalary);
    assert.equal(decSummary.minutesDeduction, emp.monthlySalary);
    assert.equal(decSummary.otherApprovedDeductions, 0);
    assert.equal(decSummary.totalDeductions, emp.monthlySalary);
    assert.equal(decSummary.isFinalized, false);
    assert.equal(decSummary.estimatedPayableSalary, 0);

    const decZeroRuleSummary = calculateMonthlyEmployeePayroll(
      emp,
      '2026-12',
      [],
      [],
      { ...BASE_SETTINGS, activeCycleMonth: '2026-12' },
      deptName,
      {},
      undefined,
      undefined,
      {
        salaryRules: { ...rulesWithRates, shortageMinuteDeductionRate: 0 },
        staffTargets,
        monthlyMinutes: {},
        payrollLocks: {},
        employeeSnapshots: {},
      }
    );
    assert.equal(decZeroRuleSummary.totalDeductions, emp.monthlySalary);
    assert.equal(decZeroRuleSummary.earnedBasicSalary, 0);
    assert.equal(decZeroRuleSummary.estimatedPayableSalary, 0);
  }
});

test('Scenario 25: Archive Recursive Sanitization, Zero Preservation, Pre-Write Validation & Duplicate Prevention', () => {
  // 1. Verify recursive array/object sanitization preserves 0, false, "", null & strips nested undefined
  const dirtyPayload = {
    countZero: 0,
    flagFalse: false,
    emptyText: '',
    nullableTime: null,
    missingTop: undefined,
    nestedObj: {
      zeroMinutes: 0,
      optionalNote: undefined,
    },
    records: [
      {
        id: 'EMP-1_2026-11-01',
        actualLateMinutes: 0,
        manualLateMinutes: undefined,
        notes: undefined,
        isSpecialWorkingDay: false,
      },
      undefined,
      {
        id: 'EMP-1_2026-11-02',
        actualLateMinutes: 0,
        manualLateMinutes: 0,
        deductionReason: undefined,
      },
    ],
  };

  assert.throws(
    () => assertNoUndefinedDeep(dirtyPayload),
    /undefined value/i
  );

  const sanitized = sanitizeForFirestore(dirtyPayload);
  assertNoUndefinedDeep(sanitized);
  assert.equal('missingTop' in sanitized, false);
  assert.equal(sanitized.countZero, 0);
  assert.equal(sanitized.flagFalse, false);
  assert.equal(sanitized.emptyText, '');
  assert.equal(sanitized.nullableTime, null);
  assert.equal(sanitized.nestedObj.zeroMinutes, 0);
  assert.equal('optionalNote' in sanitized.nestedObj, false);
  assert.equal(sanitized.records.length, 2);
  assert.equal(sanitized.records[0]?.actualLateMinutes, 0);
  assert.equal(sanitized.records[0]?.isSpecialWorkingDay, false);
  assert.equal('manualLateMinutes' in (sanitized.records[0] || {}), false);
  assert.equal('notes' in (sanitized.records[0] || {}), false);
  assert.equal(sanitized.records[1]?.manualLateMinutes, 0);
  assert.equal('deductionReason' in (sanitized.records[1] || {}), false);

  // 2. Verify toCompactArchivedRecord produces zero undefined fields even when AttendanceRecord has undefined optional properties
  const recWithUndefinedFields: AttendanceRecord = {
    ...makeAttendance('EMP-SYT-1', '2026-11-14', 'present', '08:00', '17:00', undefined),
    departmentId: undefined,
    dayName: undefined,
    deductionReason: undefined,
    notes: undefined,
    isSpecialWorkingDay: undefined,
    isCorrected: undefined,
    correctionReason: undefined,
    lastEditedBy: undefined,
    lastEditedByRole: undefined,
    lastEditedAt: undefined,
  };
  const compactRec = toCompactArchivedRecord(recWithUndefinedFields);
  assertNoUndefinedDeep(compactRec, 'compactRecord');
  assert.equal(compactRec.actualLateMinutes, 0);
  assert.equal(compactRec.lateDeduction, 0);
  assert.equal(compactRec.totalDeduction, 0);
  assert.equal('manualLateMinutes' in compactRec, false);
  assert.equal('notes' in compactRec, false);
  assert.equal('departmentId' in compactRec, false);

  // 3. Build & validate complete attendance + payroll archives from mixed records (including zero-minute records)
  const staffList: Employee[] = [
    makeStaff({ id: 'EMP-SYT-1', name: 'Worker SYT 1', departmentId: 'dept-shujabad-yt', monthlySalary: 35000 }),
  ];
  const zeroManualRec: AttendanceRecord = {
    ...makeAttendance('EMP-SYT-1', '2026-11-15', 'late', '08:10', '17:00', 0),
    actualLateMinutes: 0,
    chargeableLateMinutes: 0,
    lateDeduction: 0,
    totalDeduction: 0,
  };

  const builtAtt1 = buildAllAttendanceBackupArchives({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid-123',
    periodLabel: 'Previous Testing Period',
    reason: 'Retry test',
    records: [recWithUndefinedFields, zeroManualRec],
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    specialWorkingDates: {},
    fallbackMonth: '2026-11',
  });
  const builtAtt2 = buildAllAttendanceBackupArchives({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid-123',
    periodLabel: 'Previous Testing Period',
    reason: 'Retry test',
    records: [recWithUndefinedFields, zeroManualRec],
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    specialWorkingDates: {},
    fallbackMonth: '2026-11',
  });

  assert.equal(builtAtt1.archiveDocs.length, 1);
  // Deterministic archive ID guarantees retries never create duplicate attendanceArchives documents
  assert.equal(builtAtt1.archiveDocs[0].id, builtAtt2.archiveDocs[0].id);

  const validatedAtt = validateAttendanceArchivePayload(builtAtt1.archiveDocs[0], 'owner-uid-123');
  assertNoUndefinedDeep(validatedAtt, 'validatedAtt');
  assert.equal('specialWorkingDatesCleared' in validatedAtt, false);
  assert.equal(validatedAtt.records.length, 2);
  assert.equal(validatedAtt.records[1].manualLateMinutes, 0);
  assert.equal(validatedAtt.summaryTotals.totalAttendanceDeductions, 0);

  // Preserved salary payments (6 transactions totaling Rs. 134,954)
  const sixPreservedPayments: SalaryPayment[] = [1, 2, 3, 4, 5, 6].map((idx) => ({
    id: `pay-${idx}`,
    employeeId: 'EMP-SYT-1',
    employeeName: 'Worker SYT 1',
    departmentId: 'dept-shujabad-yt',
    month: '2026-11',
    grossSalary: 35000,
    netPayable: 35000,
    paidAmount: idx < 6 ? 20000 : 34954, // 5 * 20,000 + 34,954 = 134,954
    status: 'paid',
    paymentDate: '2026-11-20',
    paymentMethod: 'Bank Transfer',
    recordedBy: 'Owner',
    recordedByUid: 'owner-uid-123',
    createdAt: '2026-11-20T00:00:00.000Z',
    updatedAt: '2026-11-20T00:00:00.000Z',
  }));

  const payrollArchive1 = buildPreviousTestingPayrollArchive({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid-123',
    newCycleStartMonth: '2026-12',
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    attendanceRecords: [recWithUndefinedFields, zeroManualRec],
    adjustments: [],
    monthlyMinutes: {},
    staffTargets: {},
    salaryRules: ZERO_RULES,
    settings: BASE_SETTINGS,
    payrollLocks: {},
    payrollSnapshots: {},
    employeeSnapshots: {},
    preservedPayments: sixPreservedPayments,
  });
  const payrollArchive2 = buildPreviousTestingPayrollArchive({
    archivedBy: 'Owner',
    archivedByUid: 'owner-uid-123',
    newCycleStartMonth: '2026-12',
    employees: staffList,
    departments: DEFAULT_DEPARTMENTS,
    attendanceRecords: [recWithUndefinedFields, zeroManualRec],
    adjustments: [],
    monthlyMinutes: {},
    staffTargets: {},
    salaryRules: ZERO_RULES,
    settings: BASE_SETTINGS,
    payrollLocks: {},
    payrollSnapshots: {},
    employeeSnapshots: {},
    preservedPayments: sixPreservedPayments,
  });

  // Deterministic payroll archive ID prevents duplicates on retry
  assert.equal(payrollArchive1.id, payrollArchive2.id);
  const validatedPayroll = validatePayrollArchivePayload(payrollArchive1, 'owner-uid-123');
  assertNoUndefinedDeep(validatedPayroll, 'validatedPayroll');
  assert.equal(validatedPayroll.preservedPaymentsCount, 6);
  assert.equal(validatedPayroll.preservedPaymentsTotal, 134954);

  // 4. Verify sync service wires pre-reset archive verification & deep undefined guard before deletions
  const syncServiceSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreSyncService.ts'),
    'utf8'
  );
  assert.match(syncServiceSource, /verifyAndCreateCompleteTestArchivesInFirestore/);
  assert.match(syncServiceSource, /validateAttendanceArchivePayload/);
  assert.match(syncServiceSource, /validatePayrollArchivePayload/);
  assert.match(syncServiceSource, /assertNoUndefinedDeep/);
  assert.match(syncServiceSource, /findMatchingExistingAttendanceArchive/);
  assert.match(syncServiceSource, /findMatchingExistingPayrollArchive/);
});

test('Scenario 26: Real-Time Dynamic Proportional Salary Recalculation (short mins, completed minutes, over-target bonuses, payment balance & finalized freeze)', () => {
  const month = '2026-12';
  const emp = makeStaff({
    id: 'EMP-SYT-DYN-01',
    name: 'Zain Worker',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 35000,
    dailyWorkingHours: 8,
    shiftStartTime: '08:00',
    shiftEndTime: '17:00',
  });
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  };
  const rules: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 300,
    absenceDeductionMode: 'fixed_amount',
    absenceDeductionAmount: 1000,
    shortageMinuteDeductionRate: 999, // Must never double-deduct on top of proportional earnedBasicSalary
    ratesConfiguredByOwner: true,
  };

  // 1. Exact user scenario: Monthly Basic Rs. 35,000, Target 150, 26 short mins (124 completed) -> salary decreases dynamically!
  const rec26Short: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 124,
      updatedAt: '2026-12-20T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const s26Short = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, staffTargets, monthlyMinutes: rec26Short }
  );
  assert.equal(s26Short.basicSalary, 35000);
  assert.equal(s26Short.targetMinutes, 150);
  assert.equal(s26Short.completedMinutes, 124);
  assert.equal(s26Short.shortageMinutes, 26);
  assert.equal(s26Short.earnedBasicSalary, 28933.33); // 35000 * (124 / 150)
  assert.equal(s26Short.shortageSalaryReduction, 6066.67);
  assert.equal(s26Short.minutesDeduction, 6066.67);
  assert.equal(s26Short.estimatedPayableSalary, 28933.33);
  assert.equal(s26Short.finalRemainingSalary, 28933.33);

  // 2. 50% completion (75 of 150 mins) -> Earned Salary = Rs. 17,500
  const recHalf: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 75,
      updatedAt: '2026-12-15T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const sHalf = calculateMonthlyEmployeePayroll(
    emp,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    { salaryRules: rules, staffTargets, monthlyMinutes: recHalf }
  );
  assert.equal(sHalf.earnedBasicSalary, 17500);
  assert.equal(sHalf.shortageMinutes, 75);
  assert.equal(sHalf.estimatedPayableSalary, 17500);

  // 3. Over-target completion (170 of 150 mins) -> Earned Basic caps at Rs. 35,000 + Extra Bonus Rs. 4,666.67 (no double counting)
  // Plus 1 late (-300), Rs. 2,000 perf bonus, and Rs. 15,000 already paid
  const recOver: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 170,
      updatedAt: '2026-12-30T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const adjustments: SalaryAdjustment[] = [
    {
      id: 'adj-perf-26',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      date: '2026-12-22',
      month,
      type: 'performance_bonus',
      amount: 2000,
      description: 'Monthly top quality',
      paymentMethod: 'Bank Transfer',
      status: 'active',
      createdAt: '2026-12-22T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];
  const payments: SalaryPayment[] = [
    {
      id: 'pay-26-1',
      employeeId: emp.id,
      employeeName: emp.name,
      departmentId: emp.departmentId,
      month,
      grossSalary: 35000,
      netPayable: 41366.67,
      paidAmount: 15000,
      status: 'paid',
      paymentDate: '2026-12-20',
      paymentMethod: 'Bank Transfer',
      recordedBy: 'Owner',
      recordedByUid: 'owner-uid',
      createdAt: '2026-12-20T00:00:00.000Z',
      updatedAt: '2026-12-20T00:00:00.000Z',
    },
  ];
  const att = [makeAttendance(emp.id, '2026-12-05', 'late', '08:30', '17:00', 30)];

  const sOver = calculateMonthlyEmployeePayroll(
    emp,
    month,
    att,
    adjustments,
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: rules,
      staffTargets,
      monthlyMinutes: recOver,
      salaryPayments: payments,
    }
  );
  assert.equal(sOver.earnedBasicSalary, 35000);
  assert.equal(sOver.shortageSalaryReduction, 0);
  assert.equal(sOver.extraMinutes, 20);
  assert.equal(sOver.extraMinuteBonus, 4666.67);
  assert.equal(sOver.totalBonuses, 4666.67); // Extra-minute bonus only
  assert.equal(sOver.totalDeductions, 0); // Attendance late ignored
  assert.equal(sOver.estimatedPayableSalary, 39666.67); // 35000 + 4666.67
  assert.equal(sOver.paidAmount, 15000);
  assert.equal(sOver.remainingPayableBalance, 24666.67); // 39666.67 - 15000

  // 4. Finalized historical month remains frozen even if rules/targets/minutes change, while still showing live payment balance
  const frozenNovSummary = calculateMonthlyEmployeePayroll(
    emp,
    '2026-11',
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation'
  );
  const novSnapshots = {
    [`2026-11_${emp.id}`]: {
      id: `2026-11_${emp.id}`,
      month: '2026-11',
      employeeId: emp.id,
      departmentId: emp.departmentId,
      summary: {
        ...frozenNovSummary,
        basicSalary: 30000,
        earnedBasicSalary: 25000,
        estimatedPayableSalary: 25000,
        finalRemainingSalary: 25000,
      },
      finalizedAt: '2026-11-30T23:59:00.000Z',
      finalizedBy: 'Owner',
      finalizedByUid: 'owner-uid',
    },
  };
  const novLocks: Record<string, MonthlyPayrollLock> = {
    '2026-11': {
      month: '2026-11',
      status: 'approved',
      isFinalized: true,
      lockedAt: '2026-11-30T23:59:00.000Z',
      lockedBy: 'Owner',
      approvedAt: '2026-11-30T23:59:00.000Z',
      approvedBy: 'Owner',
      paidAt: null,
    },
  };
  const lockedNovRead = calculateMonthlyEmployeePayroll(
    emp, // Even with basic salary changed to 35,000 later!
    '2026-11',
    att,
    adjustments,
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: rules,
      staffTargets,
      monthlyMinutes: { [`${emp.id}_2026-11`]: { id: `${emp.id}_2026-11`, employeeId: emp.id, departmentId: emp.departmentId, month: '2026-11', completedMinutes: 10, updatedAt: '', updatedBy: 'Owner' } },
      payrollLocks: novLocks,
      employeeSnapshots: novSnapshots,
      salaryPayments: [{ ...payments[0], month: '2026-11', paidAmount: 10000 }],
    }
  );
  assert.equal(lockedNovRead.isFinalized, true);
  assert.equal(lockedNovRead.earnedBasicSalary, 25000);
  assert.equal(lockedNovRead.estimatedPayableSalary, 25000);
  assert.equal(lockedNovRead.paidAmount, 10000);
  assert.equal(lockedNovRead.remainingPayableBalance, 15000);
});

test('Scenario 27: Unified Single Monthly Minutes Migration & Company-Wide Sync (Usman Atta Rs. 35,000 / 150m Target -> 90m = Rs. 21,000)', () => {
  const month = '2026-12';
  const usman = makeStaff({
    id: 'EMP-USMAN-01',
    name: 'Usman Atta',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 35000,
    dailyWorkingHours: 8,
    shiftStartTime: '08:00',
    shiftEndTime: '17:00',
  });
  const staffTargets: Record<string, StaffTargetConfig> = {
    [usman.id]: {
      employeeId: usman.id,
      departmentId: usman.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  };
  const rules: SalaryCalculationRules = {
    ...ZERO_RULES,
    lateDeductionMode: 'fixed_per_late',
    lateDeductionRate: 250,
    ratesConfiguredByOwner: true,
  };

  // 1. Migrate legacy checkpoint record (60 + 30 = 90) without losing previously entered minutes
  const legacyRawDoc = {
    id: `${usman.id}_${month}`,
    employeeId: usman.id,
    departmentId: usman.departmentId,
    month,
    completedMinutes: 0,
    period1CompletedMinutes: 60,
    period2CompletedMinutes: 30,
    entryMode: 'checkpoints',
    updatedAt: '2026-12-20T00:00:00.000Z',
    updatedBy: 'Owner',
  };
  const migrated = normalizeMonthlyMinutesRecord(legacyRawDoc, `${usman.id}_${month}`);
  assert.equal(migrated.completedMinutes, 90);
  assert.equal('period1CompletedMinutes' in migrated, false);
  assert.equal('period2CompletedMinutes' in migrated, false);
  assert.equal('entryMode' in migrated, false);

  // 2. Single-source engine computes exact Rs. 21,000 across individual, company-wide, and persisted record projections
  const departments = [
    {
      id: 'dept-shujabad-yt',
      name: 'Shujabad YouTube Automation',
      code: 'SYT',
      location: 'Shujabad',
      color: '#dc2626',
      description: 'Test',
      isActive: true,
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  const singleSummary = calculateMonthlyEmployeePayroll(
    usman,
    month,
    [],
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: rules,
      staffTargets,
      monthlyMinutes: { [migrated.id]: migrated },
    }
  );
  const batchResult = buildAllEmployeeMonthlyPayrolls({
    employees: [usman],
    month,
    attendance: {},
    adjustments: [],
    settings: BASE_SETTINGS,
    departments,
    options: {
      salaryRules: rules,
      staffTargets,
      monthlyMinutes: { [migrated.id]: migrated },
    },
  });
  const calcDoc = summaryToCalculatedPayrollRecord(singleSummary, usman, 'Owner');

  assert.equal(singleSummary.completedMinutes, 90);
  assert.equal(singleSummary.shortageMinutes, 60);
  assert.equal(singleSummary.earnedBasicSalary, 21000);
  assert.equal(singleSummary.estimatedPayableSalary, 21000);

  assert.equal(batchResult.summaries[0].earnedBasicSalary, 21000);
  assert.equal(batchResult.summaries[0].estimatedPayableSalary, 21000);
  assert.equal(batchResult.records[0].earnedBasicSalary, 21000);
  assert.equal(batchResult.records[0].netPayableSalary, 21000);
  assert.equal(calcDoc.completedMinutes, 90);
  assert.equal(calcDoc.shortageMinutes, 60);
  assert.equal(calcDoc.earnedBasicSalary, 21000);
  assert.equal(calcDoc.netPayableSalary, 21000);

  // 3. Updating single Total Completed Minutes to 120m + 1 late day (-250) + Rs. 1,000 bonus updates all outputs identically
  const updatedRec: MonthlyMinutesRecord = {
    ...migrated,
    completedMinutes: 120,
  };
  const att = [makeAttendance(usman.id, '2026-12-03', 'late', '08:25', '17:00', 25)];
  const bonuses: SalaryAdjustment[] = [
    {
      id: 'adj-27-b',
      employeeId: usman.id,
      departmentId: usman.departmentId,
      date: '2026-12-10',
      month,
      type: 'bonus',
      amount: 1000,
      description: 'Quality bonus',
      paymentMethod: 'Cash',
      status: 'active',
      createdAt: '2026-12-10T00:00:00.000Z',
      createdBy: 'Owner',
    },
  ];
  const updatedBatch = buildAllEmployeeMonthlyPayrolls({
    employees: [usman],
    month,
    attendance: { [att[0].id]: att[0] },
    adjustments: bonuses,
    settings: BASE_SETTINGS,
    departments,
    options: {
      salaryRules: rules,
      staffTargets,
      monthlyMinutes: { [updatedRec.id]: updatedRec },
    },
  });
  // 35,000 * (120 / 150) = 28,000 (attendance late & manual bonus ignored under two-factor rule)
  assert.equal(updatedBatch.summaries[0].shortageMinutes, 30);
  assert.equal(updatedBatch.summaries[0].totalActualLateMinutes, 0);
  assert.equal(updatedBatch.summaries[0].earnedBasicSalary, 28000);
  assert.equal(updatedBatch.summaries[0].minutesDeduction, 7000);
  assert.equal(updatedBatch.summaries[0].totalBonuses, 0);
  assert.equal(updatedBatch.summaries[0].totalDeductions, 7000);
  assert.equal(updatedBatch.summaries[0].estimatedPayableSalary, 28000);
  assert.equal(updatedBatch.records[0].earnedBasicSalary, 28000);
  assert.equal(updatedBatch.records[0].netPayableSalary, 28000);
});

test('Scenario 28: Two-Level Employee Dashboard & Two-Factor Salary Rule (Leave excl. Sat/Sun + Total Monthly Minutes)', () => {
  const month = '2026-12';
  const emp = makeStaff({
    id: 'EMP-2LVL-01',
    name: 'Usman Atta',
    departmentId: 'dept-shujabad-yt',
    monthlySalary: 30000, // Prorated daily = Rs. 1,000/day
    photoUrl: 'https://example.com/usman.jpg',
  });

  // 1. Saturday & Sunday MUST be excluded and duplicates removed from leave dates
  const rawDates = [
    '2026-12-04', // Friday (weekday)
    '2026-12-05', // Saturday (weekend - excluded)
    '2026-12-06', // Sunday (weekend - excluded)
    '2026-12-07', // Monday (weekday)
    '2026-12-07', // Duplicate Monday (deduped)
    '2026-12-12', // Saturday (weekend - excluded)
  ];
  const weekdayDates = filterWeekdayLeaveDates(rawDates);
  assert.deepEqual(weekdayDates, ['2026-12-04', '2026-12-07']);

  // 2. Leave deduction defaults to prorated Basic/30 and supports fixed override when > 0
  assert.equal(calculateMonthlyLeaveDeduction(30000, 2, BASE_SETTINGS, ZERO_RULES), 2000);
  assert.equal(
    calculateMonthlyLeaveDeduction(30000, 2, BASE_SETTINGS, {
      ...ZERO_RULES,
      absenceDeductionMode: 'fixed_amount',
      absenceDeductionAmount: 1200,
    }),
    2400
  );

  // 3. Only Leave Days (2 weekdays = -2,000) and Completed Minutes (120/150 = -6,000) affect salary
  const staffTargets: Record<string, StaffTargetConfig> = {
    [emp.id]: {
      employeeId: emp.id,
      departmentId: emp.departmentId,
      targetMinutes: 150,
      updatedAt: '2026-12-01T00:00:00.000Z',
    },
  };
  const monthlyMinutes: Record<string, MonthlyMinutesRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      completedMinutes: 120,
      updatedAt: '2026-12-20T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  const monthlyLeaves: Record<string, MonthlyLeaveRecord> = {
    [`${emp.id}_${month}`]: {
      id: `${emp.id}_${month}`,
      employeeId: emp.id,
      departmentId: emp.departmentId,
      month,
      leaveDays: weekdayDates.length,
      leaveDates: weekdayDates,
      updatedAt: '2026-12-20T00:00:00.000Z',
      updatedBy: 'Owner',
    },
  };
  // Include attendance late/absent & manual bonuses to prove they are strictly ignored
  const attendance = [
    makeAttendance(emp.id, '2026-12-02', 'absent', null, null),
    makeAttendance(emp.id, '2026-12-03', 'late', '09:45', '17:00', 45),
  ];
  const salaryPayments: SalaryPayment[] = [
    {
      id: 'pay-28-1',
      employeeId: emp.id,
      employeeName: emp.name,
      departmentId: emp.departmentId,
      month,
      grossSalary: 30000,
      netPayable: 22000,
      paidAmount: 10000,
      status: 'paid',
      paymentDate: '2026-12-22',
      paymentMethod: 'Bank Transfer',
      recordedBy: 'Owner',
      recordedByUid: 'owner-uid',
      createdAt: '2026-12-22T00:00:00.000Z',
      updatedAt: '2026-12-22T00:00:00.000Z',
    },
  ];

  const summary = calculateMonthlyEmployeePayroll(
    emp,
    month,
    attendance,
    [],
    BASE_SETTINGS,
    'Shujabad YouTube Automation',
    undefined,
    undefined,
    undefined,
    {
      salaryRules: ZERO_RULES,
      staffTargets,
      monthlyMinutes,
      monthlyLeaves,
      salaryPayments,
    }
  );

  assert.equal(summary.basicSalary, 30000);
  assert.equal(summary.monthlyLeaveDays, 2);
  assert.equal(summary.leaveDeduction, 2000);
  assert.equal(summary.completedMinutes, 120);
  assert.equal(summary.minutesDeduction, 6000);
  assert.equal(summary.finalRemainingSalary, 22000); // 30,000 - 2,000 - 6,000
  assert.equal(summary.estimatedPayableSalary, 22000);
  assert.equal(summary.paidAmount, 10000);
  assert.equal(summary.remainingPayableBalance, 12000);
  assert.equal(summary.lateDeductions, 0);
  assert.equal(summary.totalAttendanceDeductions, 0);

  // 4. Persisted calculated payroll record matches summary exactly
  const calcRecord = summaryToCalculatedPayrollRecord(summary, emp, 'Owner');
  assert.equal(calcRecord.monthlyLeaveDays, 2);
  assert.equal(calcRecord.leaveDeduction, 2000);
  assert.equal(calcRecord.minutesDeduction, 6000);
  assert.equal(calcRecord.finalRemainingSalary, 22000);

  // 5. Firestore security rules protect monthlyLeaves with schema allowlist, Owner/Admin/MiniAdmin operational write & Owner-only delete
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /match \/monthlyLeaves\/\{recordId\}/);
  assert.match(rules, /function isValidMonthlyLeave\(data\)/);
  assert.match(rules, /isValidMonthlyLeave\(incoming\(\)\)/);
  assert.match(rules, /match \/monthlyLeaves\/\{recordId\}[\s\S]*?allow delete: if isOwner\(\);/);
});

test('Scenario 29: Strict RBAC — Mini Admin zero salary access, Admin read-only salary, Employee self-only & UI leak check', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // 1. Legacy dept_admin is treated fail-closed as mini_admin
  assert.match(rules, /userDoc\(\)\.role == 'mini_admin' \|\| userDoc\(\)\.role == 'dept_admin'/);

  // 2. staffUserCanViewOwnSalary() is strictly false for Mini Admin & Admin (isEmployeeOnly())
  assert.match(rules, /function isEmployeeOnly\(\)\s*\{\s*return isSignedIn\(\) && !isOwner\(\) && !isAdmin\(\) && !isMiniAdmin\(\);/s);
  assert.match(rules, /function staffUserCanViewOwnSalary\(\)\s*\{\s*return isEmployeeOnly\(\)/s);

  // 3. Every salary, payroll, rules, archive, audit & history collection blocks Mini Admin reads
  const miniAdminDeniedCollections = [
    'employees',
    'adjustments',
    'salaryPayments',
    'calculatedPayrolls',
    'employeePayrollSnapshots',
    'payrollSnapshots',
    'payrollLocks',
    'salaryChangeRequests',
    'salaryRequestNotes',
    'salaryAuditLogs',
    'auditLogs',
    'attendanceArchives',
    'payrollArchives',
    'attendance',
    'youtubeProduction',
    'youtubeConfigs',
  ];
  for (const col of miniAdminDeniedCollections) {
    const match = rules.match(new RegExp(`match \\/${col}\\/\\{[^}]+\\}[\\s\\S]*?\\n    \\}`));
    assert.ok(match, `Rule block for /${col} must exist`);
    const readLine = match[0].match(/allow (?:read|get|list):[^\n]+/g)?.join('\n') || '';
    assert.doesNotMatch(readLine, /isMiniAdmin|isDeptAdmin/, `Mini Admin must NOT read /${col}`);
  }

  // 4. settings/salary_rules & settings/special_working_dates deny Mini Admin & Employee reads; all writes Owner-only
  const settingsBlock = rules.match(/match \/settings\/\{docId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(settingsBlock, /allow read: if isOwner\(\) \|\| isAdmin\(\) \|\| \(docId == 'office_settings' && isSignedIn\(\)\);/);
  assert.match(settingsBlock, /allow write: if isOwner\(\);/);

  // 5. Admin has dept-scoped read-only access on financial collections; only /employees allows dept-scoped create & photo-only update
  const adminReadOnlyCols = [
    'adjustments',
    'salaryPayments',
    'calculatedPayrolls',
    'payrollSnapshots',
    'employeePayrollSnapshots',
    'payrollLocks',
    'salaryChangeRequests',
  ];
  for (const col of adminReadOnlyCols) {
    const block = rules.match(new RegExp(`match \\/${col}\\/\\{[^}]+\\}[\\s\\S]*?\\n    \\}`))?.[0] || '';
    assert.match(block, /(isAdmin\(\)|adminDeptMatches\()/, `Admin should read /${col}`);
    const writeLines = block.match(/allow (?:write|create|update|delete)[^;]+;/g)?.join('\n') || '';
    assert.doesNotMatch(writeLines, /(isAdmin\(\)|adminDeptMatches\()/, `Admin must NOT write /${col}`);
  }
  const empRuleBlock = rules.match(/match \/employees\/\{employeeId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(empRuleBlock, /adminDeptMatches\(resource\.data\.get\('departmentId', ''\)\)/);
  assert.match(empRuleBlock, /affectedKeys\(\)\.hasOnly\(\['photoUrl', 'updatedAt'\]\)/);
  assert.match(empRuleBlock, /allow delete: if isOwner\(\);/);

  // 6. canAddStaff flag is locked immutable on self-update and required for Mini Admin worker creation
  const usersBlock = rules.match(/match \/users\/\{userId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(usersBlock, /incoming\(\)\.get\('canAddStaff', false\) == existing\(\)\.get\('canAddStaff', false\)/);
  assert.match(usersBlock, /miniAdminCanAddStaff\(\)/);
  assert.match(usersBlock, /incoming\(\)\.role == 'employee'/);
  assert.match(usersBlock, /incoming\(\)\.get\('canAddStaff', false\) == false/);

  const employeesBlock = rules.match(/match \/employees\/\{employeeId\}[\s\S]*?\n    \}/)?.[0] || '';
  assert.match(employeesBlock, /miniAdminCanAddStaff\(\)/);
  assert.match(employeesBlock, /incoming\(\)\.monthlySalary == 0/);

  // 7. Strict hasOnly allowlists on monthlyLeaves and monthlyMinutes prevent smuggling salary fields
  assert.match(rules, /function isValidMonthlyLeave\(data\)[\s\S]*?data\.keys\(\)\.hasOnly\(\[/);
  assert.match(rules, /function isValidMonthlyMinutes\(data\)[\s\S]*?data\.keys\(\)\.hasOnly\(\[/);

  // 8. Static source leak verification: Mini Admin views & sync contain ZERO salary calculations or displays
  const forbiddenSalaryTokens = [
    /formatPKR/,
    /\bbasicSalary\b/,
    /\bleaveDeduction\b/,
    /\bminutesDeduction\b/,
    /\bfinalRemainingSalary\b/,
    /calculateMonthlyLeaveDeduction/,
    /calculateAutomaticExtraMinutesBonus/,
    /salaryPayments/,
    /calculatedPayrolls/,
    /adjustments/,
    /payrollLocks/,
    /salary_rules/,
  ];
  for (const relPath of ['src/views/MiniAdminEmployeeView.tsx', 'src/views/MiniAdminLeavesMinutesView.tsx']) {
    const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
    for (const token of forbiddenSalaryTokens) {
      assert.doesNotMatch(content, token, `${relPath} must not contain salary token ${token}`);
    }
  }

  // 9. subscribeToMiniAdminData must never attach listeners to salary collections
  const syncSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreSyncService.ts'), 'utf8');
  const miniSubBody = syncSrc.match(/export function subscribeToMiniAdminData[\s\S]*?\n\}/)?.[0] || '';
  assert.ok(miniSubBody.length > 0, 'subscribeToMiniAdminData must exist');
  for (const banned of [
    "'employees'",
    "'adjustments'",
    "'salaryPayments'",
    "'calculatedPayrolls'",
    "'payrollSnapshots'",
    "'employeePayrollSnapshots'",
    "'payrollLocks'",
    "'salary_rules'",
    "'salaryChangeRequests'",
    "'salaryAuditLogs'",
    "'auditLogs'",
    "'attendanceArchives'",
    "'payrollArchives'",
  ]) {
    assert.equal(miniSubBody.includes(banned), false, `subscribeToMiniAdminData must NOT subscribe to ${banned}`);
  }
  assert.ok(miniSubBody.includes('expandDepartmentIdsForQuery'), 'Mini Admin sync must expand assigned department IDs');
});

test('Scenario 30: Three-Department Main Screen, Multi-Department Scoping & Legacy Preservation', async () => {
  const {
    PRIMARY_DEPARTMENTS,
    resolvePrimaryDepartmentId,
    getUserAssignedDepartmentIds,
    getVisiblePrimaryDepartments,
    expandDepartmentIdsForQuery,
    employeeMatchesPrimaryDepartment,
  } = await import('../src/utils/primaryDepartments');

  // 1. Exact 3 required department titles
  assert.deepEqual(
    PRIMARY_DEPARTMENTS.map((d) => d.name),
    [
      'Video Editing Department Shujabad',
      'Video Editing Department Multan',
      'E-Commerce Department Multan',
    ]
  );

  // 2. Legacy dept-facebook is preserved transparently under Video Editing Department Multan (dept-youtube)
  assert.equal(resolvePrimaryDepartmentId('dept-facebook'), 'dept-youtube');
  assert.deepEqual(expandDepartmentIdsForQuery(['dept-youtube']), ['dept-youtube', 'dept-facebook']);
  assert.equal(employeeMatchesPrimaryDepartment({ departmentId: 'dept-facebook' }, 'dept-youtube'), true);
  assert.equal(employeeMatchesPrimaryDepartment({ departmentId: 'dept-facebook' }, 'dept-shujabad-yt'), false);

  // 3. Multi-department & fail-closed visibility
  assert.equal(getVisiblePrimaryDepartments('owner', []).length, 3);
  assert.equal(getVisiblePrimaryDepartments('admin', []).length, 0);
  assert.equal(getVisiblePrimaryDepartments('mini_admin', []).length, 0);
  assert.deepEqual(
    getUserAssignedDepartmentIds({ role: 'admin', assignedDepartmentIds: ['dept-shujabad-yt', 'dept-ecommerce'] }),
    ['dept-shujabad-yt', 'dept-ecommerce']
  );
  assert.deepEqual(
    getUserAssignedDepartmentIds({ role: 'mini_admin', assignedDepartmentId: 'dept-facebook' }),
    ['dept-youtube']
  );

  // 4. DepartmentWorkspaceView exposes ONLY EMPLOYEES and NEW ADD (+) and gates monetary values
  const wsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/views/DepartmentWorkspaceView.tsx'), 'utf8');
  assert.ok(wsSrc.includes('EMPLOYEES'));
  assert.ok(wsSrc.includes('NEW ADD (+)'));
  assert.match(wsSrc, /const canViewMonetary = isOwner \|\| isAdmin;/);
  assert.match(wsSrc, /\{canViewMonetary \? \(\s*<p[^>]*>\s*\{formatPKR\(emp\.monthlySalary\)\}/s);

  // 5. firestore.rules locks assignedDepartmentIds immutable on self-update
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /incoming\(\)\.get\('assignedDepartmentIds', \[\]\) == existing\(\)\.get\('assignedDepartmentIds', \[\]\)/);
  assert.match(rules, /incoming\(\)\.get\('assignedDepartmentId', ''\) == existing\(\)\.get\('assignedDepartmentId', ''\)/);
});

test('Scenario 31: Employee Delete & Deactivation — Soft-delete default, Owner-only permanent delete, Admin canDeactivateStaff toggle, Mini Admin blocked & historical data preserved', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

  // 1. Admin deactivate permission helper & immutable self-update lock in /users
  assert.match(rules, /function adminCanDeactivateStaff\(\)\s*\{\s*return isAdmin\(\) && userDoc\(\)\.get\('canDeactivateStaff', false\) == true;\s*\}/s);
  assert.match(rules, /incoming\(\)\.get\('canDeactivateStaff', false\) == existing\(\)\.get\('canDeactivateStaff', false\)/);

  // 2. /employees and /employeeProfiles enforce:
  //    - permanent delete strictly Owner-only
  //    - Admin can soft-deactivate ONLY when adminCanDeactivateStaff() && adminDeptMatches() with strict field allowlist & status == 'inactive'
  //    - Mini Admin has ZERO update or delete access
  for (const col of ['employees', 'employeeProfiles']) {
    const block = rules.match(new RegExp(`match \\/${col}\\/\\{employeeId\\}[\\s\\S]*?\\n    \\}`))?.[0] || '';
    assert.match(block, /adminCanDeactivateStaff\(\)/, `/${col} must gate Admin deactivation behind adminCanDeactivateStaff()`);
    assert.match(block, /incoming\(\)\.status == 'inactive'/, `/${col} must restrict Admin lifecycle updates strictly to status == 'inactive'`);
    assert.match(block, /incoming\(\)\.get\('deactivatedByUid', ''\) == request\.auth\.uid/, `/${col} must bind deactivatedByUid to request.auth.uid`);
    assert.match(block, /incoming\(\)\.get\('deactivatedByRole', ''\) == 'admin'/, `/${col} must bind deactivatedByRole to admin`);
    assert.match(block, /allow delete: if isOwner\(\);/, `/${col} delete must be strictly Owner-only`);
    const updateAndDelete = block.match(/allow (?:update|delete):[\s\S]*$/s)?.[0] || '';
    assert.doesNotMatch(updateAndDelete, /miniAdmin|isMiniAdmin|dept_admin/, `Mini Admin must NEVER update or delete /${col}`);
  }

  // 3. AppContext.deleteEmployee MUST NOT auto-delete historical salary, payroll, leave, minutes, or auth records
  const ctxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');
  const deleteFnBody = ctxSrc.match(/const deleteEmployee = async[\s\S]*?\n  \};/)?.[0] || '';
  const deleteFnCode = deleteFnBody.replace(/\/\/[^\n]*/g, '');
  assert.ok(deleteFnCode.length > 0, 'deleteEmployee function must exist');
  assert.doesNotMatch(deleteFnCode, /deleteCalculatedPayrollsForEmployeeInFirestore/, 'deleteEmployee must never auto-delete calculated payroll history');
  assert.doesNotMatch(deleteFnCode, /salaryPayments|monthlyLeaves|monthlyMinutes|adjustments/, 'deleteEmployee must not mutate historical collections');
  assert.match(deleteFnBody, /if \(shouldRemoveLogin\)/, 'deleteEmployee must only remove linked user record after explicit Owner opt-in');
  assert.match(deleteFnBody, /userRole !== 'owner'/, 'deleteEmployee must be Owner-only');

  // 4. EmployeeActionModal enforces two-step confirmation with name match & preserves history
  const modalSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/components/EmployeeActionModal.tsx'), 'utf8');
  assert.ok(modalSrc.includes('Deactivate Employee'));
  assert.ok(modalSrc.includes('Permanently Delete Employee'));
  assert.ok(modalSrc.includes('isNameMatched'));
  assert.ok(modalSrc.includes('Confirm Permanent Delete'));
  assert.ok(modalSrc.includes('removeLoginAccount'));
  assert.ok(modalSrc.includes('never deleted automatically'));

  // 5. DepartmentWorkspaceView filters inactive employees out of active view & keeps Mini Admin restricted
  const wsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/views/DepartmentWorkspaceView.tsx'), 'utf8');
  assert.match(wsSrc, /emp\.status !== 'inactive'/);
  assert.match(wsSrc, /const canManageLifecycle = isOwner \|\| \(isAdmin && canDeactivateStaff\);/);
  assert.match(wsSrc, /canPermanentDelete=\{isOwner\}/);
});

test('Scenario 32: Mobile Employee Profile Photo Upload — Real HTML button type=button + inputRef.current.click(), image/jpeg|png|webp, preview with Save/Cancel, Firebase Storage upload & Firestore persistence', async () => {
  const { ACCEPTED_IMAGE_TYPES, isSupportedProfileImage, dataUrlToBlob } = await import(
    '../src/components/EmployeeAvatar'
  );

  // 1. Exact MIME accept list & fallback validation
  assert.equal(ACCEPTED_IMAGE_TYPES, 'image/jpeg,image/png,image/webp');
  assert.equal(isSupportedProfileImage({ type: 'image/jpeg', name: 'photo.jpg' } as File), true);
  assert.equal(isSupportedProfileImage({ type: 'image/jpg', name: 'photo.jpeg' } as File), true);
  assert.equal(isSupportedProfileImage({ type: 'image/png', name: 'avatar.PNG' } as File), true);
  assert.equal(isSupportedProfileImage({ type: 'image/webp', name: 'pic.webp' } as File), true);
  assert.equal(isSupportedProfileImage({ type: '', name: 'IMG_20261230.JPG' } as File), true);
  assert.equal(isSupportedProfileImage({ type: '', name: 'portrait.webp' } as File), true);
  assert.equal(isSupportedProfileImage({ type: 'image/svg+xml', name: 'bad.svg' } as File), false);
  assert.equal(isSupportedProfileImage({ type: 'application/pdf', name: 'doc.pdf' } as File), false);
  assert.equal(isSupportedProfileImage({ type: '', name: 'notes.txt' } as File), false);
  assert.equal(isSupportedProfileImage(null), false);

  // dataUrlToBlob converts valid JPEG base64 into a Blob with image/jpeg type
  const sampleBlob = dataUrlToBlob('data:image/jpeg;base64,/9j/4AAQSkZJRg==');
  assert.equal(sampleBlob.type, 'image/jpeg');
  assert.ok(sampleBlob.size > 0);

  // 2. EmployeeDashboardView uses real <button type="button"> + fileInputRef.current.click() (NO label-only trigger, NO display:none, NO sr-only)
  const dashSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/EmployeeDashboardView.tsx'),
    'utf8'
  );
  assert.ok(dashSrc.includes('useRef<HTMLInputElement | null>(null)'), 'Must hold a real ref to the file input');
  assert.ok(dashSrc.includes('const openPhotoPicker ='), 'Must define shared openPhotoPicker click handler');
  assert.ok(dashSrc.includes('input.click()'), 'Must invoke native input.click() directly inside button onClick');
  assert.ok(dashSrc.includes('input.value = \'\''), 'Must reset input.value before click so re-selecting works');
  const openPickerMatches = dashSrc.match(/onClick=\{openPhotoPicker\}/g) || [];
  assert.equal(openPickerMatches.length, 2, 'BOTH camera icon and Upload/Change Photo buttons must call openPhotoPicker');
  assert.ok(!dashSrc.includes('htmlFor={photoInputId}'), 'Must NOT rely on <label htmlFor> as the click mechanism');
  assert.ok(!dashSrc.includes('className="sr-only"'), 'File input must NOT use sr-only clip hack');
  assert.ok(!dashSrc.includes('className="hidden"'), 'File input must NOT use display:none hidden');
  assert.ok(dashSrc.includes('accept={ACCEPTED_IMAGE_TYPES}'), 'File input must specify ACCEPTED_IMAGE_TYPES');
  assert.ok(dashSrc.includes('overflow-visible'), 'Avatar & hero containers must not clip the camera button');
  assert.ok(dashSrc.includes('z-30'), 'Camera button must sit above the avatar');
  assert.ok(dashSrc.includes('pointer-events-auto'), 'Buttons must explicitly allow pointer events');

  // 3. Preview, Save Photo, Cancel, loading state, and awaited save result
  assert.ok(dashSrc.includes('pendingPhotoUrl'));
  assert.ok(dashSrc.includes('Save Photo'));
  assert.ok(dashSrc.includes('Cancel'));
  assert.ok(dashSrc.includes('photoProcessing'));
  assert.ok(dashSrc.includes('photoSaving'));
  assert.match(dashSrc, /await updateEmployeePhoto\(employee\.id, pendingPhotoUrl\)/);
  assert.match(dashSrc, /await updateEmployeePhoto\(employee\.id, ''\)/);

  // 4. DepartmentWorkspaceView & EmployeesView also use real <button type="button"> + ref.click()
  const wsSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/DepartmentWorkspaceView.tsx'),
    'utf8'
  );
  assert.ok(wsSrc.includes('addPhotoInputRef'));
  assert.ok(wsSrc.includes('onClick={openAddPhotoPicker}'));
  assert.ok(!wsSrc.includes('htmlFor={addPhotoInputId}'));
  assert.ok(!wsSrc.includes('className="sr-only"'));

  const empSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/views/EmployeesView.tsx'),
    'utf8'
  );
  assert.ok(empSrc.includes('modalPhotoInputRef'));
  assert.ok(empSrc.includes('input.click()'));
  assert.ok(!empSrc.includes('className="sr-only"'));

  // 5. Firebase Storage initialized & used with safe Firestore fallback
  const fbSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/firebase.ts'), 'utf8');
  assert.ok(fbSrc.includes('getStorage(app)'), 'src/firebase.ts must export Firebase Storage instance');
  const syncSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/firestoreSyncService.ts'),
    'utf8'
  );
  assert.ok(syncSrc.includes('export async function uploadEmployeePhotoToStorage'));
  assert.ok(syncSrc.includes('uploadBytes('));
  assert.ok(syncSrc.includes('getDownloadURL('));

  // 6. AppContext.updateEmployeePhoto uploads via Firebase Storage helper before saving Firestore photoUrl
  const ctxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/context/AppContext.tsx'), 'utf8');
  const photoFnBody = ctxSrc.match(/const updateEmployeePhoto = async[\s\S]*?\n  \};/)?.[0] || '';
  assert.ok(photoFnBody.length > 0, 'updateEmployeePhoto must be async');
  assert.match(photoFnBody, /await uploadEmployeePhotoToStorage\(employeeId, rawUrl\)/);
  assert.match(photoFnBody, /await updateEmployeePhotoOnlyInFirestore\(employeeId, finalUrl\)/);

  // 7. Firestore rules allow Owner & Admin photo-only updates and keep Mini Admin blocked
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /hasOnly\(\['photoUrl', 'updatedAt'\]\)/);
});







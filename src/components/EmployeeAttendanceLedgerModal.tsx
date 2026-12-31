/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  X,
  Printer,
  Download,
  Calendar,
  ChevronRight,
  TrendingDown,
  Info,
  Edit3,
  History,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AttendanceRecord, AttendanceStatus, Employee } from '../types';
import {
  calculateAttendanceRecordDeductions,
  formatPKR,
  calculateMonthlyEmployeePayroll,
  timeToMinutes,
} from '../utils/calculations';
import {
  formatMonthName,
  formatReadableDate,
  getDatesForMonth,
  getDayOfWeekName,
  getDayOfWeekShort,
  isWeekendDay,
} from '../utils/dateUtils';
import {
  computeLateMinutesFromCheckIn,
  formatShiftTime12h,
  getDepartmentAttendancePolicy,
  getEffectiveShiftForEmployee,
} from '../utils/departmentRules';
import { exportEmployeeMonthlyLedgerToCSV } from '../utils/exportUtils';

const LEDGER_STATUS_LABELS: Record<string, string> = {
  present: 'Present',
  late: 'Late',
  half_day: 'Half Day',
  weekly_off: 'Weekly Off',
  absent: 'Absent',
  paid_leave: 'Paid Leave',
  unpaid_leave: 'Unpaid Leave',
  holiday: 'Holiday',
  special_work: 'Special Work',
};

interface EmployeeAttendanceLedgerModalProps {
  employee: Employee;
  month: string;
  onClose: () => void;
  onSelectEmployee: (emp: Employee) => void;
  onSelectMonth: (month: string) => void;
}

export const EmployeeAttendanceLedgerModal: React.FC<EmployeeAttendanceLedgerModalProps> = ({
  employee,
  month,
  onClose,
  onSelectEmployee,
  onSelectMonth,
}) => {
  const {
    state,
    userRole,
    canViewSalary,
    assignedDepartmentId,
    toggleSpecialWorkingDay,
    markAttendance,
    submitDeptAdminAttendance,
  } = useApp();

  const isOwner = userRole === 'owner';
  const isDeptAdmin = userRole === 'dept_admin';
  const canEditAttendance =
    isOwner ||
    (isDeptAdmin &&
      employee.departmentId === assignedDepartmentId &&
      employee.staffType !== 'dept_admin');

  const [inspectingDateRecord, setInspectingDateRecord] = useState<AttendanceRecord | null>(null);
  const [editingRecord, setEditingRecord] = useState<AttendanceRecord | null>(null);
  const [editDate, setEditDate] = useState<string>('');
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('present');
  const [editCheckIn, setEditCheckIn] = useState<string>('09:00');
  const [editCheckOut, setEditCheckOut] = useState<string>('17:00');
  const [editLateMinutes, setEditLateMinutes] = useState<number>(0);
  const [editNotes, setEditNotes] = useState<string>('');
  const [editReason, setEditReason] = useState<string>('');
  const [savingEdit, setSavingEdit] = useState<boolean>(false);
  const [ledgerFeedback, setLedgerFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Month navigation dates
  const dates = getDatesForMonth(month);
  const dept = state.departments.find((d) => d.id === employee.departmentId);
  const deptPolicy = getDepartmentAttendancePolicy(
    employee.departmentId,
    state.settings,
    state.departments,
    dept?.name
  );
  const effectiveShift = getEffectiveShiftForEmployee(employee, state.settings, state.departments, dept?.name);
  const isShujabad = effectiveShift.isShujabad;

  const showLedgerFeedback = (type: 'success' | 'error', text: string) => {
    setLedgerFeedback({ type, text });
    setTimeout(() => setLedgerFeedback(null), 6000);
  };

  const openEditModal = (record: AttendanceRecord) => {
    if (!canEditAttendance) return;
    const baseAllowed = isOwner
      ? deptPolicy.ownerAllowedStatuses
      : deptPolicy.deptAdminAllowedStatuses;
    const allowed =
      !isShujabad &&
      record.status &&
      record.status !== 'not_marked' &&
      !baseAllowed.includes(record.status)
        ? [record.status, ...baseAllowed]
        : baseAllowed;
    const initialStatus: AttendanceStatus =
      record.status && allowed.includes(record.status) ? record.status : 'present';
    const initialIn = record.checkInTime || effectiveShift.shiftStartTime;
    const computedLate = computeLateMinutesFromCheckIn(initialIn, effectiveShift.shiftStartTime);

    setEditingRecord(record);
    setEditDate(record.date);
    setEditStatus(initialStatus);
    setEditCheckIn(initialIn);
    setEditCheckOut(record.checkOutTime || effectiveShift.shiftEndTime);
    setEditLateMinutes(record.manualLateMinutes ?? (computedLate > 0 ? computedLate : 20));
    setEditNotes(record.notes || '');
    setEditReason('');
  };

  const handleEditStatusChange = (nextStatus: AttendanceStatus) => {
    setEditStatus(nextStatus);
    if (nextStatus === 'present') {
      if (!editCheckIn) setEditCheckIn(effectiveShift.shiftStartTime);
      setEditLateMinutes(
        computeLateMinutesFromCheckIn(
          editCheckIn || effectiveShift.shiftStartTime,
          effectiveShift.shiftStartTime
        )
      );
    } else if (nextStatus === 'late') {
      const grace =
        state.salaryRules?.lateGracePeriodMinutes ??
        state.settings.lateGracePeriodMinutes ??
        15;
      const currentLate = computeLateMinutesFromCheckIn(
        editCheckIn,
        effectiveShift.shiftStartTime
      );
      if (currentLate <= 0) {
        const defaultOffset = grace + 15;
        const startMin = timeToMinutes(effectiveShift.shiftStartTime) + defaultOffset;
        const hh = String(Math.floor(startMin / 60) % 24).padStart(2, '0');
        const mm = String(startMin % 60).padStart(2, '0');
        setEditCheckIn(`${hh}:${mm}`);
        setEditLateMinutes(defaultOffset);
      } else {
        setEditLateMinutes(currentLate);
      }
    }
  };

  const handleSaveLedgerEdit = async () => {
    if (!editingRecord || !canEditAttendance || savingEdit) return;
    const isExisting = editingRecord.status !== 'not_marked';
    const usesTimes =
      editStatus === 'present' ||
      editStatus === 'late' ||
      editStatus === 'half_day' ||
      editStatus === 'special_work';

    setSavingEdit(true);
    try {
      if (isDeptAdmin) {
        const res = await submitDeptAdminAttendance(
          employee.id,
          editingRecord.date,
          editStatus,
          usesTimes ? editCheckIn : null,
          editNotes,
          editStatus === 'late' ? editLateMinutes : undefined,
          usesTimes ? editCheckOut : null,
          editReason.trim() || (isExisting ? 'Edited by Department Admin' : undefined)
        );
        if (res.success) {
          showLedgerFeedback('success', `Attendance updated for ${employee.name} on ${editingRecord.date}.`);
          setEditingRecord(null);
          setInspectingDateRecord(null);
        } else {
          showLedgerFeedback('error', res.error || 'Could not update attendance.');
        }
        return;
      }

      const res = await markAttendance(
        employee.id,
        editDate,
        editStatus,
        usesTimes ? editCheckIn : null,
        usesTimes ? editCheckOut : null,
        editNotes,
        editReason.trim() || (isExisting ? 'Edited by owner' : 'Manual entry by owner'),
        editStatus === 'late' ? editLateMinutes : undefined,
        editingRecord.date
      );
      if (res.success) {
        showLedgerFeedback(
          'success',
          editDate !== editingRecord.date
            ? `Attendance moved from ${editingRecord.date} to ${editDate} for ${employee.name}.`
            : `Attendance updated for ${employee.name} on ${editDate}.`
        );
        setEditingRecord(null);
        setInspectingDateRecord(null);
      } else {
        showLedgerFeedback('error', res.error || 'Could not update attendance.');
      }
    } catch (err: any) {
      showLedgerFeedback('error', err?.message || 'Unexpected error while saving attendance.');
    } finally {
      setSavingEdit(false);
    }
  };

  // Rate calculations
  const dailyRate = Math.round(employee.monthlySalary / state.settings.calculationBasisDays);
  const hourlyRate = Math.round(dailyRate / effectiveShift.dailyWorkingHours);
  const perMinuteRate = hourlyRate / 60;

  const graceMinutes =
    state.salaryRules?.lateGracePeriodMinutes ??
    state.settings.lateGracePeriodMinutes ??
    15;

  // Build daily records for this employee for every date in the selected month
  const dailyRecords = dates.map((dateStr) => {
    const recordId = `${employee.id}_${dateStr}`;
    const existing = state.attendance[recordId];
    const isWeekend = isWeekendDay(dateStr);
    const isSpecialWork =
      existing?.status === 'special_work' ||
      state.specialWorkingDates?.[dateStr] === true;

    if (existing) {
      const liveCalc = calculateAttendanceRecordDeductions(
        employee,
        existing.status,
        existing.checkInTime,
        existing.checkOutTime,
        state.settings,
        state.salaryRules,
        existing.manualLateMinutes,
        dept?.name
      );
      return {
        ...existing,
        actualLateMinutes: liveCalc.actualLateMinutes,
        chargeableLateMinutes: liveCalc.chargeableLateMinutes,
        actualEarlyMinutes: liveCalc.actualEarlyMinutes,
        chargeableEarlyMinutes: liveCalc.chargeableEarlyMinutes,
        overtimeMinutes: liveCalc.overtimeMinutes,
        lateDeduction: liveCalc.lateDeduction,
        earlyDeduction: liveCalc.earlyDeduction,
        absenceDeduction: liveCalc.absenceDeduction,
        halfDayDeduction: liveCalc.halfDayDeduction,
        unpaidLeaveDeduction: liveCalc.unpaidLeaveDeduction,
        totalDeduction: liveCalc.totalDeduction,
        overtimeEarnings: liveCalc.overtimeEarnings,
        deductionReason: liveCalc.deductionReason,
        dayName: getDayOfWeekName(dateStr),
        dayShort: getDayOfWeekShort(dateStr),
        isWeekend,
        isSpecialWork,
      };
    }

    if (!isShujabad && isWeekend && !isSpecialWork) {
      return {
        id: recordId,
        employeeId: employee.id,
        date: dateStr,
        dayName: getDayOfWeekName(dateStr),
        dayShort: getDayOfWeekShort(dateStr),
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
        notes: '',
        isWeekend,
        isSpecialWork: false,
        updatedAt: '',
        updatedBy: 'System',
      };
    }

    return {
      id: recordId,
      employeeId: employee.id,
      date: dateStr,
      dayName: getDayOfWeekName(dateStr),
      dayShort: getDayOfWeekShort(dateStr),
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
      notes: '',
      isWeekend,
      isSpecialWork,
      updatedAt: '',
      updatedBy: '',
    };
  });

  // Calculate monthly attendance counts
  let scheduledWorkingDays = 0;
  let presentDays = 0;
  let absentDays = 0;
  let paidLeaveDays = 0;
  let unpaidLeaveDays = 0;
  let halfDays = 0;
  let weeklyHolidays = 0;
  let lateArrivalsCount = 0;
  let totalChargeableLateMinutes = 0;
  let totalEarlyMinutes = 0;
  let totalOvertimeMinutes = 0;

  dailyRecords.forEach((r) => {
    if (isShujabad || !r.isWeekend || r.isSpecialWork) {
      scheduledWorkingDays++;
    }

    if (r.status === 'present' || r.status === 'late' || r.status === 'special_work') {
      presentDays++;
    } else if (r.status === 'absent') {
      absentDays++;
    } else if (r.status === 'half_day') {
      halfDays++;
    } else if (r.status === 'paid_leave') {
      paidLeaveDays++;
    } else if (r.status === 'unpaid_leave') {
      unpaidLeaveDays++;
    } else if (r.status === 'weekly_off') {
      weeklyHolidays++;
    }

    if (r.status === 'late' || r.chargeableLateMinutes > 0) {
      lateArrivalsCount++;
    }

    totalChargeableLateMinutes += r.chargeableLateMinutes || 0;
    totalEarlyMinutes += r.chargeableEarlyMinutes || 0;
    totalOvertimeMinutes += r.overtimeMinutes || 0;
  });

  // Compute exact live / finalized monthly payroll summary using Owner-configured rules & minutes
  const monthAttendanceRecords = Object.values(state.attendance).filter(
    (rec) => rec.employeeId === employee.id && rec.date.startsWith(month)
  );
  const livePayrollSummary = calculateMonthlyEmployeePayroll(
    employee,
    month,
    monthAttendanceRecords,
    state.adjustments,
    state.settings,
    dept?.name || 'Department',
    state.specialWorkingDates,
    state.youtubeProduction,
    state.youtubeConfigs,
    {
      salaryRules: state.salaryRules,
      staffTargets: state.staffTargets,
      monthlyMinutes: state.monthlyMinutes,
      payrollLocks: state.payrollLocks,
      employeeSnapshots: state.employeeSnapshots,
      salaryPayments: state.salaryPayments,
    }
  );
  const absenceDeductions = livePayrollSummary.absenceDeductions;
  const finalNetPayable = livePayrollSummary.estimatedPayableSalary;

  // CSV Export
  const handleExportCSV = () => {
    const formattedRecords = dailyRecords.map((r) => ({
      date: r.date,
      dayName: r.dayName || getDayOfWeekName(r.date),
      status: r.status.toUpperCase(),
      scheduledIn: effectiveShift.shiftStartTime,
      actualIn: r.checkInTime || '--:--',
      scheduledOut: effectiveShift.shiftEndTime,
      actualOut: r.checkOutTime || '--:--',
      lateMinutes: r.actualLateMinutes || 0,
      graceMinutes,
      chargeableLateMinutes: r.chargeableLateMinutes || 0,
      earlyMinutes: r.chargeableEarlyMinutes || 0,
      overtimeMinutes: r.overtimeMinutes || 0,
      deductionAmount: r.totalDeduction || 0,
      deductionReason: r.deductionReason || 'None',
      notes: r.notes || '',
    }));

    exportEmployeeMonthlyLedgerToCSV(employee, month, formattedRecords);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-2 sm:p-4 overflow-y-auto">
      <div className="relative w-full max-w-5xl rounded-2xl bg-white text-slate-900 shadow-2xl flex flex-col my-auto max-h-[94vh] overflow-hidden">
        {/* Top Control Bar (Hidden on print) */}
        <div className="print:hidden bg-slate-900 text-white px-5 py-3.5 border-b border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white font-black text-sm">
              DES
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-white leading-tight">
                  Employee Monthly Attendance Ledger
                </h2>
                <span className="text-[10px] font-bold text-emerald-400 bg-emerald-950 px-2 py-0.5 rounded border border-emerald-800">
                  {isShujabad ? '7-Day Schedule (No Weekly Off)' : '5-Day Week (Mon-Fri)'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Digital Emerge Salary · Official Date-Wise Breakdown
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Employee Selector */}
            <select
              value={employee.id}
              onChange={(e) => {
                const target = state.employees.find((emp) => emp.id === e.target.value);
                if (target) onSelectEmployee(target);
              }}
              className="bg-slate-800 border border-slate-700 text-white text-xs font-bold rounded-lg px-2.5 py-1.5 focus:outline-hidden"
            >
              {state.employees.map((emp) => (
                <option key={emp.id} value={emp.id}>
                  {emp.name} ({emp.id})
                </option>
              ))}
            </select>

            {/* Month & Year Selector */}
            <input
              type="month"
              value={month}
              onChange={(e) => onSelectMonth(e.target.value)}
              className="bg-slate-800 border border-slate-700 text-white text-xs font-bold rounded-lg px-2.5 py-1.5 focus:outline-hidden"
            />

            {isOwner && (
              <>
                <button
                  type="button"
                  onClick={handlePrint}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer touch-manipulation"
                >
                  <Printer className="w-3.5 h-3.5 pointer-events-none" />
                  <span className="pointer-events-none">Print / PDF</span>
                </button>

                <button
                  type="button"
                  onClick={handleExportCSV}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-750 text-slate-200 border border-slate-700 text-xs font-semibold transition-colors cursor-pointer touch-manipulation"
                >
                  <Download className="w-3.5 h-3.5 pointer-events-none" />
                  <span className="pointer-events-none">Export CSV</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer touch-manipulation"
              aria-label="Close Monthly Ledger"
            >
              <X className="w-5 h-5 pointer-events-none" />
            </button>
          </div>
        </div>

        {/* Printable & Scrollable Content */}
        <div className="p-5 sm:p-7 overflow-y-auto print:p-0 print:overflow-visible space-y-5">
          {ledgerFeedback && (
            <div
              className={`print:hidden p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                ledgerFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>{ledgerFeedback.text}</span>
              <button
                type="button"
                onClick={() => setLedgerFeedback(null)}
                className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}
          {/* Official Letterhead Header */}
          <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-slate-900">
                Digital Emerge Salary
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Individual Attendance & Daily Salary Deduction Ledger · {formatMonthName(month)}
              </p>
            </div>
            <div className="text-left sm:text-right text-xs">
              <span className="font-mono text-slate-500 block">
                Timezone: <strong>Asia/Karachi (PKT)</strong>
              </span>
              <span className="text-slate-500 block">
                Basis: {state.settings.calculationBasisDays} Days · Daily Shift: {effectiveShift.dailyWorkingHours}h
              </span>
            </div>
          </div>

          {/* Employee Profile Information Strip */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[10px]">Employee Name</span>
              <span className="font-bold text-slate-900 text-sm">{employee.name}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Employee ID</span>
              <span className="font-mono font-bold text-blue-600">{employee.id}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Department</span>
              <span className="font-semibold text-slate-800">{dept?.name || 'Department'}</span>
            </div>
            {canViewSalary && (
              <>
                <div>
                  <span className="text-slate-400 block text-[10px]">Monthly Gross Salary</span>
                  <span className="font-bold text-slate-900">{formatPKR(employee.monthlySalary)}</span>
                </div>

                <div>
                  <span className="text-slate-400 block text-[10px]">Daily Rate (1/30)</span>
                  <span className="font-semibold text-slate-800">{formatPKR(dailyRate)}</span>
                </div>
                <div>
                  <span className="text-slate-400 block text-[10px]">Hourly Rate ({effectiveShift.dailyWorkingHours} Hours)</span>
                  <span className="font-semibold text-slate-800">{formatPKR(hourlyRate)}/hr</span>
                </div>
              </>
            )}
            <div>
              <span className="text-slate-400 block text-[10px]">Scheduled Shift</span>
              <span className="font-semibold text-slate-800">
                {effectiveShift.shiftStartTime} - {effectiveShift.shiftEndTime}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[10px]">Work Week Policy</span>
              <span className="font-bold text-emerald-700">
                {isShujabad ? 'Daily (No Weekly Off / Leaves)' : 'Mon-Fri (Sat/Sun Weekly Off)'}
              </span>
            </div>
          </div>

          {/* Requirement 4: Monthly Employee Report Metrics Cards */}
          <div className={`grid grid-cols-2 sm:grid-cols-4 ${canViewSalary ? 'lg:grid-cols-6' : 'lg:grid-cols-5'} gap-2.5 text-xs text-center`}>
            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-slate-400 block uppercase font-semibold">Scheduled Duty</span>
              <span className="text-lg font-black text-slate-900">{scheduledWorkingDays} Days</span>
              <span className="text-[10px] text-slate-500 block">{isShujabad ? 'All Days' : 'Mon - Fri'}</span>
            </div>

            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-emerald-600 block uppercase font-semibold">Present Days</span>
              <span className="text-lg font-black text-emerald-700">{presentDays} Days</span>
              <span className="text-[10px] text-emerald-600/80 block">Worked</span>
            </div>

            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-indigo-600 block uppercase font-semibold">Weekly Offs</span>
              <span className="text-lg font-black text-indigo-700">{weeklyHolidays} Days</span>
              <span className="text-[10px] text-slate-400 block">{isShujabad ? 'Disabled' : 'Sat & Sun'}</span>
            </div>

            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-rose-500 block uppercase font-semibold">Absences</span>
              <span className="text-lg font-black text-rose-600">{absentDays} Days</span>
              {canViewSalary && (
                <span className="text-[10px] text-rose-500 block">-{formatPKR(absenceDeductions)}</span>
              )}
            </div>

            <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-2xs">
              <span className="text-[10px] text-amber-600 block uppercase font-semibold">Late Arrivals</span>
              <span className="text-lg font-black text-amber-600">{lateArrivalsCount} Days</span>
              <span className="text-[10px] text-slate-500 block">{totalChargeableLateMinutes} chg mins</span>
            </div>

            {canViewSalary && (
              <div className="bg-slate-900 text-white p-3 rounded-xl border border-slate-800 shadow-xs">
                <span className="text-[10px] text-emerald-400 block uppercase font-semibold">Est. Net Payable</span>
                <span className="text-lg font-black text-emerald-400">{formatPKR(finalNetPayable)}</span>
                <span className="text-[10px] text-slate-300 block font-mono">
                  Earned: {formatPKR(livePayrollSummary.earnedBasicSalary ?? livePayrollSummary.basicSalary)} · Bal: {formatPKR(livePayrollSummary.remainingPayableBalance ?? Math.max(0, finalNetPayable - (livePayrollSummary.paidAmount ?? 0)))}
                </span>
              </div>
            )}
          </div>

          {/* Grace Policy Reminder */}
          <div className="p-3 bg-blue-50/80 border border-blue-200 rounded-xl text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div>
              <strong>Grace Period Rules Applied:</strong> Arrivals up to {graceMinutes} minutes after {effectiveShift.shiftStartTime} are free.{canViewSalary ? ` Late deductions exceeding ${graceMinutes} minutes follow the Owner's configured salary calculation rules.` : ''} {isShujabad ? 'Weekly holidays & leave options are disabled for Shujabad YouTube Automation.' : 'Saturday and Sunday are automatic weekly off holidays.'}
            </div>
          </div>

          {/* Complete Date-Wise Ledger Table (Every Date of Month) */}
          <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-xs">
            <div className="bg-slate-100 px-4 py-3 border-b border-slate-200 flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-xs uppercase tracking-wider">
                Full Calendar Attendance & Daily Deduction Register
              </h3>
              <span className="text-[11px] text-slate-500">
                Click any row to inspect deduction math
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] tracking-wider border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-2">Day</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-2">Scheduled</th>
                    <th className="py-2.5 px-2">Actual In</th>
                    <th className="py-2.5 px-2">Actual Out</th>
                    <th className="py-2.5 px-2">Late Mins</th>
                    <th className="py-2.5 px-2">Grace</th>
                    <th className="py-2.5 px-2">Chargeable</th>
                    {canViewSalary && <th className="py-2.5 px-3">Daily Deduction</th>}
                    {canViewSalary && <th className="py-2.5 px-3">Deduction Reason</th>}
                    <th className="py-2.5 px-2 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {dailyRecords.map((r) => {
                    const isSatOrSun = r.isWeekend;

                    return (
                      <tr
                        key={r.date}
                        onClick={() => setInspectingDateRecord(r as AttendanceRecord)}
                        className={`cursor-pointer transition-colors ${
                          isSatOrSun
                            ? 'bg-slate-50/70 hover:bg-slate-100/80 text-slate-700'
                            : r.totalDeduction > 0
                            ? 'bg-rose-50/40 hover:bg-rose-50/80'
                            : 'hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-900">
                          {r.date}
                        </td>

                        <td className="py-2.5 px-2">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                              isSatOrSun
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'text-slate-600'
                            }`}
                          >
                            {r.dayShort}
                          </span>
                        </td>

                        <td className="py-2.5 px-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              r.status === 'present'
                                ? 'bg-emerald-100 text-emerald-800'
                                : r.status === 'late'
                                ? 'bg-amber-100 text-amber-800'
                                : r.status === 'weekly_off'
                                ? 'bg-indigo-100 text-indigo-800'
                                : r.status === 'absent'
                                ? 'bg-rose-100 text-rose-800'
                                : r.status === 'half_day'
                                ? 'bg-orange-100 text-orange-800'
                                : r.status === 'paid_leave'
                                ? 'bg-blue-100 text-blue-800'
                                : r.status === 'unpaid_leave'
                                ? 'bg-red-100 text-red-800'
                                : r.status === 'special_work'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.status === 'weekly_off' ? 'Weekly Off' : r.status.replace('_', ' ')}
                          </span>
                        </td>

                        <td className="py-2.5 px-2 font-mono text-slate-500">
                          {!isShujabad && isSatOrSun && !r.isSpecialWork ? '--' : effectiveShift.shiftStartTime}
                        </td>

                        <td className="py-2.5 px-2 font-mono font-bold text-slate-800">
                          {r.checkInTime || '--:--'}
                        </td>

                        <td className="py-2.5 px-2 font-mono text-slate-600">
                          {r.checkOutTime || '--:--'}
                        </td>

                        <td className="py-2.5 px-2 font-mono">
                          {r.actualLateMinutes > 0 ? (
                            <span className="text-amber-700 font-bold">{r.actualLateMinutes}m</span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>

                        <td className="py-2.5 px-2 font-mono text-emerald-700 font-semibold">
                          {!isShujabad && isSatOrSun && !r.isSpecialWork ? '--' : `${graceMinutes}m`}
                        </td>

                        <td className="py-2.5 px-2 font-mono">
                          {r.chargeableLateMinutes > 0 ? (
                            <span className="text-rose-600 font-bold">{r.chargeableLateMinutes}m</span>
                          ) : (
                            <span className="text-slate-400">0</span>
                          )}
                        </td>

                        {canViewSalary && (
                          <td className="py-2.5 px-3 font-mono font-bold">
                            {r.totalDeduction > 0 ? (
                              <span className="text-rose-600">-{formatPKR(r.totalDeduction)}</span>
                            ) : (
                              <span className="text-slate-400">Rs. 0</span>
                            )}
                          </td>
                        )}

                        {canViewSalary && (
                          <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-xs truncate">
                            {r.deductionReason}
                          </td>
                        )}

                        <td className="py-2.5 px-2 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setInspectingDateRecord(r as AttendanceRecord);
                              }}
                              className="text-blue-600 hover:text-blue-800 font-bold text-xs cursor-pointer"
                            >
                              Inspect
                            </button>
                            {canEditAttendance && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openEditModal(r as AttendanceRecord);
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white font-bold text-[11px] cursor-pointer"
                                title="Edit Attendance Record"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>Edit</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Daily Deduction History Callout Section (Only when salary view is allowed) */}
          {canViewSalary && (
            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 sm:p-5">
              <h3 className="font-bold text-sm text-slate-900 mb-2 flex items-center gap-2">
                <TrendingDown className="w-4 h-4 text-rose-600" />
                <span>Itemized Daily Deduction History for {formatMonthName(month)}</span>
              </h3>
              <p className="text-xs text-slate-500 mb-3">
                Every penalty is itemized by exact calendar date. No deductions are combined or hidden.
              </p>

              {dailyRecords.filter((r) => r.totalDeduction > 0).length === 0 ? (
                <div className="p-4 bg-white rounded-xl border border-slate-200 text-center text-xs text-emerald-700 font-semibold">
                  Perfect attendance record! Zero salary deductions for this month.
                </div>
              ) : (
                <div className="space-y-2">
                  {dailyRecords
                    .filter((r) => r.totalDeduction > 0)
                    .map((r) => (
                      <div
                        key={r.date}
                        onClick={() => setInspectingDateRecord(r as AttendanceRecord)}
                        className="bg-white p-3 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs hover:border-slate-300 cursor-pointer shadow-2xs"
                      >
                        <div>
                          <strong className="text-slate-900">{formatReadableDate(r.date)}</strong>
                          <span className="text-slate-400 font-mono ml-2">({r.dayName})</span>
                          <div className="text-slate-600 text-[11px] mt-0.5">
                            Reason: <strong>{r.deductionReason}</strong>
                          </div>
                        </div>

                        <div className="flex items-center gap-3">
                          <span className="px-2 py-0.5 rounded uppercase font-bold text-[10px] bg-rose-50 text-rose-700 border border-rose-200">
                            {r.status}
                          </span>
                          <span className="text-sm font-black text-rose-600">
                            -{formatPKR(r.totalDeduction)}
                          </span>
                          <ChevronRight className="w-4 h-4 text-slate-400" />
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Date Inspection Drawer / Detail Modal */}
        {inspectingDateRecord && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
            <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {formatReadableDate(inspectingDateRecord.date)} ({inspectingDateRecord.dayName})
                  </h3>
                  <span className="text-xs text-slate-500">
                    Employee: {employee.name} ({employee.id})
                  </span>
                </div>
                <button
                  onClick={() => setInspectingDateRecord(null)}
                  className="text-slate-400 hover:text-slate-700 font-bold p-1"
                >
                  ✕
                </button>
              </div>

              <div className="mt-4 space-y-3 text-xs">
                <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-200">
                  <div className="flex justify-between">
                    <span className="text-slate-500">Attendance Status:</span>
                    <strong className="uppercase font-bold text-slate-900">
                      {inspectingDateRecord.status}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Scheduled Shift:</span>
                    <strong className="text-slate-800">
                      {effectiveShift.shiftStartTime} - {effectiveShift.shiftEndTime}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Actual Check-In:</span>
                    <strong className="font-mono text-slate-800">
                      {inspectingDateRecord.checkInTime || '--:--'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">Actual Check-Out:</span>
                    <strong className="font-mono text-slate-800">
                      {inspectingDateRecord.checkOutTime || '--:--'}
                    </strong>
                  </div>
                </div>

                {/* Mathematical breakdown */}
                <div className="p-3 bg-blue-50/60 rounded-xl space-y-1.5 border border-blue-200 text-blue-950">
                  <div className="font-bold mb-1">Mathematical Breakdown:</div>
                  <div className="flex justify-between">
                    <span>Actual Late Minutes:</span>
                    <strong>{inspectingDateRecord.actualLateMinutes} min</strong>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-medium">
                    <span>Grace Period Applied:</span>
                    <strong>{graceMinutes} min (Free)</strong>
                  </div>
                  <div className="flex justify-between">
                    <span>Chargeable Late Minutes:</span>
                    <strong>{inspectingDateRecord.chargeableLateMinutes} min</strong>
                  </div>
                  {canViewSalary && (
                    <>
                      <div className="flex justify-between">
                        <span>Per-Minute Salary Rate:</span>
                        <strong>Rs. {perMinuteRate.toFixed(2)} / min</strong>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-blue-200 font-bold text-rose-600">
                        <span>Total Daily Deduction:</span>
                        <span>-{formatPKR(inspectingDateRecord.totalDeduction)}</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Notes & Edit History */}
                {(inspectingDateRecord.notes ||
                  inspectingDateRecord.lastEditedBy ||
                  (inspectingDateRecord.editHistory && inspectingDateRecord.editHistory.length > 0)) && (
                  <div className="p-3 bg-slate-50 rounded-xl space-y-1.5 border border-slate-200">
                    {inspectingDateRecord.notes && (
                      <div>
                        <span className="text-slate-500 font-semibold">Notes: </span>
                        <span className="text-slate-800">{inspectingDateRecord.notes}</span>
                      </div>
                    )}
                    {inspectingDateRecord.lastEditedBy && (
                      <div className="text-[11px] text-slate-600 flex items-center gap-1">
                        <History className="w-3 h-3 text-blue-600" />
                        <span>
                          Last edited by <strong>{inspectingDateRecord.lastEditedBy}</strong>
                          {inspectingDateRecord.lastEditedAt
                            ? ` at ${new Date(inspectingDateRecord.lastEditedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}`
                            : ''}
                        </span>
                      </div>
                    )}
                    {inspectingDateRecord.editHistory && inspectingDateRecord.editHistory.length > 0 && (
                      <div className="pt-1 space-y-1 max-h-28 overflow-y-auto">
                        {inspectingDateRecord.editHistory.map((entry, idx) => (
                          <div key={idx} className="p-1.5 rounded bg-white border border-slate-200 text-[10px]">
                            <div className="font-bold text-slate-800">
                              {entry.editedBy} · {new Date(entry.editedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                            </div>
                            {entry.reason && <div className="text-blue-700">Reason: {entry.reason}</div>}
                            <div className="text-slate-500">Old: {entry.oldValue}</div>
                            <div className="text-emerald-700">New: {entry.newValue}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* If weekend (non-Shujabad), allow toggling special working day (Owner only) */}
                {isOwner && !isShujabad && isWeekendDay(inspectingDateRecord.date) && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        toggleSpecialWorkingDay(inspectingDateRecord.date);
                        setInspectingDateRecord(null);
                      }}
                      className="w-full py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold transition-colors cursor-pointer touch-manipulation"
                    >
                      {state.specialWorkingDates?.[inspectingDateRecord.date]
                        ? 'Revert to Standard Weekly Off (Holiday)'
                        : 'Declare as Special Working Weekend Day'}
                    </button>
                  </div>
                )}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                {canEditAttendance && (
                  <button
                    type="button"
                    onClick={() => openEditModal(inspectingDateRecord)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit Attendance</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setInspectingDateRecord(null)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs cursor-pointer"
                >
                  Close Inspection
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Attendance Edit Modal inside Monthly Ledger (Owner + Assigned Dept Admin) */}
        {canEditAttendance && editingRecord && (() => {
          const baseAllowed = isOwner
            ? deptPolicy.ownerAllowedStatuses
            : deptPolicy.deptAdminAllowedStatuses;
          const modalAllowed =
            !isShujabad &&
            editingRecord.status &&
            editingRecord.status !== 'not_marked' &&
            !baseAllowed.includes(editingRecord.status)
              ? [editingRecord.status, ...baseAllowed]
              : baseAllowed;
          const usesTimes =
            editStatus === 'present' ||
            editStatus === 'late' ||
            editStatus === 'half_day' ||
            editStatus === 'special_work';

          return (
            <div className="fixed inset-0 z-70 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
              <div className="w-full max-w-lg rounded-2xl bg-white text-slate-900 p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                  <div>
                    <h3 className="font-bold text-base text-slate-900">
                      Edit Attendance: {employee.name}
                    </h3>
                    <p className="text-xs text-slate-500">
                      {dept?.name} · Official Shift: {formatShiftTime12h(effectiveShift.shiftStartTime)} –{' '}
                      {formatShiftTime12h(effectiveShift.shiftEndTime)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEditingRecord(null)}
                    className="text-slate-400 hover:text-slate-700 font-bold p-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>

                <div className="mt-4 space-y-4 text-xs">
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Attendance Date</label>
                    {isOwner ? (
                      <input
                        type="date"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                      />
                    ) : (
                      <div className="w-full bg-slate-100 p-2.5 border border-slate-200 rounded-xl text-slate-700 font-mono font-bold">
                        {editingRecord.date}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Attendance Status</label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {modalAllowed.map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => handleEditStatusChange(st)}
                          className={`py-2 px-3 rounded-xl font-bold transition-colors cursor-pointer ${
                            editStatus === st
                              ? 'bg-blue-600 text-white shadow-xs'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {LEDGER_STATUS_LABELS[st] || st}
                        </button>
                      ))}
                    </div>
                  </div>

                  {usesTimes && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Check-In Time</label>
                        <input
                          type="time"
                          step={60}
                          value={editCheckIn}
                          onChange={(e) => {
                            const val = e.target.value;
                            setEditCheckIn(val);
                            if (editStatus === 'late') {
                              setEditLateMinutes(
                                computeLateMinutesFromCheckIn(val, effectiveShift.shiftStartTime)
                              );
                            }
                          }}
                          className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                        />
                      </div>

                      <div>
                        <label className="font-bold text-slate-700 block mb-1">Check-Out Time</label>
                        <input
                          type="time"
                          step={60}
                          value={editCheckOut}
                          onChange={(e) => setEditCheckOut(e.target.value)}
                          className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                        />
                      </div>

                      {editStatus === 'late' && (
                        <div className="sm:col-span-2">
                          <label className="font-bold text-slate-700 block mb-1">
                            Late Minutes
                          </label>
                          <input
                            type="number"
                            min={isShujabad ? 1 : 0}
                            max={480}
                            value={editLateMinutes}
                            onChange={(e) =>
                              setEditLateMinutes(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Correction Reason (Audit History)
                    </label>
                    <input
                      type="text"
                      value={editReason}
                      onChange={(e) => setEditReason(e.target.value)}
                      placeholder="e.g. Adjusted check-in by 3 minutes"
                      className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="font-bold text-slate-700 block mb-1">Attendance Notes</label>
                    <input
                      type="text"
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Optional attendance notes"
                      className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="mt-6 flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={() => setEditingRecord(null)}
                    className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={savingEdit}
                    onClick={handleSaveLedgerEdit}
                    className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {savingEdit ? 'Saving...' : 'Save Attendance Changes'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};

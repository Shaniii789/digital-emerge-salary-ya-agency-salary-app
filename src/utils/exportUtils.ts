/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { AttendanceRecord, Employee, EmployeePayrollSummary } from '../types';
import { formatPKR } from './calculations';
import { formatMonthName, formatReadableDate } from './dateUtils';

/**
 * Downloads arbitrary text as a CSV file in the browser
 */
export function downloadCSV(filename: string, csvContent: string): void {
  const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Exports monthly payroll summary to CSV
 */
export function exportPayrollSummaryToCSV(
  summaries: EmployeePayrollSummary[],
  month: string
): void {
  const headers = [
    'Employee ID',
    'Employee Name',
    'Department',
    'Monthly Basic Salary (PKR)',
    'Earned Basic Salary (PKR)',
    'Shortage Proration (PKR)',
    'Daily Rate',
    'Hourly Rate',
    'Target Minutes',
    'Completed Minutes',
    'Shortage Minutes',
    'Extra Minutes',
    'Extra-Minute Rate (PKR)',
    'Extra-Minute Bonus (PKR)',
    'Present Days',
    'Absent Days',
    'Paid Leaves',
    'Unpaid Leaves',
    'Half Days',
    'Holidays',
    'Unmarked Days',
    'Chargeable Late Minutes',
    'Late Deductions (PKR)',
    'Early Deductions (PKR)',
    'Absence Deductions (PKR)',
    'Half Day Deductions (PKR)',
    'Unpaid Leave Deductions (PKR)',
    'Total Attendance Deductions (PKR)',
    'Manual Deductions (PKR)',
    'Salary Advances (PKR)',
    'Bonuses (PKR)',
    'Other Allowances (PKR)',
    'Overtime Earnings (PKR)',
    'Net Payable Salary (PKR)',
    'Already Paid (PKR)',
    'Remaining Payable Balance (PKR)',
  ];

  const rows = summaries.map((item) => [
    `"${item.employeeId}"`,
    `"${item.employeeName.replace(/"/g, '""')}"`,
    `"${item.departmentName}"`,
    item.basicSalary,
    item.earnedBasicSalary ?? item.basicSalary,
    item.shortageSalaryReduction ?? 0,
    item.dailyRate,
    item.hourlyRate,
    item.targetMinutes,
    item.completedMinutes,
    item.shortageMinutes,
    item.extraMinutes,
    item.extraMinuteRate ?? 0,
    item.extraMinuteBonus,
    item.presentDays,
    item.absentDays,
    item.paidLeaveDays,
    item.unpaidLeaveDays,
    item.halfDays,
    item.holidays,
    item.unmarkedDays,
    item.totalChargeableLateMinutes,
    item.lateDeductions,
    item.earlyDeductions,
    item.absenceDeductions,
    item.halfDayDeductions,
    item.unpaidLeaveDeductions,
    item.totalAttendanceDeductions,
    item.manualDeductions,
    item.salaryAdvances,
    item.bonuses,
    item.otherAllowances,
    item.overtimeEarnings,
    item.netPayableSalary,
    item.paidAmount ?? 0,
    item.remainingPayableBalance ?? Math.max(0, item.netPayableSalary - (item.paidAmount ?? 0)),
  ]);

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const filename = `Digital_Emerge_Salary_Payroll_${month}.csv`;
  downloadCSV(filename, csvContent);
}

/**
 * Exports daily attendance records to CSV
 */
export function exportAttendanceToCSV(
  records: AttendanceRecord[],
  employeesMap: Record<string, Employee>,
  departmentsMap: Record<string, string>,
  dateStr: string
): void {
  const headers = [
    'Date',
    'Employee ID',
    'Employee Name',
    'Department',
    'Status',
    'Check In',
    'Check Out',
    'Actual Late (Min)',
    'Chargeable Late (Min)',
    'Late Deduction (PKR)',
    'Absence Deduction (PKR)',
    'Half Day Deduction (PKR)',
    'Total Deduction (PKR)',
    'Overtime Earnings (PKR)',
    'Notes',
  ];

  const rows = records.map((rec) => {
    const emp = employeesMap[rec.employeeId];
    const empName = emp ? emp.name : 'Unknown';
    const deptName = emp ? (departmentsMap[emp.departmentId] || 'Unknown') : 'Unknown';

    return [
      `"${rec.date}"`,
      `"${rec.employeeId}"`,
      `"${empName.replace(/"/g, '""')}"`,
      `"${deptName}"`,
      `"${rec.status}"`,
      `"${rec.checkInTime || '--'}"`,
      `"${rec.checkOutTime || '--'}"`,
      rec.actualLateMinutes || 0,
      rec.chargeableLateMinutes || 0,
      rec.lateDeduction || 0,
      rec.absenceDeduction || 0,
      rec.halfDayDeduction || 0,
      rec.totalDeduction || 0,
      rec.overtimeEarnings || 0,
      `"${(rec.notes || '').replace(/"/g, '""')}"`,
    ];
  });

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  const filename = `Digital_Emerge_Salary_Attendance_${dateStr}.csv`;
  downloadCSV(filename, csvContent);
}

/**
 * Exports complete date-wise monthly ledger for an individual employee
 */
export function exportEmployeeMonthlyLedgerToCSV(
  employee: Employee,
  month: string,
  dailyRecords: Array<{
    date: string;
    dayName: string;
    status: string;
    scheduledIn: string;
    actualIn: string;
    scheduledOut: string;
    actualOut: string;
    lateMinutes: number;
    graceMinutes: number;
    chargeableLateMinutes: number;
    earlyMinutes: number;
    overtimeMinutes: number;
    deductionAmount: number;
    deductionReason: string;
    notes: string;
  }>
): void {
  const headers = [
    'Date',
    'Day Name',
    'Attendance Status',
    'Scheduled Check-In',
    'Actual Check-In',
    'Scheduled Check-Out',
    'Actual Check-Out',
    'Actual Late (Min)',
    'Grace Period (Min)',
    'Chargeable Late (Min)',
    'Early Departure (Min)',
    'Overtime (Min)',
    'Daily Deduction (PKR)',
    'Deduction Reason',
    'Notes',
  ];

  const rows = dailyRecords.map((r) => [
    `"${r.date}"`,
    `"${r.dayName}"`,
    `"${r.status}"`,
    `"${r.scheduledIn}"`,
    `"${r.actualIn}"`,
    `"${r.scheduledOut}"`,
    `"${r.actualOut}"`,
    r.lateMinutes,
    r.graceMinutes,
    r.chargeableLateMinutes,
    r.earlyMinutes,
    r.overtimeMinutes,
    r.deductionAmount,
    `"${r.deductionReason.replace(/"/g, '""')}"`,
    `"${(r.notes || '').replace(/"/g, '""')}"`,
  ]);

  const csvContent = [
    `"Digital Emerge Salary - Monthly Attendance Ledger"`,
    `"Employee: ${employee.name} (${employee.id})"`,
    `"Month: ${month}"`,
    `"Monthly Salary: PKR ${employee.monthlySalary.toLocaleString()}"`,
    '',
    headers.join(','),
    ...rows.map((r) => r.join(',')),
  ].join('\r\n');

  const filename = `Digital_Emerge_Salary_${employee.id}_Ledger_${month}.csv`;
  downloadCSV(filename, csvContent);
}

/**
 * Exports monthly salary payment & disbursement status report to CSV
 */
export function exportSalaryPaymentsReportToCSV(
  rows: Array<{
    employeeId: string;
    employeeName: string;
    departmentName: string;
    month: string;
    grossSalary: number;
    bonusesAndAllowances: number;
    deductionsAndAdvances: number;
    netPayable: number;
    paidAmount: number;
    pendingAmount: number;
    status: string;
    paymentMethod: string;
    paymentDate?: string;
    referenceNumber?: string;
  }>,
  month: string
): void {
  const headers = [
    'Employee ID',
    'Employee Name',
    'Department',
    'Month',
    'Monthly Base/Gross (PKR)',
    'Bonuses & Allowances (PKR)',
    'Deductions & Advances (PKR)',
    'Net Payable (PKR)',
    'Paid Amount (PKR)',
    'Pending Balance (PKR)',
    'Payment Status',
    'Payment Method',
    'Payment Date',
    'Reference Number',
  ];

  const csvRows = rows.map((r) => [
    `"${r.employeeId}"`,
    `"${r.employeeName.replace(/"/g, '""')}"`,
    `"${r.departmentName}"`,
    `"${r.month}"`,
    r.grossSalary,
    r.bonusesAndAllowances,
    r.deductionsAndAdvances,
    r.netPayable,
    r.paidAmount,
    r.pendingAmount,
    `"${r.status.toUpperCase()}"`,
    `"${r.paymentMethod}"`,
    `"${r.paymentDate || '--'}"`,
    `"${(r.referenceNumber || '').replace(/"/g, '""')}"`,
  ]);

  const csvContent = [
    `"Digital Emerge Salary - Monthly Salary & Payment Report (${formatMonthName(month)})"`,
    `"Generated: ${formatReadableDate(new Date().toISOString().slice(0, 10))}"`,
    '',
    headers.join(','),
    ...csvRows.map((r) => r.join(',')),
  ].join('\r\n');

  downloadCSV(`Digital_Emerge_Salary_Payment_Report_${month}.csv`, csvContent);
}

/**
 * Triggers native high-fidelity print / PDF export dialog with custom styling
 */
export function triggerPrintWindow(): void {
  window.print();
}

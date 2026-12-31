/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  FileBarChart,
  Printer,
  Download,
  Archive,
  History,
  Search,
} from 'lucide-react';
import { ReportsSubTab, useApp } from '../context/AppContext';
import {
  calculateAttendanceRecordDeductions,
  formatPKR,
} from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';
import { getEffectiveShiftForEmployee } from '../utils/departmentRules';
import { downloadCSV } from '../utils/exportUtils';
import { MonthlyAttendanceHistoryModal } from '../components/MonthlyAttendanceHistoryModal';

export const ReportsView: React.FC = () => {
  const {
    state,
    userRole,
    selectedMonth,
    setSelectedMonth,
    reportsSubTab,
    setReportsSubTab,
    monthlySummaries,
  } = useApp();

  const isOwnerView = userRole === 'owner';
  const reportType: ReportsSubTab =
    !isOwnerView && (reportsSubTab === 'archives' || reportsSubTab === 'audit')
      ? 'payroll'
      : reportsSubTab;
  const setReportType = setReportsSubTab;
  const [filterDepartment, setFilterDepartment] = useState<string>('all');
  const [filterEmployeeId, setFilterEmployeeId] = useState<string>('all');
  const [auditSearch, setAuditSearch] = useState('');
  const [auditCategory, setAuditCategory] = useState<string>('all');
  const [archiveModalOpen, setArchiveModalOpen] = useState(false);
  const [archiveModalInitialView, setArchiveModalInitialView] = useState<'attendance' | 'payroll'>('attendance');

  // Filter employees for reports
  const relevantEmployees = state.employees.filter((emp) => {
    const matchesDept = filterDepartment === 'all' || emp.departmentId === filterDepartment;
    const matchesEmp = filterEmployeeId === 'all' || emp.id === filterEmployeeId;
    return matchesDept && matchesEmp;
  });

  const filteredSummaries = monthlySummaries.filter((s) => {
    const matchesDept = filterDepartment === 'all' || s.departmentId === filterDepartment;
    const matchesEmp = filterEmployeeId === 'all' || s.employeeId === filterEmployeeId;
    return matchesDept && matchesEmp;
  });

  const empIdsSet = new Set(relevantEmployees.map((e) => e.id));

  const graceMinutes =
    state.salaryRules?.lateGracePeriodMinutes ??
    state.settings.lateGracePeriodMinutes ??
    15;

  // Find attendance records for selected month
  const monthlyAttendanceRecords = Object.values(state.attendance).filter(
    (rec) => rec.date.startsWith(selectedMonth) && empIdsSet.has(rec.employeeId)
  );

  const computeLiveRecord = (rec: (typeof monthlyAttendanceRecords)[number]) => {
    const emp = state.employees.find((e) => e.id === rec.employeeId);
    const dept = emp ? state.departments.find((d) => d.id === emp.departmentId) : undefined;
    const shift = emp
      ? getEffectiveShiftForEmployee(emp, state.settings, state.departments, dept?.name)
      : null;
    const calc = emp
      ? calculateAttendanceRecordDeductions(
          emp,
          rec.status,
          rec.checkInTime,
          rec.checkOutTime,
          state.settings,
          state.salaryRules,
          rec.manualLateMinutes,
          dept?.name
        )
      : null;
    return { emp, dept, shift, calc };
  };

  // Late Arrival Report Data
  const lateRecords = monthlyAttendanceRecords.filter((rec) => {
    const { calc } = computeLiveRecord(rec);
    const chgLate = calc ? calc.chargeableLateMinutes : rec.chargeableLateMinutes;
    return rec.status === 'late' || (rec.status === 'present' && chgLate > 0);
  });

  // Absence Report Data
  const absenceRecords = monthlyAttendanceRecords.filter(
    (rec) => rec.status === 'absent' || rec.status === 'unpaid_leave'
  );

  // Salary Advances Report Data
  const advanceRecords = state.adjustments.filter(
    (adj) => adj.type === 'advance' && empIdsSet.has(adj.employeeId)
  );

  const handlePrintReport = () => {
    window.print();
  };

  const handleExportReportCSV = () => {
    let filename = `DES_Report_${reportType}_${selectedMonth}.csv`;
    let headers: string[] = [];
    let rows: string[][] = [];

    if (reportType === 'payroll') {
      headers = [
        'Staff ID',
        'Name',
        'Role',
        'Department',
        'Basic Salary',
        'Earned Basic Salary',
        'Shortage Proration (PKR)',
        'Target Mins',
        'Completed Mins',
        'Extra Mins',
        'Extra-Min Rate (PKR)',
        'Extra-Min Bonus (PKR)',
        'Shortage Mins',
        'Total Bonuses',
        'Total Deductions',
        'Estimated Payable',
        'Already Paid',
        'Remaining Balance',
      ];
      rows = filteredSummaries.map((s) => [
        `"${s.employeeId}"`,
        `"${s.employeeName}"`,
        `"${s.staffType}"`,
        `"${s.departmentName}"`,
        String(s.basicSalary),
        String(s.earnedBasicSalary ?? s.basicSalary),
        String(s.shortageSalaryReduction ?? 0),
        String(s.targetMinutes),
        String(s.completedMinutes),
        String(s.extraMinutes),
        String(s.extraMinuteRate ?? 0),
        String(s.extraMinuteBonus),
        String(s.shortageMinutes),
        String(s.totalBonuses),
        String(s.totalDeductions),
        String(s.estimatedPayableSalary),
        String(s.paidAmount ?? 0),
        String(s.remainingPayableBalance ?? Math.max(0, s.estimatedPayableSalary - (s.paidAmount ?? 0))),
      ]);
    } else if (reportType === 'late') {
      headers = ['Date', 'Employee ID', 'Employee Name', 'Shift Time', 'Check-In', 'Actual Late (min)', 'Chargeable Late (min)', 'Deduction (PKR)'];
      rows = lateRecords.map((rec) => {
        const { emp, shift, calc } = computeLiveRecord(rec);
        return [
          `"${rec.date}"`,
          `"${rec.employeeId}"`,
          `"${emp?.name || ''}"`,
          `"${shift?.shiftStartTime || emp?.shiftStartTime || ''} - ${shift?.shiftEndTime || emp?.shiftEndTime || ''}"`,
          `"${rec.checkInTime || ''}"`,
          String(calc?.actualLateMinutes ?? rec.actualLateMinutes ?? 0),
          String(calc?.chargeableLateMinutes ?? rec.chargeableLateMinutes ?? 0),
          String(calc?.lateDeduction ?? rec.lateDeduction ?? 0),
        ];
      });
    } else if (reportType === 'absences') {
      headers = ['Date', 'Employee ID', 'Employee Name', 'Status', 'Absence Deduction (PKR)', 'Notes'];
      rows = absenceRecords.map((rec) => {
        const { emp, calc } = computeLiveRecord(rec);
        const absDed =
          calc?.absenceDeduction ||
          calc?.unpaidLeaveDeduction ||
          rec.absenceDeduction ||
          rec.unpaidLeaveDeduction ||
          0;
        return [
          `"${rec.date}"`,
          `"${rec.employeeId}"`,
          `"${emp?.name || ''}"`,
          `"${rec.status}"`,
          String(absDed),
          `"${rec.notes || ''}"`,
        ];
      });
    } else if (reportType === 'advances') {
      headers = ['Date', 'Month', 'Employee ID', 'Employee Name', 'Amount (PKR)', 'Payment Method', 'Description', 'Status'];
      rows = advanceRecords.map((adj) => {
        const emp = state.employees.find((e) => e.id === adj.employeeId);
        return [
          `"${adj.date}"`,
          `"${adj.month}"`,
          `"${adj.employeeId}"`,
          `"${emp?.name || ''}"`,
          String(adj.amount),
          `"${adj.paymentMethod}"`,
          `"${adj.description.replace(/"/g, '""')}"`,
          `"${adj.status}"`,
        ];
      });
    } else if (reportType === 'audit') {
      headers = ['Timestamp', 'Category', 'Action', 'Details', 'Old Value', 'New Value', 'Performed By'];
      rows = combinedAuditEntries.map((entry) => [
        `"${entry.timestamp}"`,
        `"${entry.category}"`,
        `"${entry.action.replace(/"/g, '""')}"`,
        `"${entry.details.replace(/"/g, '""')}"`,
        `"${(entry.previousValue || '').replace(/"/g, '""')}"`,
        `"${(entry.newValue || '').replace(/"/g, '""')}"`,
        `"${entry.performedBy.replace(/"/g, '""')}"`,
      ]);
    } else if (reportType === 'archives') {
      headers = ['Type', 'Archive ID', 'Period', 'Archived At', 'Records / Staff', 'Reason'];
      const attRows = attendanceArchivesList.map((a) => [
        '"Attendance Archive"',
        `"${a.id}"`,
        `"${a.month}"`,
        `"${a.archivedAt}"`,
        `"${a.recordCount} records / ${a.totalStaffAffected} staff"`,
        `"${(a.reason || '').replace(/"/g, '""')}"`,
      ]);
      const payRows = payrollArchivesList.map((p) => [
        '"Payroll Archive"',
        `"${p.id}"`,
        `"${p.months.join(', ')}"`,
        `"${p.archivedAt}"`,
        `"${p.employeeSummaries.length} summaries"`,
        `"${(p.reason || '').replace(/"/g, '""')}"`,
      ]);
      rows = [...attRows, ...payRows];
    }

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    downloadCSV(filename, csvContent);
  };

  const attendanceArchivesList = useMemo(
    () =>
      Object.values(state.attendanceArchives || {}).sort((a, b) =>
        (b.archivedAt || '').localeCompare(a.archivedAt || '')
      ),
    [state.attendanceArchives]
  );

  const payrollArchivesList = useMemo(
    () =>
      Object.values(state.payrollArchives || {}).sort((a, b) =>
        (b.archivedAt || '').localeCompare(a.archivedAt || '')
      ),
    [state.payrollArchives]
  );

  const combinedAuditEntries = useMemo(() => {
    const general = (state.auditLogs || []).map((a) => ({
      id: a.id,
      timestamp: a.timestamp,
      category: a.category,
      action: a.action,
      details: a.details,
      previousValue: a.previousValue || '--',
      newValue: a.newValue || '--',
      performedBy: a.performedBy,
    }));
    const salary = (state.salaryAuditLogs || []).map((s) => ({
      id: `sal_${s.id}`,
      timestamp: s.timestamp,
      category: 'salary' as const,
      action: s.action,
      details: `${s.employeeName || s.employeeId || 'System'}${s.month ? ` (${s.month})` : ''}${s.reason ? ` · ${s.reason}` : ''}`,
      previousValue: s.oldValue || '--',
      newValue: s.newValue || '--',
      performedBy: s.performedBy,
    }));
    return [...general, ...salary].sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || ''));
  }, [state.auditLogs, state.salaryAuditLogs]);

  const filteredAuditEntries = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return combinedAuditEntries.filter((entry) => {
      if (auditCategory !== 'all' && entry.category !== auditCategory) return false;
      if (!q) return true;
      return (
        entry.action.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q) ||
        entry.performedBy.toLowerCase().includes(q) ||
        entry.newValue.toLowerCase().includes(q)
      );
    });
  }, [combinedAuditEntries, auditSearch, auditCategory]);

  if (userRole !== 'owner' && userRole !== 'admin') {
    return null;
  }

  return (
    <div className="space-y-5 pb-24">
      {/* Top Report Controls */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4 print:hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <FileBarChart className="w-5 h-5 text-blue-600" />
              <span>Business Intelligence & Payroll Reports</span>
            </h2>
            <p className="text-xs text-slate-500">
              Review monthly leave days, completed minutes, salary deductions, and payment history
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrintReport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF Report</span>
            </button>
            <button
              onClick={handleExportReportCSV}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Report Type Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-2 border-t border-slate-100">
          {[
            { id: 'payroll' as ReportsSubTab, label: 'Payroll Register' },
            { id: 'late' as ReportsSubTab, label: `Late Arrivals (${graceMinutes}m Grace)` },
            { id: 'absences' as ReportsSubTab, label: 'Absences & Leaves' },
            { id: 'advances' as ReportsSubTab, label: 'Advances Ledger' },
            ...(isOwnerView
              ? [
                  {
                    id: 'archives' as ReportsSubTab,
                    label: `Archived History (${attendanceArchivesList.length + payrollArchivesList.length})`,
                  },
                  { id: 'audit' as ReportsSubTab, label: `Audit Trail (${combinedAuditEntries.length})` },
                ]
              : []),
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setReportType(tab.id)}
              className={`px-3 py-2 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                reportType === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Target Month</label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="w-full bg-slate-50 p-2 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Department</label>
            <select
              value={filterDepartment}
              onChange={(e) => setFilterDepartment(e.target.value)}
              className="w-full bg-slate-50 p-2 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden"
            >
              <option value="all">All Departments ({state.departments.length})</option>
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} — {d.location || 'Office'} ({d.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Employee Filter</label>
            <select
              value={filterEmployeeId}
              onChange={(e) => setFilterEmployeeId(e.target.value)}
              className="w-full bg-slate-50 p-2 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden"
            >
              <option value="all">All Employees ({relevantEmployees.length})</option>
              {state.employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.id})
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Printable Report Container */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-xs print:border-none print:shadow-none print:p-0">
        {/* Report Official Header */}
        <div className="border-b border-slate-300 pb-4 mb-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-black text-slate-900">
                Digital Emerge Salary
              </h1>
              <p className="text-xs text-slate-500 font-medium">
                Official Business Payroll Report · {formatMonthName(selectedMonth)}
              </p>
            </div>
            <div className="text-right text-xs text-slate-500 font-mono">
              Generated: {new Date().toLocaleDateString('en-PK', { timeZone: 'Asia/Karachi' })}
            </div>
          </div>
        </div>

        {/* 1. LATE ARRIVALS REPORT */}
        {reportType === 'late' && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-slate-900">
                Late Arrivals & Deductions Log ({lateRecords.length} Incidents)
              </h3>
              <span className="text-xs text-slate-500">
                {graceMinutes}-Minute Grace Period Excluded from Deductions
              </span>
            </div>

            {lateRecords.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-xl">
                No late arrival deductions recorded for the selected criteria in {formatMonthName(selectedMonth)}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Employee</th>
                      <th className="py-2.5 px-3">Check-In</th>
                      <th className="py-2.5 px-3">Shift Start</th>
                      <th className="py-2.5 px-3">Actual Late</th>
                      <th className="py-2.5 px-3">{graceMinutes}m Grace</th>
                      <th className="py-2.5 px-3">Chargeable Late</th>
                      <th className="py-2.5 px-3 text-right">Deduction (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {lateRecords.map((rec) => {
                      const { emp, shift, calc } = computeLiveRecord(rec);
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-3 font-mono">{rec.date}</td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900">{emp?.name}</span>
                            <span className="text-slate-400 font-mono text-[11px] block">{rec.employeeId}</span>
                          </td>
                          <td className="py-3 px-3 font-mono font-bold text-slate-800">{rec.checkInTime}</td>
                          <td className="py-3 px-3 font-mono text-slate-600">
                            {shift?.shiftStartTime || emp?.shiftStartTime || '09:00'}
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {calc?.actualLateMinutes ?? rec.actualLateMinutes} min
                          </td>
                          <td className="py-3 px-3 text-emerald-700 font-semibold">
                            {graceMinutes} min free
                          </td>
                          <td className="py-3 px-3 font-bold text-rose-600 font-mono">
                            {calc?.chargeableLateMinutes ?? rec.chargeableLateMinutes} min
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-rose-600">
                            {formatPKR(calc?.lateDeduction ?? rec.lateDeduction)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 2. ABSENCES & UNPAID LEAVES REPORT */}
        {reportType === 'absences' && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-slate-900">
                Absences & Unpaid Leaves Register ({absenceRecords.length} Days)
              </h3>
              <span className="text-xs text-slate-500">
                Calculated via Owner Absence Deduction Rules
              </span>
            </div>

            {absenceRecords.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-xl">
                No absences recorded for the selected criteria in {formatMonthName(selectedMonth)}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Employee</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Deduction Rule</th>
                      <th className="py-2.5 px-3">Notes / Reason</th>
                      <th className="py-2.5 px-3 text-right">Deduction (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {absenceRecords.map((rec) => {
                      const { emp, calc } = computeLiveRecord(rec);
                      const deduction =
                        calc?.absenceDeduction ||
                        calc?.unpaidLeaveDeduction ||
                        rec.absenceDeduction ||
                        rec.unpaidLeaveDeduction ||
                        0;
                      return (
                        <tr key={rec.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-3 font-mono">{rec.date}</td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900">{emp?.name}</span>
                            <span className="text-slate-400 font-mono text-[11px] block">{rec.employeeId}</span>
                          </td>
                          <td className="py-3 px-3">
                            <span className="uppercase text-[10px] font-bold px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200">
                              {rec.status}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-600">
                            {calc?.deductionReason || 'Absence deduction'}
                          </td>
                          <td className="py-3 px-3 text-slate-500">{rec.notes || 'Unexcused'}</td>
                          <td className="py-3 px-3 text-right font-bold text-rose-600">
                            {formatPKR(deduction)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 3. SALARY ADVANCES REPORT */}
        {reportType === 'advances' && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-slate-900">
                Salary Advances Ledger ({advanceRecords.length} Records)
              </h3>
            </div>

            {advanceRecords.length === 0 ? (
              <div className="text-center py-8 text-xs text-slate-500 bg-slate-50 rounded-xl">
                No salary advances recorded.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                    <tr>
                      <th className="py-2.5 px-3">Date</th>
                      <th className="py-2.5 px-3">Employee</th>
                      <th className="py-2.5 px-3">Target Month</th>
                      <th className="py-2.5 px-3">Payment Method</th>
                      <th className="py-2.5 px-3">Description</th>
                      <th className="py-2.5 px-3 text-right">Amount (PKR)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {advanceRecords.map((adj) => {
                      const emp = state.employees.find((e) => e.id === adj.employeeId);
                      return (
                        <tr key={adj.id} className="hover:bg-slate-50/60">
                          <td className="py-3 px-3 font-mono">{adj.date}</td>
                          <td className="py-3 px-3">
                            <span className="font-bold text-slate-900">{emp?.name}</span>
                            <span className="text-slate-400 font-mono text-[11px] block">{adj.employeeId}</span>
                          </td>
                          <td className="py-3 px-3 font-mono">{adj.month}</td>
                          <td className="py-3 px-3 font-semibold text-emerald-700">{adj.paymentMethod}</td>
                          <td className="py-3 px-3 text-slate-600">{adj.description}</td>
                          <td className="py-3 px-3 text-right font-bold text-indigo-700">
                            {formatPKR(adj.amount)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* 4. DEFAULT MONTHLY PAYROLL REGISTER */}
        {reportType === 'payroll' && (
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-bold text-sm text-slate-900">
                Monthly Payroll Statement · {formatMonthName(selectedMonth)}
              </h3>
              <span className="text-xs text-slate-500 font-semibold">
                Basis: {state.settings.calculationBasisDays} Days | Dept Schedules &amp; Break Rules Active
              </span>
            </div>

            {/* 4-Department Totals Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              {state.departments.map((dept) => {
                const deptRows = monthlySummaries.filter((s) => s.departmentId === dept.id);
                const deptNet = deptRows.reduce((sum, s) => sum + s.estimatedPayableSalary, 0);
                const deptBasic = deptRows.reduce((sum, s) => sum + s.basicSalary, 0);
                return (
                  <div
                    key={dept.id}
                    className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <strong className="text-slate-900 truncate pr-2">{dept.name}</strong>
                      <span className="font-mono text-[10px] font-bold text-slate-500 shrink-0">
                        {deptRows.length} Staff
                      </span>
                    </div>
                    <span className="text-[10px] text-slate-500">
                      Location: {dept.location || 'Office'} · {dept.code}
                    </span>
                    <div className="mt-2 pt-1.5 border-t border-slate-200 flex items-center justify-between">
                      <span className="text-slate-500">Basic: {formatPKR(deptBasic)}</span>
                      <strong className="font-mono text-emerald-700">{formatPKR(deptNet)}</strong>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200">
                  <tr>
                    <th className="py-2.5 px-3">Staff</th>
                    <th className="py-2.5 px-3">Basic / Earned</th>
                    <th className="py-2.5 px-2 text-center">Leave Days (excl. Sat/Sun)</th>
                    <th className="py-2.5 px-3 text-center">Minutes (Comp / Target)</th>
                    <th className="py-2.5 px-3">Leave Ded.</th>
                    <th className="py-2.5 px-3">Minutes Ded.</th>
                    <th className="py-2.5 px-3">Extra Bonus</th>
                    <th className="py-2.5 px-3 text-right">Final Salary / Balance</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {filteredSummaries.map((s) => (
                    <tr key={s.employeeId} className="hover:bg-slate-50/60">
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900">{s.employeeName}</span>
                        <span className="text-slate-400 font-mono text-[11px] block">
                          {s.employeeId} · {s.staffType === 'dept_admin' ? 'Admin' : 'Worker'}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-slate-900">
                        <div className="font-semibold">{formatPKR(s.basicSalary)}</div>
                        <div className="text-[11px] text-blue-700 font-bold">
                          Earned: {formatPKR(s.earnedBasicSalary ?? s.basicSalary)}
                        </div>
                      </td>
                      <td className="py-3 px-2 text-center font-mono">
                        <span
                          className={
                            (s.monthlyLeaveDays ?? 0) > 0
                              ? 'text-amber-700 font-bold'
                              : 'text-slate-500'
                          }
                        >
                          {s.monthlyLeaveDays ?? 0}d
                        </span>
                      </td>
                      <td className="py-3 px-3 text-center font-mono text-[11px]">
                        <span className="font-bold text-blue-700">{s.completedMinutes}</span> / {s.targetMinutes}
                        {s.extraMinutes > 0 && (
                          <span className="block text-[10px] text-emerald-700 font-bold">
                            +{s.extraMinutes}m (+{formatPKR(s.extraMinuteBonus)})
                          </span>
                        )}
                        {s.shortageMinutes > 0 && (
                          <span className="block text-[10px] text-rose-600 font-bold">
                            -{s.shortageMinutes}m short
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 font-mono text-rose-600">
                        -{formatPKR(s.leaveDeduction ?? 0)}
                      </td>
                      <td className="py-3 px-3 font-mono text-amber-700">
                        -{formatPKR(s.minutesDeduction ?? s.shortageSalaryReduction ?? 0)}
                      </td>
                      <td className="py-3 px-3 font-mono text-emerald-700">
                        +{formatPKR(s.extraMinuteBonus ?? 0)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono">
                        <span className="font-black text-sm text-emerald-700 block">
                          {formatPKR(s.finalRemainingSalary ?? s.estimatedPayableSalary)}
                        </span>
                        <span className="text-[10px] text-slate-500 block">
                          Paid: {formatPKR(s.paidAmount ?? 0)} · Bal: {formatPKR(s.remainingPayableBalance ?? Math.max(0, (s.finalRemainingSalary ?? s.estimatedPayableSalary) - (s.paidAmount ?? 0)))}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* 5. ARCHIVED HISTORY */}
        {reportType === 'archives' && (
          <div className="space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <Archive className="w-4 h-4 text-indigo-600" />
                  <span>Archived Attendance &amp; Payroll History</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Read-only snapshots preserved whenever monthly attendance or test data cycles were archived and reset.
                </p>
              </div>
              <div className="flex items-center gap-2 print:hidden">
                <button
                  type="button"
                  onClick={() => {
                    setArchiveModalInitialView('attendance');
                    setArchiveModalOpen(true);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
                >
                  Inspect Full Archives
                </button>
              </div>
            </div>

            {attendanceArchivesList.length === 0 && payrollArchivesList.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500 bg-slate-50 rounded-xl border border-slate-200">
                No archived attendance or payroll cycles have been created yet.
              </div>
            ) : (
              <div className="space-y-4">
                {attendanceArchivesList.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Attendance Archives ({attendanceArchivesList.length})
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {attendanceArchivesList.map((arch) => (
                        <div
                          key={arch.id}
                          className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-sm text-slate-900">
                              {arch.periodLabel || formatMonthName(arch.month)}
                            </strong>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-600">
                              {arch.month}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Archived: {new Date(arch.archivedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} · By {arch.archivedBy}
                          </div>
                          <div className="grid grid-cols-3 gap-2 pt-1 text-[11px] font-mono">
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-400 block text-[9px] uppercase">Records</span>
                              <strong className="text-slate-900">{arch.recordCount}</strong>
                            </div>
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-400 block text-[9px] uppercase">Staff</span>
                              <strong className="text-slate-900">{arch.totalStaffAffected}</strong>
                            </div>
                            <div className="bg-white p-2 rounded-lg border border-slate-200">
                              <span className="text-slate-400 block text-[9px] uppercase">Deductions</span>
                              <strong className="text-rose-600">
                                {formatPKR(arch.summaryTotals?.totalAttendanceDeductions || 0)}
                              </strong>
                            </div>
                          </div>
                          <div className="flex justify-end pt-1 print:hidden">
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveModalInitialView('attendance');
                                setArchiveModalOpen(true);
                              }}
                              className="text-indigo-700 hover:underline font-bold cursor-pointer"
                            >
                              View Detailed Records →
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {payrollArchivesList.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                      Payroll Archives ({payrollArchivesList.length})
                    </h4>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {payrollArchivesList.map((parch) => (
                        <div
                          key={parch.id}
                          className="p-4 rounded-xl bg-indigo-50/50 border border-indigo-200 text-xs space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <strong className="text-sm text-indigo-950">{parch.periodLabel}</strong>
                            <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-700">
                              New Cycle: {parch.newCycleStartMonth}
                            </span>
                          </div>
                          <div className="text-[11px] text-indigo-800">
                            Months: {parch.months.join(', ') || 'All'} · {parch.employeeSummaries.length} summaries archived
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Preserved Payment Transactions: <strong>{parch.preservedPaymentsCount}</strong> ({formatPKR(parch.preservedPaymentsTotal)})
                          </div>
                          <div className="flex justify-end pt-1 print:hidden">
                            <button
                              type="button"
                              onClick={() => {
                                setArchiveModalInitialView('payroll');
                                setArchiveModalOpen(true);
                              }}
                              className="text-indigo-700 hover:underline font-bold cursor-pointer"
                            >
                              View Payroll Snapshot →
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* 6. SYSTEM & SALARY AUDIT TRAIL */}
        {reportType === 'audit' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                  <History className="w-4 h-4 text-blue-600" />
                  <span>Complete System &amp; Payroll Audit Trail</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chronological audit log covering attendance edits, salary changes, rules updates, resets, and approvals.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={auditSearch}
                    onChange={(e) => setAuditSearch(e.target.value)}
                    placeholder="Search logs..."
                    className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-900"
                  />
                </div>
                <select
                  value={auditCategory}
                  onChange={(e) => setAuditCategory(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-800"
                >
                  <option value="all">All Categories</option>
                  <option value="attendance">Attendance</option>
                  <option value="salary">Salary</option>
                  <option value="payroll">Payroll</option>
                  <option value="advance">Adjustments</option>
                  <option value="employee">Employees</option>
                  <option value="department">Departments</option>
                  <option value="settings">Settings</option>
                  <option value="auth">Auth</option>
                </select>
              </div>
            </div>

            {filteredAuditEntries.length === 0 ? (
              <div className="text-center py-10 text-xs text-slate-500 bg-slate-50 rounded-xl">
                No audit entries match your search filters.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-bold border-b border-slate-200 uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3">Timestamp (PKT)</th>
                      <th className="py-2.5 px-3">Category</th>
                      <th className="py-2.5 px-3">Action</th>
                      <th className="py-2.5 px-3">Details</th>
                      <th className="py-2.5 px-3">Change</th>
                      <th className="py-2.5 px-3">Performed By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 font-medium">
                    {filteredAuditEntries.slice(0, 200).map((entry) => (
                      <tr key={entry.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {new Date(entry.timestamp).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                        </td>
                        <td className="py-2.5 px-3">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                            {entry.category}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 font-bold text-slate-900">{entry.action}</td>
                        <td className="py-2.5 px-3 text-slate-600 max-w-sm">{entry.details}</td>
                        <td className="py-2.5 px-3 font-mono text-[11px]">
                          {entry.previousValue !== '--' ? (
                            <span>
                              <span className="text-slate-400">{entry.previousValue}</span>
                              <span className="mx-1 text-slate-400">→</span>
                              <span className="text-blue-700 font-bold">{entry.newValue}</span>
                            </span>
                          ) : (
                            <span className="text-blue-700 font-bold">{entry.newValue}</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-slate-700">{entry.performedBy}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {isOwnerView && (
        <MonthlyAttendanceHistoryModal
          isOpen={archiveModalOpen}
          onClose={() => setArchiveModalOpen(false)}
          initialView={archiveModalInitialView}
        />
      )}
    </div>
  );
};

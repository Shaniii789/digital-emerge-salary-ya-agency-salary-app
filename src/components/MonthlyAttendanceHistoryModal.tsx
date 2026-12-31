/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  History,
  Search,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AttendanceArchiveDoc, PayrollArchiveDoc } from '../types';
import { formatPKR } from '../utils/calculations';
import { formatMonthName, formatReadableDate } from '../utils/dateUtils';

interface MonthlyAttendanceHistoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialView?: 'attendance' | 'payroll';
}

function formatWorkedHours(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes || 0));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatArchivedTimestamp(iso: string): string {
  if (!iso) return 'Unknown time';
  try {
    return new Date(iso).toLocaleString('en-GB', {
      timeZone: 'Asia/Karachi',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export const MonthlyAttendanceHistoryModal: React.FC<MonthlyAttendanceHistoryModalProps> = ({
  isOpen,
  onClose,
  initialView = 'attendance',
}) => {
  const { state, userRole } = useApp();

  const archives = useMemo<AttendanceArchiveDoc[]>(() => {
    return Object.values(state.attendanceArchives || {}).sort((a, b) =>
      (b.archivedAt || '').localeCompare(a.archivedAt || '')
    );
  }, [state.attendanceArchives]);

  const payrollArchives = useMemo<PayrollArchiveDoc[]>(() => {
    return Object.values(state.payrollArchives || {}).sort((a, b) =>
      (b.archivedAt || '').localeCompare(a.archivedAt || '')
    );
  }, [state.payrollArchives]);

  const [historyTab, setHistoryTab] = useState<'attendance' | 'payroll'>(initialView);

  useEffect(() => {
    if (isOpen) {
      setHistoryTab(initialView);
    }
  }, [isOpen, initialView]);
  const [selectedArchiveId, setSelectedArchiveId] = useState<string>('');
  const [selectedPayrollArchiveId, setSelectedPayrollArchiveId] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [payrollMonthFilter, setPayrollMonthFilter] = useState<string>('all');
  const [showDateWiseLogs, setShowDateWiseLogs] = useState<boolean>(false);

  const activeArchive: AttendanceArchiveDoc | null =
    archives.find((a) => a.id === selectedArchiveId) || archives[0] || null;

  const activePayrollArchive: PayrollArchiveDoc | null =
    payrollArchives.find((a) => a.id === selectedPayrollArchiveId) || payrollArchives[0] || null;

  const filteredEmployees = useMemo(() => {
    if (!activeArchive) return [];
    const q = searchQuery.trim().toLowerCase();
    return (activeArchive.employeeSummaries || []).filter((emp) => {
      if (deptFilter !== 'all' && emp.departmentId !== deptFilter) return false;
      if (
        q &&
        !emp.employeeName.toLowerCase().includes(q) &&
        !emp.employeeId.toLowerCase().includes(q) &&
        !emp.departmentName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activeArchive, searchQuery, deptFilter]);

  const filteredRecords = useMemo(() => {
    if (!activeArchive) return [];
    const empIds = new Set(filteredEmployees.map((e) => e.employeeId));
    return (activeArchive.records || [])
      .filter((rec) => {
        if (deptFilter !== 'all' && rec.departmentId && rec.departmentId !== deptFilter) {
          return false;
        }
        if (searchQuery.trim() && !empIds.has(rec.employeeId)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.date.localeCompare(a.date) || a.employeeId.localeCompare(b.employeeId));
  }, [activeArchive, filteredEmployees, deptFilter, searchQuery]);

  const filteredPayrollRows = useMemo(() => {
    if (!activePayrollArchive) return [];
    const q = searchQuery.trim().toLowerCase();
    return (activePayrollArchive.employeeSummaries || []).filter((row) => {
      if (payrollMonthFilter !== 'all' && row.month !== payrollMonthFilter) return false;
      if (deptFilter !== 'all' && row.departmentId !== deptFilter) return false;
      if (
        q &&
        !row.employeeName.toLowerCase().includes(q) &&
        !row.employeeId.toLowerCase().includes(q) &&
        !row.departmentName.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [activePayrollArchive, payrollMonthFilter, deptFilter, searchQuery]);

  if (!isOpen || userRole !== 'owner') {
    return null;
  }

  const handleExportArchiveCSV = () => {
    if (!activeArchive) return;
    const empNameById = new Map<string, string>();
    (activeArchive.employeeSummaries || []).forEach((s) =>
      empNameById.set(s.employeeId, s.employeeName)
    );
    const deptNameById = new Map<string, string>();
    state.departments.forEach((d) => deptNameById.set(d.id, d.name));

    const header = [
      'Period Label',
      'Date',
      'Employee ID',
      'Employee Name',
      'Department',
      'Status',
      'Check In',
      'Check Out',
      'Late Minutes',
      'Chargeable Late',
      'Overtime Minutes',
      'Total Deduction (PKR)',
      'Notes',
    ];

    const rows = (activeArchive.records || []).map((rec) => [
      activeArchive.periodLabel || 'Archived Month',
      rec.date,
      rec.employeeId,
      empNameById.get(rec.employeeId) || rec.employeeId,
      deptNameById.get(rec.departmentId || '') || rec.departmentId || '',
      rec.status,
      rec.checkInTime || '',
      rec.checkOutTime || '',
      String(rec.actualLateMinutes || 0),
      String(rec.chargeableLateMinutes || 0),
      String(rec.overtimeMinutes || 0),
      String(rec.totalDeduction || 0),
      (rec.notes || '').replace(/"/g, '""'),
    ]);

    const csvContent = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Attendance_Archive_${activeArchive.month}_${activeArchive.id}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleExportPayrollArchiveCSV = () => {
    if (!activePayrollArchive) return;
    const header = [
      'Period Label',
      'Month',
      'Employee ID',
      'Employee Name',
      'Department',
      'Staff Type',
      'Basic Salary (PKR)',
      'Target Mins',
      'Completed Mins',
      'Extra Mins',
      'Shortage Mins',
      'Extra Min Bonus (PKR)',
      'Performance Bonus (PKR)',
      'Other Bonuses (PKR)',
      'Total Bonuses (PKR)',
      'Late Deductions (PKR)',
      'Absence Deductions (PKR)',
      'Shortage Deductions (PKR)',
      'Other Deductions (PKR)',
      'Total Deductions (PKR)',
      'Estimated Payable Salary (PKR)',
      'Present Days',
      'Absent Days',
      'Late Days',
    ];

    const rows = filteredPayrollRows.map((row) => [
      activePayrollArchive.periodLabel || 'Previous Testing Period',
      row.month,
      row.employeeId,
      row.employeeName,
      row.departmentName,
      row.staffType,
      String(row.basicSalary),
      String(row.targetMinutes),
      String(row.completedMinutes),
      String(row.extraMinutes),
      String(row.shortageMinutes),
      String(row.extraMinuteBonus),
      String(row.performanceBonus),
      String(row.otherApprovedBonuses),
      String(row.totalBonuses),
      String(row.lateDeductions),
      String(row.absenceDeductions),
      String(row.shortageMinuteDeductions),
      String(row.otherApprovedDeductions),
      String(row.totalDeductions),
      String(row.estimatedPayableSalary),
      String(row.presentDays),
      String(row.absentDays),
      String(row.lateDays),
    ]);

    const csvContent = [header, ...rows]
      .map((row) => row.map((cell) => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Previous_Testing_Period_Payroll_${activePayrollArchive.id}.csv`);
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-5xl rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 border border-indigo-400/40 text-indigo-300 flex items-center justify-center shrink-0">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">
                Archived History (Attendance &amp; Previous Testing Period Payroll)
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Read-only immutable records preserved prior to Owner monthly or complete test resets
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="px-5 pt-3 pb-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setHistoryTab('attendance')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              historyTab === 'attendance'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" />
            <span>Attendance Archives ({archives.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setHistoryTab('payroll')}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
              historyTab === 'payroll'
                ? 'bg-slate-900 text-white shadow-xs'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Wallet className="w-3.5 h-3.5 text-emerald-400" />
            <span>Previous Testing Period Payroll ({payrollArchives.length})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 text-xs">
          {historyTab === 'attendance' ? (
            archives.length === 0 ? (
              <div className="py-16 text-center space-y-3">
                <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                  <Archive className="w-7 h-7" />
                </div>
                <h4 className="text-sm font-bold text-slate-800">
                  No Archived Monthly Attendance Periods Yet
                </h4>
                <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                  Whenever you run a Monthly Reset, Global Attendance Reset, or Complete Test
                  Data Reset, a complete immutable backup of those attendance logs and deductions
                  is automatically preserved here.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Archive List Sidebar */}
                <div className="lg:col-span-4 space-y-2">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                    Archived Periods ({archives.length})
                  </div>
                  <div className="space-y-2 max-h-60 lg:max-h-[60vh] overflow-y-auto pr-1">
                    {archives.map((arch) => {
                      const isSelected = activeArchive?.id === arch.id;
                      return (
                        <button
                          key={arch.id}
                          type="button"
                          onClick={() => {
                            setSelectedArchiveId(arch.id);
                            setShowDateWiseLogs(false);
                          }}
                          className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-300'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-black text-slate-900 text-sm flex items-center gap-1.5">
                              <CalendarDays className="w-4 h-4 text-indigo-600 shrink-0" />
                              <span>{formatMonthName(arch.month)}</span>
                            </span>
                            <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-mono text-[10px] font-bold text-slate-700">
                              {arch.recordCount} recs
                            </span>
                          </div>
                          {arch.periodLabel && (
                            <div className="mt-1">
                              <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                                {arch.periodLabel}
                              </span>
                            </div>
                          )}
                          <div className="mt-1.5 text-[11px] text-slate-600 flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" />
                            <span>Archived {formatArchivedTimestamp(arch.archivedAt)}</span>
                          </div>
                          <div className="mt-1 text-[11px] text-slate-500 truncate">
                            {arch.totalStaffAffected} staff · {arch.reason}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Selected Archive Detail */}
                {activeArchive && (
                  <div className="lg:col-span-8 space-y-4">
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-black text-slate-900">
                            {formatMonthName(activeArchive.month)} Attendance Archive
                          </h4>
                          <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-[10px] font-mono font-bold">
                            {activeArchive.month}
                          </span>
                          {activeArchive.periodLabel && (
                            <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                              {activeArchive.periodLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1">
                          Archived on <strong>{formatArchivedTimestamp(activeArchive.archivedAt)}</strong>{' '}
                          by <strong>{activeArchive.archivedBy}</strong>
                        </p>
                        {activeArchive.reason && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Note: {activeArchive.reason}
                          </p>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleExportArchiveCSV}
                        className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Export CSV</span>
                      </button>
                    </div>

                    {/* Summary KPI Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center">
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-slate-500 block">
                          Records
                        </span>
                        <span className="text-base font-black text-slate-900 font-mono">
                          {activeArchive.summaryTotals.recordCount}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-emerald-600 block">
                          Present
                        </span>
                        <span className="text-base font-black text-emerald-700 font-mono">
                          {activeArchive.summaryTotals.presentDays}d
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-amber-600 block">
                          Late
                        </span>
                        <span className="text-base font-black text-amber-600 font-mono">
                          {activeArchive.summaryTotals.lateDays} ({activeArchive.summaryTotals.totalActualLateMinutes}m)
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-rose-600 block">
                          Absent
                        </span>
                        <span className="text-base font-black text-rose-600 font-mono">
                          {activeArchive.summaryTotals.absentDays}d
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200">
                        <span className="text-[10px] font-bold uppercase text-blue-600 block">
                          Worked
                        </span>
                        <span className="text-sm font-black text-blue-700 font-mono">
                          {formatWorkedHours(activeArchive.summaryTotals.totalWorkedMinutes)}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-slate-900 text-white border border-slate-800">
                        <span className="text-[10px] font-bold uppercase text-rose-300 block">
                          Att. Ded.
                        </span>
                        <span className="text-sm font-black text-rose-400 font-mono">
                          {formatPKR(activeArchive.summaryTotals.totalAttendanceDeductions)}
                        </span>
                      </div>
                    </div>

                    {/* Filter Bar */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search archived staff by name or ID..."
                          className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                        />
                      </div>
                      <select
                        value={deptFilter}
                        onChange={(e) => setDeptFilter(e.target.value)}
                        className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-hidden focus:border-blue-500"
                      >
                        <option value="all">All Departments</option>
                        {state.departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Per-Employee Archived Summary Table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                        <span className="font-bold text-slate-800 flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-indigo-600" />
                          <span>Archived Staff Totals ({filteredEmployees.length})</span>
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                            <tr>
                              <th className="py-2 px-3">Employee</th>
                              <th className="py-2 px-2">Department</th>
                              <th className="py-2 px-2 text-center">Present</th>
                              <th className="py-2 px-2 text-center">Late</th>
                              <th className="py-2 px-2 text-center">Absent</th>
                              <th className="py-2 px-2 text-center">Hours</th>
                              <th className="py-2 px-2 text-center">OT</th>
                              <th className="py-2 px-3 text-right">Att. Ded.</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {filteredEmployees.length === 0 ? (
                              <tr>
                                <td colSpan={8} className="py-6 text-center text-slate-400">
                                  No staff records matched for this archive.
                                </td>
                              </tr>
                            ) : (
                              filteredEmployees.map((emp) => (
                                <tr key={emp.employeeId} className="hover:bg-slate-50">
                                  <td className="py-2 px-3">
                                    <strong className="text-slate-900 block">{emp.employeeName}</strong>
                                    <span className="text-[10px] font-mono text-slate-400">
                                      {emp.employeeId}
                                    </span>
                                  </td>
                                  <td className="py-2 px-2 text-slate-600">{emp.departmentName}</td>
                                  <td className="py-2 px-2 text-center font-mono font-bold text-emerald-700">
                                    {emp.presentDays}d
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono text-amber-700 font-bold">
                                    {emp.lateDays} ({emp.totalActualLateMinutes}m)
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono text-rose-600 font-bold">
                                    {emp.absentDays}d
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono text-blue-700">
                                    {formatWorkedHours(emp.totalWorkedMinutes)}
                                  </td>
                                  <td className="py-2 px-2 text-center font-mono text-slate-600">
                                    {emp.totalOvertimeMinutes}m
                                  </td>
                                  <td className="py-2 px-3 text-right font-mono font-bold text-rose-600">
                                    {formatPKR(emp.totalAttendanceDeductions)}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Expandable Date-Wise Logs */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setShowDateWiseLogs((prev) => !prev)}
                        className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between font-bold text-slate-800 cursor-pointer"
                      >
                        <span>
                          Date-Wise Archived Check-In / Check-Out Logs ({filteredRecords.length})
                        </span>
                        {showDateWiseLogs ? (
                          <ChevronUp className="w-4 h-4 text-slate-500" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-500" />
                        )}
                      </button>

                      {showDateWiseLogs && (
                        <div className="max-h-72 overflow-y-auto overflow-x-auto border-t border-slate-200">
                          <table className="w-full text-left text-[11px]">
                            <thead className="bg-slate-50 text-slate-500 font-bold uppercase text-[10px] sticky top-0 border-b border-slate-200">
                              <tr>
                                <th className="py-2 px-3">Date</th>
                                <th className="py-2 px-2">Employee</th>
                                <th className="py-2 px-2">Status</th>
                                <th className="py-2 px-2">In / Out</th>
                                <th className="py-2 px-2 text-center">Late</th>
                                <th className="py-2 px-3 text-right">Deduction</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                              {filteredRecords.map((rec) => {
                                const empName =
                                  activeArchive.employeeSummaries.find(
                                    (e) => e.employeeId === rec.employeeId
                                  )?.employeeName || rec.employeeId;
                                return (
                                  <tr key={rec.id} className="hover:bg-slate-50">
                                    <td className="py-1.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                                      {formatReadableDate(rec.date)}
                                    </td>
                                    <td className="py-1.5 px-2 font-semibold text-slate-900">
                                      {empName}
                                    </td>
                                    <td className="py-1.5 px-2 uppercase font-bold text-[10px] text-slate-700">
                                      {rec.status.replace('_', ' ')}
                                    </td>
                                    <td className="py-1.5 px-2 font-mono text-slate-600 whitespace-nowrap">
                                      {rec.checkInTime || '--:--'} → {rec.checkOutTime || '--:--'}
                                    </td>
                                    <td className="py-1.5 px-2 text-center font-mono text-amber-700">
                                      {rec.actualLateMinutes > 0 ? `${rec.actualLateMinutes}m` : '0m'}
                                    </td>
                                    <td className="py-1.5 px-3 text-right font-mono font-bold text-rose-600">
                                      {formatPKR(rec.totalDeduction || 0)}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )
          ) : payrollArchives.length === 0 ? (
            <div className="py-16 text-center space-y-3">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center">
                <Wallet className="w-7 h-7" />
              </div>
              <h4 className="text-sm font-bold text-slate-800">
                No Testing Payroll Archives Yet
              </h4>
              <p className="text-xs text-slate-500 max-w-md mx-auto leading-relaxed">
                When you run <strong>Complete Test Reset (Dec 2026)</strong>, all previous testing
                period salary calculations, minutes, bonuses, deductions, and snapshots are saved
                here cleanly under <strong>&quot;Previous Testing Period&quot;</strong>.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Payroll Archive List Sidebar */}
              <div className="lg:col-span-4 space-y-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                  Testing Payroll Snapshots ({payrollArchives.length})
                </div>
                <div className="space-y-2 max-h-60 lg:max-h-[60vh] overflow-y-auto pr-1">
                  {payrollArchives.map((pArch) => {
                    const isSelected = activePayrollArchive?.id === pArch.id;
                    return (
                      <button
                        key={pArch.id}
                        type="button"
                        onClick={() => {
                          setSelectedPayrollArchiveId(pArch.id);
                          setPayrollMonthFilter('all');
                        }}
                        className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-slate-900 text-white border-slate-900 ring-1 ring-slate-700'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-900'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 text-[10px] font-bold">
                            {pArch.periodLabel}
                          </span>
                          <span
                            className={`text-[10px] font-mono font-bold ${
                              isSelected ? 'text-emerald-300' : 'text-slate-600'
                            }`}
                          >
                            Next: {pArch.newCycleStartMonth}
                          </span>
                        </div>
                        <div className="mt-1.5 text-[11px] opacity-85 flex items-center gap-1">
                          <Clock className="w-3 h-3 shrink-0" />
                          <span>Archived {formatArchivedTimestamp(pArch.archivedAt)}</span>
                        </div>
                        <div className="mt-1 text-[11px] opacity-75 truncate">
                          {pArch.months.length} month(s) · {pArch.employeeSummaries.length} summary rows
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Payroll Archive Detail */}
              {activePayrollArchive && (
                <div className="lg:col-span-8 space-y-4">
                  <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-md bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-black">
                          {activePayrollArchive.periodLabel}
                        </span>
                        <h4 className="text-base font-black text-slate-900">
                          Archived Payroll Calculations
                        </h4>
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-mono font-bold">
                          Cycle Started: {formatMonthName(activePayrollArchive.newCycleStartMonth)}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-600 mt-1">
                        Archived on{' '}
                        <strong>{formatArchivedTimestamp(activePayrollArchive.archivedAt)}</strong>{' '}
                        by <strong>{activePayrollArchive.archivedBy}</strong>
                      </p>
                      {activePayrollArchive.reason && (
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Note: {activePayrollArchive.reason}
                        </p>
                      )}
                      {typeof activePayrollArchive.preservedPaymentsCount === 'number' && (
                        <p className="text-[11px] text-emerald-700 font-semibold mt-1">
                          Preserved Real Payments: {activePayrollArchive.preservedPaymentsCount}{' '}
                          transaction(s) ({formatPKR(activePayrollArchive.preservedPaymentsTotal || 0)})
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={handleExportPayrollArchiveCSV}
                      className="px-3.5 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-800 font-bold flex items-center gap-1.5 self-start sm:self-auto shrink-0 cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Export Payroll CSV</span>
                    </button>
                  </div>

                  {/* Per-Month Archived Totals */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-200 font-bold text-slate-800">
                      Month-Wise Archived Payroll Totals ({activePayrollArchive.monthTotals.length})
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3">Month</th>
                            <th className="py-2 px-2 text-center">Staff</th>
                            <th className="py-2 px-2 text-right">Basic</th>
                            <th className="py-2 px-2 text-right">Bonuses</th>
                            <th className="py-2 px-2 text-right">Deductions</th>
                            <th className="py-2 px-3 text-right">Est. Payroll</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activePayrollArchive.monthTotals.map((mt) => (
                            <tr key={mt.month} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-bold text-slate-900">
                                {formatMonthName(mt.month)}{' '}
                                <span className="text-[10px] font-mono text-slate-500">
                                  ({mt.payrollStatus})
                                </span>
                              </td>
                              <td className="py-2 px-2 text-center font-mono">{mt.staffCount}</td>
                              <td className="py-2 px-2 text-right font-mono">
                                {formatPKR(mt.totalBasicSalary)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-emerald-700 font-semibold">
                                +{formatPKR(mt.totalBonuses)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono text-rose-600 font-semibold">
                                -{formatPKR(mt.totalDeductions)}
                              </td>
                              <td className="py-2 px-3 text-right font-mono font-black text-slate-900">
                                {formatPKR(mt.totalEstimatedPayroll)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Filter Bar */}
                  <div className="flex flex-col sm:flex-row gap-2">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search archived staff by name or ID..."
                        className="w-full pl-8 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                      />
                    </div>
                    <select
                      value={payrollMonthFilter}
                      onChange={(e) => setPayrollMonthFilter(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-hidden focus:border-blue-500"
                    >
                      <option value="all">All Archived Months</option>
                      {activePayrollArchive.months.map((m) => (
                        <option key={m} value={m}>
                          {formatMonthName(m)}
                        </option>
                      ))}
                    </select>
                    <select
                      value={deptFilter}
                      onChange={(e) => setDeptFilter(e.target.value)}
                      className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 font-medium focus:outline-hidden focus:border-blue-500"
                    >
                      <option value="all">All Departments</option>
                      {state.departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Per-Employee Archived Payroll Table */}
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <span className="font-bold text-slate-800 flex items-center gap-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Archived Staff Payroll Calculations ({filteredPayrollRows.length})</span>
                      </span>
                    </div>
                    <div className="max-h-72 overflow-y-auto overflow-x-auto">
                      <table className="w-full text-left text-[11px]">
                        <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] sticky top-0 border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3">Month / Employee</th>
                            <th className="py-2 px-2 text-right">Basic</th>
                            <th className="py-2 px-2 text-center">Minutes (Comp/Tgt)</th>
                            <th className="py-2 px-2 text-right">Bonuses</th>
                            <th className="py-2 px-2 text-right">Deductions</th>
                            <th className="py-2 px-3 text-right">Est. Payable</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {filteredPayrollRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="py-6 text-center text-slate-400">
                                No staff payroll entries matched.
                              </td>
                            </tr>
                          ) : (
                            filteredPayrollRows.map((row) => (
                              <tr key={`${row.month}_${row.employeeId}`} className="hover:bg-slate-50">
                                <td className="py-2 px-3">
                                  <strong className="text-slate-900 block">{row.employeeName}</strong>
                                  <span className="text-[10px] text-slate-500">
                                    {formatMonthName(row.month)} · {row.departmentName}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-right font-mono">
                                  {formatPKR(row.basicSalary)}
                                </td>
                                <td className="py-2 px-2 text-center font-mono text-slate-700">
                                  {row.completedMinutes}/{row.targetMinutes}m
                                  {row.extraMinutes > 0 && (
                                    <span className="text-emerald-700 font-bold block">
                                      +{row.extraMinutes}m extra
                                    </span>
                                  )}
                                </td>
                                <td className="py-2 px-2 text-right font-mono text-emerald-700 font-semibold">
                                  +{formatPKR(row.totalBonuses)}
                                </td>
                                <td className="py-2 px-2 text-right font-mono text-rose-600 font-semibold">
                                  -{formatPKR(row.totalDeductions)}
                                </td>
                                <td className="py-2 px-3 text-right font-mono font-black text-slate-900">
                                  {formatPKR(row.estimatedPayableSalary)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
          >
            Close History
          </button>
        </div>
      </div>
    </div>
  );
};

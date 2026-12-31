/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Target,
  Search,
  Edit3,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Lock,
  Eye,
  X,
  Sliders,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee, EmployeePayrollSummary } from '../types';
import {
  calculateAutomaticExtraMinutesBonus,
  calculateMonthlyLeaveDeduction,
  formatPKR,
} from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';
import { LiveSalaryBreakdownCard } from '../components/LiveSalaryBreakdownCard';

export const MinutesSalaryView: React.FC = () => {
  const {
    state,
    userRole,
    selectedMonth,
    setSelectedMonth,
    setActiveTab,
    monthlySummaries,
    saveMonthlyMinutesBatch,
    saveMonthlyLeaveRecord,
    setPreviewPayslip,
  } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [completedDrafts, setCompletedDrafts] = useState<Record<string, string>>({});
  const [leaveDrafts, setLeaveDrafts] = useState<Record<string, string>>({});
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Target & Notes Modal
  const [minutesModalEmp, setMinutesModalEmp] = useState<Employee | null>(null);
  const [minutesTargetDraft, setMinutesTargetDraft] = useState<string>('0');
  const [minutesCompletedDraft, setMinutesCompletedDraft] = useState<string>('0');
  const [minutesNoteDraft, setMinutesNoteDraft] = useState<string>('');
  const [minutesSaving, setMinutesSaving] = useState(false);

  // Breakdown Inspector Modal
  const [inspectSummary, setInspectSummary] = useState<EmployeePayrollSummary | null>(null);

  if (userRole !== 'owner' && userRole !== 'admin') {
    return null;
  }

  const isOwnerView = userRole === 'owner';

  const salaryPayments = state.salaryPayments || [];
  const currentLock = state.payrollLocks[selectedMonth];
  const isMonthFinalized = Boolean(
    currentLock && (currentLock.isFinalized || currentLock.status === 'approved' || currentLock.status === 'paid')
  );

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const rows = useMemo(() => {
    return monthlySummaries
      .map((summary) => {
        const emp = state.employees.find((e) => e.id === summary.employeeId);
        if (!emp) return null;
        const paidAmount =
          summary.paidAmount ??
          Math.round(
            salaryPayments
              .filter(
                (p) =>
                  p.employeeId === summary.employeeId &&
                  p.month === selectedMonth &&
                  p.status === 'paid'
              )
              .reduce((acc, p) => acc + p.paidAmount, 0) * 100
          ) / 100;
        return { emp, summary, paidAmount };
      })
      .filter((r): r is { emp: Employee; summary: EmployeePayrollSummary; paidAmount: number } => Boolean(r));
  }, [monthlySummaries, state.employees, salaryPayments, selectedMonth]);

  const filteredRows = rows.filter(({ emp, summary }) => {
    if (deptFilter !== 'all' && summary.departmentId !== deptFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      if (
        !emp.name.toLowerCase().includes(q) &&
        !emp.id.toLowerCase().includes(q) &&
        !summary.departmentName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const unsavedRowsCount = filteredRows.filter(({ emp }) => {
    const cKey = `${emp.id}_${selectedMonth}`;
    return completedDrafts[cKey] !== undefined || leaveDrafts[cKey] !== undefined;
  }).length;

  const totalBasic = filteredRows.reduce((s, r) => s + r.summary.basicSalary, 0);
  const totalEarnedNet = filteredRows.reduce(
    (s, r) => s + (r.summary.finalRemainingSalary ?? r.summary.estimatedPayableSalary),
    0
  );
  const totalPaid = filteredRows.reduce((s, r) => s + r.paidAmount, 0);
  const totalRemaining = Math.max(0, Math.round((totalEarnedNet - totalPaid) * 100) / 100);

  const clearRowDraft = (cKey: string) => {
    setCompletedDrafts((prev) => {
      if (prev[cKey] === undefined) return prev;
      const next = { ...prev };
      delete next[cKey];
      return next;
    });
  };

  const clearLeaveDraft = (cKey: string) => {
    setLeaveDrafts((prev) => {
      if (prev[cKey] === undefined) return prev;
      const next = { ...prev };
      delete next[cKey];
      return next;
    });
  };

  const handleInlineLeaveSave = async (
    emp: Employee,
    summary: EmployeePayrollSummary,
    overrideLeave?: string
  ) => {
    const cKey = `${emp.id}_${selectedMonth}`;
    const rawStr = overrideLeave !== undefined ? overrideLeave : leaveDrafts[cKey];
    const lVal =
      rawStr !== undefined
        ? Math.max(0, Math.round(Number(rawStr) || 0))
        : (summary.monthlyLeaveDays ?? 0);

    const res = await saveMonthlyLeaveRecord({
      employeeId: emp.id,
      month: selectedMonth,
      leaveDays: lVal,
    });
    if (res.success) {
      clearLeaveDraft(cKey);
      showToast(
        'success',
        `${emp.name}: Monthly extra leave days saved as ${lVal}d (Sat & Sun excluded).`
      );
    } else {
      showToast('error', res.error || 'Failed to save leave days.');
    }
  };

  const handleInlineMinutesSave = async (
    emp: Employee,
    summary: EmployeePayrollSummary,
    overrideCompleted?: string
  ) => {
    const cKey = `${emp.id}_${selectedMonth}`;
    const rawStr = overrideCompleted !== undefined ? overrideCompleted : completedDrafts[cKey];
    const cVal =
      rawStr !== undefined ? Math.max(0, Math.round(Number(rawStr) || 0)) : summary.completedMinutes;

    const res = await saveMonthlyMinutesBatch({
      employeeId: emp.id,
      month: selectedMonth,
      targetMinutes: summary.targetMinutes,
      completedMinutes: cVal,
    });
    if (res.success) {
      clearRowDraft(cKey);
      showToast(
        'success',
        `${emp.name}: Total completed minutes saved as ${cVal}m. Dashboard & Payroll updated.`
      );
    } else {
      showToast('error', res.error || 'Failed to save minutes.');
    }
  };

  const handleSaveAllUnsavedMinutes = async () => {
    const dirtyRows = filteredRows.filter(({ emp }) => {
      const cKey = `${emp.id}_${selectedMonth}`;
      return completedDrafts[cKey] !== undefined || leaveDrafts[cKey] !== undefined;
    });
    if (dirtyRows.length === 0) return;

    let savedCount = 0;
    let firstError: string | undefined;

    for (const { emp, summary } of dirtyRows) {
      const cKey = `${emp.id}_${selectedMonth}`;
      let rowOk = true;

      if (completedDrafts[cKey] !== undefined) {
        const cVal = Math.max(0, Math.round(Number(completedDrafts[cKey]) || 0));
        const res = await saveMonthlyMinutesBatch({
          employeeId: emp.id,
          month: selectedMonth,
          targetMinutes: summary.targetMinutes,
          completedMinutes: cVal,
        });
        if (res.success) {
          clearRowDraft(cKey);
        } else {
          rowOk = false;
          if (!firstError) firstError = res.error;
        }
      }

      if (leaveDrafts[cKey] !== undefined) {
        const lVal = Math.max(0, Math.round(Number(leaveDrafts[cKey]) || 0));
        const res = await saveMonthlyLeaveRecord({
          employeeId: emp.id,
          month: selectedMonth,
          leaveDays: lVal,
        });
        if (res.success) {
          clearLeaveDraft(cKey);
        } else {
          rowOk = false;
          if (!firstError) firstError = res.error;
        }
      }

      if (rowOk) savedCount += 1;
    }

    if (firstError) {
      showToast('error', `Saved ${savedCount}/${dirtyRows.length}. Error: ${firstError}`);
    } else {
      showToast(
        'success',
        `Saved ${savedCount} staff record(s). All salaries across Dashboard & Payroll are synchronized.`
      );
    }
  };

  const openMinutesModal = (emp: Employee, summary: EmployeePayrollSummary) => {
    const rec = state.monthlyMinutes?.[`${emp.id}_${selectedMonth}`];
    setMinutesModalEmp(emp);
    setMinutesTargetDraft(String(summary.targetMinutes));
    setMinutesCompletedDraft(String(summary.completedMinutes));
    setMinutesNoteDraft(rec?.notes || '');
  };

  const handleSaveMinutesModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!minutesModalEmp) return;
    setMinutesSaving(true);

    const res = await saveMonthlyMinutesBatch({
      employeeId: minutesModalEmp.id,
      month: selectedMonth,
      targetMinutes: Number(minutesTargetDraft) || 0,
      completedMinutes: Number(minutesCompletedDraft) || 0,
      notes: minutesNoteDraft,
    });

    setMinutesSaving(false);
    if (res.success) {
      showToast(
        'success',
        `Saved ${minutesCompletedDraft} completed mins (Target: ${minutesTargetDraft}) for ${minutesModalEmp.name}.`
      );
      setMinutesModalEmp(null);
    } else {
      showToast('error', res.error || 'Failed to update minutes.');
    }
  };

  return (
    <div className="space-y-5 pb-24">
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Header Card */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Target className="w-5 h-5 text-blue-600" />
              <span>Leaves &amp; Minutes Salary ({formatMonthName(selectedMonth)})</span>
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Only Monthly Extra Leave Days (Saturday &amp; Sunday excluded) and Total Monthly Completed Minutes affect salary. Edit either value below to recalculate everywhere instantly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            {unsavedRowsCount > 0 && !isMonthFinalized && (
              <button
                type="button"
                onClick={handleSaveAllUnsavedMinutes}
                className="px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-white text-xs font-bold shadow-xs inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Save All ({unsavedRowsCount})</span>
              </button>
            )}
            {isOwnerView && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Sliders className="w-3.5 h-3.5" />
                <span>Salary Rules</span>
              </button>
            )}
          </div>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Staff Shown</span>
            <div className="text-xl font-black text-slate-900 font-mono tabular-nums mt-0.5">
              {filteredRows.length}
            </div>
          </div>
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">Total Monthly Basic</span>
            <div className="text-xl font-black text-slate-900 font-mono tabular-nums mt-0.5">
              {formatPKR(totalBasic)}
            </div>
          </div>
          <div className="bg-blue-50/70 p-3.5 rounded-xl border border-blue-200">
            <span className="text-[10px] font-bold text-blue-700 uppercase block">Earned Net Salary</span>
            <div className="text-xl font-black text-blue-900 font-mono tabular-nums mt-0.5">
              {formatPKR(totalEarnedNet)}
            </div>
          </div>
          <div className="bg-emerald-50/70 p-3.5 rounded-xl border border-emerald-200">
            <span className="text-[10px] font-bold text-emerald-700 uppercase block">Remaining Payable</span>
            <div className="text-xl font-black text-emerald-700 font-mono tabular-nums mt-0.5">
              {formatPKR(totalRemaining)}
            </div>
          </div>
        </div>

        {isMonthFinalized && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>{formatMonthName(selectedMonth)} is Finalized.</strong> Reopen the month in Payroll &amp; Payments to edit completed minutes.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('payroll')}
              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 cursor-pointer"
            >
              Open Payroll &amp; Payments
            </button>
          </div>
        )}

        {!state.salaryRules?.ratesConfiguredByOwner && (
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Leave deductions default to prorated daily basic salary (Basic / 30). Minutes deductions and extra-minute bonuses run automatically from Basic / Target.
              </span>
            </div>
            {isOwnerView && (
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold shrink-0 cursor-pointer"
              >
                Salary Rules
              </button>
            )}
          </div>
        )}
      </div>

      {/* Main Centralized Minutes & Salary Table / Cards */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search employee name, ID, or department..."
              className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <select
            value={deptFilter}
            onChange={(e) => setDeptFilter(e.target.value)}
            className="bg-white border border-slate-300 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
          >
            <option value="all">All Departments ({state.departments.length})</option>
            {state.departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} ({d.location || 'Office'})
              </option>
            ))}
          </select>
        </div>

        {/* Desktop 10-Field Table */}
        <div className="hidden lg:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Employee Name &amp; ID</th>
                <th className="py-3 px-3 text-right">Basic Salary</th>
                <th className="py-3 px-3 text-right">Target Mins</th>
                <th className="py-3 px-3">Total Completed Mins</th>
                <th className="py-3 px-3 text-center">Short Mins</th>
                <th className="py-3 px-3 text-center">Leave Days (excl. Sat/Sun)</th>
                <th className="py-3 px-3 text-right">Bonus &amp; Deductions</th>
                <th className="py-3 px-3 text-right">Final Salary</th>
                <th className="py-3 px-3 text-right">Already Paid</th>
                <th className="py-3 px-3 text-right">Remaining Payable</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-10 text-center text-slate-500">
                    No employees match the current filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map(({ emp, summary, paidAmount }) => {
                  const cKey = `${emp.id}_${selectedMonth}`;
                  const hasMinutesDraft = completedDrafts[cKey] !== undefined;
                  const hasLeaveDraft = leaveDrafts[cKey] !== undefined;
                  const hasDraft = hasMinutesDraft || hasLeaveDraft;
                  const cVal = hasMinutesDraft ? completedDrafts[cKey] : String(summary.completedMinutes);
                  const numericCompleted = Math.max(0, Math.round(Number(cVal) || 0));
                  const lVal = hasLeaveDraft ? leaveDrafts[cKey] : String(summary.monthlyLeaveDays ?? 0);
                  const numericLeaveDays = Math.max(0, Math.round(Number(lVal) || 0));

                  const livePreview = calculateAutomaticExtraMinutesBonus(
                    emp.monthlySalary,
                    summary.targetMinutes,
                    numericCompleted
                  );
                  const liveLeaveDed = hasLeaveDraft
                    ? calculateMonthlyLeaveDeduction(
                        emp.monthlySalary,
                        numericLeaveDays,
                        state.settings,
                        state.salaryRules
                      )
                    : (summary.leaveDeduction ?? 0);
                  const liveTotalBonuses = livePreview.extraMinuteBonus;
                  const liveMinutesDed = hasMinutesDraft
                    ? livePreview.shortageSalaryReduction
                    : (summary.minutesDeduction ?? livePreview.shortageSalaryReduction);
                  const liveTotalDed = Math.round((liveLeaveDed + liveMinutesDed) * 100) / 100;
                  const isDirty =
                    (hasMinutesDraft && numericCompleted !== summary.completedMinutes) ||
                    (hasLeaveDraft && numericLeaveDays !== (summary.monthlyLeaveDays ?? 0));
                  const liveEstSalary = Math.max(
                    0,
                    Math.round((livePreview.earnedBasicSalary + livePreview.extraMinuteBonus - liveLeaveDed) * 100) / 100
                  );
                  const effectiveNetSalary = hasDraft
                    ? liveEstSalary
                    : (summary.finalRemainingSalary ?? summary.estimatedPayableSalary);
                  const liveRemainingPayable = Math.max(
                    0,
                    Math.round((effectiveNetSalary - paidAmount) * 100) / 100
                  );

                  return (
                    <tr key={emp.id} className={`hover:bg-slate-50/70 ${isDirty ? 'bg-amber-50/40' : ''}`}>
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{emp.name}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {emp.id} · {summary.departmentName}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-slate-900">
                        {formatPKR(emp.monthlySalary)}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <span className="font-bold text-slate-900">{summary.targetMinutes}m</span>
                          {!isMonthFinalized && (
                            <button
                              type="button"
                              onClick={() => openMinutesModal(emp, summary)}
                              className="p-1 rounded hover:bg-slate-200 text-slate-500 hover:text-slate-800 cursor-pointer"
                              title="Edit Target Minutes or Notes"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>

                      <td className="py-3 px-3">
                        <input
                          type="number"
                          min={0}
                          disabled={isMonthFinalized}
                          aria-label={`Total Completed Minutes for ${emp.name}`}
                          value={cVal}
                          onChange={(e) =>
                            setCompletedDrafts((prev) => ({ ...prev, [cKey]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !isMonthFinalized) {
                              e.preventDefault();
                              void handleInlineMinutesSave(
                                emp,
                                summary,
                                (e.target as HTMLInputElement).value
                              );
                            }
                          }}
                          onBlur={(e) => {
                            const nextNum = Math.max(0, Math.round(Number(e.target.value) || 0));
                            if (
                              !isMonthFinalized &&
                              e.target.value !== '' &&
                              nextNum !== summary.completedMinutes
                            ) {
                              void handleInlineMinutesSave(emp, summary, e.target.value);
                            }
                          }}
                          className="w-24 bg-white border border-blue-300 focus:border-blue-600 focus:ring-2 focus:ring-blue-500/20 rounded-lg px-2.5 py-1.5 font-mono font-bold text-blue-700 disabled:opacity-50"
                        />
                      </td>

                      <td className="py-3 px-3 text-center font-mono tabular-nums">
                        {livePreview.shortageMinutes > 0 ? (
                          <span className="text-rose-600 font-bold">
                            {livePreview.shortageMinutes}m
                          </span>
                        ) : (
                          <span className="text-slate-400">0m</span>
                        )}
                      </td>

                      <td className="py-3 px-3 text-center">
                        <input
                          type="number"
                          min={0}
                          max={23}
                          disabled={isMonthFinalized}
                          aria-label={`Monthly Extra Leave Days for ${emp.name}`}
                          value={lVal}
                          onChange={(e) =>
                            setLeaveDrafts((prev) => ({ ...prev, [cKey]: e.target.value }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !isMonthFinalized) {
                              e.preventDefault();
                              void handleInlineLeaveSave(
                                emp,
                                summary,
                                (e.target as HTMLInputElement).value
                              );
                            }
                          }}
                          onBlur={(e) => {
                            const nextNum = Math.max(0, Math.round(Number(e.target.value) || 0));
                            if (
                              !isMonthFinalized &&
                              e.target.value !== '' &&
                              nextNum !== (summary.monthlyLeaveDays ?? 0)
                            ) {
                              void handleInlineLeaveSave(emp, summary, e.target.value);
                            }
                          }}
                          className="w-16 text-center bg-white border border-amber-300 focus:border-amber-600 focus:ring-2 focus:ring-amber-500/20 rounded-lg px-2 py-1.5 font-mono font-bold text-amber-800 disabled:opacity-50"
                        />
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums text-[11px]">
                        <div className="text-emerald-700 font-bold">+{formatPKR(liveTotalBonuses)}</div>
                        <div className="text-rose-600 font-semibold">
                          -{formatPKR(liveTotalDed)}
                        </div>
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-black text-slate-900">
                        {formatPKR(effectiveNetSalary)}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-teal-700">
                        {formatPKR(paidAmount)}
                      </td>

                      <td className="py-3 px-3 text-right font-mono tabular-nums font-black text-emerald-700">
                        {formatPKR(liveRemainingPayable)}
                      </td>

                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={isMonthFinalized}
                            onClick={() => {
                              if (hasMinutesDraft) {
                                void handleInlineMinutesSave(emp, summary);
                              }
                              if (hasLeaveDraft) {
                                void handleInlineLeaveSave(emp, summary);
                              }
                              if (!hasMinutesDraft && !hasLeaveDraft) {
                                void handleInlineMinutesSave(emp, summary);
                              }
                            }}
                            className={`px-3 py-1.5 rounded-lg font-bold cursor-pointer disabled:opacity-50 ${
                              isDirty
                                ? 'bg-amber-600 hover:bg-amber-500 text-white shadow-xs'
                                : 'bg-blue-600 hover:bg-blue-500 text-white'
                            }`}
                          >
                            {isDirty ? 'Save' : 'Saved'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setInspectSummary(summary)}
                            className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                            title="View Full Salary Breakdown"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile Card Layout (< lg) */}
        <div className="lg:hidden divide-y divide-slate-200">
          {filteredRows.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No employees match the current filter.
            </div>
          ) : (
            filteredRows.map(({ emp, summary, paidAmount }) => {
              const cKey = `${emp.id}_${selectedMonth}`;
              const hasMinutesDraft = completedDrafts[cKey] !== undefined;
              const hasLeaveDraft = leaveDrafts[cKey] !== undefined;
              const hasDraft = hasMinutesDraft || hasLeaveDraft;
              const cVal = hasMinutesDraft ? completedDrafts[cKey] : String(summary.completedMinutes);
              const numericCompleted = Math.max(0, Math.round(Number(cVal) || 0));
              const lVal = hasLeaveDraft ? leaveDrafts[cKey] : String(summary.monthlyLeaveDays ?? 0);
              const numericLeaveDays = Math.max(0, Math.round(Number(lVal) || 0));

              const livePreview = calculateAutomaticExtraMinutesBonus(
                emp.monthlySalary,
                summary.targetMinutes,
                numericCompleted
              );
              const liveLeaveDed = hasLeaveDraft
                ? calculateMonthlyLeaveDeduction(
                    emp.monthlySalary,
                    numericLeaveDays,
                    state.settings,
                    state.salaryRules
                  )
                : (summary.leaveDeduction ?? 0);
              const liveTotalBonuses = livePreview.extraMinuteBonus;
              const liveMinutesDed = hasMinutesDraft
                ? livePreview.shortageSalaryReduction
                : (summary.minutesDeduction ?? livePreview.shortageSalaryReduction);
              const liveTotalDed = Math.round((liveLeaveDed + liveMinutesDed) * 100) / 100;
              const isDirty =
                (hasMinutesDraft && numericCompleted !== summary.completedMinutes) ||
                (hasLeaveDraft && numericLeaveDays !== (summary.monthlyLeaveDays ?? 0));
              const liveEstSalary = Math.max(
                0,
                Math.round((livePreview.earnedBasicSalary + livePreview.extraMinuteBonus - liveLeaveDed) * 100) / 100
              );
              const effectiveNetSalary = hasDraft
                ? liveEstSalary
                : (summary.finalRemainingSalary ?? summary.estimatedPayableSalary);
              const liveRemainingPayable = Math.max(
                0,
                Math.round((effectiveNetSalary - paidAmount) * 100) / 100
              );

              return (
                <div
                  key={emp.id}
                  className={`p-4 space-y-3 text-xs ${isDirty ? 'bg-amber-50/40' : 'bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-slate-900">{emp.name}</div>
                      <div className="text-[11px] font-mono text-slate-500">
                        {emp.id} · {summary.departmentName}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setInspectSummary(summary)}
                        className="p-2 rounded-lg bg-slate-100 text-slate-700 cursor-pointer"
                        title="View Salary Breakdown"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        disabled={isMonthFinalized}
                        onClick={() => {
                          if (hasMinutesDraft) {
                            void handleInlineMinutesSave(emp, summary);
                          }
                          if (hasLeaveDraft) {
                            void handleInlineLeaveSave(emp, summary);
                          }
                          if (!hasMinutesDraft && !hasLeaveDraft) {
                            void handleInlineMinutesSave(emp, summary);
                          }
                        }}
                        className={`px-3 py-2 rounded-lg font-bold cursor-pointer disabled:opacity-50 ${
                          isDirty ? 'bg-amber-600 text-white' : 'bg-blue-600 text-white'
                        }`}
                      >
                        {isDirty ? 'Save' : 'Saved'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Monthly Basic</span>
                      <strong className="font-mono text-slate-900">{formatPKR(emp.monthlySalary)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Target Minutes</span>
                      <div className="inline-flex items-center gap-1">
                        <strong className="font-mono text-slate-900">{summary.targetMinutes}m</strong>
                        {!isMonthFinalized && (
                          <button
                            type="button"
                            onClick={() => openMinutesModal(emp, summary)}
                            className="p-0.5 text-slate-500 hover:text-slate-800 cursor-pointer"
                            title="Edit Target Minutes"
                          >
                            <Edit3 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Short Minutes</span>
                      <strong
                        className={`font-mono ${
                          livePreview.shortageMinutes > 0 ? 'text-rose-600' : 'text-slate-600'
                        }`}
                      >
                        {livePreview.shortageMinutes}m
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Leave Days (excl. Sat/Sun)</span>
                      <strong
                        className={`font-mono ${
                          numericLeaveDays > 0 ? 'text-amber-700' : 'text-slate-600'
                        }`}
                      >
                        {numericLeaveDays}d (-{formatPKR(liveLeaveDed)})
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Bonus / Total Ded.</span>
                      <div className="font-mono font-semibold">
                        <span className="text-emerald-700">+{formatPKR(liveTotalBonuses)}</span>
                        <span className="text-slate-400"> / </span>
                        <span className="text-rose-600">-{formatPKR(liveTotalDed)}</span>
                      </div>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Final Salary</span>
                      <strong className="font-mono text-slate-900">{formatPKR(effectiveNetSalary)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Already Paid</span>
                      <strong className="font-mono text-teal-700">{formatPKR(paidAmount)}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-500 uppercase block">Remaining Payable</span>
                      <strong className="font-mono text-emerald-700">
                        {formatPKR(liveRemainingPayable)}
                      </strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        Leave Days (excl. Sat/Sun)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={23}
                        disabled={isMonthFinalized}
                        value={lVal}
                        onChange={(e) =>
                          setLeaveDrafts((prev) => ({ ...prev, [cKey]: e.target.value }))
                        }
                        onBlur={(e) => {
                          const nextNum = Math.max(0, Math.round(Number(e.target.value) || 0));
                          if (
                            !isMonthFinalized &&
                            e.target.value !== '' &&
                            nextNum !== (summary.monthlyLeaveDays ?? 0)
                          ) {
                            void handleInlineLeaveSave(emp, summary, e.target.value);
                          }
                        }}
                        className="w-full bg-white border border-amber-300 focus:border-amber-600 rounded-xl px-3 py-2.5 font-mono font-bold text-amber-800 text-sm disabled:opacity-50"
                      />
                    </div>
                    <div>
                      <label className="text-[11px] font-bold text-slate-700 block mb-1">
                        Completed Minutes
                      </label>
                      <input
                        type="number"
                        min={0}
                        disabled={isMonthFinalized}
                        value={cVal}
                        onChange={(e) =>
                          setCompletedDrafts((prev) => ({ ...prev, [cKey]: e.target.value }))
                        }
                        onBlur={(e) => {
                          const nextNum = Math.max(0, Math.round(Number(e.target.value) || 0));
                          if (
                            !isMonthFinalized &&
                            e.target.value !== '' &&
                            nextNum !== summary.completedMinutes
                          ) {
                            void handleInlineMinutesSave(emp, summary, e.target.value);
                          }
                        }}
                        className="w-full bg-white border border-blue-300 focus:border-blue-600 rounded-xl px-3 py-2.5 font-mono font-bold text-blue-700 text-sm disabled:opacity-50"
                      />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal: Edit Target & Monthly Completed Minutes */}
      {minutesModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base">Update Target &amp; Completed Minutes</h3>
                <p className="text-xs text-slate-500">
                  {minutesModalEmp.name} · {formatMonthName(selectedMonth)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMinutesModalEmp(null)}
                className="text-slate-400 hover:text-slate-700 font-bold cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveMinutesModal} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Monthly Target Minutes</label>
                <input
                  type="number"
                  required
                  min={0}
                  disabled={!isOwnerView}
                  value={minutesTargetDraft}
                  onChange={(e) => setMinutesTargetDraft(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-900 disabled:opacity-60"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Total Completed Minutes ({formatMonthName(selectedMonth)})
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  disabled={isMonthFinalized}
                  value={minutesCompletedDraft}
                  onChange={(e) => setMinutesCompletedDraft(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-blue-700 disabled:opacity-50"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Notes (Optional)</label>
                <input
                  type="text"
                  value={minutesNoteDraft}
                  onChange={(e) => setMinutesNoteDraft(e.target.value)}
                  placeholder="Optional internal note"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
                />
              </div>

              {(() => {
                const effectiveCompleted = Number(minutesCompletedDraft) || 0;
                const preview = calculateAutomaticExtraMinutesBonus(
                  minutesModalEmp.monthlySalary,
                  Number(minutesTargetDraft) || 0,
                  effectiveCompleted
                );
                return (
                  <div className="p-3.5 rounded-xl bg-emerald-50/80 border border-emerald-200 space-y-1.5 text-[11px]">
                    <div className="flex justify-between text-slate-700">
                      <span>Total Completed Minutes:</span>
                      <strong className="font-mono">{effectiveCompleted} min</strong>
                    </div>
                    <div className="flex justify-between text-slate-700">
                      <span>Per-Minute Rate (Basic ÷ Target):</span>
                      <strong className="font-mono">
                        {preview.perMinuteRate > 0 ? `Rs. ${preview.perMinuteRate.toFixed(2)}/m` : 'Rs. 0'}
                      </strong>
                    </div>
                    <div className="flex justify-between text-blue-800 font-semibold">
                      <span>Earned Basic Salary (Proportional):</span>
                      <strong className="font-mono">{formatPKR(preview.earnedBasicSalary)}</strong>
                    </div>
                    {preview.shortageMinutes > 0 && (
                      <div className="flex justify-between text-amber-700">
                        <span>Short Minutes ({preview.shortageMinutes}m short):</span>
                        <strong className="font-mono">-{formatPKR(preview.shortageSalaryReduction)}</strong>
                      </div>
                    )}
                    <div className="flex justify-between text-emerald-800">
                      <span>Extra Minutes (Completed − Target):</span>
                      <strong className="font-mono">+{preview.extraMinutes} min</strong>
                    </div>
                    <div className="flex justify-between pt-1.5 border-t border-emerald-200 font-bold text-emerald-900 text-xs">
                      <span>Automatic Extra-Minute Bonus:</span>
                      <span className="font-mono">+{formatPKR(preview.extraMinuteBonus)}</span>
                    </div>
                  </div>
                );
              })()}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setMinutesModalEmp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={minutesSaving || isMonthFinalized}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {minutesSaving ? 'Saving...' : 'Save & Recalculate'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Breakdown Inspector Modal */}
      {inspectSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="relative w-full max-w-4xl my-auto">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setInspectSummary(null)}
                className="p-2 rounded-full bg-slate-900 text-white hover:bg-slate-800 border border-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <LiveSalaryBreakdownCard
              summary={inspectSummary}
              onPrintPayslip={() => {
                setPreviewPayslip(inspectSummary);
                setInspectSummary(null);
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};

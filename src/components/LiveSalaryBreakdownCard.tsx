/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Printer } from 'lucide-react';
import { EmployeePayrollSummary } from '../types';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';

interface LiveSalaryBreakdownCardProps {
  summary: EmployeePayrollSummary;
  titlePrefix?: string;
  onPrintPayslip?: () => void;
  showStaffBadge?: boolean;
}

export const LiveSalaryBreakdownCard: React.FC<LiveSalaryBreakdownCardProps> = ({
  summary,
  titlePrefix,
  onPrintPayslip,
}) => {
  const leaveDays = summary.monthlyLeaveDays ?? 0;
  const leaveDeduction = summary.leaveDeduction ?? 0;
  const minutesDeduction = summary.minutesDeduction ?? summary.shortageSalaryReduction ?? 0;
  const extraMinuteBonus = summary.extraMinuteBonus ?? 0;
  const finalRemainingSalary = summary.finalRemainingSalary ?? summary.netPayableSalary;
  const paidAmount = summary.paidAmount ?? 0;
  const remainingBalance =
    summary.remainingPayableBalance ?? Math.max(0, finalRemainingSalary - paidAmount);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="bg-slate-900 text-white px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-400 font-mono">
            {summary.employeeCode} · {summary.departmentName}
          </p>
          <h3 className="text-lg font-bold text-white mt-0.5">
            {titlePrefix ? `${titlePrefix} · ` : ''}
            {summary.employeeName} — {formatMonthName(summary.month)}
          </h3>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-left sm:text-right">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400 block">
              Final Remaining Salary
            </span>
            <div className="text-2xl font-bold font-mono tabular-nums text-emerald-400">
              {formatPKR(finalRemainingSalary)}
            </div>
          </div>
          {onPrintPayslip && (
            <button
              type="button"
              onClick={onPrintPayslip}
              className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Payslip</span>
            </button>
          )}
        </div>
      </div>

      <div className="p-5 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-500 dark:text-slate-400 block">Basic Salary</span>
          <strong className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5 block">
            {formatPKR(summary.basicSalary)}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-500 dark:text-slate-400 block">Leave Days</span>
          <strong className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5 block">
            {leaveDays}d
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-500 dark:text-slate-400 block">Leave Deduction</span>
          <strong className="text-sm font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-0.5 block">
            {leaveDeduction > 0 ? `-${formatPKR(leaveDeduction)}` : formatPKR(0)}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-500 dark:text-slate-400 block">Monthly Minutes</span>
          <strong className="text-sm font-bold text-slate-900 dark:text-white font-mono tabular-nums mt-0.5 block">
            {summary.completedMinutes}/{summary.targetMinutes}m
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
          <span className="text-slate-500 dark:text-slate-400 block">Minutes Deduction</span>
          <strong className="text-sm font-bold text-rose-600 dark:text-rose-400 font-mono tabular-nums mt-0.5 block">
            {minutesDeduction > 0 ? `-${formatPKR(minutesDeduction)}` : formatPKR(0)}
          </strong>
        </div>
        <div className="p-3 rounded-xl bg-slate-900 text-white border border-slate-800">
          <span className="text-slate-400 block">Remaining Due</span>
          <strong className="text-sm font-bold font-mono tabular-nums text-emerald-400 mt-0.5 block">
            {formatPKR(remainingBalance)}
          </strong>
          {extraMinuteBonus > 0 && (
            <span className="text-[10px] text-emerald-300 font-mono tabular-nums block mt-0.5">
              +{formatPKR(extraMinuteBonus)} bonus
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

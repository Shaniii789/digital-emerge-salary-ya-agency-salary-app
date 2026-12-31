/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { X, Printer } from 'lucide-react';
import { EmployeePayrollSummary } from '../types';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';
import { useApp } from '../context/AppContext';

interface PrintablePayslipProps {
  summary: EmployeePayrollSummary;
  month: string;
  onClose: () => void;
}

export const PrintablePayslip: React.FC<PrintablePayslipProps> = ({ summary, month, onClose }) => {
  const { state } = useApp();
  const employee = state.employees.find((e) => e.id === summary.employeeId);

  const leaveDays = summary.monthlyLeaveDays ?? 0;
  const leaveDeduction = summary.leaveDeduction ?? 0;
  const minutesDeduction = summary.minutesDeduction ?? summary.shortageSalaryReduction ?? 0;
  const extraMinuteBonus = summary.extraMinuteBonus ?? 0;
  const finalRemainingSalary = summary.finalRemainingSalary ?? summary.netPayableSalary;
  const paidAmount = summary.paidAmount ?? 0;
  const remainingBalance =
    summary.remainingPayableBalance ?? Math.max(0, finalRemainingSalary - paidAmount);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-white text-slate-900 shadow-2xl overflow-hidden flex flex-col my-auto max-h-[92vh]">
        {/* Top Control Bar (Hidden on print) */}
        <div className="print:hidden flex items-center justify-between px-6 py-3.5 bg-slate-900 text-white border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-semibold uppercase tracking-wider text-emerald-400">
              Official Salary Slip
            </span>
            <span className="text-slate-500">·</span>
            <span className="text-slate-300 font-medium">{formatMonthName(month)}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Payslip Body */}
        <div className="p-6 sm:p-8 overflow-y-auto bg-white print:p-0 print:overflow-visible space-y-5">
          <div className="border-b-2 border-slate-900 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900">
                Digital Emerge Salary
              </h1>
              <p className="text-xs text-slate-500 mt-0.5">
                {state.settings.officeName || 'Monthly Salary Statement'} · Owner: {state.settings.ownerName}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="font-mono text-xs font-bold text-slate-800">
                PAYSLIP · {month}
              </p>
              <p className="text-xs text-slate-500 mt-0.5">
                {summary.staffType === 'dept_admin' ? 'Department Admin' : 'Employee'}
              </p>
            </div>
          </div>

          {/* Employee Info Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-3.5 bg-slate-50 rounded-xl px-4 border border-slate-200 text-xs">
            <div>
              <span className="text-slate-500 block">Name</span>
              <span className="font-bold text-slate-900 text-sm">{summary.employeeName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Employee ID</span>
              <span className="font-mono font-bold text-slate-900">{summary.employeeId}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Department</span>
              <span className="font-semibold text-slate-900">{summary.departmentName}</span>
            </div>
            <div>
              <span className="text-slate-500 block">Payment Method</span>
              <span className="font-semibold text-slate-900">
                {employee?.contact.paymentMethod || 'Bank Transfer'}
              </span>
            </div>
          </div>

          {/* Exact Two-Factor Salary Breakdown */}
          <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden text-sm">
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="font-semibold text-slate-900">Total Monthly Basic Salary</span>
              <span className="font-bold font-mono tabular-nums text-slate-900">
                {formatPKR(summary.basicSalary)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <span className="text-slate-700 font-medium">Monthly Leave Days</span>
                <span className="block text-xs text-slate-500">
                  Saturday and Sunday excluded
                </span>
              </div>
              <span className="font-semibold font-mono tabular-nums text-slate-900">
                {leaveDays} {leaveDays === 1 ? 'day' : 'days'}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-slate-50/70">
              <span className="text-slate-700 font-medium">Leave Salary Deduction</span>
              <span className="font-semibold font-mono tabular-nums text-rose-600">
                {leaveDeduction > 0 ? `-${formatPKR(leaveDeduction)}` : formatPKR(0)}
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3">
              <div>
                <span className="text-slate-700 font-medium">Total Monthly Minutes</span>
                <span className="block text-xs text-slate-500 font-mono tabular-nums">
                  Target {summary.targetMinutes}m · Short {summary.shortageMinutes}m
                  {summary.extraMinutes > 0 ? ` · Extra ${summary.extraMinutes}m` : ''}
                </span>
              </div>
              <span className="font-semibold font-mono tabular-nums text-slate-900">
                {summary.completedMinutes} / {summary.targetMinutes} min
              </span>
            </div>

            <div className="flex items-center justify-between px-4 py-3 bg-slate-50/70">
              <span className="text-slate-700 font-medium">Minutes Deduction</span>
              <span className="font-semibold font-mono tabular-nums text-rose-600">
                {minutesDeduction > 0 ? `-${formatPKR(minutesDeduction)}` : formatPKR(0)}
              </span>
            </div>

            {extraMinuteBonus > 0 && (
              <div className="flex items-center justify-between px-4 py-3 bg-emerald-50/60">
                <span className="text-emerald-800 font-medium">
                  Extra Minutes Bonus ({summary.extraMinutes}m)
                </span>
                <span className="font-semibold font-mono tabular-nums text-emerald-700">
                  +{formatPKR(extraMinuteBonus)}
                </span>
              </div>
            )}
          </div>

          {/* Final Remaining Salary Highlight */}
          <div className="p-5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-wider text-slate-400 font-semibold">
                Final Remaining Salary
              </p>
              <p className="text-xs text-slate-400 mt-0.5 font-mono tabular-nums">
                Paid {formatPKR(paidAmount)} · Balance Due {formatPKR(remainingBalance)}
              </p>
            </div>
            <p className="text-3xl font-bold font-mono tabular-nums text-emerald-400">
              {formatPKR(finalRemainingSalary)}
            </p>
          </div>

          {/* Signatures */}
          <div className="pt-8 border-t border-slate-200 grid grid-cols-2 gap-8 text-center text-xs text-slate-600">
            <div>
              <div className="border-b border-slate-300 w-36 mx-auto mb-2" />
              <span className="font-semibold text-slate-800">Owner Signature</span>
              <span className="block text-[10px] text-slate-400">{state.settings.ownerName}</span>
            </div>
            <div>
              <div className="border-b border-slate-300 w-36 mx-auto mb-2" />
              <span className="font-semibold text-slate-800">Employee Signature</span>
              <span className="block text-[10px] text-slate-400">{summary.employeeName}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

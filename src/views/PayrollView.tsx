/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Lock, Printer } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { SalaryManagementView } from './SalaryManagementView';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';
import { EmployeeAvatar } from '../components/EmployeeAvatar';

interface PayrollViewProps {
  onOpenAdvanceModal: () => void;
}

export const PayrollView: React.FC<PayrollViewProps> = ({ onOpenAdvanceModal }) => {
  const {
    state,
    userRole,
    selectedMonth,
    setSelectedMonth,
    monthlySummaries,
    setPreviewPayslip,
  } = useApp();

  if (userRole === 'owner') {
    return (
      <div className="pb-24">
        <SalaryManagementView onOpenAdvanceModal={onOpenAdvanceModal} />
      </div>
    );
  }

  // Admin: strictly read-only payroll view (cannot finalize, change rules, or record payments)
  if (userRole === 'admin') {
    const totalRemaining = monthlySummaries.reduce(
      (sum, s) => sum + (s.finalRemainingSalary ?? s.netPayableSalary),
      0
    );
    return (
      <div className="space-y-5 pb-24">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-lg font-bold text-slate-900">Payroll Summary</h1>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-semibold border border-slate-200">
                <Lock className="w-3 h-3" />
                Read-Only
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              {formatMonthName(selectedMonth)} · Total Remaining Payroll:{' '}
              <strong className="font-mono tabular-nums text-slate-900">
                {formatPKR(totalRemaining)}
              </strong>
            </p>
          </div>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
            aria-label="Select month"
            className="min-h-[42px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800"
          />
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Employee</th>
                <th className="px-4 py-3 font-semibold text-right">Basic</th>
                <th className="px-4 py-3 font-semibold text-right">Leave Ded.</th>
                <th className="px-4 py-3 font-semibold text-right">Minutes Ded.</th>
                <th className="px-4 py-3 font-semibold text-right">Final Salary</th>
                <th className="px-4 py-3 font-semibold text-right">Paid</th>
                <th className="px-4 py-3 font-semibold text-right">Due</th>
                <th className="px-4 py-3 font-semibold text-center">Slip</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {monthlySummaries.map((s) => {
                const emp = state.employees.find((e) => e.id === s.employeeId);
                const dept = state.departments.find((d) => d.id === s.departmentId);
                return (
                  <tr key={s.employeeId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5 min-w-[160px]">
                        <EmployeeAvatar
                          name={s.employeeName}
                          photoUrl={emp?.photoUrl}
                          color={dept?.color}
                          size="sm"
                        />
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">{s.employeeName}</div>
                          <div className="text-[10px] text-slate-500 truncate">{s.departmentName}</div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-800">
                      {formatPKR(s.basicSalary)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-600">
                      {s.leaveDeduction ? `-${formatPKR(s.leaveDeduction)}` : formatPKR(0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-rose-600">
                      {s.minutesDeduction ? `-${formatPKR(s.minutesDeduction)}` : formatPKR(0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-slate-900">
                      {formatPKR(s.finalRemainingSalary ?? s.netPayableSalary)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-emerald-700">
                      {formatPKR(s.paidAmount || 0)}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                      {formatPKR(s.remainingPayableBalance ?? s.finalRemainingSalary)}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => setPreviewPayslip(s)}
                        className="p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
                        title="View Payslip"
                      >
                        <Printer className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  return null;
};

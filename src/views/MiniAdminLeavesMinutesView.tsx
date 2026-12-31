/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Search,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatMonthName } from '../utils/dateUtils';
import { EmployeeAvatar } from '../components/EmployeeAvatar';

/**
 * Strictly non-salary Leaves & Minutes management view for Mini Admin.
 * Contains ZERO salary figures, deductions, bonuses, payments, or payroll calculations.
 */
export const MiniAdminLeavesMinutesView: React.FC = () => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    saveMonthlyMinutesBatch,
    saveMonthlyLeaveRecord,
  } = useApp();

  const [searchTerm, setSearchTerm] = useState('');
  const [completedDrafts, setCompletedDrafts] = useState<Record<string, string>>({});
  const [leaveDrafts, setLeaveDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const rows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return state.employees
      .filter((emp) => {
        if (!q) return true;
        return (
          emp.name.toLowerCase().includes(q) ||
          emp.id.toLowerCase().includes(q)
        );
      })
      .map((emp) => {
        const key = `${emp.id}_${selectedMonth}`;
        const dept = state.departments.find((d) => d.id === emp.departmentId);
        const targetMinutes = state.staffTargets?.[emp.id]?.targetMinutes ?? 0;
        const savedMinutes = state.monthlyMinutes?.[key]?.completedMinutes ?? 0;
        const savedLeaveDays = state.monthlyLeaves?.[key]?.leaveDays ?? 0;
        return { emp, dept, targetMinutes, savedMinutes, savedLeaveDays };
      });
  }, [state.employees, state.departments, state.staffTargets, state.monthlyMinutes, state.monthlyLeaves, selectedMonth, searchTerm]);

  const handleSaveRow = async (empId: string, savedMinutes: number, savedLeaveDays: number) => {
    setSavingId(empId);
    const nextMinutes =
      completedDrafts[empId] !== undefined
        ? Math.max(0, Math.round(Number(completedDrafts[empId]) || 0))
        : savedMinutes;
    const nextLeaves =
      leaveDrafts[empId] !== undefined
        ? Math.max(0, Math.min(31, Number(leaveDrafts[empId]) || 0))
        : savedLeaveDays;

    const minRes = await saveMonthlyMinutesBatch({
      employeeId: empId,
      month: selectedMonth,
      completedMinutes: nextMinutes,
    });
    const leaveRes = await saveMonthlyLeaveRecord({
      employeeId: empId,
      month: selectedMonth,
      leaveDays: nextLeaves,
    });
    setSavingId(null);

    if (minRes.success && leaveRes.success) {
      setCompletedDrafts((prev) => {
        const copy = { ...prev };
        delete copy[empId];
        return copy;
      });
      setLeaveDrafts((prev) => {
        const copy = { ...prev };
        delete copy[empId];
        return copy;
      });
      notify('success', 'Leave days and monthly minutes saved.');
    } else {
      notify('error', minRes.error || leaveRes.error || 'Could not save changes.');
    }
  };

  return (
    <div className="space-y-5 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900">Leaves &amp; Monthly Minutes</h1>
            <p className="text-xs text-slate-500">
              {formatMonthName(selectedMonth)} · Update extra leave days (Sat/Sun excluded) and total completed minutes.
            </p>
          </div>
        </div>

        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
          aria-label="Select month"
          className="min-h-[44px] px-3 rounded-xl bg-slate-50 border border-slate-200 text-sm font-semibold text-slate-800"
        />
      </div>

      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-semibold border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-3 text-slate-400" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search employee name or ID..."
            className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
      </div>

      <div className="space-y-3">
        {rows.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            No employees found.
          </div>
        ) : (
          rows.map(({ emp, dept, targetMinutes, savedMinutes, savedLeaveDays }) => {
            const draftMinVal = completedDrafts[emp.id] ?? String(savedMinutes);
            const draftLeaveVal = leaveDrafts[emp.id] ?? String(savedLeaveDays);
            const currentCompleted = Math.max(0, Math.round(Number(draftMinVal) || 0));
            const shortMins = Math.max(0, targetMinutes - currentCompleted);
            const isDirty =
              completedDrafts[emp.id] !== undefined || leaveDrafts[emp.id] !== undefined;

            return (
              <div
                key={emp.id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center gap-4"
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <EmployeeAvatar
                    name={emp.name}
                    photoUrl={emp.photoUrl}
                    color={dept?.color}
                    size="md"
                  />
                  <div className="min-w-0">
                    <h3 className="text-sm sm:text-base font-bold text-slate-900 truncate">
                      {emp.name}
                    </h3>
                    <p className="text-xs text-slate-500 truncate">
                      {emp.id}
                      {dept ? ` · ${dept.name}` : ''}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 lg:w-auto items-end">
                  <div>
                    <label className="text-[11px] font-medium text-slate-500 block mb-1">
                      Target (mins)
                    </label>
                    <div className="min-h-[40px] px-3 rounded-xl bg-slate-100 border border-slate-200 flex items-center text-sm font-bold font-mono tabular-nums text-slate-700">
                      {targetMinutes}
                    </div>
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-500 block mb-1">
                      Completed (mins)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={100000}
                      value={draftMinVal}
                      onChange={(e) =>
                        setCompletedDrafts((prev) => ({ ...prev, [emp.id]: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="text-[11px] font-medium text-slate-500 block mb-1">
                      Leave Days
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={31}
                      step="0.5"
                      value={draftLeaveVal}
                      onChange={(e) =>
                        setLeaveDrafts((prev) => ({ ...prev, [emp.id]: e.target.value }))
                      }
                      className="w-full min-h-[40px] px-3 rounded-xl bg-slate-50 border border-slate-300 text-sm font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <span className="text-[10px] font-semibold text-slate-500">
                      Short: <strong className={shortMins > 0 ? 'text-rose-600' : 'text-emerald-600'}>{shortMins}m</strong>
                    </span>
                    <button
                      type="button"
                      disabled={savingId === emp.id}
                      onClick={() => handleSaveRow(emp.id, savedMinutes, savedLeaveDays)}
                      className={`min-h-[40px] px-4 rounded-xl text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        isDirty
                          ? 'bg-blue-600 hover:bg-blue-500 text-white'
                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                      }`}
                    >
                      {savingId === emp.id ? 'Saving...' : 'Save'}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};

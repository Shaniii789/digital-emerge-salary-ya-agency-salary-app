/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Video,
  Edit2,
  Lock,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee, YouTubeProductionEntry, YouTubeScheduleOption } from '../types';
import { formatPKR } from '../utils/calculations';
import { calculateYouTubeProductivity, isYouTubeDepartment } from '../utils/youtubeCalculations';
import { formatMonthName, getTodayDateString } from '../utils/dateUtils';

interface YouTubeProductionManagementProps {
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
}

export const YouTubeProductionManagement: React.FC<YouTubeProductionManagementProps> = ({
  selectedMonth,
  setSelectedMonth,
}) => {
  const { state, addYouTubeProductionEntry, updateYouTubeEmployeeConfig } = useApp();

  const [logModalOpen, setLogModalOpen] = useState(false);
  const [configModalOpen, setConfigModalOpen] = useState(false);
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null);

  // Log / Edit Entry Form State
  const [reviewDate, setReviewDate] = useState(getTodayDateString());
  const [periodLabel, setPeriodLabel] = useState('Monthly Production Total');
  const [minutesInput, setMinutesInput] = useState<number>(150);
  const [entryNotes, setEntryNotes] = useState('');

  // Config Form State
  const [targetMinutesInput, setTargetMinutesInput] = useState<number>(150);
  const [scheduleOption, setScheduleOption] = useState<YouTubeScheduleOption>('monthly');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const youtubeEmployees = state.employees.filter((emp) => {
    const dept = state.departments.find((d) => d.id === emp.departmentId);
    return isYouTubeDepartment(emp.departmentId, dept?.name);
  });

  const monthLock = state.payrollLocks[selectedMonth];
  const isMonthLocked = monthLock && monthLock.status !== 'draft';

  const getSyncedSummary = (emp: Employee) => {
    const ytConfig = state.youtubeConfigs?.[emp.id];
    const staffTarget = state.staffTargets?.[emp.id]?.targetMinutes;
    const effectiveConfig =
      staffTarget && staffTarget > 0
        ? {
            employeeId: emp.id,
            targetMinutes: staffTarget,
            updateSchedule: ytConfig?.updateSchedule || ('monthly' as YouTubeScheduleOption),
            updatedAt: state.staffTargets?.[emp.id]?.updatedAt || ytConfig?.updatedAt || '',
          }
        : ytConfig;

    const monthlyRec = state.monthlyMinutes?.[`${emp.id}_${selectedMonth}`];
    if (monthlyRec) {
      const syntheticProd: Record<string, YouTubeProductionEntry> = {
        ...(state.youtubeProduction || {}),
        [`${emp.id}_${selectedMonth}`]: {
          id: `${emp.id}_${selectedMonth}`,
          employeeId: emp.id,
          month: selectedMonth,
          date: monthlyRec.updatedAt.slice(0, 10),
          periodLabel: 'Monthly Production Total',
          minutes: monthlyRec.completedMinutes,
          notes: monthlyRec.notes || '',
          createdAt: monthlyRec.updatedAt,
          createdBy: monthlyRec.updatedBy,
          updatedAt: monthlyRec.updatedAt,
          updatedBy: monthlyRec.updatedBy,
        },
      };
      return calculateYouTubeProductivity(emp, selectedMonth, syntheticProd, effectiveConfig);
    }

    return calculateYouTubeProductivity(emp, selectedMonth, state.youtubeProduction, effectiveConfig);
  };

  const openLogModal = (emp: Employee) => {
    if (isMonthLocked) {
      setFeedback({
        type: 'error',
        text: `Payroll for month ${selectedMonth} is locked as ${monthLock.status.toUpperCase()}. Please unlock or reopen the payroll in Settings / Payroll before editing completed minutes.`,
      });
      return;
    }

    setSelectedEmployee(emp);
    const summary = getSyncedSummary(emp);

    setReviewDate(getTodayDateString());
    setPeriodLabel(`Monthly Production Total (${formatMonthName(selectedMonth)})`);
    setMinutesInput(summary.completedMinutes > 0 ? summary.completedMinutes : 150);
    setEntryNotes('');
    setFeedback(null);
    setLogModalOpen(true);
  };

  const openConfigModal = (emp: Employee) => {
    setSelectedEmployee(emp);
    const ytConfig = state.youtubeConfigs?.[emp.id];
    const staffTarget = state.staffTargets?.[emp.id]?.targetMinutes;
    setTargetMinutesInput(staffTarget || ytConfig?.targetMinutes || 150);
    setScheduleOption(ytConfig?.updateSchedule || 'monthly');
    setFeedback(null);
    setConfigModalOpen(true);
  };

  const handleSaveLog = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;

    if (isMonthLocked) {
      setFeedback({
        type: 'error',
        text: `Payroll for month ${selectedMonth} is locked as ${monthLock.status.toUpperCase()}. Please unlock or reopen the payroll before changing values.`,
      });
      return;
    }

    const mins = Number(minutesInput);
    if (isNaN(mins) || mins < 0) {
      setFeedback({
        type: 'error',
        text: 'Please enter a valid completed production minutes value (0 or greater).',
      });
      return;
    }

    addYouTubeProductionEntry({
      employeeId: selectedEmployee.id,
      month: selectedMonth,
      date: reviewDate,
      periodLabel,
      minutes: mins,
      notes: entryNotes,
    });

    setFeedback({
      type: 'success',
      text: `Updated monthly completed minutes for ${selectedEmployee.name} (${formatMonthName(selectedMonth)}) to ${mins}m.`,
    });
    setLogModalOpen(false);
  };

  const handleSaveConfig = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmployee) return;

    const target = Number(targetMinutesInput);
    if (target <= 0) {
      setFeedback({
        type: 'error',
        text: 'Monthly target minutes must be greater than 0.',
      });
      return;
    }

    updateYouTubeEmployeeConfig({
      employeeId: selectedEmployee.id,
      targetMinutes: target,
      updateSchedule: scheduleOption,
    });

    setFeedback({
      type: 'success',
      text: `Updated monthly target minutes for ${selectedEmployee.name} to ${target}m.`,
    });
    setConfigModalOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Header & Month Selector */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Video className="w-5 h-5 text-red-600" />
            <h2 className="text-base font-bold text-slate-900">
              YouTube Automation Monthly Minutes & Productivity
            </h2>
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-50 text-red-700 border border-red-200">
              Exclusive Department
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Set and edit ONE monthly completed-minutes value per employee. Recalculates salary & bonus immediately without accumulating old entries.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-slate-700">Payroll Month:</span>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="bg-slate-50 border border-slate-300 text-slate-900 text-xs font-bold rounded-xl px-3 py-1.5 focus:outline-hidden"
          />
        </div>
      </div>

      {isMonthLocked && (
        <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-900 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-medium">
            <Lock className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Payroll for <strong>{formatMonthName(selectedMonth)}</strong> is currently locked as <strong>{monthLock.status.toUpperCase()}</strong>. Reopen payroll in Settings/Payroll if you need to edit completed minutes.
            </span>
          </div>
        </div>
      )}

      {feedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2 font-medium">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-slate-500 hover:text-slate-800 font-bold px-1.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {youtubeEmployees.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 space-y-3">
          <Video className="w-10 h-10 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-800 text-sm">No Employees in YouTube Automation Department</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Please assign employees to the "YouTube Automation" department in the Staff Directory to track production targets and salary productivity.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {youtubeEmployees.map((emp) => {
            const summary = getSyncedSummary(emp);

            return (
              <div
                key={emp.id}
                className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4"
              >
                {/* Employee Top Card */}
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-slate-900">{emp.name}</h3>
                      <span className="font-mono text-xs font-bold text-slate-500">{emp.id}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 capitalize">
                        Target: {summary.targetMinutes}m
                      </span>
                    </div>
                    <div className="flex items-center gap-3 mt-1 text-xs text-slate-500">
                      <span>Base Salary: <strong>{formatPKR(emp.monthlySalary)}</strong></span>
                      <span>·</span>
                      <span>Internal Rate: <strong className="font-mono text-slate-700">Rs. {summary.internalPerMinuteRate.toFixed(2)}/min</strong></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => openConfigModal(emp)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold border border-slate-200 transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Configure Target</span>
                    </button>

                    <button
                      onClick={() => openLogModal(emp)}
                      disabled={isMonthLocked}
                      className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-white text-xs font-bold shadow-sm transition-colors cursor-pointer ${
                        isMonthLocked
                          ? 'bg-slate-400 cursor-not-allowed'
                          : 'bg-red-600 hover:bg-red-500'
                      }`}
                    >
                      <Edit2 className="w-4 h-4" />
                      <span>{summary.completedMinutes > 0 ? 'Edit Monthly Minutes' : 'Set Monthly Minutes'}</span>
                    </button>
                  </div>
                </div>

                {/* Productivity Summary Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-2.5 text-center text-xs">
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-400 block uppercase font-semibold">Target Mins</span>
                    <span className="text-base font-black text-slate-900 font-mono">{summary.targetMinutes}m</span>
                    <span className="text-[10px] text-slate-500 block">Monthly Goal</span>
                  </div>

                  <div className="bg-red-50/80 p-3 rounded-xl border border-red-200">
                    <span className="text-[10px] text-red-600 block uppercase font-semibold">Completed Mins</span>
                    <span className="text-base font-black text-red-700 font-mono">{summary.completedMinutes}m</span>
                    <span className="text-[10px] text-red-600/80 block font-bold">
                      {summary.completedMinutes > 0 ? 'Monthly Value' : 'Not Set Yet'}
                    </span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-slate-500 block uppercase font-semibold">Remaining</span>
                    <span className="text-base font-black text-slate-800 font-mono">{summary.remainingMinutes}m</span>
                    <span className="text-[10px] text-slate-400 block">To reach 100%</span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-blue-600 block uppercase font-semibold">Completion %</span>
                    <span className="text-base font-black text-blue-700 font-mono">{summary.completionPercentage}%</span>
                    <span className="text-[10px] text-blue-600 block">Proportionate</span>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <span className="text-[10px] text-emerald-600 block uppercase font-semibold">Calculated Salary</span>
                    <span className="text-sm font-black text-emerald-700 font-mono">{formatPKR(summary.calculatedSalary)}</span>
                    <span className="text-[10px] text-emerald-600 block">Earned base</span>
                  </div>

                  <div className="bg-slate-900 text-white p-3 rounded-xl border border-slate-800">
                    <span className="text-[10px] text-amber-400 block uppercase font-semibold">Extra Bonus</span>
                    <span className="text-sm font-black text-amber-400 font-mono">+{formatPKR(summary.extraMinutesBonus)}</span>
                    <span className="text-[10px] text-slate-300 block">{summary.extraMinutes} extra mins</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Monthly Completed Minutes Modal */}
      {logModalOpen && selectedEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Edit Monthly Completed Minutes
                </h3>
                <span className="text-xs text-slate-500">
                  {selectedEmployee.name} · {formatMonthName(selectedMonth)}
                </span>
              </div>
              <button
                onClick={() => setLogModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveLog} className="mt-4 space-y-3.5 text-xs">
              <div className="p-3 bg-red-50 rounded-xl border border-red-100 text-red-900 text-[11px] leading-relaxed">
                Saving will set the monthly completed minutes for <strong>{formatMonthName(selectedMonth)}</strong> to the value entered below.
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Monthly Completed Minutes <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  value={minutesInput}
                  onChange={(e) => setMinutesInput(Number(e.target.value))}
                  placeholder="e.g. 150, 130, or 160"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 text-lg focus:outline-hidden focus:border-red-500"
                />
                <span className="text-[10px] text-slate-500 block mt-1">
                  Enter the exact completed minutes value. For example, entering 160 sets the monthly total to 160.
                </span>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Reason / Notes for Update</label>
                <textarea
                  rows={2}
                  placeholder="e.g. Corrected monthly production tally"
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLogModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold shadow-sm cursor-pointer"
                >
                  Save Monthly Minutes
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Configure Target Modal */}
      {configModalOpen && selectedEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base text-slate-900">
                  Configure Monthly Target Minutes
                </h3>
                <span className="text-xs text-slate-500">{selectedEmployee.name}</span>
              </div>
              <button
                onClick={() => setConfigModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveConfig} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Monthly Target Minutes <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="10"
                  step="5"
                  required
                  value={targetMinutesInput}
                  onChange={(e) => setTargetMinutesInput(Number(e.target.value))}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 text-base focus:outline-hidden focus:border-blue-500"
                />
                <span className="text-[10px] text-slate-500 block mt-1">
                  Default target: 150 minutes per month. Base salary is divided by target minutes to calculate internal per-minute rate.
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfigModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-sm cursor-pointer"
                >
                  Save Target
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

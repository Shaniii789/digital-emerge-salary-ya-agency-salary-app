/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee } from '../types';
import {
  formatMonthName,
  formatReadableDate,
  getDatesForMonth,
  getDayOfWeekShort,
  isWeekendDay,
} from '../utils/dateUtils';
import { EmployeeAvatar } from '../components/EmployeeAvatar';

interface MiniAdminEmployeeViewProps {
  employee: Employee;
  onBack: () => void;
}

/**
 * Strictly non-salary Level 2 employee view for Mini Admin.
 * Displays ONLY profile photo, name, ID/department, Monthly Leave Days (Sat/Sun excluded),
 * and Total Monthly Minutes (target read-only, completed editable).
 */
export const MiniAdminEmployeeView: React.FC<MiniAdminEmployeeViewProps> = ({
  employee,
  onBack,
}) => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    saveMonthlyLeaveRecord,
    saveMonthlyMinutesBatch,
  } = useApp();

  const dept = state.departments.find((d) => d.id === employee.departmentId);
  const monthKey = `${employee.id}_${selectedMonth}`;
  const leaveRecord = state.monthlyLeaves?.[monthKey];
  const minutesRecord = state.monthlyMinutes?.[monthKey];
  const targetRecord = state.staffTargets?.[employee.id];
  const targetMinutes = targetRecord?.targetMinutes ?? 0;

  const [leaveDaysDraft, setLeaveDaysDraft] = useState<string>(String(leaveRecord?.leaveDays ?? 0));
  const [leaveNotesDraft, setLeaveNotesDraft] = useState<string>(leaveRecord?.notes || '');
  const [selectedDates, setSelectedDates] = useState<string[]>(leaveRecord?.leaveDates || []);
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [savingLeave, setSavingLeave] = useState<boolean>(false);

  const [completedMinutesDraft, setCompletedMinutesDraft] = useState<string>(
    String(minutesRecord?.completedMinutes ?? 0)
  );
  const [minutesNotesDraft, setMinutesNotesDraft] = useState<string>(minutesRecord?.notes || '');
  const [savingMinutes, setSavingMinutes] = useState<boolean>(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setLeaveDaysDraft(String(leaveRecord?.leaveDays ?? 0));
    setLeaveNotesDraft(leaveRecord?.notes || '');
    setSelectedDates(leaveRecord?.leaveDates || []);
  }, [employee.id, selectedMonth, leaveRecord?.leaveDays, leaveRecord?.notes, leaveRecord?.leaveDates]);

  useEffect(() => {
    setCompletedMinutesDraft(String(minutesRecord?.completedMinutes ?? 0));
    setMinutesNotesDraft(minutesRecord?.notes || '');
  }, [employee.id, selectedMonth, minutesRecord?.completedMinutes, minutesRecord?.notes]);

  const monthDates = useMemo(() => getDatesForMonth(selectedMonth), [selectedMonth]);

  const completedNum = Math.max(0, Math.round(Number(completedMinutesDraft) || 0));
  const shortMinutes = Math.max(0, targetMinutes - completedNum);

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const toggleLeaveDate = (date: string) => {
    if (isWeekendDay(date)) return;
    setSelectedDates((prev) => {
      const next = prev.includes(date)
        ? prev.filter((d) => d !== date)
        : [...prev, date].sort();
      setLeaveDaysDraft(String(next.length));
      return next;
    });
  };

  const handleSaveLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingLeave(true);
    const parsedDays = Math.max(0, Math.min(31, Number(leaveDaysDraft) || 0));
    const useDates = selectedDates.length > 0 && Math.abs(selectedDates.length - parsedDays) < 0.01;
    const res = await saveMonthlyLeaveRecord({
      employeeId: employee.id,
      month: selectedMonth,
      leaveDays: useDates ? selectedDates.length : parsedDays,
      leaveDates: useDates ? selectedDates : undefined,
      notes: leaveNotesDraft.trim(),
    });
    setSavingLeave(false);
    if (res.success) {
      notify('success', 'Monthly leave days saved.');
    } else {
      notify('error', res.error || 'Could not save leave days.');
    }
  };

  const handleSaveMinutes = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingMinutes(true);
    const res = await saveMonthlyMinutesBatch({
      employeeId: employee.id,
      month: selectedMonth,
      completedMinutes: completedNum,
      notes: minutesNotesDraft.trim(),
    });
    setSavingMinutes(false);
    if (res.success) {
      notify('success', 'Monthly minutes saved.');
    } else {
      notify('error', res.error || 'Could not save monthly minutes.');
    }
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Employees</span>
        </button>

        <input
          type="month"
          value={selectedMonth}
          onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
          aria-label="Select month"
          className="min-h-[44px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800"
        />
      </div>

      {/* Feedback */}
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

      {/* Profile Card (Name & Photo Only) */}
      <div className="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 flex flex-col sm:flex-row items-center sm:items-start gap-6">
        <EmployeeAvatar
          name={employee.name}
          photoUrl={employee.photoUrl}
          color={dept?.color}
          size="xl"
        />
        <div className="text-center sm:text-left min-w-0 flex-1">
          <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight truncate">
            {employee.name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {employee.id}
            {dept ? ` · ${dept.name}` : ''}
          </p>
          <p className="text-xs text-slate-400 mt-2">
            Managing {formatMonthName(selectedMonth)} leave days and monthly completed minutes.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Leave Days (Sat/Sun Excluded) */}
        <form
          onSubmit={handleSaveLeave}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
              <Calendar className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Monthly Chuttiyan</h3>
              <p className="text-xs text-slate-500">Saturday &amp; Sunday are automatically excluded.</p>
              {leaveRecord?.updatedAt && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Updated by {leaveRecord.updatedBy || 'Mini Admin'} ·{' '}
                  {new Date(leaveRecord.updatedAt).toLocaleString()}
                </p>
              )}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Extra Chuttiyan ({formatMonthName(selectedMonth)})
            </label>
            <input
              type="number"
              min={0}
              max={31}
              step="0.5"
              value={leaveDaysDraft}
              onChange={(e) => {
                setLeaveDaysDraft(e.target.value);
                setSelectedDates([]);
              }}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <button
              type="button"
              onClick={() => setShowDatePicker((v) => !v)}
              className="text-xs font-semibold text-blue-600 hover:underline cursor-pointer"
            >
              {showDatePicker ? 'Hide Weekday Calendar' : 'Pick Specific Weekday Dates'}
            </button>

            {showDatePicker && (
              <div className="mt-3 p-3 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-7 gap-1">
                {monthDates.map((d) => {
                  const weekend = isWeekendDay(d);
                  const active = selectedDates.includes(d);
                  const dayNum = Number(d.slice(-2));
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={weekend}
                      onClick={() => toggleLeaveDate(d)}
                      title={`${formatReadableDate(d)}${weekend ? ' (Weekend excluded)' : ''}`}
                      className={`h-9 rounded-lg text-xs font-semibold flex flex-col items-center justify-center leading-none transition-colors ${
                        weekend
                          ? 'bg-slate-200/70 text-slate-400 cursor-not-allowed'
                          : active
                          ? 'bg-amber-600 text-white cursor-pointer'
                          : 'bg-white border border-slate-200 text-slate-700 hover:border-blue-400 cursor-pointer'
                      }`}
                    >
                      <span>{dayNum}</span>
                      <span className="text-[8px] opacity-70">{getDayOfWeekShort(d).slice(0, 2)}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Notes (optional)</label>
            <input
              type="text"
              value={leaveNotesDraft}
              onChange={(e) => setLeaveNotesDraft(e.target.value)}
              placeholder="e.g. Family leave"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={savingLeave}
            className="w-full min-h-[46px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {savingLeave ? 'Saving...' : 'Save Monthly Chuttiyan'}
          </button>
        </form>

        {/* Total Monthly Minutes */}
        <form
          onSubmit={handleSaveMinutes}
          className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0">
              <Clock className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Total Monthly Minutes</h3>
              <p className="text-xs text-slate-500">Update completed minutes for {formatMonthName(selectedMonth)}.</p>
              {minutesRecord?.updatedAt && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Updated by {minutesRecord.updatedBy || 'Mini Admin'} ·{' '}
                  {new Date(minutesRecord.updatedAt).toLocaleString()}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-medium text-slate-500">Monthly Target</p>
              <p className="text-lg font-bold font-mono tabular-nums text-slate-900 mt-0.5">
                {targetMinutes} mins
              </p>
            </div>
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
              <p className="text-[11px] font-medium text-slate-500">Short Minutes</p>
              <p className={`text-lg font-bold font-mono tabular-nums mt-0.5 ${shortMinutes > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                {shortMinutes} mins
              </p>
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">
              Completed Minutes
            </label>
            <input
              type="number"
              min={0}
              max={100000}
              value={completedMinutesDraft}
              onChange={(e) => setCompletedMinutesDraft(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-base font-bold font-mono tabular-nums text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-700 block mb-1.5">Notes (optional)</label>
            <input
              type="text"
              value={minutesNotesDraft}
              onChange={(e) => setMinutesNotesDraft(e.target.value)}
              placeholder="e.g. Verified completed minutes"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <button
            type="submit"
            disabled={savingMinutes}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
          >
            {savingMinutes ? 'Saving...' : 'Save Monthly Minutes'}
          </button>
        </form>
      </div>
    </div>
  );
};

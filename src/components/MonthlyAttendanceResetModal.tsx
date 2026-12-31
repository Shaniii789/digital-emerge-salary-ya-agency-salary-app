/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CalendarDays,
  CheckCircle2,
  History,
  Lock,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  buildMonthlyAttendanceArchive,
  filterOutMonthSpecialWorkingDates,
} from '../utils/attendanceArchive';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';

interface MonthlyAttendanceResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialMonth?: string;
  onOpenHistory?: () => void;
  onResetSuccess?: (result: { month: string; deletedCount: number; archiveId: string }) => void;
}

export const MonthlyAttendanceResetModal: React.FC<MonthlyAttendanceResetModalProps> = ({
  isOpen,
  onClose,
  initialMonth,
  onOpenHistory,
  onResetSuccess,
}) => {
  const { state, userRole, currentUser, selectedMonth, resetMonthlyAttendance } = useApp();

  const [targetMonth, setTargetMonth] = useState<string>(initialMonth || selectedMonth);
  const [step, setStep] = useState<1 | 2 | 'done'>(1);
  const [reason, setReason] = useState<string>('');
  const [confirmText, setConfirmText] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [doneResult, setDoneResult] = useState<{
    month: string;
    deletedCount: number;
    archiveId: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setTargetMonth(initialMonth || selectedMonth);
      setStep(1);
      setReason('');
      setConfirmText('');
      setSubmitting(false);
      setErrorMsg('');
      setDoneResult(null);
    }
  }, [isOpen, initialMonth, selectedMonth]);

  const monthRecords = useMemo(() => {
    const prefix = `${targetMonth}-`;
    return Object.values(state.attendance || {}).filter(
      (rec) => rec && rec.date && rec.date.startsWith(prefix) && rec.status !== 'not_marked'
    );
  }, [state.attendance, targetMonth]);

  const { clearedDates } = useMemo(
    () => filterOutMonthSpecialWorkingDates(state.specialWorkingDates, targetMonth),
    [state.specialWorkingDates, targetMonth]
  );

  const previewArchive = useMemo(() => {
    return buildMonthlyAttendanceArchive({
      month: targetMonth,
      archivedBy: state.settings.ownerName || 'Owner',
      archivedByUid: currentUser?.uid || 'owner',
      reason: reason || `Monthly reset preview for ${targetMonth}`,
      records: monthRecords,
      employees: state.employees,
      departments: state.departments,
      specialWorkingDatesCleared: clearedDates,
      archiveId: `preview_${targetMonth}`,
    });
  }, [
    targetMonth,
    monthRecords,
    state.employees,
    state.departments,
    clearedDates,
    state.settings.ownerName,
    currentUser?.uid,
    reason,
  ]);

  if (!isOpen || userRole !== 'owner') {
    return null;
  }

  const monthLock = state.payrollLocks?.[targetMonth];
  const isMonthLocked = Boolean(
    monthLock && (monthLock.isFinalized || monthLock.status !== 'draft')
  );

  const handleConfirmReset = async () => {
    if (isMonthLocked) {
      setErrorMsg(
        `Payroll for ${formatMonthName(targetMonth)} is finalized. Reopen the month in Payroll Console first.`
      );
      return;
    }
    if (confirmText.trim().toUpperCase() !== 'RESET') {
      setErrorMsg('Please type RESET in the confirmation box to proceed.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    const res = await resetMonthlyAttendance(targetMonth, reason.trim());
    setSubmitting(false);

    if (res.success) {
      const payload = {
        month: targetMonth,
        deletedCount: res.deletedCount ?? monthRecords.length,
        archiveId: res.archiveId || '',
      };
      setDoneResult(payload);
      setStep('done');
      onResetSuccess?.(payload);
    } else {
      setErrorMsg(res.error || 'Could not reset monthly attendance.');
    }
  };

  const workedHoursText = `${Math.floor(previewArchive.summaryTotals.totalWorkedMinutes / 60)}h ${
    previewArchive.summaryTotals.totalWorkedMinutes % 60
  }m`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">
                Reset Monthly Attendance (Owner Only)
              </h3>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Archive completed month logs and start a clean attendance period
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'done' && doneResult ? (
            <div className="space-y-4 py-2">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-sm font-black text-emerald-900">
                    Monthly Attendance Archived &amp; Reset Successfully
                  </h4>
                  <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                    <strong>{doneResult.deletedCount}</strong> attendance record(s) for{' '}
                    <strong>{formatMonthName(doneResult.month)}</strong> were archived and cleared.
                    All workers, admins, accounts, departments, basic salaries, monthly minutes,
                    and other months remain completely intact.
                  </p>
                  {doneResult.archiveId && (
                    <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-emerald-200 text-[11px] font-mono text-emerald-800">
                      <Archive className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Archive ID: {doneResult.archiveId}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                {onOpenHistory && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenHistory();
                    }}
                    className="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <History className="w-4 h-4" />
                    <span>View Attendance History</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Active Month Selection */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                    Selected Attendance Month
                  </label>
                  <div className="text-sm font-black text-slate-900 flex items-center gap-1.5 mt-0.5">
                    <CalendarDays className="w-4 h-4 text-blue-600" />
                    <span>{formatMonthName(targetMonth)}</span>
                    <span className="text-xs font-mono text-slate-500">({targetMonth})</span>
                  </div>
                </div>

                <div>
                  <input
                    type="month"
                    disabled={step === 2 || submitting}
                    value={targetMonth}
                    onChange={(e) => {
                      setTargetMonth(e.target.value);
                      setErrorMsg('');
                    }}
                    className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 font-bold text-slate-900 focus:outline-hidden focus:border-blue-500 disabled:opacity-60"
                  />
                </div>
              </div>

              {isMonthLocked && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-amber-900">
                      Month Payroll Is Finalized ({monthLock?.status?.toUpperCase()})
                    </strong>
                    <p className="mt-0.5 text-amber-800">
                      To protect finalized monthly salary snapshots, attendance reset is locked for{' '}
                      {formatMonthName(targetMonth)}. Reopen the month in Payroll Console first if
                      you genuinely need to reset its attendance.
                    </p>
                  </div>
                </div>
              )}

              {/* Quantitative Snapshot Preview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Records to Archive
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {previewArchive.recordCount}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Staff Affected
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {previewArchive.totalStaffAffected}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Worked / Late Mins
                  </span>
                  <span className="text-sm font-black text-slate-900 font-mono">
                    {workedHoursText} · {previewArchive.summaryTotals.totalActualLateMinutes}m
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Att. Deductions
                  </span>
                  <span className="text-sm font-black text-rose-600 font-mono">
                    {formatPKR(previewArchive.summaryTotals.totalAttendanceDeductions)}
                  </span>
                </div>
              </div>

              {/* Impact Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5">
                  <div className="font-bold text-rose-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Will Be Archived &amp; Reset ({formatMonthName(targetMonth)})</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-rose-900 list-disc ml-4">
                    <li>Daily check-in / check-out records for {formatMonthName(targetMonth)}</li>
                    <li>Monthly attendance days (Present, Absent, Late, Half Day, Leaves)</li>
                    <li>Late arrival counts &amp; late minutes calculations</li>
                    <li>Attendance working hours, overtime &amp; attendance deductions</li>
                    {clearedDates.length > 0 && (
                      <li>{clearedDates.length} special working date override(s) in {targetMonth}</li>
                    )}
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Always Preserved (Never Deleted)</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-emerald-900 list-disc ml-4">
                    <li>All Workers, Department Admins, Owner account &amp; logins</li>
                    <li>All 4 Departments, roles, permissions &amp; office settings</li>
                    <li>Basic salaries, bonuses, adjustments &amp; salary payments</li>
                    <li>Monthly target &amp; completed minutes + other months&apos; attendance</li>
                    <li>Full copy saved to Monthly Attendance History before reset</li>
                  </ul>
                </div>
              </div>

              {/* Optional Reason */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Archive Note / Reset Reason (Optional)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  disabled={step === 2 || submitting}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Closing current cycle and starting new attendance month"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-hidden focus:border-blue-500 disabled:opacity-60"
                />
              </div>

              {step === 1 ? (
                <div className="pt-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isMonthLocked}
                    onClick={() => {
                      setErrorMsg('');
                      setConfirmText('');
                      setStep(2);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Archive className="w-4 h-4" />
                    <span>Continue to Final Confirmation</span>
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-black text-rose-950 text-sm">
                        Second Confirmation Required
                      </h4>
                      <p className="text-xs text-rose-900 mt-0.5 leading-relaxed">
                        Type <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-200">RESET</strong>{' '}
                        below to archive{' '}
                        <strong>{previewArchive.recordCount}</strong> record(s) into Monthly
                        Attendance History and reset{' '}
                        <strong>{formatMonthName(targetMonth)}</strong> attendance to zero.
                      </p>
                    </div>
                  </div>

                  <input
                    type="text"
                    autoFocus
                    disabled={submitting}
                    value={confirmText}
                    onChange={(e) => setConfirmText(e.target.value)}
                    placeholder="Type RESET to confirm"
                    className="w-full bg-white border-2 border-rose-300 focus:border-rose-500 rounded-xl px-3 py-2 font-mono font-black text-slate-900 uppercase tracking-wider focus:outline-hidden"
                  />

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setStep(1);
                        setConfirmText('');
                        setErrorMsg('');
                      }}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting || confirmText.trim().toUpperCase() !== 'RESET'}
                      onClick={handleConfirmReset}
                      className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/20 cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Archiving &amp; Resetting...</span>
                        </>
                      ) : (
                        <>
                          <RotateCcw className="w-4 h-4" />
                          <span>Confirm &amp; Reset {formatMonthName(targetMonth)}</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

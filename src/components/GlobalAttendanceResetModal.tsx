/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  History,
  Info,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { computeGlobalAttendancePreviewStats } from '../utils/attendanceArchive';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';

interface GlobalAttendanceResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHistory?: () => void;
  onResetSuccess?: (result: {
    deletedCount: number;
    archivedMonths: string[];
    archiveIds: string[];
  }) => void;
}

export const GlobalAttendanceResetModal: React.FC<GlobalAttendanceResetModalProps> = ({
  isOpen,
  onClose,
  onOpenHistory,
  onResetSuccess,
}) => {
  const { state, userRole, resetAllAttendance } = useApp();

  const [step, setStep] = useState<1 | 2 | 'done'>(1);
  const [reason, setReason] = useState<string>('Clearing test attendance records to start fresh');
  const [acknowledged, setAcknowledged] = useState<boolean>(false);
  const [confirmText, setConfirmText] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [doneResult, setDoneResult] = useState<{
    deletedCount: number;
    archivedMonths: string[];
    archiveIds: string[];
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setReason('Clearing test attendance records to start fresh');
      setAcknowledged(false);
      setConfirmText('');
      setSubmitting(false);
      setErrorMsg('');
      setDoneResult(null);
    }
  }, [isOpen]);

  const previewStats = useMemo(
    () => computeGlobalAttendancePreviewStats(state.attendance, state.specialWorkingDates),
    [state.attendance, state.specialWorkingDates]
  );

  const finalizedMonths = useMemo(() => {
    return Object.entries(state.payrollLocks || {})
      .filter(([, lock]) => Boolean(lock && (lock.isFinalized || lock.status !== 'draft')))
      .map(([month]) => month)
      .sort();
  }, [state.payrollLocks]);

  if (!isOpen || userRole !== 'owner') {
    return null;
  }

  const isConfirmPhraseValid = confirmText.trim().toUpperCase() === 'RESET ALL';

  const handleConfirmResetAll = async () => {
    if (!acknowledged) {
      setErrorMsg('Please check the acknowledgment box before continuing.');
      return;
    }
    if (!isConfirmPhraseValid) {
      setErrorMsg('Please type RESET ALL in the confirmation field to proceed.');
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    const res = await resetAllAttendance(reason.trim());
    setSubmitting(false);

    if (res.success) {
      const payload = {
        deletedCount: res.deletedCount ?? previewStats.rawRecordCount,
        archivedMonths: res.archivedMonths || [],
        archiveIds: res.archiveIds || [],
      };
      setDoneResult(payload);
      setStep('done');
      onResetSuccess?.(payload);
    } else {
      setErrorMsg(res.error || 'Could not reset all attendance records.');
    }
  };

  const workedHoursText = `${Math.floor(previewStats.totalWorkedMinutes / 60)}h ${
    previewStats.totalWorkedMinutes % 60
  }m`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-xl rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-rose-950 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/25 border border-rose-400/40 text-rose-200 flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">
                Reset All Attendance (Owner Only)
              </h3>
              <p className="text-[11px] text-rose-200 mt-0.5">
                Clear all existing test attendance across all dates &amp; start fresh at zero
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-rose-900/70 hover:bg-rose-800 text-rose-100 flex items-center justify-center cursor-pointer disabled:opacity-50"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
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
                    All Attendance Cleared — Fresh Period Ready
                  </h4>
                  <p className="text-xs text-emerald-800 mt-1 leading-relaxed">
                    <strong>{doneResult.deletedCount}</strong> attendance record(s) across{' '}
                    <strong>{doneResult.archivedMonths.length}</strong> month(s) were backed up
                    and cleared. All attendance totals (Present, Absent, Late, Half-Day, Leave,
                    Overtime, Worked Hours &amp; Late Minutes) are now reset to{' '}
                    <strong>0</strong> for every employee across all {state.departments.length}{' '}
                    departments.
                  </p>
                  <p className="text-[11px] text-emerald-700 mt-1.5 font-medium">
                    Employees, Admins, Owner account, Departments, Salary Settings, Payments,
                    Adjustments, and Monthly Minutes were completely preserved.
                  </p>
                  {doneResult.archiveIds.length > 0 && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {doneResult.archiveIds.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800"
                        >
                          <Archive className="w-3 h-3 text-emerald-600" />
                          <span>{id}</span>
                        </span>
                      ))}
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
              {/* High-visibility Warning Banner */}
              <div className="p-3.5 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-950 flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="block text-rose-900 text-xs">
                    Warning: Clears ALL Existing Attendance Records Across All Dates &amp; Months
                  </strong>
                  <p className="mt-1 text-rose-800 leading-relaxed">
                    Use this when clearing test attendance data to begin with a clean slate. An
                    immutable backup copy of every month&apos;s attendance is archived automatically
                    in Attendance History before deletion.
                  </p>
                </div>
              </div>

              {finalizedMonths.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-start gap-2">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed">
                    <strong>Finalized Payroll Notice:</strong> Month(s){' '}
                    {finalizedMonths.map(formatMonthName).join(', ')} have finalized payroll
                    snapshots. Those financial payroll records and payments will NOT be deleted or
                    modified while attendance logs are cleared.
                  </p>
                </div>
              )}

              {/* Global Snapshot Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Total Records
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {previewStats.totalRecords}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {previewStats.distinctMonths.length} month(s)
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Staff With Logs
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {previewStats.staffAffected}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    of {state.employees.length} total staff
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Worked / Late / OT
                  </span>
                  <span className="text-sm font-black text-slate-900 font-mono block mt-0.5">
                    {workedHoursText}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    Late {previewStats.totalActualLateMinutes}m · OT {previewStats.totalOvertimeMinutes}m
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Status Mix
                  </span>
                  <span className="text-[11px] font-bold text-slate-800 block mt-0.5">
                    P:{previewStats.presentDays} · A:{previewStats.absentDays} · L:{previewStats.lateDays}
                  </span>
                  <span className="text-[10px] text-rose-600 font-mono font-semibold block">
                    Ded: {formatPKR(previewStats.totalAttendanceDeductions)}
                  </span>
                </div>
              </div>

              {/* Impact Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5">
                  <div className="font-bold text-rose-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Will Be Archived &amp; Reset to Zero</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-rose-900 list-disc ml-4">
                    <li>All existing test attendance records across all dates &amp; months</li>
                    <li>Present, Absent, Late, Half-Day &amp; Leave day totals</li>
                    <li>Check-in/out times, working hours &amp; overtime counters</li>
                    <li>Late arrival counts, late minutes &amp; attendance deductions</li>
                    <li>
                      {previewStats.specialDatesCount > 0
                        ? `${previewStats.specialDatesCount} special working day override(s)`
                        : 'Any special working day overrides'}
                    </li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Always Preserved (Untouched)</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-emerald-900 list-disc ml-4">
                    <li>All Worker &amp; Dept Admin accounts, names, IDs &amp; permissions</li>
                    <li>Owner account &amp; authentication credentials</li>
                    <li>All {state.departments.length} Departments &amp; staff assignments</li>
                    <li>Basic salaries, target/completed minutes &amp; salary rules</li>
                    <li>Payroll records, salary payments, bonuses &amp; app settings</li>
                  </ul>
                </div>
              </div>

              {/* Reason */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Backup Archive Note (Optional)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  disabled={step === 2 || submitting}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Clearing test attendance records before live launch"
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
                    onClick={() => {
                      setErrorMsg('');
                      setAcknowledged(false);
                      setConfirmText('');
                      setStep(2);
                    }}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Proceed to Final Confirmation</span>
                  </button>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="font-black text-rose-950 text-sm">
                        Explicit Owner Confirmation Required
                      </h4>
                      <p className="text-xs text-rose-900 mt-0.5 leading-relaxed">
                        This will archive and remove all{' '}
                        <strong>{previewStats.totalRecords}</strong> existing attendance log(s) and
                        start a fresh attendance period at zero for all employees.
                      </p>
                    </div>
                  </div>

                  <label className="flex items-start gap-2 p-2.5 rounded-xl bg-white border border-rose-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={acknowledged}
                      disabled={submitting}
                      onChange={(e) => setAcknowledged(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-rose-300 text-rose-600 focus:ring-rose-500 cursor-pointer"
                    />
                    <span className="text-[11px] font-semibold text-slate-800">
                      I confirm I want to clear all existing test attendance records and start
                      fresh with zero attendance, without touching staff accounts or salaries.
                    </span>
                  </label>

                  <div>
                    <label className="text-[11px] font-bold text-rose-900 block mb-1">
                      Type{' '}
                      <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-200">
                        RESET ALL
                      </strong>{' '}
                      to confirm:
                    </label>
                    <input
                      type="text"
                      autoFocus
                      disabled={submitting}
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="Type RESET ALL"
                      className="w-full bg-white border-2 border-rose-300 focus:border-rose-500 rounded-xl px-3 py-2 font-mono font-black text-slate-900 uppercase tracking-wider focus:outline-hidden"
                    />
                  </div>

                  <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() => {
                        setStep(1);
                        setAcknowledged(false);
                        setConfirmText('');
                        setErrorMsg('');
                      }}
                      className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={submitting || !acknowledged || !isConfirmPhraseValid}
                      onClick={handleConfirmResetAll}
                      className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-rose-700/20 cursor-pointer disabled:opacity-50"
                    >
                      {submitting ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" />
                          <span>Backing Up &amp; Clearing Attendance...</span>
                        </>
                      ) : (
                        <>
                          <Trash2 className="w-4 h-4" />
                          <span>Confirm &amp; Reset All Attendance</span>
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

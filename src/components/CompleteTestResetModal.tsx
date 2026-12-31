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
  Info,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { CompleteTestResetVerification } from '../services/firestoreSyncService';
import { computeCompleteTestDataPreviewStats } from '../utils/attendanceArchive';
import { formatPKR } from '../utils/calculations';
import { formatMonthName } from '../utils/dateUtils';

interface CompleteTestResetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenHistory?: () => void;
  onResetSuccess?: (result: {
    targetNewMonth: string;
    attendanceDeletedCount: number;
    payrollClearedCount: number;
    preservedPaymentsCount: number;
    payrollArchiveId?: string;
  }) => void;
}

export const CompleteTestResetModal: React.FC<CompleteTestResetModalProps> = ({
  isOpen,
  onClose,
  onOpenHistory,
  onResetSuccess,
}) => {
  const { state, userRole, verifyAndCreateTestResetArchives, resetCompleteTestData } = useApp();

  const [step, setStep] = useState<1 | 2 | 'done'>(1);
  const [targetNewMonth, setTargetNewMonth] = useState<string>('2026-12');
  const [reason, setReason] = useState<string>(
    'Previous Testing Period cleared to start fresh monthly cycle from December 2026'
  );
  const [acknowledged, setAcknowledged] = useState<boolean>(false);
  const [confirmText, setConfirmText] = useState<string>('');
  const [verifyingArchives, setVerifyingArchives] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [verifiedArchives, setVerifiedArchives] = useState<{
    attendanceArchiveIds: string[];
    payrollArchiveId: string;
    createdCount: number;
    reusedCount: number;
    archivedMonths: string[];
    preservedPaymentsCount: number;
    preservedPaymentsTotal: number;
  } | null>(null);
  const [doneResult, setDoneResult] = useState<{
    targetNewMonth: string;
    attendanceDeletedCount: number;
    payrollClearedCount: number;
    attendanceArchiveIds: string[];
    payrollArchiveId?: string;
    preservedPaymentsCount: number;
    preservedPaymentsTotal: number;
    verification?: CompleteTestResetVerification;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setTargetNewMonth('2026-12');
      setReason('Previous Testing Period cleared to start fresh monthly cycle from December 2026');
      setAcknowledged(false);
      setConfirmText('');
      setVerifyingArchives(false);
      setSubmitting(false);
      setErrorMsg('');
      setVerifiedArchives(null);
      setDoneResult(null);
    }
  }, [isOpen]);

  const preview = useMemo(
    () =>
      computeCompleteTestDataPreviewStats({
        attendance: state.attendance,
        specialWorkingDates: state.specialWorkingDates,
        adjustments: state.adjustments,
        monthlyMinutes: state.monthlyMinutes,
        youtubeProduction: state.youtubeProduction,
        payrollLocks: state.payrollLocks,
        payrollSnapshots: state.payrollSnapshots,
        employeeSnapshots: state.employeeSnapshots,
        salaryChangeRequests: state.salaryChangeRequests,
        salaryRequestNotes: state.salaryRequestNotes,
        salaryPayments: state.salaryPayments,
        employeesCount: state.employees.length,
        departmentsCount: state.departments.length,
      }),
    [state]
  );

  if (!isOpen || userRole !== 'owner') {
    return null;
  }

  const requiredPhrase = 'START DEC 2026';
  const isConfirmPhraseValid = confirmText.trim().toUpperCase() === requiredPhrase;

  const totalPayrollEntriesToClear =
    preview.adjustmentsCount +
    preview.monthlyMinutesCount +
    preview.youtubeProductionCount +
    preview.payrollLocksCount +
    preview.payrollSnapshotsCount +
    preview.employeeSnapshotsCount +
    preview.salaryChangeRequestsCount +
    preview.salaryRequestNotesCount;

  const handleVerifyAndCreateArchives = async () => {
    if (!/^\d{4}-\d{2}$/.test(targetNewMonth)) {
      setErrorMsg('Select a valid starting month (YYYY-MM).');
      return;
    }

    setErrorMsg('');
    setVerifyingArchives(true);
    const res = await verifyAndCreateTestResetArchives({
      targetNewMonth,
      reason: reason.trim(),
    });
    setVerifyingArchives(false);

    if (res.success && res.payrollArchiveId) {
      setVerifiedArchives({
        attendanceArchiveIds: res.attendanceArchiveIds || [],
        payrollArchiveId: res.payrollArchiveId,
        createdCount: res.createdCount ?? 0,
        reusedCount: res.reusedCount ?? 0,
        archivedMonths: res.archivedMonths || [],
        preservedPaymentsCount: res.preservedPaymentsCount ?? preview.preservedPaymentsCount,
        preservedPaymentsTotal: res.preservedPaymentsTotal ?? preview.preservedPaymentsTotal,
      });
      setAcknowledged(false);
      setConfirmText('');
      setStep(2);
    } else {
      setVerifiedArchives(null);
      setErrorMsg(
        res.error ||
          'Archive creation failed. No attendance or payroll data was deleted. Please retry safely.'
      );
    }
  };

  const handleConfirmCompleteReset = async () => {
    if (!verifiedArchives) {
      setErrorMsg('Please verify and create backup archives first before resetting.');
      setStep(1);
      return;
    }
    if (!/^\d{4}-\d{2}$/.test(targetNewMonth)) {
      setErrorMsg('Select a valid starting month (YYYY-MM).');
      return;
    }
    if (!acknowledged) {
      setErrorMsg('Please check the acknowledgment box before continuing.');
      return;
    }
    if (!isConfirmPhraseValid) {
      setErrorMsg(`Please type ${requiredPhrase} to confirm.`);
      return;
    }

    setErrorMsg('');
    setSubmitting(true);
    const res = await resetCompleteTestData({
      targetNewMonth,
      reason: reason.trim(),
    });
    setSubmitting(false);

    if (res.success) {
      const payload = {
        targetNewMonth: res.targetNewMonth || targetNewMonth,
        attendanceDeletedCount: res.attendanceDeletedCount ?? preview.attendance.rawRecordCount,
        payrollClearedCount: res.payrollClearedCount ?? totalPayrollEntriesToClear,
        attendanceArchiveIds: res.attendanceArchiveIds || verifiedArchives.attendanceArchiveIds,
        payrollArchiveId: res.payrollArchiveId || verifiedArchives.payrollArchiveId,
        preservedPaymentsCount: res.preservedPaymentsCount ?? preview.preservedPaymentsCount,
        preservedPaymentsTotal: res.preservedPaymentsTotal ?? preview.preservedPaymentsTotal,
        verification: res.verification,
      };
      setDoneResult(payload);
      setStep('done');
      onResetSuccess?.(payload);
    } else {
      setErrorMsg(res.error || 'Could not complete full test data reset.');
    }
  };

  const isBusy = verifyingArchives || submitting;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-slate-950 via-rose-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-500/25 border border-rose-400/40 text-rose-200 flex items-center justify-center shrink-0">
              <RotateCcw className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold leading-tight">
                Complete Test Data Reset — Start Fresh from {formatMonthName(targetNewMonth)}
              </h3>
              <p className="text-[11px] text-rose-200 mt-0.5">
                Owner-Only: Verifies &amp; saves &quot;Previous Testing Period&quot; archives first, then resets test counters to 0 for {targetNewMonth}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="w-8 h-8 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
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
            <div className="space-y-4 py-1">
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-950 flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-2 flex-1">
                  <h4 className="text-sm font-black text-emerald-900">
                    Complete Test Reset Verified — {formatMonthName(doneResult.targetNewMonth)} Started at Zero
                  </h4>
                  <p className="text-xs text-emerald-800 leading-relaxed">
                    <strong>{doneResult.attendanceDeletedCount}</strong> test attendance record(s) and{' '}
                    <strong>{doneResult.payrollClearedCount}</strong> test payroll calculation entries
                    were backed up under <strong>&quot;Previous Testing Period&quot;</strong> and cleared.
                    Active payroll &amp; attendance cycle is now set to{' '}
                    <strong>{formatMonthName(doneResult.targetNewMonth)}</strong> with all monthly
                    totals initialized to <strong>0</strong>.
                  </p>

                  {doneResult.verification && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1">
                      <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                          Server Test Docs Remaining
                        </span>
                        <span className="text-sm font-black font-mono text-emerald-900">
                          {doneResult.verification.allClearedCollectionsZero
                            ? '0 Remaining ✓'
                            : 'Check Counts'}
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                          Staff &amp; Dept Integrity
                        </span>
                        <span className="text-sm font-black font-mono text-emerald-900">
                          {doneResult.verification.preservedCounts.employeesAfter} Staff ·{' '}
                          {doneResult.verification.preservedCounts.departmentsAfter} Depts
                        </span>
                      </div>
                      <div className="p-2.5 rounded-xl bg-white border border-emerald-200">
                        <span className="text-[10px] font-bold uppercase text-emerald-700 block">
                          Payments Preserved
                        </span>
                        <span className="text-sm font-black font-mono text-emerald-900">
                          {doneResult.preservedPaymentsCount} tx ({formatPKR(doneResult.preservedPaymentsTotal)})
                        </span>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {doneResult.payrollArchiveId && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800">
                        <Archive className="w-3 h-3 text-emerald-600" />
                        <span>Payroll: {doneResult.payrollArchiveId}</span>
                      </span>
                    )}
                    {doneResult.attendanceArchiveIds.map((id) => (
                      <span
                        key={id}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800"
                      >
                        <Archive className="w-3 h-3 text-emerald-600" />
                        <span>Att: {id}</span>
                      </span>
                    ))}
                  </div>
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
                    <span>View Archived Previous Testing Period</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer"
                >
                  Open {formatMonthName(doneResult.targetNewMonth)} Cycle
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Payment Transaction Explicit Warning / Preservation Banner */}
              {preview.preservedPaymentsCount > 0 ? (
                <div className="p-3.5 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-950 flex items-start gap-2.5">
                  <Wallet className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block text-amber-900 text-xs">
                      Existing Salary Payment Transactions Detected ({preview.preservedPaymentsCount} payment(s) · {formatPKR(preview.preservedPaymentsTotal)})
                    </strong>
                    <p className="mt-1 text-amber-800 leading-relaxed">
                      <strong>Protection Active:</strong> All {preview.preservedPaymentsCount} recorded
                      salary payment transaction(s) totaling{' '}
                      <strong>{formatPKR(preview.preservedPaymentsTotal)}</strong> will{' '}
                      <strong>NEVER be deleted or modified</strong>. Only test attendance logs,
                      bonuses/deductions, worked minutes, locks, and temporary payroll calculations
                      will be archived and cleared.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 flex items-start gap-2">
                  <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                  <p className="text-[11px] leading-relaxed">
                    <strong>Safe 2-Step Verification:</strong> First, backup archives are sanitized,
                    validated (zero undefined fields), written to Firebase, and verified on server.
                    Only after verification succeeds can you confirm the final reset.
                  </p>
                </div>
              )}

              {/* New Cycle Start Month Selector */}
              <div className="p-3.5 rounded-xl bg-slate-900 text-white flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center shrink-0">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-300 block">
                      Fresh Monthly Cycle Target
                    </span>
                    <span className="text-sm font-black text-white">
                      {formatMonthName(targetNewMonth)} ({targetNewMonth})
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-slate-300" />
                  <input
                    type="month"
                    disabled={step === 2 || isBusy}
                    value={targetNewMonth}
                    onChange={(e) => setTargetNewMonth(e.target.value)}
                    className="bg-slate-800 border border-slate-700 rounded-lg px-2.5 py-1.5 text-white font-mono font-bold text-xs focus:outline-hidden focus:border-emerald-400 disabled:opacity-60"
                  />
                </div>
              </div>

              {/* Preview KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Test Attendance
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {preview.attendance.totalRecords}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    {preview.attendance.distinctMonths.length} month(s) · {preview.attendance.specialDatesCount} special days
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Minutes &amp; Logs
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {preview.monthlyMinutesCount + preview.youtubeProductionCount}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    Minutes ({preview.monthlyMinutesCount}) · YT ({preview.youtubeProductionCount})
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">
                    Bonuses / Ded / Locks
                  </span>
                  <span className="text-lg font-black text-slate-900 font-mono">
                    {preview.adjustmentsCount + preview.payrollLocksCount + preview.payrollSnapshotsCount}
                  </span>
                  <span className="text-[10px] text-slate-500 block">
                    Adj: {preview.adjustmentsCount} · Locks: {preview.payrollLocksCount} · Snaps: {preview.payrollSnapshotsCount}
                  </span>
                </div>

                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[10px] uppercase font-bold text-emerald-700 block">
                    Preserved Permanently
                  </span>
                  <span className="text-lg font-black text-emerald-900 font-mono">
                    {preview.totalStaffPreserved} Staff
                  </span>
                  <span className="text-[10px] text-emerald-700 block">
                    {preview.totalDepartmentsPreserved} Depts · {preview.preservedPaymentsCount} Payments
                  </span>
                </div>
              </div>

              {/* Impact Breakdown */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5">
                  <div className="font-bold text-rose-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>Archived (&quot;Previous Testing Period&quot;) &amp; Reset to 0</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-rose-900 list-disc ml-4">
                    <li>All test attendance logs, working hours, overtime &amp; late minutes</li>
                    <li>Present, Absent, Late, Half-Day, Leave &amp; Holiday counts</li>
                    <li>All test completed minutes ({preview.monthlyMinutesCount + preview.youtubeProductionCount}) &amp; extra/shortage bonuses/deductions</li>
                    <li>All test advances, bonuses, deductions ({preview.adjustmentsCount}) &amp; salary change requests ({preview.salaryChangeRequestsCount})</li>
                    <li>All test payroll locks ({preview.payrollLocksCount}) &amp; finalized snapshots ({preview.payrollSnapshotsCount + preview.employeeSnapshotsCount})</li>
                  </ul>
                </div>

                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
                  <div className="font-bold text-emerald-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Always Preserved (Never Deleted or Modified)</span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-emerald-900 list-disc ml-4">
                    <li>Owner account, all Dept Admin accounts &amp; all Worker logins/roles</li>
                    <li>All {preview.totalDepartmentsPreserved} Departments &amp; staff department assignments</li>
                    <li>All {preview.totalStaffPreserved} Employee/Admin profiles &amp; monthly Basic Salaries</li>
                    <li>Staff target minutes, salary formula rules &amp; office schedule settings</li>
                    <li>All {preview.preservedPaymentsCount} actual Salary Payment transactions ({formatPKR(preview.preservedPaymentsTotal)}) &amp; audit logs</li>
                  </ul>
                </div>
              </div>

              {/* Archive Label / Note */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Archive Period Note (Stored with Previous Testing Period Backup)
                </label>
                <input
                  type="text"
                  maxLength={250}
                  disabled={step === 2 || isBusy}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-slate-900 focus:outline-hidden focus:border-blue-500 disabled:opacity-60"
                />
              </div>

              {step === 1 ? (
                <div className="pt-3 border-t border-slate-200 flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onClose}
                    className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={handleVerifyAndCreateArchives}
                    className="px-5 py-2.5 rounded-xl bg-blue-700 hover:bg-blue-800 text-white font-bold flex items-center justify-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
                  >
                    {verifyingArchives ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Validating &amp; Saving Backup Archives...</span>
                      </>
                    ) : (
                      <>
                        <Archive className="w-4 h-4" />
                        <span>Step 1: Verify &amp; Create Backup Archives (No Data Deleted)</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Verified Archive Success Banner */}
                  {verifiedArchives && (
                    <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-300 text-emerald-950 space-y-2">
                      <div className="flex items-start gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="flex-1">
                          <span className="font-black text-xs text-emerald-900 block">
                            Step 1 Verified: Backup Archives Saved &amp; Confirmed on Server (0 Data Deleted Yet)
                          </span>
                          <span className="text-[11px] text-emerald-800 block mt-0.5">
                            Saved {verifiedArchives.createdCount} new archive(s)
                            {verifiedArchives.reusedCount > 0
                              ? ` (${verifiedArchives.reusedCount} existing archive(s) reused without duplicates)`
                              : ''}. Preserved: {verifiedArchives.preservedPaymentsCount} payment(s) totaling{' '}
                            {formatPKR(verifiedArchives.preservedPaymentsTotal)}.
                          </span>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800">
                          <Archive className="w-3 h-3 text-emerald-600" />
                          <span>Payroll: {verifiedArchives.payrollArchiveId}</span>
                        </span>
                        {verifiedArchives.attendanceArchiveIds.map((id) => (
                          <span
                            key={id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white border border-emerald-200 text-[10px] font-mono text-emerald-800"
                          >
                            <Archive className="w-3 h-3 text-emerald-600" />
                            <span>Att: {id}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Step 2 Final Owner Confirmation Box */}
                  <div className="p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <h4 className="font-black text-rose-950 text-sm">
                          Step 2 (Final Confirmation) — Clear Test Data &amp; Start {formatMonthName(targetNewMonth)}
                        </h4>
                        <p className="text-xs text-rose-900 mt-0.5 leading-relaxed">
                          Archives are safely verified on Firestore. Confirming now clears{' '}
                          <strong>{preview.attendance.totalRecords}</strong> test attendance record(s) and{' '}
                          <strong>{totalPayrollEntriesToClear}</strong> test payroll/minute entries, resets
                          all active counters to <strong>0</strong>, and switches the active cycle to{' '}
                          <strong>{formatMonthName(targetNewMonth)}</strong>. Staff, departments, basic
                          salaries, and {preview.preservedPaymentsCount} payment transaction(s) remain
                          untouched.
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
                        I confirm I am the Business Owner, backup archives are verified above, and I want
                        to clear test records and start a fresh cycle from {formatMonthName(targetNewMonth)} at zero.
                      </span>
                    </label>

                    <div>
                      <label className="text-[11px] font-bold text-rose-900 block mb-1">
                        Type{' '}
                        <strong className="font-mono bg-white px-1.5 py-0.5 rounded border border-rose-200">
                          {requiredPhrase}
                        </strong>{' '}
                        to proceed:
                      </label>
                      <input
                        type="text"
                        autoFocus
                        disabled={submitting}
                        value={confirmText}
                        onChange={(e) => setConfirmText(e.target.value)}
                        placeholder={`Type ${requiredPhrase}`}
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
                        onClick={handleConfirmCompleteReset}
                        className="px-5 py-2.5 rounded-xl bg-rose-700 hover:bg-rose-800 text-white font-bold flex items-center justify-center gap-1.5 shadow-md shadow-rose-700/20 cursor-pointer disabled:opacity-50"
                      >
                        {submitting ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>Executing Verified Test Reset...</span>
                          </>
                        ) : (
                          <>
                            <RotateCcw className="w-4 h-4" />
                            <span>Step 2: Confirm &amp; Execute Complete Reset</span>
                          </>
                        )}
                      </button>
                    </div>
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

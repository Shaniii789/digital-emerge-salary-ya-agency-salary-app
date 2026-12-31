/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Loader2,
  Pencil,
  Printer,
  RotateCcw,
  Trash2,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee, EmployeePayrollSummary } from '../types';
import { formatPKR } from '../utils/calculations';
import {
  formatMonthName,
  formatReadableDate,
  getDatesForMonth,
  getDayOfWeekShort,
  isWeekendDay,
} from '../utils/dateUtils';
import {
  ACCEPTED_IMAGE_TYPES,
  compressProfilePhoto,
  EmployeeAvatar,
} from '../components/EmployeeAvatar';

interface EmployeeDashboardViewProps {
  employee: Employee;
  summary: EmployeePayrollSummary;
  mode: 'owner' | 'admin' | 'readonly';
  onBack?: () => void;
  onEditProfile?: (employee: Employee) => void;
  onRequestLifecycleAction?: (employee: Employee) => void;
  onReactivate?: (employeeId: string) => void;
}

export const EmployeeDashboardView: React.FC<EmployeeDashboardViewProps> = ({
  employee,
  summary,
  mode,
  onBack,
  onEditProfile,
  onRequestLifecycleAction,
  onReactivate,
}) => {
  const {
    state,
    selectedMonth,
    setSelectedMonth,
    saveMonthlyLeaveRecord,
    saveMonthlyMinutesBatch,
    updateEmployeePhoto,
    setPreviewPayslip,
  } = useApp();

  const isOwner = mode === 'owner';
  const isAdminMode = mode === 'admin';
  const canEditOperations = isOwner || isAdminMode;
  const canUpdatePhoto = isOwner || isAdminMode;
  const dept = state.departments.find((d) => d.id === employee.departmentId);
  const monthKey = `${employee.id}_${selectedMonth}`;
  const leaveRecord = state.monthlyLeaves?.[monthKey];
  const minutesRecord = state.monthlyMinutes?.[monthKey];

  // Editable states (Owner & Admin for leaves/completed minutes; Owner-only for target)
  const [leaveDaysDraft, setLeaveDaysDraft] = useState<string>(String(summary.monthlyLeaveDays || 0));
  const [leaveNotesDraft, setLeaveNotesDraft] = useState<string>(leaveRecord?.notes || '');
  const [selectedDates, setSelectedDates] = useState<string[]>(leaveRecord?.leaveDates || []);
  const [showDatePicker, setShowDatePicker] = useState<boolean>(false);
  const [savingLeave, setSavingLeave] = useState<boolean>(false);

  const [completedMinutesDraft, setCompletedMinutesDraft] = useState<string>(
    String(summary.completedMinutes || 0)
  );
  const [targetMinutesDraft, setTargetMinutesDraft] = useState<string>(
    String(summary.targetMinutes || 0)
  );
  const [savingMinutes, setSavingMinutes] = useState<boolean>(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingPhotoUrl, setPendingPhotoUrl] = useState<string | null>(null);
  const [photoProcessing, setPhotoProcessing] = useState<boolean>(false);
  const [photoSaving, setPhotoSaving] = useState<boolean>(false);
  const [photoError, setPhotoError] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const photoInputId = `employee-photo-input-${employee.id}`;

  useEffect(() => {
    setPendingPhotoUrl(null);
    setPhotoError('');
    setPhotoProcessing(false);
    setPhotoSaving(false);
  }, [employee.id]);

  useEffect(() => {
    setLeaveDaysDraft(String(summary.monthlyLeaveDays || 0));
    setLeaveNotesDraft(leaveRecord?.notes || '');
    setSelectedDates(leaveRecord?.leaveDates || []);
  }, [employee.id, selectedMonth, summary.monthlyLeaveDays, leaveRecord?.notes, leaveRecord?.leaveDates]);

  useEffect(() => {
    setCompletedMinutesDraft(String(summary.completedMinutes || 0));
    setTargetMinutesDraft(String(summary.targetMinutes || 0));
  }, [employee.id, selectedMonth, summary.completedMinutes, summary.targetMinutes]);

  const monthDates = useMemo(() => getDatesForMonth(selectedMonth), [selectedMonth]);

  const employeePayments = useMemo(
    () =>
      (state.salaryPayments || [])
        .filter((p) => p.employeeId === employee.id && p.month === selectedMonth && p.status === 'paid')
        .sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')),
    [state.salaryPayments, employee.id, selectedMonth]
  );

  const notify = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    window.setTimeout(() => {
      setFeedback((prev) => (prev?.text === text ? null : prev));
    }, 3500);
  };

  const openPhotoPicker = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!canUpdatePhoto || photoProcessing || photoSaving) return;
    setPhotoError('');
    const input = fileInputRef.current;
    if (!input) {
      const msg = 'Image picker is not ready. Please refresh the page and try again.';
      setPhotoError(msg);
      notify('error', msg);
      return;
    }
    // Reset value before opening so re-selecting the same image still fires onChange
    input.value = '';
    input.click();
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !canUpdatePhoto) return;
    setPhotoError('');
    setPhotoProcessing(true);
    try {
      const dataUrl = await compressProfilePhoto(file);
      setPendingPhotoUrl(dataUrl);
    } catch (err: any) {
      const msg = err?.message || 'Could not process the selected photo.';
      setPhotoError(msg);
      notify('error', msg);
    } finally {
      setPhotoProcessing(false);
    }
  };

  const handleSavePendingPhoto = async () => {
    if (!canUpdatePhoto || !pendingPhotoUrl || photoSaving) return;
    setPhotoError('');
    setPhotoSaving(true);
    try {
      const res = await updateEmployeePhoto(employee.id, pendingPhotoUrl);
      if (res.success) {
        setPendingPhotoUrl(null);
        notify('success', 'Profile photo saved.');
      } else {
        const msg = res.error || 'Could not save profile photo. Please try again.';
        setPhotoError(msg);
        notify('error', msg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not save profile photo. Please try again.';
      setPhotoError(msg);
      notify('error', msg);
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleCancelPendingPhoto = () => {
    if (photoSaving) return;
    setPendingPhotoUrl(null);
    setPhotoError('');
  };

  const handleRemovePhoto = async () => {
    if (!canUpdatePhoto || photoSaving || photoProcessing) return;
    setPhotoError('');
    setPhotoSaving(true);
    try {
      const res = await updateEmployeePhoto(employee.id, '');
      if (res.success) {
        setPendingPhotoUrl(null);
        notify('success', 'Profile photo removed.');
      } else {
        const msg = res.error || 'Could not remove profile photo.';
        setPhotoError(msg);
        notify('error', msg);
      }
    } catch (err: any) {
      const msg = err?.message || 'Could not remove profile photo.';
      setPhotoError(msg);
      notify('error', msg);
    } finally {
      setPhotoSaving(false);
    }
  };

  const handleSaveLeaveDays = async () => {
    if (!canEditOperations) return;
    const numeric = Math.max(0, Math.min(31, Number(leaveDaysDraft) || 0));
    setSavingLeave(true);
    const res = await saveMonthlyLeaveRecord({
      employeeId: employee.id,
      month: selectedMonth,
      leaveDays: numeric,
      leaveDates: [],
      notes: leaveNotesDraft.trim(),
    });
    setSavingLeave(false);
    if (res.success) {
      setSelectedDates([]);
      notify('success', 'Monthly Chuttiyan saved. Salary updated.');
    } else {
      notify('error', res.error || 'Could not save Monthly Chuttiyan.');
    }
  };

  const handleToggleLeaveDate = async (dateStr: string) => {
    if (!canEditOperations || isWeekendDay(dateStr)) return;
    const exists = selectedDates.includes(dateStr);
    const nextDates = exists
      ? selectedDates.filter((d) => d !== dateStr)
      : [...selectedDates, dateStr].sort();
    setSelectedDates(nextDates);
    setLeaveDaysDraft(String(nextDates.length));
    setSavingLeave(true);
    const res = await saveMonthlyLeaveRecord({
      employeeId: employee.id,
      month: selectedMonth,
      leaveDays: nextDates.length,
      leaveDates: nextDates,
      notes: leaveNotesDraft.trim(),
    });
    setSavingLeave(false);
    if (res.success) {
      notify('success', `${nextDates.length} weekday leave day(s) saved.`);
    } else {
      notify('error', res.error || 'Could not save leave date.');
    }
  };

  const handleSaveMinutes = async () => {
    if (!canEditOperations) return;
    const completed = Math.max(0, Math.round(Number(completedMinutesDraft) || 0));
    const target = isOwner
      ? Math.max(0, Math.round(Number(targetMinutesDraft) || 0))
      : undefined;
    setSavingMinutes(true);
    const res = await saveMonthlyMinutesBatch({
      employeeId: employee.id,
      month: selectedMonth,
      completedMinutes: completed,
      ...(isOwner ? { targetMinutes: target } : {}),
    });
    setSavingMinutes(false);
    if (res.success) {
      notify('success', 'Monthly minutes saved. Salary updated.');
    } else {
      notify('error', res.error || 'Could not save minutes.');
    }
  };

  const basisDays = state.settings.calculationBasisDays > 0 ? state.settings.calculationBasisDays : 30;
  const fixedPerDay =
    state.salaryRules.absenceDeductionMode === 'fixed_amount' &&
    (state.salaryRules.absenceDeductionAmount || 0) > 0
      ? state.salaryRules.absenceDeductionAmount
      : summary.basicSalary / basisDays;

  return (
    <div className="max-w-3xl mx-auto space-y-5 pb-8">
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              All Employees
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
            aria-label="Select month"
            className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="button"
            onClick={() => setPreviewPayslip(summary)}
            className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Printer className="w-4 h-4" />
            <span className="hidden sm:inline">Payslip</span>
          </button>
          {isOwner && onEditProfile && (
            <button
              type="button"
              onClick={() => onEditProfile(employee)}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Pencil className="w-4 h-4" />
              <span className="hidden sm:inline">Edit</span>
            </button>
          )}
          {onRequestLifecycleAction && (isOwner || employee.status !== 'inactive') && (
            <button
              type="button"
              onClick={() => onRequestLifecycleAction(employee)}
              className="inline-flex items-center gap-2 min-h-[44px] px-3.5 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-sm font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-600 hover:text-white hover:border-rose-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isOwner ? <Trash2 className="w-4 h-4" /> : <UserX className="w-4 h-4" />}
              <span className="hidden sm:inline">
                {isOwner ? 'Deactivate / Delete' : 'Deactivate'}
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Deactivated Employee Notice */}
      {employee.status === 'inactive' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-100 text-sm">
          <div>
            <p className="font-bold">This employee is deactivated</p>
            <p className="text-xs text-amber-800 dark:text-amber-200">
              {employee.deactivatedAt
                ? `Deactivated by ${employee.deactivatedBy || 'Owner'} on ${new Date(employee.deactivatedAt).toLocaleString()} · `
                : ''}
              Historical salary, payment, leave, and minutes records remain preserved.
            </p>
          </div>
          {isOwner && onReactivate && (
            <button
              type="button"
              onClick={() => onReactivate(employee.id)}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reactivate
            </button>
          )}
        </div>
      )}

      {/* Inline Feedback Toast */}
      {feedback && (
        <div
          className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Hero: Large Profile Photo + Name */}
      <section className="relative overflow-visible bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7">
        {/* Shared real file input connected via fileInputRef.current.click() */}
        {canUpdatePhoto && (
          <input
            ref={fileInputRef}
            id={photoInputId}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES}
            onChange={handlePhotoSelect}
            tabIndex={-1}
            aria-hidden="true"
            style={{
              position: 'fixed',
              left: '-9999px',
              top: 0,
              width: '1px',
              height: '1px',
              opacity: 0,
              pointerEvents: 'none',
            }}
          />
        )}

        <div className="flex flex-col sm:flex-row sm:items-center gap-5 overflow-visible">
          <div className="relative inline-flex self-start shrink-0 overflow-visible">
            <EmployeeAvatar
              name={employee.name}
              photoUrl={pendingPhotoUrl || employee.photoUrl}
              color={dept?.color}
              size="xl"
              className={
                pendingPhotoUrl
                  ? 'ring-2 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900'
                  : ''
              }
            />
            {canUpdatePhoto && (
              <button
                type="button"
                onClick={openPhotoPicker}
                disabled={photoProcessing || photoSaving}
                aria-label={employee.photoUrl ? 'Change profile photo' : 'Upload profile photo'}
                title={employee.photoUrl ? 'Change profile photo' : 'Upload profile photo'}
                className="absolute -bottom-2 -right-2 z-30 w-11 h-11 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center border-2 border-white dark:border-slate-900 shadow-md transition hover:opacity-90 active:scale-95 disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer pointer-events-auto touch-manipulation"
              >
                {photoProcessing || photoSaving ? (
                  <Loader2 className="w-4 h-4 animate-spin pointer-events-none" />
                ) : (
                  <Camera className="w-5 h-5 pointer-events-none" />
                )}
              </button>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight truncate">
              {employee.name}
            </h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
              {employee.id}
              {dept ? ` · ${dept.name}` : ''}
              {` · ${formatMonthName(selectedMonth)}`}
            </p>

            {canUpdatePhoto && (
              <div className="relative z-10 mt-3 space-y-2.5">
                {pendingPhotoUrl ? (
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                      Preview ready — tap Save Photo to apply.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSavePendingPhoto}
                        disabled={photoSaving}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors cursor-pointer pointer-events-auto touch-manipulation"
                      >
                        {photoSaving ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin pointer-events-none" />
                        ) : (
                          <Check className="w-3.5 h-3.5 pointer-events-none" />
                        )}
                        <span className="pointer-events-none">
                          {photoSaving ? 'Saving Photo...' : 'Save Photo'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleCancelPendingPhoto}
                        disabled={photoSaving}
                        className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer pointer-events-auto touch-manipulation"
                      >
                        <X className="w-3.5 h-3.5 pointer-events-none" />
                        <span className="pointer-events-none">Cancel</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={openPhotoPicker}
                      disabled={photoProcessing || photoSaving}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer pointer-events-auto touch-manipulation"
                    >
                      {photoProcessing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin pointer-events-none" />
                      ) : (
                        <Camera className="w-3.5 h-3.5 pointer-events-none" />
                      )}
                      <span className="pointer-events-none">
                        {photoProcessing
                          ? 'Processing Photo...'
                          : employee.photoUrl
                            ? 'Change Photo'
                            : 'Upload Photo'}
                      </span>
                    </button>
                    {employee.photoUrl && (
                      <button
                        type="button"
                        onClick={handleRemovePhoto}
                        disabled={photoSaving || photoProcessing}
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-2 text-xs font-medium text-slate-500 hover:text-rose-600 disabled:opacity-60 transition-colors cursor-pointer pointer-events-auto touch-manipulation"
                      >
                        <Trash2 className="w-3.5 h-3.5 pointer-events-none" />
                        <span className="pointer-events-none">
                          {photoSaving ? 'Removing...' : 'Remove photo'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {photoError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-medium"
                  >
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>{photoError}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Core Itemized Salary Ledger */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-200 dark:divide-slate-800 overflow-hidden">
        {/* 1. Total Monthly Basic Salary */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-5">
          <div>
            <p className="text-sm font-semibold text-slate-900 dark:text-white">
              Total Monthly Basic Salary
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Base rate {formatPKR(fixedPerDay)} / day ({basisDays}-day basis)
            </p>
          </div>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white font-mono tabular-nums whitespace-nowrap">
            {formatPKR(summary.basicSalary)}
          </p>
        </div>

        {/* 2. Monthly Chuttiyan */}
        <div className="px-5 sm:px-6 py-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Calendar className="w-4 h-4 text-slate-400" />
                Monthly Chuttiyan
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Saturday and Sunday are excluded from leave counting.
              </p>
              {leaveRecord?.updatedAt && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  Updated by {leaveRecord.updatedBy || 'Admin'} ·{' '}
                  {new Date(leaveRecord.updatedAt).toLocaleString()}
                </p>
              )}
            </div>

            {canEditOperations ? (
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={31}
                  step="0.5"
                  value={leaveDaysDraft}
                  onChange={(e) => setLeaveDaysDraft(e.target.value)}
                  aria-label="Monthly Chuttiyan"
                  className="w-24 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-right text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="button"
                  disabled={savingLeave}
                  onClick={handleSaveLeaveDays}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                >
                  {savingLeave ? 'Saving…' : 'Save'}
                </button>
              </div>
            ) : (
              <p className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums whitespace-nowrap">
                {summary.monthlyLeaveDays} {summary.monthlyLeaveDays === 1 ? 'day' : 'days'}
              </p>
            )}
          </div>

          {canEditOperations && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDatePicker((prev) => !prev)}
                className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
              >
                {showDatePicker ? 'Hide leave date picker' : 'Select specific leave dates (Sat/Sun disabled)'}
              </button>
              {selectedDates.length > 0 && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  {selectedDates.length} weekday date(s) selected
                </span>
              )}
            </div>
          )}

          {canEditOperations && showDatePicker && (
            <div className="pt-2">
              <div className="grid grid-cols-7 gap-1.5">
                {monthDates.map((dateStr) => {
                  const weekend = isWeekendDay(dateStr);
                  const dayNum = Number(dateStr.slice(8, 10));
                  const shortDay = getDayOfWeekShort(dateStr);
                  const picked = selectedDates.includes(dateStr);
                  return (
                    <button
                      key={dateStr}
                      type="button"
                      disabled={weekend || savingLeave}
                      onClick={() => handleToggleLeaveDate(dateStr)}
                      title={
                        weekend
                          ? `${formatReadableDate(dateStr)} — Weekend (Excluded)`
                          : formatReadableDate(dateStr)
                      }
                      className={`min-h-[44px] rounded-xl border text-center flex flex-col items-center justify-center transition-colors ${
                        weekend
                          ? 'bg-slate-50 dark:bg-slate-800/40 border-slate-100 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                          : picked
                          ? 'bg-rose-600 border-rose-600 text-white cursor-pointer'
                          : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-rose-400 cursor-pointer'
                      }`}
                    >
                      <span className="text-[10px] leading-none opacity-80">{shortDay}</span>
                      <span className="text-xs font-bold font-mono tabular-nums mt-0.5">{dayNum}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {!canEditOperations && selectedDates.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Dates: {selectedDates.map((d) => d.slice(8, 10)).join(', ')} ({formatMonthName(selectedMonth)})
            </p>
          )}
        </div>

        {/* 3. Leave Salary Deduction */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 bg-slate-50/70 dark:bg-slate-800/40">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Leave Salary Deduction
          </p>
          <p
            className={`text-lg font-bold font-mono tabular-nums whitespace-nowrap ${
              summary.leaveDeduction > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {summary.leaveDeduction > 0 ? `-${formatPKR(summary.leaveDeduction)}` : formatPKR(0)}
          </p>
        </div>

        {/* 4. Total Monthly Minutes */}
        <div className="px-5 sm:px-6 py-5 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400" />
                Total Monthly Minutes
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono tabular-nums">
                Target {summary.targetMinutes}m
                {summary.shortageMinutes > 0 ? ` · Short ${summary.shortageMinutes}m` : ''}
                {summary.extraMinutes > 0 ? ` · Extra ${summary.extraMinutes}m` : ''}
                {summary.extraMinuteRate > 0 ? ` · ${formatPKR(summary.extraMinuteRate)}/min` : ''}
              </p>
              {minutesRecord?.updatedAt && (
                <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                  Updated by {minutesRecord.updatedBy || 'Admin'} ·{' '}
                  {new Date(minutesRecord.updatedAt).toLocaleString()}
                </p>
              )}
            </div>

            {canEditOperations ? (
              <div className="flex flex-wrap items-center gap-2">
                {isOwner && (
                  <div className="flex flex-col">
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Target</span>
                    <input
                      type="number"
                      min={0}
                      value={targetMinutesDraft}
                      onChange={(e) => setTargetMinutesDraft(e.target.value)}
                      aria-label="Target monthly minutes"
                      className="w-24 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-right text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
                <div className="flex flex-col">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mb-0.5">Completed</span>
                  <input
                    type="number"
                    min={0}
                    value={completedMinutesDraft}
                    onChange={(e) => setCompletedMinutesDraft(e.target.value)}
                    aria-label="Completed monthly minutes"
                    className="w-24 min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-right text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div className="flex flex-col">
                  <span className="text-[11px] text-transparent mb-0.5 select-none">.</span>
                  <button
                    type="button"
                    disabled={savingMinutes}
                    onClick={handleSaveMinutes}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {savingMinutes ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xl font-bold text-slate-900 dark:text-white font-mono tabular-nums whitespace-nowrap">
                {summary.completedMinutes} / {summary.targetMinutes} min
              </p>
            )}
          </div>
        </div>

        {/* 5. Minutes Deduction */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 bg-slate-50/70 dark:bg-slate-800/40">
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            Minutes Deduction
          </p>
          <p
            className={`text-lg font-bold font-mono tabular-nums whitespace-nowrap ${
              summary.minutesDeduction > 0
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {summary.minutesDeduction > 0 ? `-${formatPKR(summary.minutesDeduction)}` : formatPKR(0)}
          </p>
        </div>

        {/* Extra Minutes Bonus (shown only when > 0) */}
        {summary.extraMinuteBonus > 0 && (
          <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-4 bg-emerald-50/60 dark:bg-emerald-900/15">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
              Extra Minutes Bonus ({summary.extraMinutes}m)
            </p>
            <p className="text-lg font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
              +{formatPKR(summary.extraMinuteBonus)}
            </p>
          </div>
        )}
      </section>

      {/* 6. Prominent Final Remaining Salary Banner */}
      <section className="bg-slate-900 dark:bg-slate-950 text-white rounded-2xl p-6 sm:p-8 border border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">
              Final Remaining Salary
            </p>
            <p className="text-xs text-slate-400 mt-1">
              Basic Salary − Leave Deduction − Minutes Deduction
              {summary.extraMinuteBonus > 0 ? ' + Extra Minutes Bonus' : ''}
            </p>
          </div>
          <p className="text-3xl sm:text-4xl font-bold font-mono tabular-nums tracking-tight whitespace-nowrap">
            {formatPKR(summary.finalRemainingSalary)}
          </p>
        </div>
      </section>

      {/* Preserved Payment Tracking Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 mb-3">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Wallet className="w-4 h-4 text-slate-400" />
            Payments — {formatMonthName(selectedMonth)}
          </h2>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Paid {formatPKR(summary.paidAmount || 0)} · Due{' '}
            {formatPKR(summary.remainingPayableBalance ?? summary.finalRemainingSalary)}
          </p>
        </div>

        {employeePayments.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No salary payments recorded for this month yet.
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {employeePayments.map((p) => (
              <div key={p.id} className="flex items-center justify-between gap-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-800 dark:text-slate-200 truncate">
                    {p.paymentMethod}
                    {p.referenceNumber ? ` · Ref ${p.referenceNumber}` : ''}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {p.paymentDate ? formatReadableDate(p.paymentDate) : 'Recorded'}
                  </p>
                </div>
                <p className="font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                  {formatPKR(p.paidAmount)}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

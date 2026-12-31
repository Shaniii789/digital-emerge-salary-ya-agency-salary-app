/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AlertTriangle, ShieldCheck, Trash2, UserX, X } from 'lucide-react';
import { Employee } from '../types';
import { EmployeeAvatar } from './EmployeeAvatar';

interface EmployeeActionModalProps {
  employee: Employee | null;
  departmentName: string;
  departmentColor?: string;
  canPermanentDelete: boolean;
  canDeactivate: boolean;
  onClose: () => void;
  onDeactivate: (employeeId: string, reason?: string) => Promise<{ success: boolean; error?: string }>;
  onPermanentDelete: (
    employeeId: string,
    options?: { removeLoginAccount?: boolean }
  ) => Promise<{ success: boolean; error?: string }>;
}

/**
 * Safe confirmation dialog for Deactivating (soft-delete) or Permanently Deleting an employee.
 * - Clearly shows the employee's name before confirming.
 * - Permanent delete requires an additional confirmation step (typing the employee's name).
 * - Never automatically deletes historical salary, payment, leave, minutes, or auth records.
 */
export const EmployeeActionModal: React.FC<EmployeeActionModalProps> = ({
  employee,
  departmentName,
  departmentColor,
  canPermanentDelete,
  canDeactivate,
  onClose,
  onDeactivate,
  onPermanentDelete,
}) => {
  const [step, setStep] = useState<'choose' | 'confirm_delete'>('choose');
  const [reason, setReason] = useState('');
  const [confirmName, setConfirmName] = useState('');
  const [removeLoginAccount, setRemoveLoginAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    setStep('choose');
    setReason('');
    setConfirmName('');
    setRemoveLoginAccount(false);
    setBusy(false);
    setErrorMsg('');
  }, [employee?.id]);

  if (!employee) return null;

  const isAlreadyInactive = employee.status === 'inactive';
  const expectedName = employee.name.trim();
  const isNameMatched = confirmName.trim().toLowerCase() === expectedName.toLowerCase();

  const handleDeactivate = async () => {
    setErrorMsg('');
    setBusy(true);
    const res = await onDeactivate(employee.id, reason.trim());
    setBusy(false);
    if (res.success) {
      onClose();
    } else {
      setErrorMsg(res.error || 'Could not deactivate employee.');
    }
  };

  const handlePermanentDelete = async () => {
    if (!isNameMatched) {
      setErrorMsg(`Please type "${expectedName}" to confirm permanent deletion.`);
      return;
    }
    setErrorMsg('');
    setBusy(true);
    const res = await onPermanentDelete(employee.id, { removeLoginAccount });
    setBusy(false);
    if (res.success) {
      onClose();
    } else {
      setErrorMsg(res.error || 'Could not delete employee.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="employee-action-modal-title"
    >
      <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <EmployeeAvatar
              name={employee.name}
              photoUrl={employee.photoUrl}
              color={departmentColor}
              size="md"
            />
            <div className="min-w-0">
              <h2
                id="employee-action-modal-title"
                className="text-base sm:text-lg font-bold text-slate-900 dark:text-white truncate"
              >
                {employee.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {employee.id} · {departmentName}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close dialog"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 sm:px-6 py-5 space-y-4">
          {errorMsg && (
            <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-xs font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {step === 'choose' ? (
            <>
              <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <span>
                  Historical salary records, payment transactions, monthly leave history, minutes history, and audit logs are always preserved and never deleted automatically.
                </span>
              </div>

              {canDeactivate && !isAlreadyInactive && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-900/15 p-4 space-y-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                      <UserX className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                      Deactivate Employee (Recommended)
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      Hides <strong>{employee.name}</strong> from active employee lists while keeping their full profile and history available in records. You can reactivate later.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="deactivate-reason-input"
                      className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Reason (optional)
                    </label>
                    <input
                      id="deactivate-reason-input"
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Left company / contract ended"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-500"
                    />
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleDeactivate}
                    className="w-full min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'Deactivating…' : `Deactivate ${employee.name}`}
                  </button>
                </div>
              )}

              {canPermanentDelete && (
                <div className="rounded-xl border border-rose-200 dark:border-rose-900/70 bg-rose-50/50 dark:bg-rose-900/15 p-4 space-y-2.5">
                  <div>
                    <p className="text-sm font-bold text-rose-800 dark:text-rose-200 flex items-center gap-2">
                      <Trash2 className="w-4 h-4 text-rose-600 dark:text-rose-400" />
                      Permanently Delete Employee
                    </p>
                    <p className="text-xs text-rose-700/90 dark:text-rose-300 mt-1">
                      Removes <strong>{employee.name}</strong> from the employee directory after an additional confirmation step. Historical financial, leave, and minutes records remain preserved.
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setErrorMsg('');
                      setStep('confirm_delete');
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-white dark:bg-slate-900 border border-rose-300 dark:border-rose-700 hover:bg-rose-600 hover:text-white hover:border-rose-600 text-rose-700 dark:text-rose-300 text-sm font-bold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Continue to Permanent Delete…
                  </button>
                </div>
              )}

              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={onClose}
                  className="min-h-[42px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-start gap-2.5 px-3.5 py-3 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-xs text-rose-800 dark:text-rose-200 leading-relaxed">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Final Confirmation: This will permanently remove <strong>{employee.name}</strong> ({employee.id}) from the employee directory. Past salary payments, leave history, minutes history, and audit logs will remain saved.
                </span>
              </div>

              <div>
                <label
                  htmlFor="confirm-delete-name-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Type <strong>{expectedName}</strong> to confirm permanent delete:
                </label>
                <input
                  id="confirm-delete-name-input"
                  type="text"
                  value={confirmName}
                  onChange={(e) => setConfirmName(e.target.value)}
                  placeholder={expectedName}
                  autoFocus
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                />
              </div>

              {employee.linkedUsername && (
                <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 cursor-pointer text-xs text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={removeLoginAccount}
                    onChange={(e) => setRemoveLoginAccount(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>
                    Also remove linked app login record (<strong>@{employee.linkedUsername}</strong>). Leave unchecked to keep the login record intact. Note: Firebase Auth credentials can only be removed from the Firebase Console.
                  </span>
                </label>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setErrorMsg('');
                    setStep('choose');
                  }}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={busy || !isNameMatched}
                  onClick={handlePermanentDelete}
                  className="min-h-[44px] px-5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-bold transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                >
                  {busy ? 'Deleting…' : 'Confirm Permanent Delete'}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

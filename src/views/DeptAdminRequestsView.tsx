/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Send,
  ShieldCheck,
  Lock,
  Eye,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  FileText,
  Users,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatPKR } from '../utils/calculations';
import { formatMonthName, formatReadableDate, getTodayDateString } from '../utils/dateUtils';

export const DeptAdminRequestsView: React.FC = () => {
  const {
    state,
    userRole,
    canViewSalary,
    assignedDepartmentId,
    selectedMonth,
    setSelectedMonth,
    monthlySummaries,
    submitSalaryChangeRequest,
  } = useApp();

  const dept = state.departments.find((d) => d.id === assignedDepartmentId);
  const deptWorkers = useMemo(
    () =>
      state.employees.filter(
        (e) => !assignedDepartmentId || e.departmentId === assignedDepartmentId
      ),
    [state.employees, assignedDepartmentId]
  );

  const [selectedWorkerId, setSelectedWorkerId] = useState<string>(() => deptWorkers[0]?.id || '');
  const [proposedSalary, setProposedSalary] = useState<string>('');
  const [requestDate, setRequestDate] = useState<string>(getTodayDateString());
  const [reason, setReason] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  if (userRole !== 'dept_admin' || !assignedDepartmentId) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
        Department Admin assignment is required to access Salary Change Requests.
      </div>
    );
  }

  const effectiveWorkerId = selectedWorkerId || deptWorkers[0]?.id || '';
  const selectedWorker = deptWorkers.find((w) => w.id === effectiveWorkerId);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!effectiveWorkerId) {
      setFeedback({ type: 'error', text: 'Please select a worker from your department.' });
      return;
    }

    setSubmitting(true);
    const res = await submitSalaryChangeRequest({
      employeeId: effectiveWorkerId,
      proposedSalary: Number(proposedSalary),
      reason,
      requestDate,
    });
    setSubmitting(false);

    if (res.success) {
      setProposedSalary('');
      setReason('');
      setFeedback({
        type: 'success',
        text: 'Salary change request submitted to the Business Owner for approval. No salary changes take effect until approved by the Owner.',
      });
    } else {
      setFeedback({ type: 'error', text: res.error || 'Failed to submit salary request.' });
    }
  };

  const deptRequests = (state.salaryChangeRequests || []).filter(
    (r) => r.departmentId === assignedDepartmentId
  );

  const salaryPayments = state.salaryPayments || [];

  return (
    <div className="space-y-6 pb-20">
      {/* Department Admin Policy Banner */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-2xl p-5 border border-slate-800 shadow-lg">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-indigo-300 uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>{dept?.name || assignedDepartmentId} · Department Admin</span>
            </div>
            <h2 className="text-lg sm:text-xl font-black mt-1">
              Salary Change Request Portal
            </h2>
            <p className="text-xs text-slate-300 mt-1 max-w-2xl">
              Submit worker salary adjustment proposals directly to the Business Owner. Direct salary edits, bonuses, deductions, and payment approvals are strictly reserved for the Owner.
            </p>
          </div>

          <div
            className={`px-3 py-2 rounded-xl border text-xs font-bold flex items-center gap-2 self-start sm:self-auto ${
              canViewSalary
                ? 'bg-emerald-950/80 border-emerald-700 text-emerald-300'
                : 'bg-slate-800 border-slate-700 text-slate-300'
            }`}
          >
            {canViewSalary ? <Eye className="w-4 h-4" /> : <Lock className="w-4 h-4 text-amber-400" />}
            <span>
              Salary View: {canViewSalary ? 'Read-Only Permitted' : 'Hidden by Owner'}
            </span>
          </div>
        </div>
      </div>

      {/* Feedback */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Submit Salary Change Request Form */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
        <h3 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-2">
          <Send className="w-4 h-4 text-blue-600" />
          <span>Propose Worker Salary Change</span>
        </h3>

        <form onSubmit={handleSubmitRequest} className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Worker ({dept?.name}) <span className="text-rose-500">*</span>
            </label>
            <select
              value={effectiveWorkerId}
              onChange={(e) => setSelectedWorkerId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
              required
            >
              {deptWorkers.length === 0 ? (
                <option value="">No workers assigned to your department</option>
              ) : (
                deptWorkers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name} ({w.id})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Current Salary</label>
            <div className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-700 flex items-center justify-between">
              {canViewSalary && selectedWorker ? (
                <span>{formatPKR(selectedWorker.monthlySalary)}</span>
              ) : (
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Hidden by Owner Policy</span>
                </span>
              )}
            </div>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Proposed Monthly Salary (PKR) <span className="text-rose-500">*</span>
            </label>
            <input
              type="number"
              required
              min={1000}
              value={proposedSalary}
              onChange={(e) => setProposedSalary(e.target.value)}
              placeholder="e.g. 75000"
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Request Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              required
              value={requestDate}
              onChange={(e) => setRequestDate(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2">
            <label className="font-bold text-slate-700 block mb-1">
              Reason for Change <span className="text-rose-500">*</span>
            </label>
            <textarea
              rows={2}
              required
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Explain performance achievements, increased responsibilities, or correction need..."
              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="md:col-span-2 flex justify-end">
            <button
              type="submit"
              disabled={submitting || deptWorkers.length === 0}
              className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{submitting ? 'Submitting...' : 'Submit Request to Owner'}</span>
            </button>
          </div>
        </form>
      </div>

      {/* Department Salary Change Request History */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
            <FileText className="w-4 h-4 text-blue-600" />
            <span>Submitted Requests ({deptRequests.length})</span>
          </h3>
          <span className="text-[11px] text-slate-500">Approval status tracked in real time</span>
        </div>

        <div className="divide-y divide-slate-100 text-xs">
          {deptRequests.length === 0 ? (
            <div className="p-8 text-center text-slate-500">
              No salary change requests submitted for {dept?.name} yet.
            </div>
          ) : (
            deptRequests.map((req) => (
              <div key={req.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <strong className="text-slate-900">{req.workerName}</strong>
                    <span className="font-mono text-[11px] text-slate-400">({req.employeeId})</span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        req.status === 'approved'
                          ? 'bg-emerald-100 text-emerald-800'
                          : req.status === 'rejected'
                          ? 'bg-rose-100 text-rose-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {req.status}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1">{req.reason}</p>
                  <div className="text-[11px] text-slate-400 mt-1">
                    Request Date: {formatReadableDate(req.requestDate)}
                    {req.reviewedAt ? ` · Reviewed: ${formatReadableDate(req.reviewedAt.slice(0, 10))}` : ''}
                  </div>
                </div>

                <div className="text-left sm:text-right shrink-0">
                  <div className="text-[10px] text-slate-500 uppercase font-bold">Proposed Salary</div>
                  <div className="text-base font-black text-blue-700">
                    {formatPKR(req.approvedSalary || req.proposedSalary)}
                  </div>
                  {canViewSalary && req.currentSalary !== null && (
                    <div className="text-[11px] text-slate-500">
                      From {formatPKR(req.currentSalary)}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Optional Read-Only Department Salary View (Only when explicitly granted by Owner) */}
      {canViewSalary ? (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900 text-sm flex items-center gap-2">
                <Users className="w-4 h-4 text-emerald-600" />
                <span>Department Salary Overview (Read-Only)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Owner granted read-only salary visibility for {dept?.name}. Editing, bonuses, and payment actions remain disabled.
              </p>
            </div>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-xs font-bold text-slate-900"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Worker</th>
                  <th className="py-2.5 px-3">Monthly Base</th>
                  <th className="py-2.5 px-3">Net Payable ({formatMonthName(selectedMonth)})</th>
                  <th className="py-2.5 px-3 text-center">Payment Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {monthlySummaries.map((s) => {
                  const emp = deptWorkers.find((w) => w.id === s.employeeId);
                  const monthPaid = salaryPayments
                    .filter((p) => p.employeeId === s.employeeId && p.month === selectedMonth && p.status === 'paid')
                    .reduce((acc, p) => acc + p.paidAmount, 0);
                  const isPaid = monthPaid > 0 && monthPaid >= s.netPayableSalary - 0.01;

                  return (
                    <tr key={s.employeeId}>
                      <td className="py-3 px-4">
                        <strong className="text-slate-900 block">{s.employeeName}</strong>
                        <span className="text-[11px] font-mono text-slate-400">{s.employeeId}</span>
                      </td>
                      <td className="py-3 px-3 font-bold text-slate-800">
                        {formatPKR(emp?.monthlySalary || s.grossSalary)}
                      </td>
                      <td className="py-3 px-3 font-black text-slate-900">
                        {formatPKR(s.netPayableSalary)}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            isPaid
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {isPaid ? 'PAID' : 'PENDING'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="bg-slate-50 rounded-2xl border border-slate-200 p-5 flex items-center gap-3 text-xs text-slate-600">
          <Lock className="w-5 h-5 text-amber-500 shrink-0" />
          <div>
            <strong className="text-slate-900 block">Worker Salary Data Is Hidden</strong>
            <span>
              Per Owner security policy, worker salary amounts and payroll reports are restricted. You can still submit salary change requests above for Owner review.
            </span>
          </div>
        </div>
      )}
    </div>
  );
};

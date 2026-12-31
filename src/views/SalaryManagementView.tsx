/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Wallet,
  CheckCircle2,
  Clock,
  AlertCircle,
  Search,
  Edit3,
  Plus,
  Minus,
  CreditCard,
  History,
  Trash2,
  Download,
  Printer,
  ShieldCheck,
  ShieldAlert,
  Eye,
  Lock,
  Unlock,
  Check,
  X,
  FileText,
  Building,
  Target,
  AlertTriangle,
  UserPlus,
  PlusCircle,
  Sliders,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  Employee,
  EmployeePayrollSummary,
  PaymentMethod,
  SalaryPayment,
} from '../types';
import {
  formatPKR,
} from '../utils/calculations';
import { formatMonthName, formatReadableDate, getTodayDateString } from '../utils/dateUtils';
import { exportSalaryPaymentsReportToCSV, triggerPrintWindow } from '../utils/exportUtils';
import { LiveSalaryBreakdownCard } from '../components/LiveSalaryBreakdownCard';

interface SalaryManagementViewProps {
  onOpenAdvanceModal: () => void;
}

type ManagementSubTab = 'workers' | 'adjustments' | 'requests' | 'audit';

export const SalaryManagementView: React.FC<SalaryManagementViewProps> = ({
  onOpenAdvanceModal,
}) => {
  const {
    state,
    userRole,
    selectedMonth,
    setSelectedMonth,
    monthlySummaries,
    setWorkerMonthlySalary,
    adjustWorkerSalary,
    recordSalaryPayment,
    markWorkerSalaryPaidStatus,
    deleteSalaryPayment,
    reviewSalaryChangeRequest,
    saveSalaryRequestOwnerNote,
    addSalaryAdjustment,
    deleteSalaryAdjustment,
    finalizeMonthlyPayroll,
    applyPostFinalizationCorrection,
    ensureDeptAdminStaffRecord,
    setPreviewPayslip,
    setActiveTab,
  } = useApp();

  const [subTab, setSubTab] = useState<ManagementSubTab>('workers');
  const [searchTerm, setSearchTerm] = useState('');
  const [deptFilter, setDeptFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending' | 'unpaid'>('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Salary Edit / Increase / Decrease Modal
  const [salaryModalEmp, setSalaryModalEmp] = useState<Employee | null>(null);
  const [salaryMode, setSalaryMode] = useState<'set' | 'increase' | 'decrease'>('set');
  const [salaryValue, setSalaryValue] = useState<string>('');
  const [salaryIsPercent, setSalaryIsPercent] = useState<boolean>(false);
  const [salaryReason, setSalaryReason] = useState<string>('');
  const [salarySaving, setSalarySaving] = useState(false);

  // Individual Worker Payment History Modal & Delete Confirmation
  const [historyModalEmp, setHistoryModalEmp] = useState<Employee | null>(null);
  const [deletingPayment, setDeletingPayment] = useState<SalaryPayment | null>(null);
  const [deleteReason, setDeleteReason] = useState<string>('');
  const [deleteSaving, setDeleteSaving] = useState(false);

  // Adjustments filter & delete confirmation
  const [adjShowAllMonths, setAdjShowAllMonths] = useState(false);
  const [pendingDeleteAdjId, setPendingDeleteAdjId] = useState<string | null>(null);

  const rules = state.salaryRules;

  // Salary Requests Review State
  const [editedProposedMap, setEditedProposedMap] = useState<Record<string, string>>({});
  const [privateNoteDraftMap, setPrivateNoteDraftMap] = useState<Record<string, string>>({});
  const [reviewingReqId, setReviewingReqId] = useState<string | null>(null);

  // Audit Log filter
  const [auditSearch, setAuditSearch] = useState('');

  if (userRole !== 'owner') {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center">
        <ShieldAlert className="w-10 h-10 text-rose-600 mx-auto mb-2" />
        <h3 className="font-bold text-slate-900 text-base">Owner Authorization Required</h3>
        <p className="text-xs text-slate-500 mt-1">
          Only the Business Owner can access company-wide salary management and calculation controls.
        </p>
      </div>
    );
  }

  const salaryPayments = state.salaryPayments || [];
  const salaryRequests = state.salaryChangeRequests || [];
  const salaryAuditLogs = state.salaryAuditLogs || [];
  const salaryRequestNotes = state.salaryRequestNotes || {};

  const currentLock = state.payrollLocks[selectedMonth];
  const isMonthFinalized = Boolean(
    currentLock && (currentLock.isFinalized || currentLock.status === 'approved' || currentLock.status === 'paid')
  );

  // Detect any legacy Dept Admin accounts not yet linked to a staff Employee record
  const unlinkedDeptAdmins = useMemo(() => {
    return Object.values(state.userAccounts || {}).filter(
      (acc) => acc.role === 'dept_admin' && !acc.linkedEmployeeId
    );
  }, [state.userAccounts]);

  // Build per-staff salary, minutes & payment snapshot for selectedMonth
  const workerRows = useMemo(() => {
    return monthlySummaries.map((summary) => {
      const emp = state.employees.find((e) => e.id === summary.employeeId)!;
      const monthPayments = salaryPayments.filter(
        (p) => p.employeeId === summary.employeeId && p.month === selectedMonth
      );
      const paidPayments = monthPayments.filter((p) => p.status === 'paid');
      const paidAmount = Math.round(paidPayments.reduce((acc, p) => acc + p.paidAmount, 0) * 100) / 100;
      const pendingAmount = Math.max(
        0,
        Math.round((summary.estimatedPayableSalary - paidAmount) * 100) / 100
      );

      let paymentStatus: 'paid' | 'pending' | 'unpaid' = 'unpaid';
      if (paidAmount > 0 && pendingAmount <= 0.01) {
        paymentStatus = 'paid';
      } else if (paidAmount > 0 && pendingAmount > 0.01) {
        paymentStatus = 'pending';
      } else {
        paymentStatus = 'unpaid';
      }

      const latestPayment = monthPayments[0] || null;

      return {
        emp,
        summary,
        monthPayments,
        paidAmount,
        pendingAmount,
        paymentStatus,
        latestPayment,
      };
    });
  }, [monthlySummaries, state.employees, salaryPayments, selectedMonth]);

  // Aggregate KPIs using exact formula fields (no double counting)
  const totalBasicPayroll = workerRows.reduce((s, r) => s + r.summary.basicSalary, 0);
  const totalEarnedPayroll = workerRows.reduce((s, r) => s + (r.summary.earnedBasicSalary ?? r.summary.basicSalary), 0);
  const totalBonusesAll = workerRows.reduce((s, r) => s + r.summary.totalBonuses, 0);
  const totalDeductionsAll = workerRows.reduce((s, r) => s + r.summary.totalDeductions, 0);
  const totalNetPayroll = workerRows.reduce((s, r) => s + r.summary.estimatedPayableSalary, 0);
  const totalPaidSalaries = workerRows.reduce((s, r) => s + r.paidAmount, 0);
  const totalPendingSalaries = workerRows.reduce((s, r) => s + r.pendingAmount, 0);
  const paidWorkersCount = workerRows.filter((r) => r.paymentStatus === 'paid').length;
  const pendingRequestsCount = salaryRequests.filter((r) => r.status === 'pending').length;

  const filteredRows = workerRows.filter((row) => {
    if (deptFilter !== 'all' && row.summary.departmentId !== deptFilter) return false;
    if (statusFilter !== 'all' && row.paymentStatus !== statusFilter) return false;
    if (searchTerm.trim()) {
      const q = searchTerm.toLowerCase();
      if (
        !row.summary.employeeName.toLowerCase().includes(q) &&
        !row.summary.employeeId.toLowerCase().includes(q) &&
        !row.summary.departmentName.toLowerCase().includes(q)
      ) {
        return false;
      }
    }
    return true;
  });

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 5000);
  };

  const openSalaryModal = (emp: Employee, mode: 'set' | 'increase' | 'decrease') => {
    setSalaryModalEmp(emp);
    setSalaryMode(mode);
    setSalaryIsPercent(false);
    setSalaryValue(mode === 'set' ? String(emp.monthlySalary) : '');
    setSalaryReason('');
  };

  const handleSaveSalaryChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!salaryModalEmp) return;
    setSalarySaving(true);
    const val = Number(salaryValue);
    let res: { success: boolean; error?: string };
    if (salaryMode === 'set') {
      res = await setWorkerMonthlySalary(salaryModalEmp.id, val, salaryReason);
    } else {
      res = await adjustWorkerSalary(salaryModalEmp.id, salaryMode, val, salaryIsPercent, salaryReason);
    }
    setSalarySaving(false);
    if (res.success) {
      showToast('success', `Updated monthly basic salary for ${salaryModalEmp.name}.`);
      setSalaryModalEmp(null);
    } else {
      showToast('error', res.error || 'Failed to update salary.');
    }
  };

  // Quick Bonus / Deduction Modal
  const [adjModalEmp, setAdjModalEmp] = useState<Employee | null>(null);
  const [adjType, setAdjType] = useState<'performance_bonus' | 'bonus' | 'manual_deduction'>('performance_bonus');
  const [adjAmount, setAdjAmount] = useState<string>('');
  const [adjMethod, setAdjMethod] = useState<PaymentMethod>('Bank Transfer');
  const [adjDesc, setAdjDesc] = useState<string>('');

  // Record Payment Modal
  const [payModalEmp, setPayModalEmp] = useState<Employee | null>(null);
  const [payAmount, setPayAmount] = useState<string>('');
  const [payDate, setPayDate] = useState<string>(getTodayDateString());
  const [payMethod, setPayMethod] = useState<PaymentMethod>('Bank Transfer');
  const [payRef, setPayRef] = useState<string>('');
  const [payNotes, setPayNotes] = useState<string>('');
  const [paySaving, setPaySaving] = useState(false);

  // Breakdown Inspector Modal
  const [inspectSummary, setInspectSummary] = useState<EmployeePayrollSummary | null>(null);

  // Finalize / Reopen Modal State
  const [finalizeNote, setFinalizeNote] = useState<string>('');
  const [finalizeBusy, setFinalizeBusy] = useState(false);
  const [reopenModalOpen, setReopenModalOpen] = useState(false);
  const [reopenReason, setReopenReason] = useState('');

  const openQuickAdjustment = (
    emp: Employee,
    type: 'performance_bonus' | 'bonus' | 'manual_deduction'
  ) => {
    setAdjModalEmp(emp);
    setAdjType(type);
    setAdjAmount('');
    setAdjMethod(emp.contact?.paymentMethod || 'Bank Transfer');
    setAdjDesc('');
  };

  const handleSaveAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjModalEmp) return;
    const amt = Number(adjAmount);
    if (isNaN(amt) || amt <= 0) {
      showToast('error', 'Amount must be greater than PKR 0.');
      return;
    }
    addSalaryAdjustment({
      employeeId: adjModalEmp.id,
      date: getTodayDateString(),
      month: selectedMonth,
      type: adjType,
      amount: amt,
      description:
        adjDesc.trim() ||
        (adjType === 'performance_bonus'
          ? 'Owner Performance Bonus'
          : adjType === 'bonus'
          ? 'Owner Bonus'
          : 'Owner Deduction'),
      paymentMethod: adjMethod,
    });
    showToast('success', `Recorded PKR ${amt.toLocaleString()} adjustment for ${adjModalEmp.name}.`);
    setAdjModalEmp(null);
  };

  const openPayModal = (emp: Employee, pendingAmount: number) => {
    setPayModalEmp(emp);
    setPayAmount(String(Math.max(0, Math.round(pendingAmount))));
    setPayDate(getTodayDateString());
    setPayMethod(emp.contact?.paymentMethod || 'Bank Transfer');
    setPayRef('');
    setPayNotes(`Monthly salary payment for ${formatMonthName(selectedMonth)}`);
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payModalEmp) return;
    setPaySaving(true);
    const res = await recordSalaryPayment({
      employeeId: payModalEmp.id,
      month: selectedMonth,
      paidAmount: Number(payAmount),
      status: 'paid',
      paymentDate: payDate,
      paymentMethod: payMethod,
      referenceNumber: payRef,
      notes: payNotes,
    });
    setPaySaving(false);
    if (res.success) {
      showToast('success', `Salary payment recorded for ${payModalEmp.name}.`);
      setPayModalEmp(null);
    } else {
      showToast('error', res.error || 'Failed to record payment.');
    }
  };

  const handleQuickMarkStatus = async (emp: Employee, nextStatus: 'paid' | 'unpaid') => {
    const res = await markWorkerSalaryPaidStatus(
      emp.id,
      selectedMonth,
      nextStatus,
      emp.contact?.paymentMethod || 'Bank Transfer'
    );
    if (res.success) {
      showToast('success', `${emp.name} (${formatMonthName(selectedMonth)}) marked as ${nextStatus.toUpperCase()}.`);
    } else {
      showToast('error', res.error || 'Failed to update payment status.');
    }
  };

  const handleConfirmDeletePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletingPayment) return;
    setDeleteSaving(true);
    const res = await deleteSalaryPayment(deletingPayment.id, deleteReason);
    setDeleteSaving(false);
    if (res.success) {
      showToast('success', 'Salary payment entry deleted with audit trail.');
      setDeletingPayment(null);
      setDeleteReason('');
    } else {
      showToast('error', res.error || 'Failed to delete payment entry.');
    }
  };

  const handleFinalizeMonth = async () => {
    setFinalizeBusy(true);
    const res = await finalizeMonthlyPayroll(selectedMonth, finalizeNote || undefined);
    setFinalizeBusy(false);
    if (res.success) {
      showToast(
        'success',
        `Finalized ${formatMonthName(selectedMonth)} payroll into immutable monthly snapshots.`
      );
      setFinalizeNote('');
    } else {
      showToast('error', res.error || 'Failed to finalize payroll month.');
    }
  };

  const handleConfirmReopen = async (e: React.FormEvent) => {
    e.preventDefault();
    setFinalizeBusy(true);
    const res = await applyPostFinalizationCorrection(selectedMonth, reopenReason);
    setFinalizeBusy(false);
    if (res.success) {
      showToast('success', `${formatMonthName(selectedMonth)} reopened for Owner correction.`);
      setReopenModalOpen(false);
      setReopenReason('');
    } else {
      showToast('error', res.error || 'Failed to reopen finalized payroll.');
    }
  };

  const handleReviewRequest = async (reqId: string, decision: 'approved' | 'rejected') => {
    setReviewingReqId(reqId);
    const editedVal = editedProposedMap[reqId];
    const finalProposed = editedVal !== undefined && editedVal.trim() !== '' ? Number(editedVal) : undefined;
    const note = privateNoteDraftMap[reqId];
    const res = await reviewSalaryChangeRequest(reqId, decision, finalProposed, note);
    setReviewingReqId(null);
    if (res.success) {
      showToast(
        'success',
        decision === 'approved'
          ? 'Salary change request approved and worker salary updated.'
          : 'Salary change request rejected.'
      );
    } else {
      showToast('error', res.error || 'Failed to process request.');
    }
  };

  const handleSavePrivateNote = async (reqId: string) => {
    const text = privateNoteDraftMap[reqId] ?? salaryRequestNotes[reqId]?.note ?? '';
    const res = await saveSalaryRequestOwnerNote(reqId, text);
    if (res.success) {
      showToast('success', 'Owner private note saved.');
    } else {
      showToast('error', res.error || 'Failed to save private note.');
    }
  };

  const handleExportReport = () => {
    const exportRows = workerRows.map((r) => ({
      employeeId: r.summary.employeeId,
      employeeName: r.summary.employeeName,
      departmentName: r.summary.departmentName,
      month: selectedMonth,
      grossSalary: r.summary.basicSalary,
      bonusesAndAllowances: r.summary.totalBonuses,
      deductionsAndAdvances: r.summary.totalDeductions,
      netPayable: r.summary.estimatedPayableSalary,
      paidAmount: r.paidAmount,
      pendingAmount: r.pendingAmount,
      status: r.paymentStatus,
      paymentMethod: r.latestPayment?.paymentMethod || r.emp?.contact?.paymentMethod || 'Bank Transfer',
      paymentDate: r.latestPayment?.paymentDate || '--',
      referenceNumber: r.latestPayment?.referenceNumber || '',
    }));
    exportSalaryPaymentsReportToCSV(exportRows, selectedMonth);
  };

  const historyPaymentsForEmp = useMemo(() => {
    if (!historyModalEmp) return [];
    return salaryPayments.filter((p) => p.employeeId === historyModalEmp.id);
  }, [historyModalEmp, salaryPayments]);

  return (
    <div className="space-y-5">
      {/* Feedback Banner */}
      {feedback && (
        <div
          className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-600" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button onClick={() => setFeedback(null)} className="font-bold opacity-70 hover:opacity-100 cursor-pointer">
            ✕
          </button>
        </div>
      )}

      {/* Link Missing Dept Admin Staff Profiles Banner */}
      {unlinkedDeptAdmins.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <strong className="text-sm block">
              {unlinkedDeptAdmins.length} Department Admin account(s) need a Staff Salary Profile link
            </strong>
            <span className="text-indigo-800">
              Link each Department Admin so they receive their Personal Live Salary Dashboard and appear in Owner payroll calculations.
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            {unlinkedDeptAdmins.map((acc) => (
              <button
                key={acc.uid}
                type="button"
                onClick={async () => {
                  const res = await ensureDeptAdminStaffRecord(acc, 0);
                  if (res) {
                    showToast('success', `Linked staff salary profile for @${acc.username}.`);
                  } else {
                    showToast('error', 'Failed to link staff profile.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Link @{acc.username}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Unconfigured Deduction Rates Notice */}
      {!rules?.ratesConfiguredByOwner && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <strong>Extra-Minute Bonus is Active Automatically (Basic Salary ÷ Target Minutes)</strong>
              <p className="text-amber-800 mt-0.5">
                Extra-minute bonuses calculate automatically across all 4 departments. Shortage-minute, late, and absence deduction rates are currently Rs. 0 until configured in <strong>Salary Calculation Rules</strong>.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            className="px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 cursor-pointer"
          >
            Configure in Settings
          </button>
        </div>
      )}

      {/* Owner Header & Monthly Finalization Controls */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-slate-900 text-emerald-400 border border-slate-700 flex items-center gap-1">
                <ShieldCheck className="w-3 h-3" />
                <span>Owner-Only Authority</span>
              </span>
              <h2 className="text-lg font-bold text-slate-900">
                Payroll &amp; Salary Payments Console
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Single source of truth across all {state.departments.length} departments: live earned salaries, bonuses, deductions, advances, disbursements &amp; monthly snapshots.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="bg-slate-50 border border-slate-300 rounded-xl px-3 py-2 text-xs font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <button
              type="button"
              onClick={() => setActiveTab('minutes')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-bold cursor-pointer"
            >
              <Target className="w-3.5 h-3.5" />
              <span>Minutes &amp; Salary</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Salary Rules</span>
            </button>
            <button
              type="button"
              onClick={onOpenAdvanceModal}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-emerald-400" />
              <span>Bonus / Deduction / Advance</span>
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Salary Report CSV</span>
            </button>
            <button
              type="button"
              onClick={triggerPrintWindow}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {/* Finalization Snapshot Status Strip */}
        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs print:hidden">
          <div className="flex items-center gap-2">
            {isMonthFinalized ? (
              <>
                <Lock className="w-4 h-4 text-emerald-700 shrink-0" />
                <span className="text-slate-700">
                  <strong>{formatMonthName(selectedMonth)} is Finalized:</strong> Past payroll figures are frozen in an immutable snapshot and protected from future rule edits.
                </span>
              </>
            ) : (
              <>
                <Clock className="w-4 h-4 text-blue-600 shrink-0" />
                <span className="text-slate-700">
                  <strong>{formatMonthName(selectedMonth)} is Live (Draft):</strong> Salaries recalculate automatically as minutes, attendance, and adjustments update.
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isMonthFinalized ? (
              <button
                type="button"
                onClick={() => {
                  setReopenReason('');
                  setReopenModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Authorize Correction / Reopen</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={finalizeBusy}
                onClick={handleFinalizeMonth}
                className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{finalizeBusy ? 'Finalizing...' : 'Finalize Month Payroll'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Monthly KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
            <span className="text-[10px] font-bold text-slate-500 uppercase block">
              Estimated Payroll ({formatMonthName(selectedMonth)})
            </span>
            <div className="text-xl sm:text-2xl font-black text-slate-900 font-mono tabular-nums mt-1">
              {formatPKR(totalNetPayroll)}
            </div>
            <span className="text-[11px] text-slate-500 block mt-0.5 font-mono">
              Basic: {formatPKR(totalBasicPayroll)} · Earned: {formatPKR(totalEarnedPayroll)} · +{formatPKR(totalBonusesAll)} · -{formatPKR(totalDeductionsAll)}
            </span>
          </div>

          <div className="bg-emerald-50/70 p-4 rounded-xl border border-emerald-200">
            <span className="text-[10px] font-bold text-emerald-700 uppercase block">
              Total Paid Salaries
            </span>
            <div className="text-xl sm:text-2xl font-black text-emerald-700 font-mono tabular-nums mt-1">
              {formatPKR(totalPaidSalaries)}
            </div>
            <span className="text-[11px] text-emerald-700/80 block mt-0.5">
              {paidWorkersCount} / {workerRows.length} staff paid
            </span>
          </div>

          <div className="bg-amber-50/70 p-4 rounded-xl border border-amber-200">
            <span className="text-[10px] font-bold text-amber-800 uppercase block">
              Pending Salaries
            </span>
            <div className="text-xl sm:text-2xl font-black text-amber-700 font-mono tabular-nums mt-1">
              {formatPKR(totalPendingSalaries)}
            </div>
            <span className="text-[11px] text-amber-800/80 block mt-0.5">
              {workerRows.length - paidWorkersCount} awaiting payout
            </span>
          </div>

          <button
            type="button"
            onClick={() => setSubTab('requests')}
            className="bg-slate-900 text-white p-4 rounded-xl border border-slate-800 text-left hover:bg-slate-800 transition-colors cursor-pointer"
          >
            <span className="text-[10px] font-bold text-blue-400 uppercase block">
              Salary Change Requests
            </span>
            <div className="text-xl sm:text-2xl font-black text-white font-mono mt-1 flex items-center gap-2">
              <span>{pendingRequestsCount}</span>
              <span className="text-xs font-semibold text-amber-400">Awaiting Review</span>
            </div>
            <span className="text-[11px] text-slate-400 block mt-0.5">
              Click to inspect requests
            </span>
          </button>
        </div>
      </div>

      {/* Department-Wise Salary Expense Cards (4-Column Responsive Grid) */}
      <div>
        <h3 className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-2.5 flex items-center gap-1.5">
          <Building className="w-3.5 h-3.5 text-blue-600" />
          <span>Department-Wise Salary Expenses ({formatMonthName(selectedMonth)})</span>
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {state.departments.map((dept) => {
            const deptRows = workerRows.filter((r) => r.summary.departmentId === dept.id);
            const deptBasic = deptRows.reduce((s, r) => s + r.summary.basicSalary, 0);
            const deptEarned = deptRows.reduce((s, r) => s + (r.summary.earnedBasicSalary ?? r.summary.basicSalary), 0);
            const deptBonuses = deptRows.reduce((s, r) => s + r.summary.totalBonuses, 0);
            const deptDed = deptRows.reduce((s, r) => s + r.summary.totalDeductions, 0);
            const deptNet = deptRows.reduce((s, r) => s + r.summary.estimatedPayableSalary, 0);
            const deptPaid = deptRows.reduce((s, r) => s + r.paidAmount, 0);
            const deptPending = deptRows.reduce((s, r) => s + r.pendingAmount, 0);

            return (
              <div key={dept.id} className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs text-xs">
                <div className="flex items-start justify-between gap-2 pb-2 border-b border-slate-100">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: dept.color || '#2563eb' }}
                      />
                      <strong className="text-sm text-slate-900 truncate">{dept.name}</strong>
                    </div>
                    <span className="inline-block mt-1 text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Location: {dept.location || 'Office'}
                    </span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500 shrink-0">{deptRows.length} Staff</span>
                </div>
                <div className="mt-2.5 space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span>Basic Salary:</span>
                    <strong className="font-mono text-slate-900">{formatPKR(deptBasic)}</strong>
                  </div>
                  <div className="flex justify-between text-blue-700">
                    <span>Earned Till Today:</span>
                    <strong className="font-mono">{formatPKR(deptEarned)}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Bonuses:</span>
                    <strong className="font-mono text-emerald-700">+{formatPKR(deptBonuses)}</strong>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Total Deductions:</span>
                    <strong className="font-mono text-rose-600">-{formatPKR(deptDed)}</strong>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-100 font-bold text-slate-900">
                    <span>Estimated Net:</span>
                    <span className="font-mono">{formatPKR(deptNet)}</span>
                  </div>
                  <div className="flex justify-between text-[11px] font-mono">
                    <span className="text-emerald-700 font-semibold">Paid: {formatPKR(deptPaid)}</span>
                    <span className="text-amber-700 font-semibold">Pend: {formatPKR(deptPending)}</span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3 print:hidden">
        {[
          { id: 'workers' as ManagementSubTab, label: `Staff Salaries & Payments (${workerRows.length})`, icon: Wallet },
          {
            id: 'adjustments' as ManagementSubTab,
            label: `Bonuses, Deductions & Advances (${state.adjustments.filter((a) => a.month === selectedMonth).length})`,
            icon: PlusCircle,
          },
          {
            id: 'requests' as ManagementSubTab,
            label: `Salary Requests${pendingRequestsCount > 0 ? ` (${pendingRequestsCount})` : ''}`,
            icon: FileText,
          },
          { id: 'audit' as ManagementSubTab, label: `Payroll Audit Log (${salaryAuditLogs.length})`, icon: History },
        ].map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                active
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SUB-TAB 1: STAFF SALARIES & PAYMENTS */}
      {subTab === 'workers' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 grid grid-cols-1 md:grid-cols-4 gap-3 text-xs print:hidden">
            <div className="md:col-span-2 relative">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search worker or dept admin name, ID, department..."
                className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
              />
            </div>

            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
            >
              <option value="all">All Departments ({state.departments.length})</option>
              {state.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.location || 'Office'})
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-white border border-slate-300 rounded-xl px-3 py-2 font-semibold text-slate-800 focus:outline-hidden focus:border-blue-500"
            >
              <option value="all">All Payment Statuses</option>
              <option value="paid">Paid</option>
              <option value="pending">Pending / Partial</option>
              <option value="unpaid">Unpaid</option>
            </select>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Staff &amp; Dept</th>
                  <th className="py-3 px-3">Basic / Earned Salary</th>
                  <th className="py-3 px-3">Target / Comp Mins</th>
                  <th className="py-3 px-3">Bonuses / Ded.</th>
                  <th className="py-3 px-3">Estimated Payable</th>
                  <th className="py-3 px-3">Paid / Balance</th>
                  <th className="py-3 px-3 text-center">Status</th>
                  <th className="py-3 px-4 text-right print:hidden">Owner Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredRows.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-10 text-center text-slate-500">
                      No staff salary records match the current filters.
                    </td>
                  </tr>
                ) : (
                  filteredRows.map(({ emp, summary, paidAmount, pendingAmount, paymentStatus }) => (
                    <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5">
                          <span className="font-bold text-slate-900">{summary.employeeName}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${
                              summary.staffType === 'dept_admin'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-slate-100 text-slate-700'
                            }`}
                          >
                            {summary.staffType === 'dept_admin' ? 'Dept Admin' : 'Worker'}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {emp.id} · {summary.departmentName}
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-black font-mono tabular-nums text-slate-900">
                          {formatPKR(summary.basicSalary)}
                        </div>
                        <div className="text-[11px] font-mono tabular-nums text-blue-700 font-bold mt-0.5">
                          Earned: {formatPKR(summary.earnedBasicSalary ?? summary.basicSalary)}
                        </div>
                        {(summary.shortageSalaryReduction || 0) > 0 && (
                          <div className="text-[10px] font-mono text-amber-700">
                            -{formatPKR(summary.shortageSalaryReduction || 0)} short proration
                          </div>
                        )}
                        <div className="flex items-center gap-1 mt-1 print:hidden">
                          <button
                            type="button"
                            onClick={() => openSalaryModal(emp, 'set')}
                            className="px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer"
                            title="Edit Basic Salary"
                          >
                            <Edit3 className="w-2.5 h-2.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openSalaryModal(emp, 'increase')}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold inline-flex items-center cursor-pointer"
                            title="Increase Salary"
                          >
                            <Plus className="w-2.5 h-2.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openSalaryModal(emp, 'decrease')}
                            className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold inline-flex items-center cursor-pointer"
                            title="Decrease Salary"
                          >
                            <Minus className="w-2.5 h-2.5" />
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-mono tabular-nums text-[11px]">
                          <strong className="text-blue-700">{summary.completedMinutes}</strong>
                          <span className="text-slate-400"> / {summary.targetMinutes}m</span>
                        </div>

                        <div className="text-[10px] font-mono">
                          {summary.extraMinutes > 0 && (
                            <span className="text-emerald-700 font-bold block">
                              +{summary.extraMinutes} extra (+{formatPKR(summary.extraMinuteBonus)})
                            </span>
                          )}
                          {summary.shortageMinutes > 0 && (
                            <span className="text-rose-600 font-bold block">
                              -{summary.shortageMinutes} short
                            </span>
                          )}
                          {(summary.monthlyLeaveDays ?? 0) > 0 && (
                            <span className="text-amber-700 font-semibold block">
                              {summary.monthlyLeaveDays}d leave (excl. Sat/Sun)
                            </span>
                          )}
                          {summary.extraMinuteRate > 0 && (
                            <span className="text-slate-400 block">
                              Rs. {summary.extraMinuteRate.toFixed(2)}/min
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('minutes')}
                          className="mt-1 px-1.5 py-0.5 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer print:hidden"
                        >
                          <Target className="w-2.5 h-2.5" />
                          <span>Edit Leaves &amp; Mins</span>
                        </button>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="text-[11px] font-mono tabular-nums">
                          <span className="text-emerald-700 font-semibold block">
                            +{formatPKR(summary.extraMinuteBonus ?? 0)} Extra Bonus
                          </span>
                          {(summary.leaveDeduction ?? 0) > 0 && (
                            <span className="text-[10px] text-amber-700 block">
                              -{formatPKR(summary.leaveDeduction)} Leave Ded.
                            </span>
                          )}
                          {(summary.minutesDeduction ?? summary.shortageSalaryReduction ?? 0) > 0 && (
                            <span className="text-[10px] text-rose-600 block">
                              -{formatPKR(summary.minutesDeduction ?? summary.shortageSalaryReduction ?? 0)} Min. Ded.
                            </span>
                          )}
                          <span className="text-rose-700 font-bold block">
                            -{formatPKR(summary.totalDeductions)} Total Ded.
                          </span>
                        </div>
                        <div className="flex items-center gap-1 mt-1 print:hidden">
                          <button
                            type="button"
                            onClick={() => openQuickAdjustment(emp, 'performance_bonus')}
                            className="px-1.5 py-0.5 rounded bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[10px] font-bold cursor-pointer"
                          >
                            +Bonus
                          </button>
                          <button
                            type="button"
                            onClick={() => openQuickAdjustment(emp, 'manual_deduction')}
                            className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold cursor-pointer"
                          >
                            -Ded.
                          </button>
                        </div>
                      </td>

                      <td className="py-3.5 px-3">
                        <div className="font-black font-mono tabular-nums text-slate-900">
                          {formatPKR(summary.estimatedPayableSalary)}
                        </div>
                        <button
                          type="button"
                          onClick={() => setInspectSummary(summary)}
                          className="mt-1 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-bold inline-flex items-center gap-0.5 cursor-pointer print:hidden"
                        >
                          <Eye className="w-2.5 h-2.5" />
                          <span>Breakdown</span>
                        </button>
                      </td>

                      <td className="py-3.5 px-3 text-[11px] font-mono tabular-nums">
                        <div className="text-emerald-700 font-bold">Paid: {formatPKR(paidAmount)}</div>
                        <div className="text-amber-700 font-semibold">Pending: {formatPKR(pendingAmount)}</div>
                      </td>

                      <td className="py-3.5 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${
                            paymentStatus === 'paid'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : paymentStatus === 'pending'
                              ? 'bg-amber-50 text-amber-700 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {paymentStatus}
                        </span>
                      </td>

                      <td className="py-3.5 px-4 text-right print:hidden">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              openPayModal(
                                emp,
                                pendingAmount > 0 ? pendingAmount : summary.estimatedPayableSalary
                              )
                            }
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <CreditCard className="w-3 h-3" />
                            <span>Pay</span>
                          </button>

                          {paymentStatus !== 'paid' ? (
                            <button
                              type="button"
                              onClick={() => handleQuickMarkStatus(emp, 'paid')}
                              className="px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold cursor-pointer"
                            >
                              Mark Paid
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleQuickMarkStatus(emp, 'unpaid')}
                              className="px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[11px] font-bold cursor-pointer"
                            >
                              Mark Unpaid
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setHistoryModalEmp(emp)}
                            className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <History className="w-3 h-3" />
                            <span>History</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setPreviewPayslip(summary)}
                            className="px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            <span>Payslip</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* SUB-TAB 2: BONUSES, DEDUCTIONS & ADVANCES LEDGER */}
      {subTab === 'adjustments' && (() => {
        const visibleAdjustments = state.adjustments.filter((adj) => {
          if (!adjShowAllMonths && adj.month !== selectedMonth) return false;
          const emp = state.employees.find((e) => e.id === adj.employeeId);
          if (deptFilter !== 'all' && emp?.departmentId !== deptFilter) return false;
          if (searchTerm.trim()) {
            const q = searchTerm.toLowerCase();
            if (
              !(emp?.name || '').toLowerCase().includes(q) &&
              !adj.employeeId.toLowerCase().includes(q) &&
              !adj.description.toLowerCase().includes(q)
            ) {
              return false;
            }
          }
          return true;
        });

        const totalBonusesAdj = visibleAdjustments
          .filter((a) => a.type === 'bonus' || a.type === 'performance_bonus' || a.type === 'allowance' || a.type === 'overtime_manual')
          .reduce((s, a) => s + a.amount, 0);
        const totalAdvancesAdj = visibleAdjustments
          .filter((a) => a.type === 'advance')
          .reduce((s, a) => s + a.amount, 0);
        const totalManualDedAdj = visibleAdjustments
          .filter((a) => a.type === 'manual_deduction')
          .reduce((s, a) => s + a.amount, 0);

        return (
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Bonuses, Deductions &amp; Salary Advances ({adjShowAllMonths ? 'All Months' : formatMonthName(selectedMonth)})
                </h3>
                <p className="text-slate-500 mt-0.5">
                  Every bonus, allowance, penalty deduction, or salary advance entered here updates earned salaries across all screens automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAdjShowAllMonths((v) => !v)}
                  className={`px-3 py-2 rounded-xl font-bold border cursor-pointer ${
                    adjShowAllMonths
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  {adjShowAllMonths ? 'Showing All Months' : `Only ${formatMonthName(selectedMonth)}`}
                </button>
                <button
                  type="button"
                  onClick={onOpenAdvanceModal}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Bonus / Deduction / Advance</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-4 border-b border-slate-100 bg-slate-50/40 text-xs">
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-emerald-700 block">Approved Bonuses &amp; Allowances</span>
                <strong className="text-lg font-black font-mono text-emerald-800">+{formatPKR(totalBonusesAdj)}</strong>
              </div>
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-amber-800 block">Salary Advances</span>
                <strong className="text-lg font-black font-mono text-amber-800">{formatPKR(totalAdvancesAdj)}</strong>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase text-rose-700 block">Manual Deductions</span>
                <strong className="text-lg font-black font-mono text-rose-800">-{formatPKR(totalManualDedAdj)}</strong>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                  <tr>
                    <th className="py-3 px-4">Date &amp; Month</th>
                    <th className="py-3 px-3">Employee</th>
                    <th className="py-3 px-3">Type</th>
                    <th className="py-3 px-3">Description</th>
                    <th className="py-3 px-3">Method</th>
                    <th className="py-3 px-3 text-right">Amount</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {visibleAdjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No bonuses, deductions, or advances recorded for {adjShowAllMonths ? 'any month' : formatMonthName(selectedMonth)}.
                      </td>
                    </tr>
                  ) : (
                    visibleAdjustments.map((adj) => {
                      const emp = state.employees.find((e) => e.id === adj.employeeId);
                      const isPositive =
                        adj.type === 'bonus' ||
                        adj.type === 'performance_bonus' ||
                        adj.type === 'allowance' ||
                        adj.type === 'overtime_manual';
                      return (
                        <tr key={adj.id} className="hover:bg-slate-50">
                          <td className="py-3 px-4 font-mono text-slate-600">
                            <div>{formatReadableDate(adj.date)}</div>
                            <div className="text-[10px] text-slate-400">{adj.month}</div>
                          </td>
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{emp?.name || adj.employeeId}</div>
                            <div className="text-[10px] font-mono text-slate-500">{adj.employeeId}</div>
                          </td>
                          <td className="py-3 px-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                isPositive
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : adj.type === 'advance'
                                  ? 'bg-amber-100 text-amber-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {adj.type.replace('_', ' ')}
                            </span>
                          </td>
                          <td className="py-3 px-3 text-slate-700">{adj.description}</td>
                          <td className="py-3 px-3 text-slate-600">{adj.paymentMethod}</td>
                          <td
                            className={`py-3 px-3 text-right font-mono font-black ${
                              isPositive ? 'text-emerald-700' : 'text-rose-600'
                            }`}
                          >
                            {isPositive ? '+' : '-'}
                            {formatPKR(adj.amount)}
                          </td>
                          <td className="py-3 px-4 text-right">
                            {pendingDeleteAdjId === adj.id ? (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    deleteSalaryAdjustment(adj.id);
                                    setPendingDeleteAdjId(null);
                                    showToast('success', 'Adjustment deleted and salary recalculated.');
                                  }}
                                  className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold cursor-pointer"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setPendingDeleteAdjId(null)}
                                  className="px-2 py-1 rounded bg-slate-100 text-slate-700 text-[10px] font-bold cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setPendingDeleteAdjId(adj.id)}
                                className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Delete adjustment"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        );
      })()}

      {/* SUB-TAB 4: SALARY CHANGE REQUESTS */}
      {subTab === 'requests' && (
        <div className="space-y-4">
          {salaryRequests.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500">
              No salary change requests submitted yet.
            </div>
          ) : (
            salaryRequests.map((req) => {
              const emp = state.employees.find((e) => e.id === req.employeeId);
              const realCurrent = emp ? emp.monthlySalary : req.currentSalary || 0;
              const proposedDraft =
                editedProposedMap[req.id] !== undefined ? editedProposedMap[req.id] : String(req.proposedSalary);
              const numericProposed = Number(proposedDraft) || req.proposedSalary;
              const diff = numericProposed - realCurrent;
              const savedPrivateNote = salaryRequestNotes[req.id]?.note || '';
              const privateDraft =
                privateNoteDraftMap[req.id] !== undefined ? privateNoteDraftMap[req.id] : savedPrivateNote;

              return (
                <div
                  key={req.id}
                  className={`bg-white rounded-2xl border p-5 shadow-xs space-y-4 ${
                    req.status === 'pending' ? 'border-amber-300' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-100">
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-sm text-slate-900">{req.workerName}</strong>
                        <span className="text-[11px] font-mono text-slate-500">({req.employeeId})</span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold">
                          {req.departmentName || req.departmentId}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Requested by <strong>{req.requestedByName}</strong> on {formatReadableDate(req.requestDate)}
                      </p>
                    </div>
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider self-start sm:self-auto ${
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

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] text-slate-500 uppercase font-bold block">
                        Current Basic Salary
                      </span>
                      <strong className="text-base font-mono text-slate-900">{formatPKR(realCurrent)}</strong>
                    </div>

                    <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200">
                      <span className="text-[10px] text-blue-700 uppercase font-bold block">
                        Proposed Salary
                      </span>
                      {req.status === 'pending' ? (
                        <div className="flex items-center gap-2 mt-1">
                          <input
                            type="number"
                            min={1}
                            value={proposedDraft}
                            onChange={(e) =>
                              setEditedProposedMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                            }
                            className="w-32 bg-white border border-blue-300 rounded-lg px-2.5 py-1 font-mono font-bold text-slate-900"
                          />
                          <span className={`text-[11px] font-bold ${diff >= 0 ? 'text-emerald-700' : 'text-rose-600'}`}>
                            {diff >= 0 ? '+' : ''}
                            {formatPKR(diff)}
                          </span>
                        </div>
                      ) : (
                        <strong className="text-base font-mono text-blue-900">
                          {formatPKR(req.approvedSalary || req.proposedSalary)}
                        </strong>
                      )}
                    </div>

                    <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                      <span className="text-[10px] text-slate-500 uppercase font-bold block">Reason</span>
                      <p className="text-slate-700 mt-0.5 leading-relaxed">{req.reason}</p>
                    </div>
                  </div>

                  <div className="bg-slate-900 text-white rounded-xl p-3.5 text-xs space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-amber-400 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        <span>Owner Private Note</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => handleSavePrivateNote(req.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold text-[11px] border border-slate-700 cursor-pointer"
                      >
                        Save Note
                      </button>
                    </div>
                    <input
                      type="text"
                      value={privateDraft}
                      onChange={(e) =>
                        setPrivateNoteDraftMap((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Confidential owner note..."
                      className="w-full bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-white placeholder-slate-400"
                    />
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex items-center justify-end gap-2 pt-1">
                      <button
                        type="button"
                        disabled={reviewingReqId === req.id}
                        onClick={() => handleReviewRequest(req.id, 'rejected')}
                        className="px-4 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Reject</span>
                      </button>
                      <button
                        type="button"
                        disabled={reviewingReqId === req.id}
                        onClick={() => handleReviewRequest(req.id, 'approved')}
                        className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve &amp; Apply</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* SUB-TAB 5: IMMUTABLE SALARY AUDIT LOG */}
      {subTab === 'audit' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div>
              <h3 className="font-bold text-slate-900 text-sm">Immutable Salary &amp; Finalization Audit Trail</h3>
              <p className="text-slate-500 mt-0.5">
                Every basic salary change, rule update, finalization snapshot, correction, payment, and deletion is permanently logged.
              </p>
            </div>
            <input
              type="text"
              value={auditSearch}
              onChange={(e) => setAuditSearch(e.target.value)}
              placeholder="Filter audit logs..."
              className="bg-white border border-slate-300 rounded-xl px-3 py-1.5 text-slate-900"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-2.5 px-4">Timestamp</th>
                  <th className="py-2.5 px-3">Action</th>
                  <th className="py-2.5 px-3">Target</th>
                  <th className="py-2.5 px-3">Old Value</th>
                  <th className="py-2.5 px-3">New Value</th>
                  <th className="py-2.5 px-3">Reason</th>
                  <th className="py-2.5 px-4">Performed By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {salaryAuditLogs
                  .filter((l) => {
                    if (!auditSearch.trim()) return true;
                    const q = auditSearch.toLowerCase();
                    return (
                      l.action.toLowerCase().includes(q) ||
                      (l.employeeName || '').toLowerCase().includes(q) ||
                      l.newValue.toLowerCase().includes(q) ||
                      (l.reason || '').toLowerCase().includes(q)
                    );
                  })
                  .map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-4 font-mono text-[11px] text-slate-500">
                        {new Date(log.timestamp).toLocaleString()}
                      </td>
                      <td className="py-2.5 px-3 font-bold text-slate-900">{log.action}</td>
                      <td className="py-2.5 px-3">
                        {log.employeeName || log.employeeId || '--'}
                        {log.month ? <span className="text-slate-400 ml-1">({log.month})</span> : null}
                      </td>
                      <td className="py-2.5 px-3 text-slate-500 font-mono">{log.oldValue}</td>
                      <td className="py-2.5 px-3 text-blue-700 font-mono font-bold">{log.newValue}</td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs">{log.reason || '--'}</td>
                      <td className="py-2.5 px-4 text-slate-700">{log.performedBy}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        </div>
      )}



      {/* MODAL: EDIT / INCREASE / DECREASE BASIC SALARY */}
      {salaryModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base">
                  {salaryMode === 'set'
                    ? 'Edit Monthly Basic Salary'
                    : salaryMode === 'increase'
                    ? 'Increase Basic Salary'
                    : 'Decrease Basic Salary'}
                </h3>
                <p className="text-xs text-slate-500">
                  {salaryModalEmp.name} ({salaryModalEmp.id}) · Current: {formatPKR(salaryModalEmp.monthlySalary)}
                </p>
              </div>
              <button onClick={() => setSalaryModalEmp(null)} className="text-slate-400 hover:text-slate-700 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveSalaryChange} className="mt-4 space-y-4 text-xs">
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                {(['set', 'increase', 'decrease'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setSalaryMode(m);
                      setSalaryValue(m === 'set' ? String(salaryModalEmp.monthlySalary) : '');
                    }}
                    className={`py-1.5 rounded-lg font-bold capitalize cursor-pointer ${
                      salaryMode === m ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-500'
                    }`}
                  >
                    {m === 'set' ? 'Set Exact' : m}
                  </button>
                ))}
              </div>

              {salaryMode !== 'set' && (
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      checked={!salaryIsPercent}
                      onChange={() => setSalaryIsPercent(false)}
                    />
                    <span>Fixed PKR Amount</span>
                  </label>
                  <label className="flex items-center gap-1.5 cursor-pointer font-semibold">
                    <input
                      type="radio"
                      checked={salaryIsPercent}
                      onChange={() => setSalaryIsPercent(true)}
                    />
                    <span>Percentage (%)</span>
                  </label>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  {salaryMode === 'set'
                    ? 'New Monthly Basic Salary (PKR)'
                    : salaryIsPercent
                    ? 'Percentage (%)'
                    : 'Adjustment Amount (PKR)'}
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={salaryValue}
                  onChange={(e) => setSalaryValue(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Reason / Audit Note</label>
                <input
                  type="text"
                  value={salaryReason}
                  onChange={(e) => setSalaryReason(e.target.value)}
                  placeholder="e.g. Annual increment, role promotion"
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSalaryModalEmp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={salarySaving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {salarySaving ? 'Saving...' : 'Save Salary'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}



      {/* MODAL: QUICK BONUS / DEDUCTION */}
      {adjModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base">
                  {adjType === 'manual_deduction' ? 'Add Other Deduction' : 'Add Bonus'}
                </h3>
                <p className="text-xs text-slate-500">
                  {adjModalEmp.name} · {formatMonthName(selectedMonth)}
                </p>
              </div>
              <button onClick={() => setAdjModalEmp(null)} className="text-slate-400 hover:text-slate-700 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveAdjustment} className="mt-4 space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Type</label>
                <select
                  value={adjType}
                  onChange={(e) => setAdjType(e.target.value as any)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-bold text-slate-900"
                >
                  <option value="performance_bonus">Performance Bonus (+)</option>
                  <option value="bonus">Other Bonus (+)</option>
                  <option value="manual_deduction">Other Deduction (-)</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Amount (PKR)</label>
                <input
                  type="number"
                  required
                  min={1}
                  step="0.01"
                  value={adjAmount}
                  onChange={(e) => setAdjAmount(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-900"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Payment Method</label>
                <select
                  value={adjMethod}
                  onChange={(e) => setAdjMethod(e.target.value as PaymentMethod)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-bold text-slate-900"
                >
                  <option value="Bank Transfer">Bank Transfer</option>
                  <option value="JazzCash">JazzCash</option>
                  <option value="Easypaisa">Easypaisa</option>
                  <option value="Cash">Cash</option>
                </select>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Description / Reason</label>
                <input
                  type="text"
                  required
                  value={adjDesc}
                  onChange={(e) => setAdjDesc(e.target.value)}
                  placeholder={
                    adjType === 'manual_deduction'
                      ? 'e.g. Equipment damage / penalty'
                      : 'e.g. Monthly target achieved'
                  }
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdjModalEmp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`px-5 py-2 rounded-xl text-white font-bold cursor-pointer ${
                    adjType === 'manual_deduction' ? 'bg-rose-600 hover:bg-rose-500' : 'bg-emerald-600 hover:bg-emerald-500'
                  }`}
                >
                  Save Adjustment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: RECORD SALARY PAYMENT */}
      {payModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base">Record Salary Payment</h3>
                <p className="text-xs text-slate-500">
                  {payModalEmp.name} ({payModalEmp.id}) · {formatMonthName(selectedMonth)}
                </p>
              </div>
              <button onClick={() => setPayModalEmp(null)} className="text-slate-400 hover:text-slate-700 font-bold">
                ✕
              </button>
            </div>

            <form onSubmit={handleRecordPayment} className="mt-4 space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Paid Amount (PKR)</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={payAmount}
                    onChange={(e) => setPayAmount(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono font-bold text-slate-900"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Payment Date</label>
                  <input
                    type="date"
                    required
                    value={payDate}
                    onChange={(e) => setPayDate(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Method</label>
                  <select
                    value={payMethod}
                    onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-bold text-slate-900"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Cash">Cash</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Transaction Ref #</label>
                  <input
                    type="text"
                    value={payRef}
                    onChange={(e) => setPayRef(e.target.value)}
                    placeholder="Optional TID / Ref"
                    className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 font-mono text-slate-900"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Payment Notes</label>
                <input
                  type="text"
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayModalEmp(null)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={paySaving}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {paySaving ? 'Recording...' : 'Confirm Payment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: AUTHORIZE POST-FINALIZATION CORRECTION */}
      {reopenModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900">
            <h3 className="font-bold text-base text-slate-900">
              Authorize Post-Finalization Correction
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              {formatMonthName(selectedMonth)} is currently frozen in an immutable payroll snapshot. Enter an Owner audit reason to reopen for edits, then click Finalize Month Payroll again once finished.
            </p>
            <form onSubmit={handleConfirmReopen} className="mt-4 space-y-3 text-xs">
              <input
                type="text"
                required
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Reason for post-finalization correction..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3 py-2.5 text-slate-900"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReopenModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 font-bold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={finalizeBusy}
                  className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold cursor-pointer"
                >
                  {finalizeBusy ? 'Reopening...' : 'Reopen & Log Audit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: INSPECT LIVE BREAKDOWN CARD */}
      {inspectSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-6 overflow-y-auto">
          <div className="relative w-full max-w-4xl my-auto">
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setInspectSummary(null)}
                className="p-2 rounded-full bg-slate-900 text-white hover:bg-slate-800 border border-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <LiveSalaryBreakdownCard
              summary={inspectSummary}
              onPrintPayslip={() => {
                setPreviewPayslip(inspectSummary);
                setInspectSummary(null);
              }}
            />
          </div>
        </div>
      )}

      {/* MODAL: INDIVIDUAL WORKER PAYMENT HISTORY + DELETE INCORRECT ENTRY */}
      {historyModalEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 text-slate-900 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-bold text-base">
                  Payment History: {historyModalEmp.name}
                </h3>
                <p className="text-xs text-slate-500">
                  {historyModalEmp.id} · All recorded salary disbursements across months
                </p>
              </div>
              <button
                onClick={() => {
                  setHistoryModalEmp(null);
                  setDeletingPayment(null);
                }}
                className="text-slate-400 hover:text-slate-700 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 overflow-y-auto flex-1 space-y-2.5 text-xs">
              {historyPaymentsForEmp.length === 0 ? (
                <div className="p-8 text-center bg-slate-50 rounded-xl text-slate-500">
                  No salary payments recorded yet for {historyModalEmp.name}.
                </div>
              ) : (
                historyPaymentsForEmp.map((p) => (
                  <div
                    key={p.id}
                    className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <strong className="text-slate-900">{formatMonthName(p.month)}</strong>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            p.status === 'paid'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {p.status}
                        </span>
                        <span className="text-slate-500">{p.paymentMethod}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Date: {formatReadableDate(p.paymentDate)}
                        {p.referenceNumber ? ` · Ref: ${p.referenceNumber}` : ''}
                        {p.notes ? ` · ${p.notes}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <strong className="text-sm font-black font-mono text-emerald-700">
                        {formatPKR(p.paidAmount)}
                      </strong>
                      <button
                        type="button"
                        onClick={() => {
                          setDeletingPayment(p);
                          setDeleteReason('');
                        }}
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-100 cursor-pointer"
                        title="Delete incorrect salary payment entry (Owner only, audit logged)"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}

              {deletingPayment && (
                <form
                  onSubmit={handleConfirmDeletePayment}
                  className="p-4 rounded-xl bg-rose-50 border border-rose-200 space-y-2.5 mt-3"
                >
                  <div className="font-bold text-rose-900">
                    Delete Salary Entry ({formatPKR(deletingPayment.paidAmount)} on {deletingPayment.paymentDate})?
                  </div>
                  <input
                    type="text"
                    required
                    value={deleteReason}
                    onChange={(e) => setDeleteReason(e.target.value)}
                    placeholder="Mandatory reason for audit log"
                    className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 text-slate-900"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setDeletingPayment(null)}
                      className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={deleteSaving}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer disabled:opacity-50"
                    >
                      {deleteSaving ? 'Deleting...' : 'Confirm Delete & Log'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

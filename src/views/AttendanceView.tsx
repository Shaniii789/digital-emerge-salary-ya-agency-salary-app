/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Download,
  CheckCheck,
  Edit3,
  History,
  Info,
  Search,
  Send,
  ShieldCheck,
  Settings,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AttendanceStatus, Employee } from '../types';
import {
  calculateAttendanceRecordDeductions,
  formatPKR,
  timeToMinutes,
} from '../utils/calculations';
import {
  getTodayDateString,
  isWeekendDay,
  getDayOfWeekName,
} from '../utils/dateUtils';
import {
  computeLateMinutesFromCheckIn,
  formatShiftTime12h,
  getDepartmentAttendancePolicy,
  getEffectiveShiftForEmployee,
  isShujabadDepartment,
} from '../utils/departmentRules';
import { exportAttendanceToCSV } from '../utils/exportUtils';

const STATUS_BUTTON_LABELS: Record<string, string> = {
  present: 'Present',
  late: 'Late',
  half_day: 'Half Day',
  weekly_off: 'Weekly Off',
  absent: 'Absent',
  paid_leave: 'Paid Leave',
  unpaid_leave: 'Unpaid Leave',
  holiday: 'Holiday',
  special_work: 'Special Work',
};

export const AttendanceView: React.FC = () => {
  const {
    state,
    userRole,
    canViewSalary,
    assignedDepartmentId,
    selectedDate,
    setSelectedDate,
    selectedDepartmentId,
    setSelectedDepartmentId,
    markAttendance,
    markBatchAttendance,
    submitDeptAdminAttendance,
    submitBatchDeptAdminAttendance,
    toggleSpecialWorkingDay,
    setSelectedEmployeeForLedger,
    setLedgerModalOpen,
    setActiveTab,
  } = useApp();

  const isOwner = userRole === 'owner';
  const isDeptAdmin = userRole === 'dept_admin';

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeCorrectionEmp, setActiveCorrectionEmp] = useState<Employee | null>(null);
  const [correctionDate, setCorrectionDate] = useState<string>(selectedDate);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceStatus>('present');
  const [correctionCheckIn, setCorrectionCheckIn] = useState<string>('09:00');
  const [correctionCheckOut, setCorrectionCheckOut] = useState<string>('17:00');
  const [correctionManualLateMins, setCorrectionManualLateMins] = useState<number>(0);
  const [correctionNotes, setCorrectionNotes] = useState<string>('');
  const [correctionReason, setCorrectionReason] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [batchOwnerSubmitting, setBatchOwnerSubmitting] = useState<boolean>(false);
  const [savingStatusByEmp, setSavingStatusByEmp] = useState<
    Record<string, AttendanceStatus>
  >({});

  // Dept Admin worker selection & batch marking state
  const adminDeptObj = state.departments.find((d) => d.id === assignedDepartmentId);
  const adminPolicy = getDepartmentAttendancePolicy(
    assignedDepartmentId || undefined,
    state.settings,
    state.departments,
    adminDeptObj?.name
  );
  const [workerSearch, setWorkerSearch] = useState<string>('');
  const [selectedWorkerIds, setSelectedWorkerIds] = useState<string[]>([]);
  const [batchStatus, setBatchStatus] = useState<AttendanceStatus>('present');
  const [batchCheckIn, setBatchCheckIn] = useState<string>(adminPolicy.officialShiftStart);
  const [batchLateMinutes, setBatchLateMinutes] = useState<number>(0);
  const [batchNotes, setBatchNotes] = useState<string>('');
  const [batchSubmitting, setBatchSubmitting] = useState<boolean>(false);

  const today = getTodayDateString();

  useEffect(() => {
    setSelectedWorkerIds([]);
  }, [selectedDate, assignedDepartmentId]);

  useEffect(() => {
    setBatchCheckIn(adminPolicy.officialShiftStart);
    setBatchStatus('present');
    setBatchLateMinutes(0);
  }, [assignedDepartmentId, adminPolicy.officialShiftStart]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setFeedback({ type, text });
    setTimeout(() => setFeedback(null), 6000);
  };

  // Navigate date
  const changeDateByDays = (delta: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(Date.UTC(y, m - 1, d));
    dateObj.setUTCDate(dateObj.getUTCDate() + delta);
    const newY = dateObj.getUTCFullYear();
    const newM = String(dateObj.getUTCMonth() + 1).padStart(2, '0');
    const newD = String(dateObj.getUTCDate()).padStart(2, '0');
    setSelectedDate(`${newY}-${newM}-${newD}`);
  };

  const handleBatchStatusSelect = (nextStatus: AttendanceStatus) => {
    setBatchStatus(nextStatus);
    if (nextStatus === 'present') {
      setBatchCheckIn(adminPolicy.officialShiftStart);
      setBatchLateMinutes(0);
    } else if (nextStatus === 'late') {
      const grace = state.salaryRules?.lateGracePeriodMinutes ?? state.settings.lateGracePeriodMinutes ?? 15;
      const defaultLateOffset = grace + 15;
      const startMin = timeToMinutes(adminPolicy.officialShiftStart) + defaultLateOffset;
      const hh = String(Math.floor(startMin / 60) % 24).padStart(2, '0');
      const mm = String(startMin % 60).padStart(2, '0');
      const suggestedIn =
        computeLateMinutesFromCheckIn(batchCheckIn, adminPolicy.officialShiftStart) > 0
          ? batchCheckIn
          : `${hh}:${mm}`;
      setBatchCheckIn(suggestedIn);
      setBatchLateMinutes(computeLateMinutesFromCheckIn(suggestedIn, adminPolicy.officialShiftStart));
    } else if (nextStatus === 'half_day') {
      setBatchCheckIn(adminPolicy.officialShiftStart);
      setBatchLateMinutes(0);
    } else {
      setBatchLateMinutes(0);
    }
  };

  // Open entry/edit modal (Available for BOTH Owner and Dept Admin)
  const openCorrection = (emp: Employee) => {
    const existing = state.attendance[`${emp.id}_${selectedDate}`];
    const dept = state.departments.find((d) => d.id === emp.departmentId);
    const policy = getDepartmentAttendancePolicy(emp.departmentId, state.settings, state.departments, dept?.name);
    const shift = getEffectiveShiftForEmployee(emp, state.settings, state.departments, dept?.name);
    const baseAllowedStatuses = isOwner ? policy.ownerAllowedStatuses : policy.deptAdminAllowedStatuses;
    const allowedStatuses =
      !policy.isShujabad &&
      existing?.status &&
      existing.status !== 'not_marked' &&
      !baseAllowedStatuses.includes(existing.status)
        ? [existing.status, ...baseAllowedStatuses]
        : baseAllowedStatuses;

    const initialStatus: AttendanceStatus =
      existing?.status && allowedStatuses.includes(existing.status)
        ? existing.status
        : 'present';
    const initialCheckIn = existing?.checkInTime || shift.shiftStartTime;
    const computedLate = computeLateMinutesFromCheckIn(initialCheckIn, shift.shiftStartTime);

    setActiveCorrectionEmp(emp);
    setCorrectionDate(selectedDate);
    setCorrectionStatus(initialStatus);
    setCorrectionCheckIn(initialCheckIn);
    setCorrectionCheckOut(existing?.checkOutTime || shift.shiftEndTime);
    setCorrectionManualLateMins(
      existing?.manualLateMinutes ?? (computedLate > 0 ? computedLate : 20)
    );
    setCorrectionNotes(existing?.notes || '');
    setCorrectionReason('');
  };

  const handleModalStatusChange = (nextStatus: AttendanceStatus) => {
    if (!activeCorrectionEmp) return;
    const dept = state.departments.find((d) => d.id === activeCorrectionEmp.departmentId);
    const shift = getEffectiveShiftForEmployee(
      activeCorrectionEmp,
      state.settings,
      state.departments,
      dept?.name
    );

    setCorrectionStatus(nextStatus);
    if (nextStatus === 'present') {
      if (!correctionCheckIn) setCorrectionCheckIn(shift.shiftStartTime);
      setCorrectionManualLateMins(computeLateMinutesFromCheckIn(correctionCheckIn || shift.shiftStartTime, shift.shiftStartTime));
    } else if (nextStatus === 'late') {
      const grace = state.salaryRules?.lateGracePeriodMinutes ?? state.settings.lateGracePeriodMinutes ?? 15;
      const currentLate = computeLateMinutesFromCheckIn(correctionCheckIn, shift.shiftStartTime);
      if (currentLate <= 0) {
        const defaultLateOffset = grace + 15;
        const startMin = timeToMinutes(shift.shiftStartTime) + defaultLateOffset;
        const hh = String(Math.floor(startMin / 60) % 24).padStart(2, '0');
        const mm = String(startMin % 60).padStart(2, '0');
        setCorrectionCheckIn(`${hh}:${mm}`);
        setCorrectionManualLateMins(defaultLateOffset);
      } else {
        setCorrectionManualLateMins(currentLate);
      }
    }
  };

  const handleModalCheckInChange = (val: string) => {
    setCorrectionCheckIn(val);
    if (activeCorrectionEmp) {
      const dept = state.departments.find((d) => d.id === activeCorrectionEmp.departmentId);
      const shift = getEffectiveShiftForEmployee(
        activeCorrectionEmp,
        state.settings,
        state.departments,
        dept?.name
      );
      const computed = computeLateMinutesFromCheckIn(val, shift.shiftStartTime);
      if (correctionStatus === 'late') {
        setCorrectionManualLateMins(computed);
      }
    }
  };

  const handleSaveCorrection = async () => {
    if (!activeCorrectionEmp || submitting) return;
    const existingRecord = state.attendance[`${activeCorrectionEmp.id}_${selectedDate}`];
    const isEditingExisting = Boolean(existingRecord && existingRecord.status !== 'not_marked');
    const usesTimes =
      correctionStatus === 'present' ||
      correctionStatus === 'late' ||
      correctionStatus === 'half_day' ||
      correctionStatus === 'special_work';

    setSubmitting(true);
    try {
      if (isDeptAdmin) {
        const res = await submitDeptAdminAttendance(
          activeCorrectionEmp.id,
          selectedDate,
          correctionStatus,
          usesTimes ? correctionCheckIn : null,
          correctionNotes,
          correctionStatus === 'late' ? correctionManualLateMins : undefined,
          usesTimes ? correctionCheckOut : null,
          correctionReason.trim() || (isEditingExisting ? 'Edited by Department Admin' : undefined)
        );
        if (res.success) {
          showToast(
            'success',
            isEditingExisting
              ? `Attendance updated for ${activeCorrectionEmp.name} on ${selectedDate}.`
              : `Attendance submitted for ${activeCorrectionEmp.name} on ${selectedDate}.`
          );
          setSelectedWorkerIds((prev) => prev.filter((id) => id !== activeCorrectionEmp.id));
          setActiveCorrectionEmp(null);
        } else {
          showToast('error', res.error || 'Could not save attendance.');
        }
        return;
      }

      const res = await markAttendance(
        activeCorrectionEmp.id,
        correctionDate,
        correctionStatus,
        usesTimes ? correctionCheckIn : null,
        usesTimes ? correctionCheckOut : null,
        correctionNotes,
        correctionReason.trim() || (isEditingExisting ? 'Edited by owner' : 'Manual entry by owner'),
        correctionStatus === 'late' ? correctionManualLateMins : undefined,
        selectedDate
      );
      if (res.success) {
        if (correctionDate !== selectedDate) {
          setSelectedDate(correctionDate);
        }
        showToast(
          'success',
          correctionDate !== selectedDate
            ? `Attendance moved to ${correctionDate} and updated for ${activeCorrectionEmp.name}.`
            : `Attendance updated for ${activeCorrectionEmp.name} on ${correctionDate}.`
        );
        setActiveCorrectionEmp(null);
      } else {
        showToast('error', res.error || 'Could not update attendance.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Unexpected error while saving attendance.');
    } finally {
      setSubmitting(false);
    }
  };

  // Batch Submit Selected Workers for Dept Admin
  const handleBatchDeptAdminSubmit = async () => {
    if (!isDeptAdmin || batchSubmitting) return;
    if (selectedWorkerIds.length === 0) {
      showToast('error', 'Select one or more unmarked workers in your department first.');
      return;
    }

    setBatchSubmitting(true);
    try {
      const entries = selectedWorkerIds.map((empId) => ({
        employeeId: empId,
        status: batchStatus,
        checkInTime:
          batchStatus === 'present' || batchStatus === 'late' || batchStatus === 'half_day'
            ? batchCheckIn
            : null,
        notes: batchNotes,
        manualLateMinutes: batchStatus === 'late' ? batchLateMinutes : undefined,
      }));

      const res = await submitBatchDeptAdminAttendance(entries, selectedDate);
      if (res.success) {
        showToast(
          'success',
          `Attendance submitted & saved for ${res.submittedCount || entries.length} worker(s) on ${selectedDate}.`
        );
        setSelectedWorkerIds([]);
        setBatchNotes('');
      } else {
        showToast('error', res.error || 'Batch attendance submission failed.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Unexpected error during batch submission.');
    } finally {
      setBatchSubmitting(false);
    }
  };

  // Quick 1-tap marking (Owner across all depts; Dept Admin for their assigned department workers)
  const handleQuickMark = async (employee: Employee, status: AttendanceStatus) => {
    if (!isOwner && !isDeptAdmin) return;
    if (savingStatusByEmp[employee.id]) return;

    const dept = state.departments.find((d) => d.id === employee.departmentId);
    const policy = getDepartmentAttendancePolicy(
      employee.departmentId,
      state.settings,
      state.departments,
      dept?.name
    );

    if (isDeptAdmin && !policy.deptAdminAllowedStatuses.includes(status)) {
      showToast(
        'error',
        `Department Admin cannot mark "${STATUS_BUTTON_LABELS[status] || status}" for ${dept?.name || 'this department'}.`
      );
      return;
    }

    const shift = getEffectiveShiftForEmployee(employee, state.settings, state.departments, dept?.name);
    const existing = state.attendance[`${employee.id}_${selectedDate}`];
    let checkIn = existing?.checkInTime || null;
    let checkOut = existing?.checkOutTime || null;
    let manualLateMins: number | undefined = existing?.manualLateMinutes;

    if (status === 'present') {
      if (!checkIn || existing?.status !== 'present') {
        checkIn = shift.shiftStartTime;
        checkOut = checkOut || shift.shiftEndTime;
      }
      manualLateMins = 0;
    } else if (status === 'late') {
      const grace = state.salaryRules?.lateGracePeriodMinutes ?? state.settings.lateGracePeriodMinutes ?? 15;
      if (!manualLateMins || manualLateMins <= grace) {
        manualLateMins = grace + 15;
      }
      if (!checkIn || computeLateMinutesFromCheckIn(checkIn, shift.shiftStartTime) <= 0) {
        const shiftMin = timeToMinutes(shift.shiftStartTime) + manualLateMins;
        const hh = String(Math.floor(shiftMin / 60) % 24).padStart(2, '0');
        const mm = String(shiftMin % 60).padStart(2, '0');
        checkIn = `${hh}:${mm}`;
        checkOut = checkOut || shift.shiftEndTime;
      } else {
        manualLateMins = computeLateMinutesFromCheckIn(checkIn, shift.shiftStartTime);
      }
    } else if (status === 'half_day') {
      if (!checkIn || existing?.status !== 'half_day') {
        checkIn = shift.shiftStartTime;
        checkOut = '13:00';
      }
      manualLateMins = 0;
    } else if (
      status === 'absent' ||
      status === 'paid_leave' ||
      status === 'unpaid_leave' ||
      status === 'holiday' ||
      status === 'weekly_off'
    ) {
      checkIn = null;
      checkOut = null;
      manualLateMins = 0;
    }

    setSavingStatusByEmp((prev) => ({ ...prev, [employee.id]: status }));
    try {
      const res = isOwner
        ? await markAttendance(
            employee.id,
            selectedDate,
            status,
            checkIn,
            checkOut,
            existing?.notes || '',
            existing && existing.status !== 'not_marked' ? 'Quick status update' : undefined,
            status === 'late' ? manualLateMins : undefined
          )
        : await submitDeptAdminAttendance(
            employee.id,
            selectedDate,
            status,
            checkIn,
            existing?.notes || '',
            status === 'late' ? manualLateMins : undefined,
            checkOut,
            existing && existing.status !== 'not_marked' ? 'Quick status update' : undefined
          );

      if (res.success) {
        setSelectedWorkerIds((prev) => prev.filter((id) => id !== employee.id));
        showToast(
          'success',
          `Saved ${STATUS_BUTTON_LABELS[status] || status} for ${employee.name} on ${selectedDate}.`
        );
      } else {
        showToast('error', res.error || 'Failed to save attendance.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Unexpected error while saving attendance.');
    } finally {
      setSavingStatusByEmp((prev) => {
        const next = { ...prev };
        delete next[employee.id];
        return next;
      });
    }
  };

  // Batch mark all remaining as present (Owner only)
  const handleMarkAllRemainingAsPresent = async () => {
    if (!isOwner || batchOwnerSubmitting) return;
    const activeStaff = state.employees.filter((e) => {
      if (e.status !== 'active') return false;
      return selectedDepartmentId === 'all' || e.departmentId === selectedDepartmentId;
    });
    const recordsToUpdate: Array<{
      employeeId: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      checkOutTime?: string | null;
    }> = [];

    activeStaff.forEach((emp) => {
      const dept = state.departments.find((d) => d.id === emp.departmentId);
      const shift = getEffectiveShiftForEmployee(emp, state.settings, state.departments, dept?.name);
      const rec = state.attendance[`${emp.id}_${selectedDate}`];
      if (!rec || rec.status === 'not_marked') {
        recordsToUpdate.push({
          employeeId: emp.id,
          status: 'present',
          checkInTime: shift.shiftStartTime,
          checkOutTime: shift.shiftEndTime,
        });
      }
    });

    if (recordsToUpdate.length === 0) {
      showToast('error', 'All active staff in view have already been marked for this date.');
      return;
    }

    setBatchOwnerSubmitting(true);
    try {
      const res = await markBatchAttendance(recordsToUpdate, selectedDate);
      if (res.success) {
        showToast(
          'success',
          `Saved Present attendance for ${res.count ?? recordsToUpdate.length} unmarked staff on ${selectedDate}.`
        );
      } else {
        showToast('error', res.error || 'Failed to save batch attendance.');
      }
    } catch (err: any) {
      showToast('error', err?.message || 'Unexpected error while saving batch attendance.');
    } finally {
      setBatchOwnerSubmitting(false);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    const records: Array<any> = [];
    const empMap: Record<string, Employee> = {};
    state.employees.forEach((e) => {
      empMap[e.id] = e;
      const rec = state.attendance[`${e.id}_${selectedDate}`];
      if (rec) {
        records.push(rec);
      }
    });

    const deptMap: Record<string, string> = {};
    state.departments.forEach((d) => {
      deptMap[d.id] = d.name;
    });

    exportAttendanceToCSV(records, empMap, deptMap, selectedDate);
  };

  // Filter employees (Dept Admins strictly scoped to workers in their assignedDepartmentId)
  const effectiveDeptId = !isOwner && assignedDepartmentId ? assignedDepartmentId : selectedDepartmentId;
  const filteredEmployees = state.employees.filter((emp) => {
    const matchesDept = effectiveDeptId === 'all' || emp.departmentId === effectiveDeptId;
    const matchesStatus = emp.status === 'active';
    const matchesStaffScope = isDeptAdmin ? emp.staffType !== 'dept_admin' : true;
    const q = workerSearch.trim().toLowerCase();
    const matchesSearch =
      q === '' ||
      emp.name.toLowerCase().includes(q) ||
      emp.id.toLowerCase().includes(q);
    return matchesDept && matchesStatus && matchesStaffScope && matchesSearch;
  });

  // Group by department
  const groupedEmployees: Record<string, Employee[]> = {};
  filteredEmployees.forEach((emp) => {
    if (!groupedEmployees[emp.departmentId]) {
      groupedEmployees[emp.departmentId] = [];
    }
    groupedEmployees[emp.departmentId].push(emp);
  });

  const unmarkedDeptWorkers = filteredEmployees.filter((emp) => {
    const rec = state.attendance[`${emp.id}_${selectedDate}`];
    return !rec || rec.status === 'not_marked';
  });

  const toggleWorkerSelection = (empId: string) => {
    setSelectedWorkerIds((prev) =>
      prev.includes(empId) ? prev.filter((id) => id !== empId) : [...prev, empId]
    );
  };

  const viewerIsShujabadAdmin =
    isDeptAdmin && isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments);
  const ownerViewingShujabad =
    isOwner && isShujabadDepartment(selectedDepartmentId, undefined, state.departments);

  return (
    <div className="space-y-5 pb-6">
      {feedback && (
        <div className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] right-4 left-4 sm:left-auto sm:max-w-md z-40 pointer-events-none">
          <div
            role="status"
            className={`pointer-events-auto p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 shadow-lg ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                : 'bg-rose-50 border-rose-300 text-rose-900'
            }`}
          >
            <span>{feedback.text}</span>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="font-bold opacity-70 hover:opacity-100 cursor-pointer touch-manipulation px-1.5 py-0.5"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Date Navigation & Control Bar */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => changeDateByDays(-1)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer touch-manipulation"
              title="Previous Day"
            >
              <ChevronLeft className="w-5 h-5 pointer-events-none" />
            </button>

            <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
              <Calendar className="w-4 h-4 text-blue-600" />
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => setSelectedDate(e.target.value)}
                className="bg-transparent text-sm font-bold text-slate-900 focus:outline-hidden"
              />
            </div>

            <button
              type="button"
              onClick={() => changeDateByDays(1)}
              className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer touch-manipulation"
              title="Next Day"
            >
              <ChevronRight className="w-5 h-5 pointer-events-none" />
            </button>

            {selectedDate !== today && (
              <button
                type="button"
                onClick={() => setSelectedDate(today)}
                className="px-2.5 py-1.5 text-xs font-semibold rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 border border-blue-200 cursor-pointer touch-manipulation"
              >
                Today
              </button>
            )}
          </div>

          {isOwner && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={batchOwnerSubmitting}
                onClick={handleMarkAllRemainingAsPresent}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors cursor-pointer touch-manipulation shadow-xs disabled:opacity-60"
              >
                <CheckCheck className="w-4 h-4 pointer-events-none" />
                <span className="pointer-events-none">
                  {batchOwnerSubmitting ? 'Saving...' : 'Mark All Unmarked as Present'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleExportCSV}
                className="flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 transition-colors cursor-pointer touch-manipulation"
              >
                <Download className="w-3.5 h-3.5 pointer-events-none" />
                <span className="pointer-events-none">Export CSV</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 border border-slate-200 transition-colors cursor-pointer touch-manipulation"
                title="Attendance Reset & Archive options are in Settings"
              >
                <Settings className="w-3.5 h-3.5 pointer-events-none" />
                <span className="pointer-events-none">Reset Settings</span>
              </button>
            </div>
          )}
        </div>

        {/* Policy Banner: Shujabad 08:00 AM - 05:00 PM No Holidays/Leaves vs Standard 5-Day Week */}
        {viewerIsShujabadAdmin || ownerViewingShujabad ? (
          <div className="mt-4 p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5">
            <Clock className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              <strong>Shujabad YouTube Automation Policy:</strong> Official working hours are{' '}
              <strong>08:00 AM – 05:00 PM</strong> (9h elapsed − {adminPolicy.breakDurationMinutes}m break ={' '}
              <strong>{adminPolicy.dailyWorkingHours}h net</strong>, 7 days/week). Weekly holidays and leave options (Paid Leave, Unpaid Leave, Half Day) are{' '}
              <strong>disabled</strong> for Shujabad. Allowed statuses: <strong>Present, Late, Absent</strong> (Check-In Time and Late Minutes recorded when Late).
            </div>
          </div>
        ) : isWeekendDay(selectedDate) ? (
          <div className="mt-4 p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Calendar className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <strong className="text-indigo-900">
                  {getDayOfWeekName(selectedDate)} is an Official Weekly Holiday (Weekly Off)
                </strong>
                <p className="text-indigo-700 mt-0.5">
                  For Multan departments, Monday to Friday are official working days (Saturday/Sunday Weekly Off). Shujabad YouTube Automation follows 08:00 AM – 05:00 PM daily without weekly holidays or leaves.
                </p>
              </div>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => toggleSpecialWorkingDay(selectedDate)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 transition-colors cursor-pointer touch-manipulation shadow-2xs ${
                  state.specialWorkingDates?.[selectedDate]
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-indigo-600 hover:bg-indigo-500 text-white'
                }`}
              >
                {state.specialWorkingDates?.[selectedDate]
                  ? 'Revert to Normal Weekly Off'
                  : 'Declare Special Working Day'}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-4 p-3 rounded-xl bg-blue-50/80 border border-blue-100 text-xs text-blue-900 flex items-start gap-2.5">
            <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
            <div className="leading-relaxed">
              {isDeptAdmin ? (
                <>
                  <strong>Department Working Hours &amp; Grace Policy:</strong> Official shift is{' '}
                  <strong>
                    {formatShiftTime12h(adminPolicy.officialShiftStart)} – {formatShiftTime12h(adminPolicy.officialShiftEnd)}
                  </strong>{' '}
                  (Mon–Fri · {state.salaryRules?.lateGracePeriodMinutes ?? 15}-Min Grace). Use quick status buttons or Edit Attendance below.
                </>
              ) : (
                <>
                  <strong>Department Schedules:</strong> Multan departments operate 09:00 AM – 05:00 PM (Mon–Fri, Weekly Off &amp; Leave options enabled).{' '}
                  <strong>Shujabad YouTube Automation</strong> operates <strong>08:00 AM – 05:00 PM</strong> daily (Present / Late / Absent only; no weekly holidays or leaves).
                </>
              )}
            </div>
          </div>
        )}

        {/* Department Filter Bar (Owner only) */}
        {isOwner && (
          <div className="mt-4 flex items-center gap-1.5 overflow-x-auto pb-1">
            <button
              type="button"
              onClick={() => setSelectedDepartmentId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer touch-manipulation ${
                selectedDepartmentId === 'all'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Departments ({state.employees.filter((e) => e.status === 'active').length})
            </button>
            {state.departments.map((dept) => {
              const count = state.employees.filter((e) => e.departmentId === dept.id && e.status === 'active').length;
              const isSelected = selectedDepartmentId === dept.id;
              return (
                <button
                  type="button"
                  key={dept.id}
                  onClick={() => setSelectedDepartmentId(dept.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer touch-manipulation ${
                    isSelected
                      ? 'text-white shadow-xs'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                  style={{
                    backgroundColor: isSelected ? (dept.color || '#2563eb') : undefined,
                  }}
                >
                  {dept.name} ({count})
                </button>
              );
            })}
          </div>
        )}

        {/* Department Admin Interactive Selection, Marking & Submission Controls */}
        {isDeptAdmin && (
          <div className="mt-4 pt-4 border-t border-slate-200 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                    Department Worker Attendance Management ({adminDeptObj?.name || 'Your Department'})
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Select unmarked workers for batch marking, or click Edit Attendance on any worker record to adjust times (including 2–5 min corrections), status, or notes.
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
                  <input
                    type="text"
                    value={workerSearch}
                    onChange={(e) => setWorkerSearch(e.target.value)}
                    placeholder="Filter workers..."
                    className="pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedWorkerIds(unmarkedDeptWorkers.map((w) => w.id))}
                  disabled={unmarkedDeptWorkers.length === 0}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  Select All Unmarked ({unmarkedDeptWorkers.length})
                </button>
                {selectedWorkerIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedWorkerIds([])}
                    className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold cursor-pointer"
                  >
                    Clear ({selectedWorkerIds.length})
                  </button>
                )}
              </div>
            </div>

            {unmarkedDeptWorkers.length > 0 && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] font-bold text-slate-600 mr-1">Mark Selected Status:</span>
                  {adminPolicy.deptAdminAllowedStatuses.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleBatchStatusSelect(st)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        batchStatus === st
                          ? 'bg-blue-600 text-white shadow-xs'
                          : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      {STATUS_BUTTON_LABELS[st] || st}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end text-xs">
                  {(batchStatus === 'present' || batchStatus === 'late' || batchStatus === 'half_day') && (
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Check-In Time {adminPolicy.isShujabad && <span className="text-rose-500">*</span>}
                      </label>
                      <input
                        type="time"
                        value={batchCheckIn}
                        onChange={(e) => {
                          const val = e.target.value;
                          setBatchCheckIn(val);
                          if (batchStatus === 'late') {
                            setBatchLateMinutes(
                              computeLateMinutesFromCheckIn(val, adminPolicy.officialShiftStart)
                            );
                          }
                        }}
                        className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                      />
                    </div>
                  )}

                  {batchStatus === 'late' && (
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Late Minutes {adminPolicy.isShujabad && <span className="text-rose-500">*</span>}
                      </label>
                      <input
                        type="number"
                        min={adminPolicy.isShujabad ? 1 : 0}
                        max={480}
                        value={batchLateMinutes}
                        onChange={(e) => setBatchLateMinutes(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                      />
                    </div>
                  )}

                  <div className={batchStatus === 'late' ? 'sm:col-span-1' : 'sm:col-span-2'}>
                    <label className="font-bold text-slate-700 block mb-1">Notes (Optional)</label>
                    <input
                      type="text"
                      value={batchNotes}
                      onChange={(e) => setBatchNotes(e.target.value)}
                      placeholder="Optional note for selected workers"
                      className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 focus:outline-hidden focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <button
                      type="button"
                      disabled={batchSubmitting || selectedWorkerIds.length === 0}
                      onClick={handleBatchDeptAdminSubmit}
                      className="w-full flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-xs cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {batchSubmitting
                          ? 'Submitting...'
                          : `Submit Selected (${selectedWorkerIds.length})`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Employees Grouped by Department */}
      <div className="space-y-6">
        {Object.entries(groupedEmployees).length === 0 ? (
          <div className="bg-white rounded-2xl p-10 text-center border border-slate-200">
            <p className="text-sm text-slate-500 font-medium">
              {isDeptAdmin
                ? 'No active workers assigned to your department match this filter.'
                : 'No active employees found in this department.'}
            </p>
          </div>
        ) : (
          Object.entries(groupedEmployees).map(([deptId, employees]) => {
            const dept = state.departments.find((d) => d.id === deptId);
            const deptPolicy = getDepartmentAttendancePolicy(
              deptId,
              state.settings,
              state.departments,
              dept?.name
            );

            return (
              <div key={deptId} className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <div
                      className="w-3 h-3 rounded-full"
                      style={{ backgroundColor: dept?.color || '#2563eb' }}
                    />
                    <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
                      {dept?.name || 'Department'} ({employees.length} Staff)
                    </h3>
                  </div>
                  <span
                    className={`text-[11px] font-bold px-2.5 py-0.5 rounded-lg border ${
                      deptPolicy.isShujabad
                        ? 'bg-amber-50 text-amber-800 border-amber-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    Hours: {formatShiftTime12h(deptPolicy.officialShiftStart)} –{' '}
                    {formatShiftTime12h(deptPolicy.officialShiftEnd)}
                    {deptPolicy.isShujabad ? ' · No Weekly Holidays / Leaves' : ' · Mon–Fri'}
                  </span>
                </div>

                <div className="space-y-3">
                  {employees.map((emp) => {
                    const record = state.attendance[`${emp.id}_${selectedDate}`];
                    const status = record?.status || 'not_marked';
                    const isAlreadyMarked = Boolean(record && record.status !== 'not_marked');
                    const isSelected = selectedWorkerIds.includes(emp.id);
                    const shift = getEffectiveShiftForEmployee(
                      emp,
                      state.settings,
                      state.departments,
                      dept?.name
                    );
                    const isShujabadWorker = deptPolicy.isShujabad;

                    return (
                      <div
                        key={emp.id}
                        className={`bg-white rounded-2xl border p-4 sm:p-5 shadow-xs transition-colors ${
                          isSelected
                            ? 'border-blue-500 ring-2 ring-blue-500/20'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                          {/* Employee Info & Scheduled Shift */}
                          <div className="flex items-start gap-3 min-w-[230px]">
                            {isDeptAdmin && (
                              <input
                                type="checkbox"
                                checked={isSelected}
                                disabled={isAlreadyMarked}
                                onChange={() => toggleWorkerSelection(emp.id)}
                                title={
                                  isAlreadyMarked
                                    ? 'Already marked — use Edit Attendance to modify'
                                    : `Select ${emp.name}`
                                }
                                className="mt-1 w-4 h-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                              />
                            )}
                            <div>
                              <div className="flex items-center gap-2">
                                <h4 className="font-bold text-slate-900 text-base">{emp.name}</h4>
                                <span className="font-mono text-xs font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded border border-blue-200">
                                  {emp.id}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-2 mt-1 text-xs text-slate-500">
                                <span>
                                  Shift: <strong>{shift.shiftStartTime} - {shift.shiftEndTime}</strong>
                                </span>
                                {canViewSalary && (
                                  <>
                                    <span>·</span>
                                    <span>Rs. {emp.monthlySalary.toLocaleString()}/mo</span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Quick Status Buttons (Owner across all depts; Dept Admin for own dept allowed statuses) */}
                          {(isOwner || isDeptAdmin) && (() => {
                            const quickStatuses = (
                              isOwner
                                ? deptPolicy.ownerAllowedStatuses.filter((id) => id !== 'special_work')
                                : deptPolicy.deptAdminAllowedStatuses
                            ) as AttendanceStatus[];
                            const savingStatus = savingStatusByEmp[emp.id];

                            return (
                              <div className="flex flex-wrap items-center gap-1.5">
                                {quickStatuses.map((btnId) => {
                                  const isCurrent =
                                    status === btnId ||
                                    (!isShujabadWorker &&
                                      status === 'not_marked' &&
                                      isWeekendDay(selectedDate) &&
                                      !state.specialWorkingDates?.[selectedDate] &&
                                      btnId === 'weekly_off');
                                  const isSavingThis = savingStatus === btnId;

                                  return (
                                    <button
                                      key={btnId}
                                      type="button"
                                      disabled={Boolean(savingStatus)}
                                      onClick={() => handleQuickMark(emp, btnId)}
                                      aria-pressed={isCurrent}
                                      className={`px-3 py-1.5 min-h-[36px] rounded-xl text-xs font-bold transition-all cursor-pointer touch-manipulation select-none active:scale-95 disabled:opacity-60 disabled:cursor-wait flex items-center gap-1.5 ${
                                        isCurrent
                                          ? btnId === 'present'
                                            ? 'bg-emerald-600 text-white shadow-xs'
                                            : btnId === 'late' || btnId === 'half_day'
                                            ? 'bg-amber-600 text-white shadow-xs'
                                            : btnId === 'weekly_off'
                                            ? 'bg-indigo-600 text-white shadow-xs'
                                            : btnId === 'absent'
                                            ? 'bg-rose-600 text-white shadow-xs'
                                            : btnId === 'paid_leave'
                                            ? 'bg-blue-600 text-white shadow-xs'
                                            : btnId === 'unpaid_leave'
                                            ? 'bg-orange-600 text-white shadow-xs'
                                            : 'bg-purple-600 text-white shadow-xs'
                                          : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                                      }`}
                                    >
                                      {isSavingThis && (
                                        <span className="inline-block w-3 h-3 border-2 border-current border-t-transparent rounded-full animate-spin pointer-events-none" />
                                      )}
                                      <span className="pointer-events-none">
                                        {isSavingThis ? 'Saving...' : STATUS_BUTTON_LABELS[btnId] || btnId}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            );
                          })()}

                          {/* Check-In/Out, Grace Status & Edit Action */}
                          <div className="flex items-center justify-between lg:justify-end gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                            <div className="text-right text-xs">
                              {status === 'not_marked' ? (
                                <span className="text-slate-400 font-medium italic">
                                  Not Marked
                                </span>
                              ) : (() => {
                                const liveAttCalc = calculateAttendanceRecordDeductions(
                                  emp,
                                  status,
                                  record?.checkInTime ?? null,
                                  record?.checkOutTime ?? null,
                                  state.settings,
                                  state.salaryRules,
                                  record?.manualLateMinutes,
                                  dept?.name
                                );
                                return (
                                  <div>
                                    <div className="font-semibold text-slate-800">
                                      In: {record?.checkInTime || '--:--'} · Out: {record?.checkOutTime || '--:--'}
                                    </div>
                                    {liveAttCalc.actualLateMinutes > 0 && status === 'late' ? (
                                      <span className="text-[11px] font-bold text-rose-600 block">
                                        Late: {liveAttCalc.actualLateMinutes}m
                                        {liveAttCalc.chargeableLateMinutes > 0 &&
                                        liveAttCalc.chargeableLateMinutes !== liveAttCalc.actualLateMinutes
                                          ? ` (${liveAttCalc.chargeableLateMinutes}m chg)`
                                          : ''}
                                        {canViewSalary && liveAttCalc.lateDeduction > 0
                                          ? ` (-${formatPKR(liveAttCalc.lateDeduction)})`
                                          : ''}
                                      </span>
                                    ) : liveAttCalc.chargeableLateMinutes > 0 ? (
                                      <span className="text-[11px] font-bold text-rose-600 block">
                                        Late: {liveAttCalc.chargeableLateMinutes}m
                                        {canViewSalary && liveAttCalc.lateDeduction > 0
                                          ? ` (-${formatPKR(liveAttCalc.lateDeduction)})`
                                          : ''}
                                      </span>
                                    ) : liveAttCalc.actualLateMinutes > 0 ? (
                                      <span className="text-[11px] font-semibold text-emerald-600 block">
                                        Within Grace ({liveAttCalc.actualLateMinutes}m)
                                      </span>
                                    ) : liveAttCalc.totalDeduction > 0 ? (
                                      <span className="text-[11px] font-bold text-rose-600 block">
                                        {canViewSalary
                                          ? `Deduction: -${formatPKR(liveAttCalc.totalDeduction)}`
                                          : 'Absent / Leave Recorded'}
                                      </span>
                                    ) : (
                                      <span className="text-[11px] text-emerald-600 font-medium block">
                                        On Time
                                      </span>
                                    )}
                                  </div>
                                );
                              })()}
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {/* Open Monthly Ledger Modal button */}
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEmployeeForLedger(emp);
                                  setLedgerModalOpen(true);
                                }}
                                className="px-2.5 py-1.5 min-h-[36px] rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold transition-colors cursor-pointer touch-manipulation flex items-center gap-1 border border-blue-200"
                                title="View Complete Monthly Attendance Ledger"
                              >
                                <Calendar className="w-3.5 h-3.5 pointer-events-none" />
                                <span className="pointer-events-none">Monthly Ledger</span>
                              </button>

                              {(isOwner || isDeptAdmin) && (
                                <button
                                  type="button"
                                  onClick={() => openCorrection(emp)}
                                  className="px-3 py-1.5 min-h-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors cursor-pointer touch-manipulation flex items-center gap-1.5 shadow-2xs"
                                  title="Edit Attendance (Status, Time, Notes)"
                                >
                                  <Edit3 className="w-3.5 h-3.5 pointer-events-none" />
                                  <span className="pointer-events-none">
                                    {isAlreadyMarked ? 'Edit Attendance' : 'Edit / Mark'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Notes / Audit Edit Info */}
                        {(record?.lastEditedBy || record?.correctionReason || record?.notes) && (
                          <div className="mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {record?.correctionReason && (
                                <span>
                                  <strong className="text-blue-600">Audit Note:</strong> {record.correctionReason}
                                </span>
                              )}
                              {record?.notes && (
                                <span>
                                  <strong className="text-slate-700">Notes:</strong> {record.notes}
                                </span>
                              )}
                            </div>
                            {record?.lastEditedBy && (
                              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                                <History className="w-3 h-3 text-slate-500" />
                                Edited by {record.lastEditedBy}
                                {record.lastEditedAt
                                  ? ` · ${new Date(record.lastEditedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' })}`
                                  : ''}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Attendance Entry / Edit Modal (Both Owner & Dept Admin) */}
      {(isOwner || isDeptAdmin) && activeCorrectionEmp && (() => {
        const modalDept = state.departments.find((d) => d.id === activeCorrectionEmp.departmentId);
        const modalPolicy = getDepartmentAttendancePolicy(
          activeCorrectionEmp.departmentId,
          state.settings,
          state.departments,
          modalDept?.name
        );
        const modalShift = getEffectiveShiftForEmployee(
          activeCorrectionEmp,
          state.settings,
          state.departments,
          modalDept?.name
        );
        const existingActiveRecord = state.attendance[`${activeCorrectionEmp.id}_${selectedDate}`];
        const isEditingExisting = Boolean(existingActiveRecord && existingActiveRecord.status !== 'not_marked');
        const baseModalAllowedStatuses = isOwner
          ? modalPolicy.ownerAllowedStatuses
          : modalPolicy.deptAdminAllowedStatuses;
        const modalAllowedStatuses =
          !modalPolicy.isShujabad &&
          existingActiveRecord?.status &&
          existingActiveRecord.status !== 'not_marked' &&
          !baseModalAllowedStatuses.includes(existingActiveRecord.status)
            ? [existingActiveRecord.status, ...baseModalAllowedStatuses]
            : baseModalAllowedStatuses;
        const usesTimes =
          correctionStatus === 'present' ||
          correctionStatus === 'late' ||
          correctionStatus === 'half_day' ||
          correctionStatus === 'special_work';

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-3 sm:p-4 overflow-y-auto">
            <div className="relative w-full max-w-lg rounded-2xl bg-white text-slate-900 p-5 sm:p-6 shadow-2xl my-auto max-h-[92vh] overflow-y-auto">
              <h3 className="text-base font-bold text-slate-900">
                {isEditingExisting
                  ? 'Edit Attendance Record'
                  : isDeptAdmin
                  ? 'Submit Worker Attendance'
                  : 'Attendance & Time Entry'}
                : {activeCorrectionEmp.name}
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                {modalDept?.name} · Official Shift: {formatShiftTime12h(modalShift.shiftStartTime)} –{' '}
                {formatShiftTime12h(modalShift.shiftEndTime)}
              </p>

              {isDeptAdmin && (
                <div className="mt-3 p-2.5 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-900 font-medium">
                  Department Admin Attendance Access: You can record and edit attendance (status, check-in/out times including 2–5 minute corrections, and notes) for workers in your assigned department. All edits are audit logged.
                </div>
              )}

              {modalPolicy.isShujabad && (
                <div className="mt-3 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                  Shujabad Policy: Only <strong>Present, Late, Absent</strong> are permitted (weekly holidays &amp; leaves disabled). Official hours: 08:00 AM – 05:00 PM.
                </div>
              )}

              <div className="mt-4 space-y-4 text-xs">
                {/* Attendance Date (Editable by Owner; read-only for Dept Admin) */}
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Attendance Date</label>
                  {isOwner ? (
                    <input
                      type="date"
                      value={correctionDate}
                      onChange={(e) => setCorrectionDate(e.target.value)}
                      className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                    />
                  ) : (
                    <div className="w-full bg-slate-100 p-2.5 border border-slate-200 rounded-xl text-slate-700 font-mono font-bold">
                      {selectedDate}
                    </div>
                  )}
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Attendance Status</label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {modalAllowedStatuses.map((sId) => (
                      <button
                        key={sId}
                        type="button"
                        onClick={() => handleModalStatusChange(sId)}
                        className={`py-2 px-3 rounded-xl font-bold transition-colors cursor-pointer ${
                          correctionStatus === sId
                            ? 'bg-blue-600 text-white shadow-xs'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {STATUS_BUTTON_LABELS[sId] || sId}
                      </button>
                    ))}
                  </div>
                </div>

                {usesTimes && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                    <div>
                      <label className="font-bold text-slate-700 block mb-1">
                        Check-In Time {modalPolicy.isShujabad && <span className="text-rose-500">*</span>}
                      </label>
                      <input
                        type="time"
                        step={60}
                        value={correctionCheckIn}
                        onChange={(e) => handleModalCheckInChange(e.target.value)}
                        className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                      />
                    </div>

                    <div>
                      <label className="font-bold text-slate-700 block mb-1">Check-Out Time</label>
                      <input
                        type="time"
                        step={60}
                        value={correctionCheckOut}
                        onChange={(e) => setCorrectionCheckOut(e.target.value)}
                        className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                      />
                    </div>

                    <div className="sm:col-span-2 text-[11px] text-slate-500">
                      Exact 1-minute precision enabled (supports 2–5 minute time corrections).
                    </div>

                    {correctionStatus === 'late' && (
                      <div className="sm:col-span-2">
                        <label className="font-bold text-slate-700 block mb-1">
                          Late Minutes{' '}
                          {modalPolicy.isShujabad
                            ? '(Required for Shujabad Late Status)'
                            : '(Optional explicit entry)'}
                        </label>
                        <input
                          type="number"
                          min={modalPolicy.isShujabad ? 1 : 0}
                          max={480}
                          value={correctionManualLateMins}
                          onChange={(e) =>
                            setCorrectionManualLateMins(Math.max(0, Number(e.target.value) || 0))
                          }
                          className="w-full bg-white p-2 border border-slate-300 rounded-lg text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                        />
                      </div>
                    )}

                    {/* Live Late preview (Salary amounts visible to Owner only) */}
                    {isOwner && (() => {
                      const shiftStartMin = timeToMinutes(modalShift.shiftStartTime);
                      const inMin = timeToMinutes(correctionCheckIn);
                      const fromCheckIn = inMin > shiftStartMin ? inMin - shiftStartMin : 0;
                      const actualLate =
                        correctionStatus === 'late'
                          ? Math.max(fromCheckIn, correctionManualLateMins)
                          : fromCheckIn;
                      const grace =
                        state.salaryRules?.lateGracePeriodMinutes ??
                        state.settings.lateGracePeriodMinutes ??
                        15;
                      const chargeableLate = Math.max(0, actualLate - grace);

                      return (
                        <div className="sm:col-span-2 pt-2 border-t border-slate-200 text-slate-600">
                          {actualLate === 0 && correctionStatus !== 'late' ? (
                            <span className="text-emerald-700 font-bold">On Time: 0 min late</span>
                          ) : chargeableLate === 0 && correctionStatus !== 'late' ? (
                            <span className="text-emerald-700 font-bold">
                              Arrived {actualLate} min late — Within {grace}-Min Free Grace Period
                            </span>
                          ) : (
                            <span className="text-rose-700 font-semibold">
                              Total Late: {actualLate} min · Chargeable: {chargeableLate} min (Calculated using Owner Late Deduction Rules)
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                )}

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Correction / Edit Reason (Audit History Log)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Corrected check-in by 3 minutes / biometric sync mismatch"
                    value={correctionReason}
                    onChange={(e) => setCorrectionReason(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Attendance Notes</label>
                  <input
                    type="text"
                    placeholder="Optional attendance notes"
                    value={correctionNotes}
                    onChange={(e) => setCorrectionNotes(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                {existingActiveRecord?.editHistory && existingActiveRecord.editHistory.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
                    <div className="flex items-center gap-1.5 font-bold text-slate-800 text-[11px] uppercase tracking-wider">
                      <History className="w-3.5 h-3.5 text-blue-600" />
                      <span>Audit Edit History ({existingActiveRecord.editHistory.length})</span>
                    </div>
                    <div className="max-h-32 overflow-y-auto space-y-1.5 pr-1">
                      {existingActiveRecord.editHistory.map((entry, idx) => (
                        <div key={idx} className="p-2 rounded-lg bg-white border border-slate-200 text-[11px] space-y-0.5">
                          <div className="flex items-center justify-between text-slate-500">
                            <strong className="text-slate-800">{entry.editedBy}</strong>
                            <span>
                              {new Date(entry.editedAt).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}
                            </span>
                          </div>
                          {entry.reason && (
                            <div className="text-blue-700 font-medium">Reason: {entry.reason}</div>
                          )}
                          <div className="text-slate-500">Old: {entry.oldValue}</div>
                          <div className="text-emerald-700 font-medium">New: {entry.newValue}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="mt-6 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => setActiveCorrectionEmp(null)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleSaveCorrection}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {submitting
                    ? 'Saving...'
                    : isEditingExisting
                    ? 'Save Attendance Changes'
                    : isDeptAdmin
                    ? 'Submit Attendance'
                    : 'Save Attendance Record'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

    </div>
  );
};

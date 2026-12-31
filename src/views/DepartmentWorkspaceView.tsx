/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle2,
  ChevronRight,
  Copy,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee } from '../types';
import { formatPKR } from '../utils/calculations';
import { getTodayDateString } from '../utils/dateUtils';
import { getDepartmentAttendancePolicy } from '../utils/departmentRules';
import {
  employeeMatchesPrimaryDepartment,
  PrimaryDepartmentMeta,
} from '../utils/primaryDepartments';
import {
  ACCEPTED_IMAGE_TYPES,
  compressProfilePhoto,
  EmployeeAvatar,
} from '../components/EmployeeAvatar';
import { EmployeeActionModal } from '../components/EmployeeActionModal';
import { EmployeeDashboardView } from './EmployeeDashboardView';
import { MiniAdminEmployeeView } from './MiniAdminEmployeeView';

interface DepartmentWorkspaceViewProps {
  department: PrimaryDepartmentMeta;
  onBack: () => void;
  initialSection?: 'menu' | 'employees' | 'add';
}

const generateTempPassword = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let result = '';
  for (let i = 0; i < 8; i += 1) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

const suggestUsername = (fullName: string, deptCode: string) => {
  const cleanName = fullName
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '.')
    .replace(/\.+/g, '.')
    .replace(/^\.|\.$/g, '');
  if (!cleanName) return '';
  return `${cleanName}.${deptCode.toLowerCase()}`;
};

export const DepartmentWorkspaceView: React.FC<DepartmentWorkspaceViewProps> = ({
  department,
  onBack,
  initialSection = 'menu',
}) => {
  const {
    state,
    userRole,
    isAdmin,
    isMiniAdmin,
    canAddStaff,
    canDeactivateStaff,
    monthlySummaries,
    selectedMonth,
    setSelectedMonth,
    addEmployee,
    updateEmployee,
    deactivateEmployee,
    reactivateEmployee,
    deleteEmployee,
    createEmployeeAccount,
    saveMonthlyMinutesBatch,
    createWorkerByDeptAdmin,
  } = useApp();

  const isOwner = userRole === 'owner';
  const canViewMonetary = isOwner || isAdmin;
  const canManageLifecycle = isOwner || (isAdmin && canDeactivateStaff);

  const [section, setSection] = useState<'menu' | 'employees' | 'add'>(initialSection);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'inactive'>('active');
  const [actionTarget, setActionTarget] = useState<Employee | null>(null);
  const [lifecycleNotice, setLifecycleNotice] = useState<string>('');

  // Add Employee Form State
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [basicSalaryInput, setBasicSalaryInput] = useState('');
  const [targetMinutesInput, setTargetMinutesInput] = useState(
    String(state.salaryRules?.defaultMonthlyTargetMinutes || '')
  );
  const [username, setUsername] = useState('');
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [password, setPassword] = useState(generateTempPassword);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [createdBanner, setCreatedBanner] = useState<{
    employeeId: string;
    name: string;
    username: string;
    password: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  // Quick Owner Edit Profile Modal
  const [editTarget, setEditTarget] = useState<Employee | null>(null);
  const [editName, setEditName] = useState('');
  const [editSalary, setEditSalary] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editError, setEditError] = useState('');

  const [photoProcessing, setPhotoProcessing] = useState(false);
  const addPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const addPhotoInputId = `new-employee-photo-${department.id}`;

  const deptRecord = useMemo(
    () => state.departments.find((d) => d.id === department.id),
    [state.departments, department.id]
  );

  const deptCode = useMemo(() => {
    if (deptRecord?.code) return deptRecord.code;
    if (department.id === 'dept-shujabad-yt') return 'SHJ';
    if (department.id === 'dept-ecommerce') return 'ECO';
    return 'MLT';
  }, [deptRecord?.code, department.id]);

  const deptEmployees = useMemo(
    () =>
      state.employees
        .filter((emp) => employeeMatchesPrimaryDepartment(emp, department.id))
        .sort((a, b) => a.name.localeCompare(b.name)),
    [state.employees, department.id]
  );

  const activeDeptEmployees = useMemo(
    () => deptEmployees.filter((emp) => emp.status !== 'inactive'),
    [deptEmployees]
  );

  const inactiveDeptEmployees = useMemo(
    () => deptEmployees.filter((emp) => emp.status === 'inactive'),
    [deptEmployees]
  );

  const filteredEmployees = useMemo(() => {
    const sourceList =
      canViewMonetary && statusFilter === 'inactive'
        ? inactiveDeptEmployees
        : activeDeptEmployees;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return sourceList;
    return sourceList.filter(
      (emp) =>
        emp.name.toLowerCase().includes(q) ||
        emp.id.toLowerCase().includes(q) ||
        (emp.linkedUsername || '').toLowerCase().includes(q)
    );
  }, [canViewMonetary, statusFilter, activeDeptEmployees, inactiveDeptEmployees, searchQuery]);

  const selectedEmployee = useMemo(
    () => deptEmployees.find((emp) => emp.id === selectedEmployeeId) || null,
    [deptEmployees, selectedEmployeeId]
  );

  const selectedSummary = useMemo(
    () =>
      selectedEmployee
        ? monthlySummaries.find((s) => s.employeeId === selectedEmployee.id) || null
        : null,
    [monthlySummaries, selectedEmployee]
  );

  const resetAddForm = () => {
    setFullName('');
    setPhone('');
    setPhotoUrl('');
    setBasicSalaryInput('');
    setTargetMinutesInput(String(state.salaryRules?.defaultMonthlyTargetMinutes || ''));
    setUsername('');
    setUsernameTouched(false);
    setPassword(generateTempPassword());
    setFormError('');
  };

  const openAddPhotoPicker = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (photoProcessing) return;
    const input = addPhotoInputRef.current;
    if (!input) {
      setFormError('Image picker is unavailable. Please reload the page.');
      return;
    }
    input.value = '';
    input.click();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoProcessing(true);
    try {
      const compressed = await compressProfilePhoto(file);
      setPhotoUrl(compressed);
      setFormError('');
    } catch (err: any) {
      setFormError(err?.message || 'Could not process the selected photo.');
    } finally {
      setPhotoProcessing(false);
    }
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setCreatedBanner(null);

    const cleanName = fullName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanPass = password.trim();

    if (!cleanName) {
      setFormError('Employee full name is required.');
      return;
    }
    if (cleanUsername.length < 3 || !/^[a-z0-9_.]+$/.test(cleanUsername)) {
      setFormError('Username must be at least 3 characters (letters, numbers, dots, underscores).');
      return;
    }
    if (cleanUsername === 'owner' || cleanUsername === 'admin') {
      setFormError('Reserved username cannot be used.');
      return;
    }
    if (cleanPass.length < 6) {
      setFormError('Password must be at least 6 characters.');
      return;
    }

    // Duplicate prevention: name in department & username globally
    const duplicateName = deptEmployees.find(
      (emp) => emp.name.trim().toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicateName) {
      setFormError(`An employee named "${duplicateName.name}" already exists in ${department.name}.`);
      return;
    }

    const existingUsernames = new Set<string>([
      ...Object.values(state.userAccounts || {}).map((acc) => (acc.username || '').toLowerCase()),
      ...state.employees.map((emp) => (emp.linkedUsername || '').toLowerCase()).filter(Boolean),
    ]);
    if (existingUsernames.has(cleanUsername)) {
      setFormError(`Username "@${cleanUsername}" is already in use. Please choose another username.`);
      return;
    }

    // Mini Admin flow (zero monetary fields)
    if (isMiniAdmin) {
      if (!canAddStaff) {
        setFormError('Owner has not enabled Add New Staff permission for your account.');
        return;
      }
      setSubmitting(true);
      const res = await createWorkerByDeptAdmin({
        name: cleanName,
        username: cleanUsername,
        password: cleanPass,
        departmentId: department.id,
        photoUrl,
        phone: phone.trim(),
      });
      setSubmitting(false);
      if (!res.success || !res.employeeId) {
        setFormError(res.error || 'Could not add employee.');
        return;
      }
      setCreatedBanner({
        employeeId: res.employeeId,
        name: cleanName,
        username: cleanUsername,
        password: cleanPass,
      });
      resetAddForm();
      return;
    }

    // Owner or Admin flow
    const parsedSalary = Number(basicSalaryInput);
    if (!Number.isFinite(parsedSalary) || parsedSalary <= 0) {
      setFormError('Please enter a valid basic monthly amount greater than zero.');
      return;
    }

    const workerId = `DES-${deptCode}-${Date.now().toString().slice(-5)}`;
    const deptPolicy = getDepartmentAttendancePolicy(
      department.id,
      state.settings,
      state.departments,
      department.name
    );

    setSubmitting(true);
    try {
      const newEmp: Omit<Employee, 'createdAt' | 'updatedAt'> = {
        id: workerId,
        name: cleanName,
        departmentId: department.id,
        staffType: 'worker',
        monthlySalary: Math.round(parsedSalary),
        photoUrl,
        joiningDate: getTodayDateString(),
        shiftStartTime: deptPolicy.officialShiftStart,
        shiftEndTime: deptPolicy.officialShiftEnd,
        dailyWorkingHours: deptPolicy.dailyWorkingHours,
        workingDaysPerWeek: deptPolicy.workingDaysPerWeek,
        status: 'active',
        contact: {
          paymentMethod: 'Bank Transfer',
          phone: phone.trim(),
        },
        loginAccountStatus: 'active',
        linkedUsername: cleanUsername,
        canViewSalary: true,
      };

      addEmployee(newEmp);

      const authRes = await createEmployeeAccount(
        workerId,
        cleanUsername,
        cleanPass,
        undefined,
        true
      );
      if (!authRes.success) {
        setFormError(
          authRes.error || 'Employee profile created, but login account could not be created.'
        );
        setSubmitting(false);
        return;
      }

      const targetNum = Math.max(0, Math.round(Number(targetMinutesInput) || 0));
      if (isOwner && targetNum > 0) {
        await saveMonthlyMinutesBatch({
          employeeId: workerId,
          month: selectedMonth,
          targetMinutes: targetNum,
          completedMinutes: 0,
        });
      }

      setCreatedBanner({
        employeeId: workerId,
        name: cleanName,
        username: cleanUsername,
        password: cleanPass,
      });
      resetAddForm();
    } catch (err: any) {
      setFormError(err?.message || 'Could not add employee.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyCredentials = () => {
    if (!createdBanner) return;
    const text = `Digital Emerge Login\nName: ${createdBanner.name}\nDepartment: ${department.name}\nUsername: ${createdBanner.username}\nPassword: ${createdBanner.password}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  };

  const openOwnerEdit = (emp: Employee) => {
    setEditTarget(emp);
    setEditName(emp.name);
    setEditSalary(String(emp.monthlySalary));
    setEditPhone(emp.contact?.phone || '');
    setEditError('');
  };

  const handleOwnerEditSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner || !editTarget) return;
    const cleanName = editName.trim();
    const numericSalary = Number(editSalary);
    if (!cleanName) {
      setEditError('Employee name is required.');
      return;
    }
    if (!Number.isFinite(numericSalary) || numericSalary < 0) {
      setEditError('Enter a valid monthly basic amount.');
      return;
    }
    updateEmployee(editTarget.id, {
      name: cleanName,
      monthlySalary: Math.round(numericSalary),
      contact: {
        ...editTarget.contact,
        phone: editPhone.trim(),
      },
    });
    setEditTarget(null);
  };

  // INDIVIDUAL EMPLOYEE DASHBOARD
  if (selectedEmployee) {
    if (isMiniAdmin) {
      return (
        <MiniAdminEmployeeView
          employee={selectedEmployee}
          onBack={() => setSelectedEmployeeId(null)}
        />
      );
    }
    if (selectedSummary) {
      return (
        <>
          <EmployeeDashboardView
            employee={selectedEmployee}
            summary={selectedSummary}
            mode={isOwner ? 'owner' : 'admin'}
            onBack={() => setSelectedEmployeeId(null)}
            onEditProfile={isOwner ? openOwnerEdit : undefined}
            onRequestLifecycleAction={canManageLifecycle ? (emp) => setActionTarget(emp) : undefined}
            onReactivate={
              isOwner
                ? async (empId) => {
                    const res = await reactivateEmployee(empId);
                    if (res.success) {
                      setLifecycleNotice(`${selectedEmployee.name} reactivated.`);
                    }
                  }
                : undefined
            }
          />
          <EmployeeActionModal
            employee={actionTarget}
            departmentName={department.name}
            departmentColor={department.accentHex}
            canPermanentDelete={isOwner}
            canDeactivate={canManageLifecycle}
            onClose={() => setActionTarget(null)}
            onDeactivate={async (empId, reason) => {
              const targetName = actionTarget?.name || 'Employee';
              const res = await deactivateEmployee(empId, reason);
              if (res.success) {
                setLifecycleNotice(`${targetName} deactivated. Historical records preserved.`);
                setSelectedEmployeeId(null);
              }
              return res;
            }}
            onPermanentDelete={async (empId, opts) => {
              const targetName = actionTarget?.name || 'Employee';
              const res = await deleteEmployee(empId, opts);
              if (res.success) {
                setLifecycleNotice(`${targetName} permanently deleted. Historical records preserved.`);
                setSelectedEmployeeId(null);
              }
              return res;
            }}
          />
          {isOwner && editTarget && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
              <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
                <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">
                    Edit Employee Profile
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditTarget(null)}
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 font-bold p-1 cursor-pointer"
                  >
                    ✕
                  </button>
                </div>
                {editError && (
                  <p className="mt-3 text-xs font-semibold text-rose-600 bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2">
                    {editError}
                  </p>
                )}
                <form onSubmit={handleOwnerEditSave} className="mt-4 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Full Name
                    </label>
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Total Monthly Basic Salary (PKR)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={editSalary}
                      onChange={(e) => setEditSalary(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Phone Number
                    </label>
                    <input
                      type="text"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      placeholder="Optional"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setEditTarget(null)}
                      className="min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="min-h-[44px] px-5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
                    >
                      Save Changes
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </>
      );
    }
  }

  // DEPARTMENT MAIN SCREEN — STRICTLY ONLY TWO OPTIONS: EMPLOYEES & NEW ADD (+)
  if (section === 'menu') {
    return (
      <div className="max-w-4xl mx-auto space-y-6 pb-16">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            All Departments
          </button>
        </div>

        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
            {department.name}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {activeDeptEmployees.length} active {activeDeptEmployees.length === 1 ? 'employee' : 'employees'} ·{' '}
            {department.location}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
          {/* Option 1: EMPLOYEES */}
          <button
            type="button"
            onClick={() => setSection('employees')}
            className="group bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 hover:border-slate-900 dark:hover:border-white rounded-3xl p-8 sm:p-10 text-left flex flex-col justify-between min-h-[200px] sm:min-h-[220px] transition-colors cursor-pointer"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="w-14 h-14 rounded-2xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 flex items-center justify-center shrink-0">
                <Users className="w-7 h-7" />
              </div>
              <ChevronRight className="w-6 h-6 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white transition-colors" />
            </div>

            <div className="mt-8">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                EMPLOYEES
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {activeDeptEmployees.length} active {activeDeptEmployees.length === 1 ? 'staff member' : 'staff members'}
              </p>
            </div>
          </button>

          {/* Option 2: NEW ADD (+) */}
          <button
            type="button"
            onClick={() => {
              setFormError('');
              setCreatedBanner(null);
              setSection('add');
            }}
            className="group bg-slate-900 dark:bg-slate-950 border-2 border-slate-900 dark:border-slate-700 hover:bg-slate-800 dark:hover:border-white rounded-3xl p-8 sm:p-10 text-left flex flex-col justify-between min-h-[200px] sm:min-h-[220px] transition-colors cursor-pointer text-white"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="w-14 h-14 rounded-2xl bg-white/10 text-white flex items-center justify-center shrink-0">
                <Plus className="w-8 h-8" />
              </div>
              <ChevronRight className="w-6 h-6 text-slate-400 group-hover:text-white transition-colors" />
            </div>

            <div className="mt-8">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white">
                NEW ADD (+)
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                {isMiniAdmin && !canAddStaff
                  ? 'Owner permission required'
                  : `Register staff in ${department.shortLabel}`}
              </p>
            </div>
          </button>
        </div>
      </div>
    );
  }

  // OPTION 1: EMPLOYEES LIST
  if (section === 'employees') {
    return (
      <div className="max-w-4xl mx-auto space-y-5 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSection('menu')}
            className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
            {department.shortLabel}
          </button>

          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => e.target.value && setSelectedMonth(e.target.value)}
            aria-label="Select month"
            className="min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-medium text-slate-800 dark:text-slate-100"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
              {department.name}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              {filteredEmployees.length}{' '}
              {statusFilter === 'inactive' && canViewMonetary ? 'deactivated' : 'active'}{' '}
              {filteredEmployees.length === 1 ? 'employee' : 'employees'}
            </p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search employees..."
              aria-label="Search employees"
              className="w-full min-h-[44px] pl-10 pr-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Active / Deactivated Toggle (Owner & Admin ONLY — Mini Admin never manages deactivated records) */}
        {canViewMonetary && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex bg-slate-100 dark:bg-slate-800 p-1 rounded-xl border border-slate-200 dark:border-slate-700">
              <button
                type="button"
                onClick={() => setStatusFilter('active')}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'active'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Active ({activeDeptEmployees.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('inactive')}
                className={`min-h-[36px] px-3.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === 'inactive'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Deactivated ({inactiveDeptEmployees.length})
              </button>
            </div>

            {lifecycleNotice && (
              <div className="flex items-center gap-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 px-3 py-1.5 rounded-xl">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{lifecycleNotice}</span>
                <button
                  type="button"
                  onClick={() => setLifecycleNotice('')}
                  className="text-emerald-800 dark:text-emerald-200 underline ml-1 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}
          </div>
        )}

        {filteredEmployees.length === 0 ? (
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-3">
            <Users className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
              {statusFilter === 'inactive' && canViewMonetary
                ? 'No deactivated employees in this department.'
                : activeDeptEmployees.length === 0
                ? 'No active employees in this department yet.'
                : 'No employees match your search.'}
            </p>
            {statusFilter === 'active' &&
              (isOwner || isAdmin || (isMiniAdmin && canAddStaff)) &&
              activeDeptEmployees.length === 0 && (
                <button
                  type="button"
                  onClick={() => setSection('add')}
                  className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-semibold cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add First Employee
                </button>
              )}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {filteredEmployees.map((emp) => (
              <div
                key={emp.id}
                className="group w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-slate-900 dark:hover:border-white rounded-2xl p-4 sm:p-5 flex items-center justify-between gap-3 transition-colors min-h-[82px]"
              >
                <button
                  type="button"
                  onClick={() => setSelectedEmployeeId(emp.id)}
                  className="flex items-center gap-3.5 min-w-0 flex-1 text-left cursor-pointer"
                >
                  <EmployeeAvatar
                    name={emp.name}
                    photoUrl={emp.photoUrl}
                    color={department.accentHex}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="text-base font-bold text-slate-900 dark:text-white truncate">
                      {emp.name}
                    </p>
                    {canViewMonetary ? (
                      <p className="text-sm font-semibold font-mono tabular-nums text-slate-600 dark:text-slate-300 mt-0.5">
                        {formatPKR(emp.monthlySalary)}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-500 mt-0.5 truncate">{emp.id}</p>
                    )}
                    {canViewMonetary && emp.status === 'inactive' && emp.deactivatedAt && (
                      <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-0.5 truncate">
                        Deactivated by {emp.deactivatedBy || 'Owner'} ·{' '}
                        {new Date(emp.deactivatedAt).toLocaleDateString()}
                      </p>
                    )}
                  </div>
                </button>

                <div className="flex items-center gap-1.5 shrink-0">
                  {isOwner && emp.status === 'inactive' && (
                    <button
                      type="button"
                      title={`Reactivate ${emp.name}`}
                      onClick={async (e) => {
                        e.stopPropagation();
                        const res = await reactivateEmployee(emp.id);
                        if (res.success) {
                          setLifecycleNotice(`${emp.name} restored to active employees.`);
                        }
                      }}
                      className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-900/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-600 hover:text-white transition-colors cursor-pointer flex items-center justify-center"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  )}

                  {canManageLifecycle && (emp.status !== 'inactive' || isOwner) && (
                    <button
                      type="button"
                      title={
                        isOwner
                          ? `Deactivate or delete ${emp.name}`
                          : `Deactivate ${emp.name}`
                      }
                      aria-label={
                        isOwner
                          ? `Deactivate or delete ${emp.name}`
                          : `Deactivate ${emp.name}`
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionTarget(emp);
                      }}
                      className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/20 transition-colors cursor-pointer flex items-center justify-center"
                    >
                      {isOwner ? (
                        <Trash2 className="w-4 h-4" />
                      ) : (
                        <UserX className="w-4 h-4" />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    aria-label={`Open ${emp.name}`}
                    onClick={() => setSelectedEmployeeId(emp.id)}
                    className="p-1 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        <EmployeeActionModal
          employee={actionTarget}
          departmentName={department.name}
          departmentColor={department.accentHex}
          canPermanentDelete={isOwner}
          canDeactivate={canManageLifecycle}
          onClose={() => setActionTarget(null)}
          onDeactivate={async (empId, reason) => {
            const targetName = actionTarget?.name || 'Employee';
            const res = await deactivateEmployee(empId, reason);
            if (res.success) {
              setLifecycleNotice(`${targetName} deactivated. Historical records preserved.`);
            }
            return res;
          }}
          onPermanentDelete={async (empId, opts) => {
            const targetName = actionTarget?.name || 'Employee';
            const res = await deleteEmployee(empId, opts);
            if (res.success) {
              setLifecycleNotice(`${targetName} permanently deleted. Historical records preserved.`);
            }
            return res;
          }}
        />
      </div>
    );
  }

  // OPTION 2: NEW ADD (+) FORM — LOCKED TO SELECTED DEPARTMENT
  return (
    <div className="max-w-2xl mx-auto space-y-5 pb-16">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => setSection('menu')}
          className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          {department.shortLabel}
        </button>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
          New Add (+)
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          Add a new employee to {department.name}.
        </p>
      </div>

      {isMiniAdmin && !canAddStaff ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Permission Required
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
            The Owner has not enabled Add New Staff permission for your account yet. Please contact the Owner to enable it.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {createdBanner && (
            <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-2xl p-4 space-y-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="text-sm text-emerald-950 dark:text-emerald-100">
                  <p className="font-bold">{createdBanner.name} added to {department.name}</p>
                  <p className="text-xs text-emerald-800 dark:text-emerald-200 mt-1 font-mono">
                    Username: @{createdBanner.username} · Password: {createdBanner.password}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyCredentials}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                  {copied ? 'Copied' : 'Copy Login Details'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSection('employees');
                    setSelectedEmployeeId(createdBanner.employeeId);
                  }}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-700 text-emerald-900 dark:text-emerald-100 text-xs font-semibold cursor-pointer"
                >
                  Open Profile
                </button>
              </div>
            </div>
          )}

          {formError && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-rose-50 dark:bg-rose-900/20 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-200 text-sm font-medium">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <form
            onSubmit={handleAddSubmit}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-7 space-y-5"
          >
            {/* Profile Photo */}
            <div className="flex items-center gap-4">
              <div className="relative inline-flex shrink-0 overflow-visible">
                <EmployeeAvatar
                  name={fullName || 'New Staff'}
                  photoUrl={photoUrl}
                  color={department.accentHex}
                  size="lg"
                />
                <input
                  ref={addPhotoInputRef}
                  id={addPhotoInputId}
                  type="file"
                  accept={ACCEPTED_IMAGE_TYPES}
                  onChange={handlePhotoUpload}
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
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  Profile Photo
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={openAddPhotoPicker}
                    disabled={photoProcessing}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-60 disabled:cursor-not-allowed text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer pointer-events-auto touch-manipulation"
                  >
                    {photoProcessing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin pointer-events-none" />
                    ) : (
                      <Camera className="w-3.5 h-3.5 pointer-events-none" />
                    )}
                    <span className="pointer-events-none">
                      {photoProcessing ? 'Processing...' : photoUrl ? 'Change Photo' : 'Upload Photo'}
                    </span>
                  </button>
                  {photoUrl && !photoProcessing && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="inline-flex items-center gap-1 min-h-[40px] px-2 text-xs font-medium text-rose-600 hover:underline cursor-pointer pointer-events-auto touch-manipulation"
                    >
                      <Trash2 className="w-3.5 h-3.5 pointer-events-none" />
                      <span className="pointer-events-none">Remove</span>
                    </button>
                  )}
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  JPG, JPEG, PNG, or WebP
                </p>
              </div>
            </div>

            {/* Department (Locked) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Department
              </label>
              <input
                type="text"
                readOnly
                value={department.name}
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-not-allowed"
              />
            </div>

            {/* Full Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => {
                  const val = e.target.value;
                  setFullName(val);
                  if (!usernameTouched) {
                    setUsername(suggestUsername(val, deptCode));
                  }
                }}
                placeholder="Enter employee full name"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-medium text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Owner & Admin ONLY: Basic Monthly Amount */}
            {canViewMonetary && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Basic Monthly Salary (PKR) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={basicSalaryInput}
                    onChange={(e) => setBasicSalaryInput(e.target.value)}
                    placeholder="e.g. 35000"
                    className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                {isOwner && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Monthly Target Minutes
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={targetMinutesInput}
                      onChange={(e) => setTargetMinutesInput(e.target.value)}
                      placeholder="Optional"
                      className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Phone (Optional) */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Phone Number (Optional)
              </label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="03XX-XXXXXXX"
                className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Required Login Credentials */}
            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Login Username <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => {
                    setUsernameTouched(true);
                    setUsername(e.target.value.toLowerCase().trim());
                  }}
                  placeholder="name.dept"
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Password <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPassword(generateTempPassword())}
                    className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
                  >
                    Generate
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-sm font-mono font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSection('menu')}
                className="min-h-[46px] px-5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-sm font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="min-h-[46px] px-6 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-sm font-bold hover:opacity-90 disabled:opacity-50 transition-opacity cursor-pointer"
              >
                {submitting ? 'Saving...' : 'Save Employee'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

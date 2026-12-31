/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useRef, useState } from 'react';
import {
  Users,
  Search,
  Filter,
  UserPlus,
  Edit2,
  Trash2,
  Phone,
  Mail,
  CreditCard,
  Calendar,
  Clock,
  ShieldAlert,
  CheckCircle,
  XCircle,
  Eye,
  Building,
  KeyRound,
  FileText,
  CalendarCheck,
  AlertTriangle,
  Target,
  Lock,
  ChevronRight,
  Camera,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee, EmploymentStatus, PaymentMethod } from '../types';
import { formatPKR } from '../utils/calculations';
import { getTodayDateString } from '../utils/dateUtils';
import {
  getDepartmentAttendancePolicy,
  isShujabadDepartment,
} from '../utils/departmentRules';
import { EmployeeLoginManagementView } from './EmployeeLoginManagementView';
import {
  ACCEPTED_IMAGE_TYPES,
  EmployeeAvatar,
  compressProfilePhoto,
} from '../components/EmployeeAvatar';
import { EmployeeDashboardView } from './EmployeeDashboardView';
import { MiniAdminEmployeeView } from './MiniAdminEmployeeView';

interface EmployeesViewProps {
  isAddModalOpen: boolean;
  setIsAddModalOpen: (open: boolean) => void;
}

export const EmployeesView: React.FC<EmployeesViewProps> = ({
  isAddModalOpen,
  setIsAddModalOpen,
}) => {
  const {
    state,
    userRole,
    isAdmin,
    isMiniAdmin,
    canAddStaff,
    canViewSalary,
    assignedDepartmentId,
    addEmployee,
    updateEmployee,
    deleteEmployee,
    toggleEmployeeStatus,
    createWorkerByDeptAdmin,
    selectedDepartmentId,
    setSelectedDepartmentId,
    selectedMonth,
    monthlySummaries,
    setActiveTab,
  } = useApp();

  const isOwner = userRole === 'owner';

  const [activeSubTab, setActiveSubTab] = useState<'directory' | 'logins'>('directory');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [confirmDeleteEmp, setConfirmDeleteEmp] = useState<Employee | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const modalPhotoInputRef = useRef<HTMLInputElement | null>(null);

  // Dept Admin Worker Account Creation state
  const [workerName, setWorkerName] = useState('');
  const [workerUsername, setWorkerUsername] = useState('');
  const [workerPassword, setWorkerPassword] = useState('');
  const [workerPhone, setWorkerPhone] = useState('');
  const [workerJoiningDate, setWorkerJoiningDate] = useState(getTodayDateString());
  const [workerShiftStart, setWorkerShiftStart] = useState(state.settings.defaultShiftStart || '09:00');
  const [workerShiftEnd, setWorkerShiftEnd] = useState(state.settings.defaultShiftEnd || '17:00');
  const [workerSaving, setWorkerSaving] = useState(false);

  // Form State for Add / Edit (default 5 working days per week)
  const [formData, setFormData] = useState({
    id: '',
    name: '',
    departmentId: state.departments[0]?.id || 'dept-ecommerce',
    monthlySalary: 60000,
    joiningDate: getTodayDateString(),
    shiftStartTime: '09:00',
    shiftEndTime: '17:00',
    dailyWorkingHours: 8,
    workingDaysPerWeek: 5,
    status: 'active' as EmploymentStatus,
    phone: '',
    email: '',
    emergencyContact: '',
    cnic: '',
    paymentMethod: 'Bank Transfer' as PaymentMethod,
    accountNumber: '',
    photoUrl: '',
    notes: '',
  });

  const handleCreateDeptWorker = async (e: React.FormEvent) => {
    e.preventDefault();
    setWorkerSaving(true);
    const res = await createWorkerByDeptAdmin({
      name: workerName,
      username: workerUsername,
      password: workerPassword,
      joiningDate: workerJoiningDate,
      shiftStartTime: workerShiftStart,
      shiftEndTime: workerShiftEnd,
      phone: workerPhone,
    });
    setWorkerSaving(false);
    if (res.success) {
      setFeedback({
        type: 'success',
        text: `Worker account @${workerUsername.trim().toLowerCase()} created in your department. Basic salary remains Rs. 0 until configured by the Owner.`,
      });
      setWorkerName('');
      setWorkerUsername('');
      setWorkerPassword('');
      setWorkerPhone('');
      setIsAddModalOpen(false);
    } else {
      setFeedback({ type: 'error', text: res.error || 'Failed to create worker account.' });
    }
  };

  const openAddModal = () => {
    if (isMiniAdmin) {
      if (!canAddStaff) return;
      const adminDept = state.departments.find((d) => d.id === assignedDepartmentId);
      const adminPolicy = getDepartmentAttendancePolicy(
        assignedDepartmentId || undefined,
        state.settings,
        state.departments,
        adminDept?.name
      );
      setWorkerName('');
      setWorkerUsername('');
      setWorkerPassword('');
      setWorkerPhone('');
      setWorkerJoiningDate(getTodayDateString());
      setWorkerShiftStart(adminPolicy.officialShiftStart);
      setWorkerShiftEnd(adminPolicy.officialShiftEnd);
      setIsAddModalOpen(true);
      return;
    }
    // Generate clean auto-incremented ID based on department
    const dept = state.departments.find((d) => d.id === formData.departmentId) || state.departments[0];
    const deptPolicy = getDepartmentAttendancePolicy(
      dept?.id,
      state.settings,
      state.departments,
      dept?.name
    );
    const prefix = `DES-${dept?.code || 'EMP'}-`;
    const count = state.employees.length + 1;
    const autoId = `${prefix}${String(count).padStart(3, '0')}`;

    setFormData({
      id: autoId,
      name: '',
      departmentId: dept?.id || 'dept-ecommerce',
      monthlySalary: 65000,
      joiningDate: getTodayDateString(),
      shiftStartTime: deptPolicy.officialShiftStart,
      shiftEndTime: deptPolicy.officialShiftEnd,
      dailyWorkingHours: deptPolicy.dailyWorkingHours,
      workingDaysPerWeek: deptPolicy.workingDaysPerWeek,
      status: 'active',
      phone: '',
      email: '',
      emergencyContact: '',
      cnic: '',
      paymentMethod: 'Bank Transfer',
      accountNumber: '',
      photoUrl: '',
      notes: '',
    });
    setEditingEmployee(null);
    setIsAddModalOpen(true);
  };

  const openEditModal = (emp: Employee) => {
    setEditingEmployee(emp);
    setFormData({
      id: emp.id,
      name: emp.name,
      departmentId: emp.departmentId,
      monthlySalary: emp.monthlySalary,
      joiningDate: emp.joiningDate,
      shiftStartTime: emp.shiftStartTime,
      shiftEndTime: emp.shiftEndTime,
      dailyWorkingHours: emp.dailyWorkingHours,
      workingDaysPerWeek: emp.workingDaysPerWeek,
      status: emp.status,
      phone: emp.contact.phone || '',
      email: emp.contact.email || '',
      emergencyContact: emp.contact.emergencyContact || '',
      cnic: emp.contact.cnic || '',
      paymentMethod: emp.contact.paymentMethod || 'Bank Transfer',
      accountNumber: emp.contact.accountNumber || '',
      photoUrl: emp.photoUrl || '',
      notes: emp.notes || '',
    });
    setIsAddModalOpen(true);
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setFeedback({ type: 'error', text: 'Please enter employee full name.' });
      return;
    }

    if (editingEmployee) {
      updateEmployee(editingEmployee.id, {
        name: formData.name,
        departmentId: formData.departmentId,
        monthlySalary: Number(formData.monthlySalary),
        joiningDate: formData.joiningDate,
        shiftStartTime: formData.shiftStartTime,
        shiftEndTime: formData.shiftEndTime,
        dailyWorkingHours: Number(formData.dailyWorkingHours),
        workingDaysPerWeek: Number(formData.workingDaysPerWeek),
        status: formData.status,
        contact: {
          phone: formData.phone,
          email: formData.email,
          emergencyContact: formData.emergencyContact,
          cnic: formData.cnic,
          paymentMethod: formData.paymentMethod,
          accountNumber: formData.accountNumber,
        },
        photoUrl: formData.photoUrl.trim(),
        notes: formData.notes,
      });
    } else {
      // Check duplicate ID
      if (state.employees.some((emp) => emp.id.toLowerCase() === formData.id.toLowerCase())) {
        setFeedback({
          type: 'error',
          text: 'An employee with this Employee ID already exists. Please choose a unique ID.',
        });
        return;
      }

      addEmployee({
        id: formData.id,
        name: formData.name,
        departmentId: formData.departmentId,
        monthlySalary: Number(formData.monthlySalary),
        joiningDate: formData.joiningDate,
        shiftStartTime: formData.shiftStartTime,
        shiftEndTime: formData.shiftEndTime,
        dailyWorkingHours: Number(formData.dailyWorkingHours),
        workingDaysPerWeek: Number(formData.workingDaysPerWeek),
        status: formData.status,
        contact: {
          phone: formData.phone,
          email: formData.email,
          emergencyContact: formData.emergencyContact,
          cnic: formData.cnic,
          paymentMethod: formData.paymentMethod,
          accountNumber: formData.accountNumber,
        },
        photoUrl: formData.photoUrl.trim(),
        notes: formData.notes,
        isDemo: false,
      });
    }

    setIsAddModalOpen(false);
  };

  // Filter employees (Dept Admins are scoped to assignedDepartmentId)
  const effectiveDeptFilter =
    !isOwner && assignedDepartmentId ? assignedDepartmentId : selectedDepartmentId;

  const filteredEmployees = state.employees.filter((emp) => {
    const matchesDept = effectiveDeptFilter === 'all' || emp.departmentId === effectiveDeptFilter;
    const matchesStatus = filterStatus === 'all' || emp.status === filterStatus;
    const matchesSearch =
      searchTerm === '' ||
      emp.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      emp.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (emp.contact.phone && emp.contact.phone.includes(searchTerm)) ||
      (emp.contact.cnic && emp.contact.cnic.includes(searchTerm));

    return matchesDept && matchesStatus && matchesSearch;
  });

  const employeeAccountsCount =
    Object.values(state.userAccounts || {}).filter(
      (u) => u.role === 'employee' || u.role === 'mini_admin' || u.role === 'dept_admin' || u.role === 'admin'
    ).length;

  const selectedEmployee =
    selectedEmployeeId
      ? state.employees.find((e) => e.id === selectedEmployeeId) || null
      : null;
  const selectedEmployeeSummary =
    (isOwner || isAdmin) && selectedEmployee
      ? monthlySummaries.find((s) => s.employeeId === selectedEmployee.id) || null
      : null;

  return (
    <div className="space-y-5 pb-24">
      {/* Level 2: Individual Employee Dashboard */}
      {isMiniAdmin && selectedEmployee ? (
        <MiniAdminEmployeeView
          employee={selectedEmployee}
          onBack={() => setSelectedEmployeeId(null)}
        />
      ) : (isOwner || isAdmin) && selectedEmployee && selectedEmployeeSummary ? (
        <EmployeeDashboardView
          employee={selectedEmployee}
          summary={selectedEmployeeSummary}
          mode={isOwner ? 'owner' : 'readonly'}
          onBack={() => setSelectedEmployeeId(null)}
          onEditProfile={isOwner ? (emp) => openEditModal(emp) : undefined}
        />
      ) : (
        <>
      {/* Top Segmented Controls: Staff Directory vs Login & Admin Accounts (Owner Only) */}
      {isOwner && (
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveSubTab('directory')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'directory'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Staff Directory ({state.employees.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveSubTab('logins')}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'logins'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-500/20'
                : 'bg-white text-slate-700 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <KeyRound className="w-4 h-4" />
            <span>Login &amp; Admin Accounts ({employeeAccountsCount})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('minutes')}
            className="ml-auto flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 text-xs font-bold transition-colors cursor-pointer"
          >
            <Target className="w-4 h-4 text-blue-600" />
            <span>Open Minutes &amp; Salary</span>
          </button>
        </div>
      )}

      {/* Render Sub-Views */}
      {isOwner && activeSubTab === 'logins' ? (
        <EmployeeLoginManagementView />
      ) : (
        <>
          {feedback && (
            <div
              className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                feedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>{feedback.text}</span>
              <button
                type="button"
                onClick={() => setFeedback(null)}
                className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {/* Top Action & Search Bar */}
          <div className="bg-white rounded-2xl p-4 sm:p-5 border border-slate-200 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  {isOwner || isAdmin ? 'Employees' : 'Employee List'} ({filteredEmployees.length})
                </h2>
                <p className="text-xs text-slate-500">
                  {isOwner
                    ? 'Tap any employee card to open their dashboard, leaves, minutes, and salary details'
                    : isAdmin
                    ? 'Read-only salary view · Tap any employee card to view salary breakdown and edit leaves/minutes'
                    : 'Tap any employee card to update monthly leave days (Sat/Sun excluded) and completed minutes'}
                </p>
              </div>

              {(isOwner || (isMiniAdmin && canAddStaff)) && (
                <button
                  onClick={openAddModal}
                  className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-md shadow-blue-600/30 transition-all cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  <span>{isOwner ? 'Add New Employee' : 'Add New Staff'}</span>
                </button>
              )}
            </div>

        {/* Search & Filter Inputs */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-slate-100">
          <div className="relative col-span-1 sm:col-span-2">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, Employee ID (DES-EC-001), phone, or CNIC..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-hidden focus:border-blue-500 focus:bg-white"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value as any)}
              className="w-full text-xs py-2 px-3 rounded-xl bg-slate-50 border border-slate-200 font-semibold text-slate-700 focus:outline-hidden focus:border-blue-500"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive</option>
            </select>
          </div>
        </div>

        {/* Department Pills Filter (Owner only) */}
        {isOwner && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
            <button
              onClick={() => setSelectedDepartmentId('all')}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
                selectedDepartmentId === 'all'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              All Departments ({state.employees.length})
            </button>
            {state.departments.map((dept) => {
              const count = state.employees.filter((e) => e.departmentId === dept.id).length;
              const isSelected = selectedDepartmentId === dept.id;
              return (
                <button
                  key={dept.id}
                  onClick={() => setSelectedDepartmentId(dept.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors shrink-0 ${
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
      </div>

      {/* Level 1: Clean Clickable Employee Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {filteredEmployees.length === 0 ? (
          <div className="col-span-full bg-white dark:bg-slate-900 rounded-2xl p-10 text-center border border-slate-200 dark:border-slate-800">
            <p className="text-sm text-slate-500">No employees found matching your search.</p>
          </div>
        ) : (
          filteredEmployees.map((emp) => {
            const dept = state.departments.find((d) => d.id === emp.departmentId);

            if (isOwner || isAdmin) {
              return (
                <div
                  key={emp.id}
                  className="group bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-blue-400 dark:hover:border-blue-500 transition-colors overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => setSelectedEmployeeId(emp.id)}
                    className="w-full flex items-center gap-4 p-4 sm:p-5 text-left cursor-pointer min-h-[84px]"
                  >
                    <EmployeeAvatar
                      name={emp.name}
                      photoUrl={emp.photoUrl}
                      color={dept?.color}
                      size="md"
                    />

                    <div className="flex-1 min-w-0">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white truncate">
                        {emp.name}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                        {emp.id}
                        {dept ? ` · ${dept.name}` : ''}
                        {emp.status !== 'active' ? ` · ${emp.status}` : ''}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 font-mono tabular-nums mt-1.5">
                        {formatPKR(emp.monthlySalary)}
                        <span className="text-xs font-normal text-slate-500 dark:text-slate-400 font-sans ml-1">
                          / month
                        </span>
                      </p>
                    </div>

                    <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>

                  {isOwner && (
                    <div className="flex items-center justify-end gap-1 px-4 py-2 border-t border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleEmployeeStatus(emp.id);
                        }}
                        className="mr-auto text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white px-2 py-1 rounded-lg cursor-pointer"
                      >
                        {emp.status === 'active' ? 'Mark Inactive' : 'Mark Active'}
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditModal(emp);
                        }}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
                        title="Edit Employee"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteEmp(emp);
                        }}
                        className="p-1.5 rounded-lg text-rose-500 hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                        title="Delete Employee"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            // Mini Admin non-salary employee card (Photo, Name, ID/Dept, Arrow ONLY — ZERO salary info!)
            return (
              <button
                key={emp.id}
                type="button"
                onClick={() => setSelectedEmployeeId(emp.id)}
                className="group w-full bg-white rounded-2xl border border-slate-200 hover:border-blue-400 p-4 sm:p-5 flex items-center gap-4 min-h-[84px] text-left transition-colors cursor-pointer"
              >
                <EmployeeAvatar
                  name={emp.name}
                  photoUrl={emp.photoUrl}
                  color={dept?.color}
                  size="md"
                />
                <div className="flex-1 min-w-0">
                  <h3 className="text-base font-bold text-slate-900 truncate">
                    {emp.name}
                  </h3>
                  <p className="text-xs text-slate-500 truncate mt-0.5">
                    {emp.id}
                    {dept ? ` · ${dept.name}` : ''}
                  </p>
                </div>
                <ChevronRight className="w-5 h-5 text-slate-400 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            );
          })
        )}
      </div>

      {/* Close non-selected wrapper inside fragment */}
        </>
      )}
      </>
      )}

      {/* Add / Edit Employee Modal (Owner Only) */}
      {isOwner && isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-xl rounded-2xl bg-white text-slate-900 p-6 shadow-2xl max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingEmployee ? `Edit Employee: ${editingEmployee.name}` : 'Register New Employee'}
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="mt-4 space-y-4 text-xs overflow-y-auto pr-1 flex-1">
              {/* Profile Photo Picker */}
              <div className="flex items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <EmployeeAvatar
                  name={formData.name || 'Employee'}
                  photoUrl={formData.photoUrl}
                  size="md"
                />
                <div className="flex-1 min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={modalPhotoInputRef}
                      type="file"
                      accept={ACCEPTED_IMAGE_TYPES}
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
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file) return;
                        try {
                          const url = await compressProfilePhoto(file);
                          setFormData((prev) => ({ ...prev, photoUrl: url }));
                        } catch (err: any) {
                          setFeedback({ type: 'error', text: err?.message || 'Invalid image.' });
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        const input = modalPhotoInputRef.current;
                        if (input) {
                          input.value = '';
                          input.click();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer hover:opacity-90 pointer-events-auto touch-manipulation"
                    >
                      <Camera className="w-3.5 h-3.5 pointer-events-none" />
                      <span className="pointer-events-none">Upload Photo</span>
                    </button>
                    {formData.photoUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, photoUrl: '' }))}
                        className="text-xs text-rose-600 hover:underline font-medium cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <input
                    type="url"
                    placeholder="Or paste image URL (https://...)"
                    value={formData.photoUrl.startsWith('data:') ? '' : formData.photoUrl}
                    onChange={(e) => setFormData({ ...formData, photoUrl: e.target.value })}
                    className="w-full bg-white p-1.5 px-2.5 border border-slate-300 rounded-lg text-slate-900 text-xs focus:outline-hidden focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Employee ID <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    disabled={!!editingEmployee}
                    value={formData.id}
                    onChange={(e) => setFormData({ ...formData, id: e.target.value })}
                    placeholder="e.g. DES-EC-005"
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500 disabled:opacity-60"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Full Name <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Tariq Mehmood"
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Department <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={formData.departmentId}
                    onChange={(e) => {
                      const nextDeptId = e.target.value;
                      const nextDept = state.departments.find((d) => d.id === nextDeptId);
                      const nextPolicy = getDepartmentAttendancePolicy(
                        nextDeptId,
                        state.settings,
                        state.departments,
                        nextDept?.name
                      );
                      setFormData({
                        ...formData,
                        departmentId: nextDeptId,
                        shiftStartTime: nextPolicy.officialShiftStart,
                        shiftEndTime: nextPolicy.officialShiftEnd,
                        dailyWorkingHours: nextPolicy.dailyWorkingHours,
                        workingDaysPerWeek: nextPolicy.workingDaysPerWeek,
                      });
                    }}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden focus:border-blue-500"
                  >
                    {state.departments.map((dept) => (
                      <option key={dept.id} value={dept.id}>
                        {dept.name} — {dept.location || 'Office'} ({dept.code})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Monthly Salary (PKR) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="1000"
                    step="500"
                    required
                    value={formData.monthlySalary}
                    onChange={(e) => setFormData({ ...formData, monthlySalary: Number(e.target.value) })}
                    placeholder="e.g. 75000"
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono font-bold focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shift Start Time</label>
                  <input
                    type="time"
                    disabled={isShujabadDepartment(formData.departmentId, undefined, state.departments)}
                    value={
                      isShujabadDepartment(formData.departmentId, undefined, state.departments)
                        ? '08:00'
                        : formData.shiftStartTime
                    }
                    onChange={(e) => setFormData({ ...formData, shiftStartTime: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-hidden focus:border-blue-500 disabled:opacity-70"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shift End Time</label>
                  <input
                    type="time"
                    disabled={isShujabadDepartment(formData.departmentId, undefined, state.departments)}
                    value={
                      isShujabadDepartment(formData.departmentId, undefined, state.departments)
                        ? '17:00'
                        : formData.shiftEndTime
                    }
                    onChange={(e) => setFormData({ ...formData, shiftEndTime: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-hidden focus:border-blue-500 disabled:opacity-70"
                  />
                </div>

                {isShujabadDepartment(formData.departmentId, undefined, state.departments) && (
                  <div className="sm:col-span-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                    Shujabad YouTube Automation Policy: Official shift is <strong>08:00 AM – 05:00 PM</strong> daily. Weekly holidays and leave options are disabled.
                  </div>
                )}

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={formData.joiningDate}
                    onChange={(e) => setFormData({ ...formData, joiningDate: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">CNIC (National ID)</label>
                  <input
                    type="text"
                    placeholder="35201-XXXXXXX-X"
                    value={formData.cnic}
                    onChange={(e) => setFormData({ ...formData, cnic: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Payment Method</label>
                  <select
                    value={formData.paymentMethod}
                    onChange={(e) => setFormData({ ...formData, paymentMethod: e.target.value as any })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden focus:border-blue-500"
                  >
                    <option value="Bank Transfer">Bank Transfer</option>
                    <option value="JazzCash">JazzCash</option>
                    <option value="Easypaisa">Easypaisa</option>
                    <option value="Cash">Cash in Hand</option>
                  </select>
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Account Details / Phone
                  </label>
                  <input
                    type="text"
                    placeholder="Bank Account Number or Wallet Phone Number"
                    value={formData.accountNumber}
                    onChange={(e) => setFormData({ ...formData, accountNumber: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-mono focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Phone Number</label>
                  <input
                    type="text"
                    placeholder="+92 300 1234567"
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Emergency Contact</label>
                  <input
                    type="text"
                    placeholder="+92 321 0000000 (Father/Brother)"
                    value={formData.emergencyContact}
                    onChange={(e) => setFormData({ ...formData, emergencyContact: e.target.value })}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Role & Internal Notes</label>
                <textarea
                  rows={2}
                  placeholder="Specialties, Shopify expertise, FB Ads role, etc."
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm"
                >
                  {editingEmployee ? 'Save Changes' : 'Create Employee Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* Mini Admin Add New Staff Modal (ONLY when explicitly authorized by Owner via canAddStaff) */}
      {isMiniAdmin && canAddStaff && isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="relative w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div>
                <h3 className="text-base font-bold text-slate-900">Create Worker Account</h3>
                <p className="text-xs text-slate-500">
                  Assigned Department · Basic salary configured separately by Owner
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateDeptWorker} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Worker Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={workerName}
                  onChange={(e) => setWorkerName(e.target.value)}
                  placeholder="e.g. Bilal Ahmed"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Login Username <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={workerUsername}
                    onChange={(e) => setWorkerUsername(e.target.value)}
                    placeholder="e.g. bilal.yt"
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">
                    Password (Min 6 chars) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={workerPassword}
                    onChange={(e) => setWorkerPassword(e.target.value)}
                    placeholder="Temporary password"
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shift Start</label>
                  <input
                    type="time"
                    disabled={isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments)}
                    value={
                      isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments)
                        ? '08:00'
                        : workerShiftStart
                    }
                    onChange={(e) => setWorkerShiftStart(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono disabled:opacity-70"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Shift End</label>
                  <input
                    type="time"
                    disabled={isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments)}
                    value={
                      isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments)
                        ? '17:00'
                        : workerShiftEnd
                    }
                    onChange={(e) => setWorkerShiftEnd(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono disabled:opacity-70"
                  />
                </div>
              </div>
              {isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments) && (
                <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 font-medium">
                  Shujabad Official Hours: <strong>08:00 AM – 05:00 PM</strong> (Weekly holidays &amp; leaves disabled).
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Joining Date</label>
                  <input
                    type="date"
                    value={workerJoiningDate}
                    onChange={(e) => setWorkerJoiningDate(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Phone (Optional)</label>
                  <input
                    type="text"
                    value={workerPhone}
                    onChange={(e) => setWorkerPhone(e.target.value)}
                    placeholder="+92 300 ..."
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl"
                  />
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={workerSaving}
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={workerSaving}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {workerSaving ? 'Creating...' : 'Create Worker Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal (Owner Only, Replaces window.confirm) */}
      {isOwner && confirmDeleteEmp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl border border-slate-200">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Delete Employee Profile</h3>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Permanently delete employee <strong>{confirmDeleteEmp.name}</strong> ({confirmDeleteEmp.id})? This will also remove their linked credentials and attendance logs.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteEmp(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteEmployee(confirmDeleteEmp.id);
                  setConfirmDeleteEmp(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs cursor-pointer"
              >
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

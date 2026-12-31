/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  Users,
  KeyRound,
  ShieldCheck,
  UserPlus,
  Lock,
  RefreshCw,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Eye,
  EyeOff,
  Building,
  Smartphone,
  ExternalLink,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee } from '../types';
import { formatReadableDate } from '../utils/dateUtils';
import {
  getUserAssignedDepartmentIds,
  PRIMARY_DEPARTMENTS,
  PrimaryDepartmentId,
} from '../utils/primaryDepartments';

interface EmployeeLoginManagementViewProps {
  onTestEmployeeLogin?: (emp: Employee) => void;
}

export const EmployeeLoginManagementView: React.FC<EmployeeLoginManagementViewProps> = () => {
  const {
    state,
    createEmployeeAccount,
    createDeptAdminAccount,
    createAdminAccount,
    updateMiniAdminAddStaffPermission,
    updateAdminDeactivateStaffPermission,
    updateUserAssignedDepartments,
    updateUserRole,
    updateUserSalaryPermission,
    resetEmployeePassword,
    toggleEmployeeAccountStatus,
    deleteEmployeeAccount,
  } = useApp();

  // Helper for generating secure temporary passwords
  const generateRandomTempPassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%';
    let res = '';
    for (let i = 0; i < 9; i++) {
      res += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return res;
  };

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [accountRoleType, setAccountRoleType] = useState<'employee' | 'mini_admin' | 'admin'>('employee');
  const [resetModalOpen, setResetModalOpen] = useState(false);
  const [selectedEmpId, setSelectedEmpId] = useState<string>('');
  const [selectedDeptId, setSelectedDeptId] = useState<string>('');
  const [selectedDeptIds, setSelectedDeptIds] = useState<PrimaryDepartmentId[]>([
    'dept-shujabad-yt',
  ]);
  const [canViewSalaryFlag, setCanViewSalaryFlag] = useState<boolean>(true);
  const [canAddStaffFlag, setCanAddStaffFlag] = useState<boolean>(false);
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [resetUsername, setResetUsername] = useState('');
  const [newPasswordInput, setNewPasswordInput] = useState('');
  const [createdCredentials, setCreatedCredentials] = useState<{
    name: string;
    roleLabel: string;
    username: string;
    tempPass: string;
  } | null>(null);
  const [copied, setCopied] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [actionBanner, setActionBanner] = useState<string>('');
  const [pendingDeleteAccount, setPendingDeleteAccount] = useState<{
    username: string;
    label: string;
  } | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const employees = state.employees;
  const userAccounts = state.userAccounts || {};
  const deptAdminAccounts = Object.values(userAccounts).filter(
    (u) => u.role === 'mini_admin' || u.role === 'dept_admin' || u.role === 'admin'
  );

  // Stats
  const totalEmployees = employees.length;
  const activeAccountsCount = Object.values(userAccounts).filter((a) => a.isActive).length;
  const suspendedAccountsCount = Object.values(userAccounts).filter((a) => !a.isActive).length;
  const employeesWithoutAccount = employees.filter((e) => {
    return !Object.values(userAccounts).some((a) => a.linkedEmployeeId === e.id);
  }).length;

  const handleOpenCreateModal = (
    emp?: Employee,
    roleType: 'employee' | 'mini_admin' | 'admin' = 'employee',
    presetDeptId?: string
  ) => {
    setErrorMsg('');
    setAccountRoleType(roleType);
    if (roleType === 'admin') {
      setCanViewSalaryFlag(true);
      setCanAddStaffFlag(false);
      setSelectedDeptId('');
      setSelectedDeptIds(PRIMARY_DEPARTMENTS.map((d) => d.id));
      setUsernameInput('admin.ops');
    } else if (roleType === 'mini_admin') {
      const targetPrimary = PRIMARY_DEPARTMENTS.find((d) => d.id === presetDeptId);
      setSelectedDeptId(targetPrimary?.id || PRIMARY_DEPARTMENTS[0].id);
      setSelectedDeptIds([targetPrimary?.id || PRIMARY_DEPARTMENTS[0].id]);
      setCanViewSalaryFlag(false); // Mini Admin can NEVER view salary
      setCanAddStaffFlag(false); // Default OFF — Owner explicitly grants if needed
      setUsernameInput(targetPrimary ? `mini.${targetPrimary.location.toLowerCase()}` : 'mini.admin');
    } else {
      setCanViewSalaryFlag(true);
      setCanAddStaffFlag(false);
      const targetEmp = emp || employees.find((e) => !userAccounts[e.linkedUsername || '']) || employees[0];
      if (targetEmp) {
        setSelectedEmpId(targetEmp.id);
        const dept = state.departments.find((d) => d.id === targetEmp.departmentId);
        const deptSuffix = dept ? dept.code.toLowerCase() : 'des';
        const cleanName = targetEmp.name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, '.')
          .replace(/\.+/g, '.')
          .replace(/^\.|\.$/g, '');
        setUsernameInput(`${cleanName}.${deptSuffix}`);
      } else {
        setSelectedEmpId('');
        setUsernameInput('');
      }
    }
    setPasswordInput(generateRandomTempPassword());
    setCreateModalOpen(true);
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

    if (accountRoleType === 'admin') {
      if (selectedDeptIds.length === 0) {
        setErrorMsg('Select at least one department for this Admin account.');
        setIsSubmitting(false);
        return;
      }
      const res = await createAdminAccount(
        usernameInput,
        passwordInput,
        undefined,
        selectedDeptIds
      );
      setIsSubmitting(false);
      if (res.success) {
        setCreatedCredentials({
          name: `Admin (${selectedDeptIds.length} dept${selectedDeptIds.length === 1 ? '' : 's'})`,
          roleLabel: 'Admin',
          username: usernameInput.toLowerCase().trim(),
          tempPass: passwordInput,
        });
        setCreateModalOpen(false);
      } else {
        setErrorMsg(res.error || 'Failed to create Admin account.');
      }
      return;
    }

    if (accountRoleType === 'mini_admin') {
      if (selectedDeptIds.length === 0) {
        setErrorMsg('Select at least one department for this Mini Admin account.');
        setIsSubmitting(false);
        return;
      }
      const primaryId = selectedDeptIds[0];
      const res = await createDeptAdminAccount(
        primaryId,
        usernameInput,
        passwordInput,
        undefined,
        canAddStaffFlag,
        selectedDeptIds
      );
      setIsSubmitting(false);
      if (res.success) {
        setCreatedCredentials({
          name: `Mini Admin (${selectedDeptIds.length} dept${selectedDeptIds.length === 1 ? '' : 's'})`,
          roleLabel: 'Mini Admin (No Salary Access)',
          username: usernameInput.toLowerCase().trim(),
          tempPass: passwordInput,
        });
        setCreateModalOpen(false);
      } else {
        setErrorMsg(res.error || 'Failed to create Mini Admin account.');
      }
      return;
    }

    const emp = employees.find((e) => e.id === selectedEmpId);
    if (!emp) {
      setErrorMsg('Please select an employee.');
      setIsSubmitting(false);
      return;
    }

    const res = await createEmployeeAccount(
      selectedEmpId,
      usernameInput,
      passwordInput,
      undefined,
      canViewSalaryFlag
    );
    setIsSubmitting(false);

    if (res.success) {
      setCreatedCredentials({
        name: emp.name,
        roleLabel: 'Employee',
        username: usernameInput.toLowerCase().trim(),
        tempPass: passwordInput,
      });
      setCreateModalOpen(false);
    } else {
      setErrorMsg(res.error || 'Failed to create account.');
    }
  };

  const handleOpenResetModal = (username: string) => {
    setResetUsername(username);
    setNewPasswordInput(generateRandomTempPassword());
    setErrorMsg('');
    setResetModalOpen(true);
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    const res = await resetEmployeePassword(resetUsername, newPasswordInput);
    setIsSubmitting(false);
    if (res.success) {
      setActionBanner(`Password for @${resetUsername} was successfully reset to: ${newPasswordInput}`);
      setResetModalOpen(false);
    } else {
      setErrorMsg(res.error || 'Failed to reset password.');
    }
  };

  const handleCopyCredentials = () => {
    if (!createdCredentials) return;
    const text = `Digital Emerge Salary - Employee Login Credentials\nEmployee: ${createdCredentials.name}\nUsername: ${createdCredentials.username}\nTemporary Password: ${createdCredentials.tempPass}\nPortal Link: ${window.location.origin}`;
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyUsername = (username: string) => {
    navigator.clipboard.writeText(username);
    setActionBanner(`Copied username @${username} to clipboard!`);
    setTimeout(() => setActionBanner(''), 3000);
  };

  return (
    <div className="space-y-6 pb-20">
      {/* Title & Introduction */}
      <div className="bg-white rounded-2xl p-5 sm:p-6 border border-slate-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold">
              <KeyRound className="w-4 h-4" />
            </span>
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-slate-900">
                Employee Login & Account Management
              </h2>
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                Owner Protected · Account Control
              </span>
            </div>
          </div>
          <p className="text-xs text-slate-500 mt-2 max-w-2xl leading-relaxed">
            As the business owner, you personally create and issue usernames and passwords for each employee.
            Public self-registration is strictly disabled. Employees log in to access their private read-only dashboard.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            onClick={() => handleOpenCreateModal(undefined, 'admin')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white shadow-md transition-all cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Create Admin</span>
          </button>
          <button
            onClick={() => handleOpenCreateModal(undefined, 'mini_admin')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white shadow-md shadow-emerald-600/20 transition-all cursor-pointer shrink-0"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Create Mini Admin</span>
          </button>
          <button
            onClick={() => handleOpenCreateModal(undefined, 'employee')}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-md shadow-blue-600/20 transition-all cursor-pointer shrink-0"
          >
            <UserPlus className="w-4 h-4" />
            <span>Create Employee Account</span>
          </button>
        </div>
      </div>

      {/* Inline Action Feedback Banner */}
      {actionBanner && (
        <div className="p-3 bg-blue-50 border border-blue-200 rounded-xl text-blue-900 text-xs font-semibold flex items-center justify-between gap-2">
          <span>{actionBanner}</span>
          <button
            type="button"
            onClick={() => setActionBanner('')}
            className="text-blue-700 hover:text-blue-950 font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Account Creation Confirmation Banner */}
      {createdCredentials && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-2xl text-emerald-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-3">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs">
              <h4 className="font-bold text-emerald-900 text-sm">
                {createdCredentials.roleLabel} Account Created Successfully!
              </h4>
              <p className="text-emerald-800 mt-0.5">
                Target: <strong>{createdCredentials.name}</strong> · Username:{' '}
                <strong className="font-mono bg-emerald-100 px-1.5 py-0.5 rounded text-emerald-900">
                  @{createdCredentials.username}
                </strong>{' '}
                · Temporary Password:{' '}
                <strong className="font-mono bg-emerald-100 px-1.5 py-0.5 rounded text-emerald-900">
                  {createdCredentials.tempPass}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleCopyCredentials}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>{copied ? 'Copied!' : 'Copy Credentials'}</span>
            </button>
            <button
              onClick={() => setCreatedCredentials(null)}
              className="text-xs text-emerald-700 hover:text-emerald-900 font-bold p-1"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] text-slate-500 block uppercase font-semibold">Total Staff</span>
          <div className="text-2xl font-black text-slate-900 mt-1">{totalEmployees}</div>
          <span className="text-[10px] text-slate-400 mt-0.5 block">
            Across {state.departments.length} Departments
          </span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] text-emerald-600 block uppercase font-semibold">Active Logins</span>
          <div className="text-2xl font-black text-emerald-600 mt-1">{activeAccountsCount}</div>
          <span className="text-[10px] text-emerald-700 mt-0.5 block">Can access portal</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] text-amber-600 block uppercase font-semibold">Needs Account</span>
          <div className="text-2xl font-black text-amber-600 mt-1">{employeesWithoutAccount}</div>
          <span className="text-[10px] text-slate-500 mt-0.5 block">Unassigned credentials</span>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[11px] text-rose-500 block uppercase font-semibold">Suspended</span>
          <div className="text-2xl font-black text-rose-600 mt-1">{suspendedAccountsCount}</div>
          <span className="text-[10px] text-rose-600 mt-0.5 block">Access blocked</span>
        </div>
      </div>

      {/* Admin & Mini Admin Accounts Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">
              Admin &amp; Mini Admin Accounts ({deptAdminAccounts.length})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              <strong>Mini Admin</strong> can NEVER view any salary info (enforced in Firestore security rules). Enable &quot;Add New Staff&quot; only when explicitly authorized. <strong>Admin</strong> has read-only salary access and cannot edit salary rules or Owner settings.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-4">Username</th>
                <th className="py-2.5 px-3">Role &amp; Scope</th>
                <th className="py-2.5 px-3 text-center">Salary Access</th>
                <th className="py-2.5 px-3 text-center">Add New Staff</th>
                <th className="py-2.5 px-3 text-center">Deactivate Staff</th>
                <th className="py-2.5 px-3 text-center">Status</th>
                <th className="py-2.5 px-4 text-right">Owner Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {deptAdminAccounts.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-slate-500">
                    No Admin or Mini Admin accounts created yet.
                  </td>
                </tr>
              ) : (
                deptAdminAccounts.map((acc) => {
                  const isAccountAdmin = acc.role === 'admin';
                  const assignedIds = getUserAssignedDepartmentIds(acc);
                  const canAdd = !!acc.canAddStaff;
                  const toggleDept = (deptId: PrimaryDepartmentId) => {
                    const next = assignedIds.includes(deptId)
                      ? assignedIds.filter((id) => id !== deptId)
                      : [...assignedIds, deptId];
                    updateUserAssignedDepartments(acc.uid, next);
                  };
                  return (
                    <tr key={acc.uid} className="hover:bg-slate-50 align-top">
                      <td className="py-3 px-4 font-mono font-bold text-slate-900">@{acc.username}</td>
                      <td className="py-3 px-3 min-w-[230px]">
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold uppercase ${isAccountAdmin ? 'bg-slate-900 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                          {isAccountAdmin ? 'Admin' : 'Mini Admin'}
                        </span>
                        <div className="mt-2 space-y-1">
                          {PRIMARY_DEPARTMENTS.map((dept) => {
                            const checked = assignedIds.includes(dept.id);
                            return (
                              <label
                                key={dept.id}
                                className="flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => toggleDept(dept.id)}
                                />
                                <span>{dept.shortLabel}</span>
                              </label>
                            );
                          })}
                          {assignedIds.length === 0 && (
                            <span className="block text-[10px] font-bold text-rose-600">
                              No department assigned — access blocked until selected.
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isAccountAdmin ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold">
                            <Eye className="w-3 h-3" />
                            <span>Allowed</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                            <Lock className="w-3 h-3" />
                            <span>Blocked (Enforced)</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isAccountAdmin ? (
                          <span className="text-[10px] text-emerald-700 font-bold">Allowed (Assigned Depts)</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => updateMiniAdminAddStaffPermission(acc.uid, !canAdd)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer border transition-colors ${
                              canAdd
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            <span>{canAdd ? 'Allowed' : 'Disabled'}</span>
                          </button>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        {isAccountAdmin ? (
                          <button
                            type="button"
                            onClick={() =>
                              updateAdminDeactivateStaffPermission(
                                acc.uid,
                                !acc.canDeactivateStaff
                              )
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[10px] font-bold cursor-pointer border transition-colors ${
                              acc.canDeactivateStaff
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            <span>{acc.canDeactivateStaff ? 'Allowed' : 'Disabled'}</span>
                          </button>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                            <Lock className="w-3 h-3" />
                            <span>Blocked</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            acc.isActive ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {acc.isActive ? 'Active' : 'Suspended'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            type="button"
                            onClick={() =>
                              updateUserRole(acc.uid, isAccountAdmin ? 'mini_admin' : 'admin')
                            }
                            className="px-2 py-1 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 text-[10px] font-bold cursor-pointer"
                          >
                            {isAccountAdmin ? 'Make Mini Admin' : 'Make Admin'}
                          </button>
                          <button
                            onClick={() => toggleEmployeeAccountStatus(acc.username)}
                            className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                          >
                            {acc.isActive ? 'Suspend' : 'Activate'}
                          </button>
                          <button
                            onClick={() =>
                              setPendingDeleteAccount({
                                username: acc.username,
                                label: `Delete Dept Admin @${acc.username}?`,
                              })
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Accounts Directory Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-bold text-slate-900 text-sm">
              All Employee Login Accounts
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Secure UID mapping, Firebase Auth isolation, and Owner-controlled salary visibility permissions.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">
            Hash Standard: <strong>SHA-256 + 128-bit Salt</strong>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
              <tr>
                <th className="py-3 px-4">Employee</th>
                <th className="py-3 px-3">Department</th>
                <th className="py-3 px-3">Username</th>
                <th className="py-3 px-3 text-center">Salary View</th>
                <th className="py-3 px-3 text-center">Status</th>
                <th className="py-3 px-3">Last Login</th>
                <th className="py-3 px-4 text-right">Owner Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {employees.map((emp) => {
                const dept = state.departments.find((d) => d.id === emp.departmentId);
                const accountEntry = Object.values(userAccounts).find(
                  (a) => a.linkedEmployeeId === emp.id
                );

                return (
                  <tr key={emp.id} className="hover:bg-slate-50/80 transition-colors">
                    <td className="py-3.5 px-4">
                      <strong className="text-slate-900 block text-xs">{emp.name}</strong>
                      <span className="text-[10px] font-mono text-slate-400">{emp.id}</span>
                    </td>

                    <td className="py-3.5 px-3">
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                        {dept?.name || 'Department'}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 font-mono">
                      {accountEntry ? (
                        <span className="font-bold text-blue-600">@{accountEntry.username}</span>
                      ) : (
                        <span className="text-slate-400 italic">No account created</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {accountEntry ? (
                        <button
                          type="button"
                          onClick={() =>
                            updateUserSalaryPermission(
                              accountEntry.uid,
                              !(accountEntry.canViewSalary ?? true),
                              emp.id
                            )
                          }
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold cursor-pointer ${
                            (accountEntry.canViewSalary ?? true)
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {(accountEntry.canViewSalary ?? true) ? (
                            <Eye className="w-3 h-3" />
                          ) : (
                            <EyeOff className="w-3 h-3" />
                          )}
                          <span>
                            {(accountEntry.canViewSalary ?? true) ? 'Own Salary' : 'Hidden'}
                          </span>
                        </button>
                      ) : (
                        <span className="text-slate-300">--</span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {accountEntry ? (
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                            accountEntry.isActive
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {accountEntry.isActive ? 'Active' : 'Suspended'}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                          Unassigned
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-slate-500 text-[11px]">
                      {accountEntry?.lastLoginAt ? (
                        formatReadableDate(accountEntry.lastLoginAt.slice(0, 10))
                      ) : accountEntry ? (
                        <span className="text-slate-400">Never</span>
                      ) : (
                        <span className="text-slate-300">--</span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {accountEntry ? (
                          <>
                            {/* Reset Password */}
                            <button
                              onClick={() => handleOpenResetModal(accountEntry.username)}
                              className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition-colors cursor-pointer"
                              title="Reset Password"
                            >
                              Reset Pass
                            </button>

                            {/* Suspend / Activate */}
                            <button
                              onClick={() => toggleEmployeeAccountStatus(accountEntry.username)}
                              className={`px-2 py-1 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                                accountEntry.isActive
                                  ? 'bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200'
                                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200'
                              }`}
                            >
                              {accountEntry.isActive ? 'Suspend' : 'Activate'}
                            </button>

                            {/* Copy Username */}
                            <button
                              onClick={() => handleCopyUsername(accountEntry.username)}
                              className="px-2 py-1 rounded bg-slate-100 text-slate-700 hover:bg-slate-200 text-[11px] font-bold transition-colors cursor-pointer inline-flex items-center gap-1"
                              title="Copy username"
                            >
                              <Copy className="w-3 h-3 text-slate-500" />
                              <span>Copy</span>
                            </button>

                            {/* Delete Account */}
                            <button
                              onClick={() =>
                                setPendingDeleteAccount({
                                  username: accountEntry.username,
                                  label: `Permanently delete login credentials for @${accountEntry.username}? The employee will no longer be able to sign in.`,
                                })
                              }
                              className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer"
                              title="Delete Login"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => handleOpenCreateModal(emp)}
                            className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold text-[11px] transition-colors cursor-pointer inline-flex items-center gap-1"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>Create Login</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* CREATE EMPLOYEE ACCOUNT MODAL */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
                  <UserPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {accountRoleType === 'admin'
                      ? 'Create Admin Account'
                      : accountRoleType === 'mini_admin'
                      ? 'Create Mini Admin Account'
                      : 'Create Employee Account'}
                  </h3>
                  <span className="text-[11px] text-slate-500">
                    Owner-assigned username, password & salary visibility
                  </span>
                </div>
              </div>
              <button
                onClick={() => setCreateModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold p-1"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            <form onSubmit={handleCreateAccount} className="mt-4 space-y-4 text-xs">
              {/* Role Type Switcher */}
              <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal(undefined, 'employee')}
                  className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                    accountRoleType === 'employee'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Worker
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal(undefined, 'mini_admin')}
                  className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                    accountRoleType === 'mini_admin'
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Mini Admin
                </button>
                <button
                  type="button"
                  onClick={() => handleOpenCreateModal(undefined, 'admin')}
                  className={`py-1.5 rounded-lg font-bold cursor-pointer ${
                    accountRoleType === 'admin'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600'
                  }`}
                >
                  Admin
                </button>
              </div>

              {accountRoleType === 'mini_admin' ? (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">
                      Assigned Departments <span className="text-rose-500">*</span>
                    </label>
                    <div className="space-y-1.5">
                      {PRIMARY_DEPARTMENTS.map((dept) => {
                        const checked = selectedDeptIds.includes(dept.id);
                        return (
                          <label
                            key={dept.id}
                            className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setSelectedDeptIds((prev) =>
                                  prev.includes(dept.id)
                                    ? prev.filter((id) => id !== dept.id)
                                    : [...prev, dept.id]
                                );
                                setSelectedDeptId(dept.id);
                              }}
                            />
                            <span className="font-semibold text-slate-800">{dept.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>

                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-[11px] font-semibold flex items-center gap-2">
                    <Lock className="w-4 h-4 shrink-0" />
                    <span>Salary access is permanently disabled for Mini Admin accounts.</span>
                  </div>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canAddStaffFlag}
                      onChange={(e) => setCanAddStaffFlag(e.target.checked)}
                    />
                    <span className="font-semibold text-slate-700">
                      Allow this Mini Admin to add new staff (zero-salary profile only)
                    </span>
                  </label>
                </>
              ) : accountRoleType === 'admin' ? (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1.5">
                      Assigned Departments <span className="text-rose-500">*</span>
                    </label>
                    <div className="space-y-1.5">
                      {PRIMARY_DEPARTMENTS.map((dept) => {
                        const checked = selectedDeptIds.includes(dept.id);
                        return (
                          <label
                            key={dept.id}
                            className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => {
                                setSelectedDeptIds((prev) =>
                                  prev.includes(dept.id)
                                    ? prev.filter((id) => id !== dept.id)
                                    : [...prev, dept.id]
                                );
                              }}
                            />
                            <span className="font-semibold text-slate-800">{dept.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                  <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-[11px] font-semibold">
                    Admin can view employee salary information, add new staff, update photos, and manage Monthly Chuttiyan &amp; minutes inside assigned department(s). Salary rules, Owner settings, user roles, and payment deletion remain Owner-only.
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="font-bold text-slate-700 block mb-1">
                      Target Employee <span className="text-rose-500">*</span>
                    </label>
                    <select
                      value={selectedEmpId}
                      onChange={(e) => {
                        const emp = employees.find((emp) => emp.id === e.target.value);
                        setSelectedEmpId(e.target.value);
                        if (emp) {
                          const dept = state.departments.find((d) => d.id === emp.departmentId);
                          const deptSuffix = dept ? dept.code.toLowerCase() : 'des';
                          const cleanName = emp.name
                            .toLowerCase()
                            .replace(/[^a-z0-9]/g, '.')
                            .replace(/\.+/g, '.')
                            .replace(/^\.|\.$/g, '');
                          setUsernameInput(`${cleanName}.${deptSuffix}`);
                        }
                      }}
                      className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                      required
                    >
                      {employees.map((emp) => {
                        const hasAccount = Object.values(userAccounts).some(
                          (a) => a.linkedEmployeeId === emp.id
                        );
                        return (
                          <option key={emp.id} value={emp.id}>
                            {emp.name} ({emp.id}) {hasAccount ? '· [Account Exists]' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <label className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={canViewSalaryFlag}
                      onChange={(e) => setCanViewSalaryFlag(e.target.checked)}
                    />
                    <span className="font-semibold text-slate-700">
                      Allow worker to view their own salary &amp; payment history
                    </span>
                  </label>
                </>
              )}

              {/* Unique Username */}
              <div>
                <label className="font-bold text-slate-700 block mb-1">
                  Unique Username <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 font-mono font-bold">@</span>
                  <input
                    type="text"
                    required
                    pattern="^[a-zA-Z0-9_.]+$"
                    value={usernameInput}
                    onChange={(e) => setUsernameInput(e.target.value.toLowerCase())}
                    placeholder="e.g. hamza.ecommerce"
                    className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Lowercase letters, numbers, dots and underscores. Min 3 characters.
                </span>
              </div>

              {/* Temporary Password */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700">
                    Temporary Password <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setPasswordInput(generateRandomTempPassword())}
                    className="text-[11px] text-blue-600 font-bold hover:underline cursor-pointer"
                  >
                    Generate Random
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Encrypted using SHA-256 + 128-bit salt. Never stored in plaintext.
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold shadow-md shadow-blue-600/30 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Creating Account...' : 'Create Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* RESET PASSWORD MODAL */}
      {resetModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h3 className="font-bold text-base text-slate-900">
                Reset Password for @{resetUsername}
              </h3>
              <button
                onClick={() => setResetModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 font-bold p-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {errorMsg && (
              <div className="mt-3 p-2 rounded-lg bg-rose-50 text-rose-700 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            <form onSubmit={handleResetPassword} className="mt-4 space-y-4 text-xs">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-700 block">
                    New Password <span className="text-rose-500">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => setNewPasswordInput(generateRandomTempPassword())}
                    className="text-[11px] text-blue-600 font-bold hover:underline cursor-pointer"
                  >
                    Generate Random
                  </button>
                </div>
                <input
                  type="text"
                  required
                  minLength={6}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setResetModalOpen(false)}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-bold"
                >
                  {isSubmitting ? 'Updating...' : 'Confirm Reset'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* DELETE ACCOUNT CONFIRMATION MODAL */}
      {pendingDeleteAccount && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm bg-white rounded-2xl p-6 shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-base text-slate-900">Confirm Account Deletion</h3>
            <p className="text-xs text-slate-600 leading-relaxed">{pendingDeleteAccount.label}</p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingDeleteAccount(null)}
                className="px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const target = pendingDeleteAccount.username;
                  setPendingDeleteAccount(null);
                  await deleteEmployeeAccount(target);
                  setActionBanner(`Removed login account @${target}.`);
                }}
                className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold cursor-pointer"
              >
                Delete Account
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

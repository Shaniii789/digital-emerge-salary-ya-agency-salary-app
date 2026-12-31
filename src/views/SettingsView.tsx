/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import {
  Building,
  Clock,
  Database,
  Smartphone,
  Sparkles,
  Download,
  Upload,
  Trash2,
  RefreshCw,
  Edit2,
  CheckCircle2,
  AlertCircle,
  Lock,
  KeyRound,
  LogOut,
  ExternalLink,
  Eye,
  EyeOff,
  ShieldCheck,
  Users,
  RotateCcw,
  History,
  CalendarDays,
  Sliders,
  UserPlus,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AbsenceDeductionMode, Department, LateDeductionMode } from '../types';
import { firebaseConfig } from '../firebase';
import { formatMonthName } from '../utils/dateUtils';
import { MonthlyAttendanceResetModal } from '../components/MonthlyAttendanceResetModal';
import { MonthlyAttendanceHistoryModal } from '../components/MonthlyAttendanceHistoryModal';
import { GlobalAttendanceResetModal } from '../components/GlobalAttendanceResetModal';
import { CompleteTestResetModal } from '../components/CompleteTestResetModal';

interface SettingsViewProps {
  onOpenAPKGuide: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({ onOpenAPKGuide }) => {
  const {
    state,
    userRole,
    selectedMonth,
    updateSettings,
    updateSalaryRules,
    updateUserSalaryPermission,
    ensureDeptAdminStaffRecord,
    addDepartment,
    updateDepartment,
    toggleDepartmentStatus,
    syncRequiredDepartmentsToDatabase,
    exportBackupJSON,
    importBackupJSON,
    clearDemoData,
    resetToFreshDemo,
    ownerConfig,
    changeOwnerPassword,
    updateOwnerPhone,
    logout,
    setActiveTab,
    setReportsSubTab,
  } = useApp();

  const isOwner = userRole === 'owner';

  // Settings & Consolidated Salary Rules local state
  const rules = state.salaryRules;
  const [officeName, setOfficeName] = useState(state.settings.officeName);
  const [ownerName, setOwnerName] = useState(state.settings.ownerName);
  const [calculationBasisDays, setCalculationBasisDays] = useState(state.settings.calculationBasisDays);
  const [dailyWorkingHours, setDailyWorkingHours] = useState(state.settings.dailyWorkingHours);
  const [lateGracePeriodMinutes, setLateGracePeriodMinutes] = useState(
    rules?.lateGracePeriodMinutes ?? state.settings.lateGracePeriodMinutes
  );
  const [earlyDepartureGracePeriodMinutes, setEarlyDepartureGracePeriodMinutes] = useState(
    state.settings.earlyDepartureGracePeriodMinutes
  );
  const [overtimeMultiplier, setOvertimeMultiplier] = useState(state.settings.overtimeMultiplier);
  const [defaultShiftStart, setDefaultShiftStart] = useState(state.settings.defaultShiftStart);
  const [defaultShiftEnd, setDefaultShiftEnd] = useState(state.settings.defaultShiftEnd);
  const [shujabadBreakDurationMinutes, setShujabadBreakDurationMinutes] = useState<number>(
    state.settings.shujabadBreakDurationMinutes ??
      rules?.shujabadBreakDurationMinutes ??
      60
  );
  const [defaultTargetMins, setDefaultTargetMins] = useState<string>(
    String(rules?.defaultMonthlyTargetMinutes ?? 150)
  );
  const [lateMode, setLateMode] = useState<LateDeductionMode>(
    rules?.lateDeductionMode ?? 'prorated_basic'
  );
  const [lateRate, setLateRate] = useState<string>(String(rules?.lateDeductionRate ?? 0));
  const [absMode, setAbsMode] = useState<AbsenceDeductionMode>(
    rules?.absenceDeductionMode ?? 'prorated_basic'
  );
  const [absAmount, setAbsAmount] = useState<string>(String(rules?.absenceDeductionAmount ?? 0));
  const [halfDayAmount, setHalfDayAmount] = useState<string>(
    String(rules?.halfDayDeductionAmount ?? 0)
  );
  const [rulesSaving, setRulesSaving] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [permFeedback, setPermFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingDemoAction, setPendingDemoAction] = useState<'clear' | 'reset' | null>(null);

  // Owner Password Change State
  const [changePassOpen, setChangePassOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [passLoading, setPassLoading] = useState(false);
  const [passError, setPassError] = useState('');
  const [passSuccess, setPassSuccess] = useState('');

  // Owner Phone Update State (Contact Only - Free, No SMS OTP)
  const [phoneUpdateOpen, setPhoneUpdateOpen] = useState(false);
  const [newPhoneInput, setNewPhoneInput] = useState('+92 ');
  const [phoneLoading, setPhoneLoading] = useState(false);
  const [phoneError, setPhoneError] = useState('');
  const [phoneSuccess, setPhoneSuccess] = useState('');
  const [firebaseGuideOpen, setFirebaseGuideOpen] = useState(false);
  const [attendanceResetModalOpen, setAttendanceResetModalOpen] = useState(false);
  const [globalAttendanceResetModalOpen, setGlobalAttendanceResetModalOpen] = useState(false);
  const [completeTestResetModalOpen, setCompleteTestResetModalOpen] = useState(false);
  const [attendanceHistoryModalOpen, setAttendanceHistoryModalOpen] = useState(false);
  const [historyInitialView, setHistoryInitialView] = useState<'attendance' | 'payroll'>('attendance');

  // Department Modal State
  const [deptModalOpen, setDeptModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [deptName, setDeptName] = useState('');
  const [deptCode, setDeptCode] = useState('');
  const [deptLocation, setDeptLocation] = useState('');
  const [deptColor, setDeptColor] = useState('#2563eb');
  const [deptDescription, setDeptDescription] = useState('');
  const [deptSyncing, setDeptSyncing] = useState(false);
  const [deptSyncMessage, setDeptSyncMessage] = useState('');

  // Consolidated Settings & Salary Calculation Rules Save Handler
  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setRulesSaving(true);
    const sanitizedBreak = Math.min(360, Math.max(0, Math.round(Number(shujabadBreakDurationMinutes) || 0)));
    const sanitizedLateGrace = Math.max(0, Math.round(Number(lateGracePeriodMinutes) || 0));

    updateSettings({
      officeName,
      ownerName,
      calculationBasisDays: Number(calculationBasisDays),
      dailyWorkingHours: Number(dailyWorkingHours),
      lateGracePeriodMinutes: sanitizedLateGrace,
      earlyDepartureGracePeriodMinutes: Number(earlyDepartureGracePeriodMinutes),
      overtimeMultiplier: Number(overtimeMultiplier),
      defaultShiftStart,
      defaultShiftEnd,
      shujabadBreakDurationMinutes: sanitizedBreak,
    });

    const ruleRes = await updateSalaryRules({
      defaultMonthlyTargetMinutes: Math.max(0, Math.round(Number(defaultTargetMins) || 0)),
      lateDeductionMode: lateMode,
      lateDeductionRate: Math.max(0, Number(lateRate) || 0),
      lateGracePeriodMinutes: sanitizedLateGrace,
      absenceDeductionMode: absMode,
      absenceDeductionAmount: Math.max(0, Number(absAmount) || 0),
      halfDayDeductionAmount: Math.max(0, Number(halfDayAmount) || 0),
      shujabadBreakDurationMinutes: sanitizedBreak,
      ratesConfiguredByOwner: true,
    });

    setRulesSaving(false);
    if (ruleRes.success) {
      setSettingsFeedback({
        type: 'success',
        text: 'All working hours, shift timings, Shujabad break & salary calculation rules saved and applied live!',
      });
    } else {
      setSettingsFeedback({
        type: 'error',
        text: ruleRes.error || 'Settings saved locally, but failed to sync salary rules.',
      });
    }
  };

  // Owner Password Change Handler
  const handleOwnerChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError('');
    setPassSuccess('');

    if (newPassword.length < 6) {
      setPassError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPassError('New passwords do not match.');
      return;
    }

    setPassLoading(true);
    try {
      const res = await changeOwnerPassword(currentPassword, newPassword);
      if (res.success) {
        setPassSuccess('Owner password successfully updated!');
        setTimeout(() => {
          setChangePassOpen(false);
          setCurrentPassword('');
          setNewPassword('');
          setConfirmNewPassword('');
          setPassSuccess('');
        }, 1500);
      } else {
        setPassError(res.error || 'Failed to update password.');
      }
    } catch (err: any) {
      setPassError(err?.message || 'Password update failed.');
    } finally {
      setPassLoading(false);
    }
  };

  // Owner Phone Update Handler (Contact Purpose Only - 100% Free)
  const handleUpdateContactPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneError('');
    setPhoneSuccess('');

    const cleanPhone = newPhoneInput.trim();
    if (!cleanPhone) {
      setPhoneError('Please enter a valid mobile number.');
      return;
    }

    setPhoneLoading(true);
    try {
      const res = await updateOwnerPhone(cleanPhone);
      if (res.success) {
        setPhoneSuccess('Owner contact phone updated successfully!');
        setTimeout(() => {
          setPhoneUpdateOpen(false);
          setPhoneSuccess('');
        }, 1200);
      } else {
        setPhoneError(res.error || 'Failed to update contact phone.');
      }
    } catch (err: any) {
      setPhoneError(err?.message || 'Failed to update contact phone.');
    } finally {
      setPhoneLoading(false);
    }
  };

  const openEditDept = (dept: Department) => {
    setEditingDept(dept);
    setDeptName(dept.name);
    setDeptCode(dept.code);
    setDeptLocation(dept.location || 'Multan');
    setDeptColor(dept.color);
    setDeptDescription(dept.description || '');
    setDeptModalOpen(true);
  };

  const handleSaveDept = (e: React.FormEvent) => {
    e.preventDefault();
    if (!deptName.trim() || !deptCode.trim()) {
      setDeptSyncMessage('Department name and code are required.');
      return;
    }

    if (editingDept) {
      updateDepartment(editingDept.id, {
        name: deptName,
        code: deptCode.toUpperCase(),
        location: deptLocation.trim() || editingDept.location || 'Multan',
        color: deptColor,
        description: deptDescription,
      });
    } else {
      addDepartment({
        name: deptName,
        code: deptCode.toUpperCase(),
        location: deptLocation.trim() || 'Multan',
        color: deptColor,
        description: deptDescription,
        isActive: true,
      });
    }

    setDeptModalOpen(false);
  };

  const handleVerifyDepartmentsInDatabase = async () => {
    setDeptSyncing(true);
    setDeptSyncMessage('');
    try {
      const res = await syncRequiredDepartmentsToDatabase();
      if (res.added.length > 0) {
        setDeptSyncMessage(
          `Saved missing department(s) to database: ${res.added.join(', ')}. Exact ${res.departments.length} departments active.`
        );
      } else if (res.updated.length > 0) {
        setDeptSyncMessage(
          `Updated location metadata for: ${res.updated.join(', ')}. Exact ${res.departments.length} departments verified in database.`
        );
      } else {
        setDeptSyncMessage(
          `Database verified: all ${res.departments.length} departments (including Multan E-Commerce) are synced.`
        );
      }
    } catch {
      setDeptSyncMessage('Could not sync departments right now. Check connection.');
    } finally {
      setDeptSyncing(false);
    }
  };

  // Restore file handler
  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        const success = importBackupJSON(content);
        if (success) {
          setSettingsFeedback({ type: 'success', text: 'Database successfully restored!' });
        } else {
          setSettingsFeedback({
            type: 'error',
            text: 'Failed to restore backup. Invalid JSON schema.',
          });
        }
      }
    };
    reader.readAsText(file);
  };

  const userAccountList = Object.values(state.userAccounts || {});
  const managedAccounts = useMemo(
    () => userAccountList.filter((u) => u.role !== 'owner'),
    [userAccountList]
  );
  const unlinkedDeptAdmins = useMemo(
    () => userAccountList.filter((acc) => acc.role === 'dept_admin' && !acc.linkedEmployeeId),
    [userAccountList]
  );
  const activeEmployeeAccountsCount = userAccountList.filter((acc) => acc.isActive).length;
  const suspendedEmployeeAccountsCount = userAccountList.filter((acc) => !acc.isActive).length;

  return (
    <div className="space-y-6 pb-24">
      {/* 0. Owner Security & Authentication Section */}
      <div className="bg-linear-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-3xl p-6 shadow-xl border border-slate-700/60 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-5 border-b border-slate-700/70 relative z-10">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-2xl bg-blue-600/30 border border-blue-400/30 flex items-center justify-center text-blue-400 shadow-inner">
              <ShieldCheck className="w-7 h-7" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-black tracking-tight text-white">Owner Security & Access Center</h2>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Zero-Trust Active
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                Permanent owner account · Verified mobile number · Production authentication
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => logout()}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-200 border border-red-500/30 text-xs font-bold transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Secure Logout</span>
            </button>
          </div>
        </div>

        {/* Security Cards Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-5 relative z-10">
          {/* Card 1: Registered Owner Email & Mobile */}
          <div className="bg-slate-800/80 backdrop-blur-xs rounded-2xl p-4 border border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Smartphone className="w-4 h-4 text-emerald-400" />
                  Owner Account
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold">
                  Active
                </span>
              </div>
              <div className="text-xs font-bold font-mono text-white truncate" title={ownerConfig?.ownerEmail || 'Registered Owner Email'}>
                {ownerConfig?.ownerEmail || 'Registered Owner Email'}
              </div>
              <div className="text-[11px] font-mono text-emerald-400 mt-1">
                Contact: {ownerConfig?.ownerPhone || 'Not Configured'}
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Single owner login via Gmail. Phone saved for internal record.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNewPhoneInput(ownerConfig?.ownerPhone || '+92 ');
                setPhoneError('');
                setPhoneSuccess('');
                setPhoneUpdateOpen(true);
              }}
              className="mt-3 w-full py-2 px-3 rounded-xl bg-slate-700/80 hover:bg-slate-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer border border-slate-600/50"
            >
              <Smartphone className="w-3.5 h-3.5 text-emerald-400" />
              Update Contact Phone
            </button>
          </div>

          {/* Card 2: Owner Password */}
          <div className="bg-slate-800/80 backdrop-blur-xs rounded-2xl p-4 border border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Lock className="w-4 h-4 text-blue-400" />
                  Private Password
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-bold">
                  Salted SHA-256
                </span>
              </div>
              <div className="text-base font-black font-mono text-white tracking-widest">
                ••••••••••••
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Required for owner login and unlocking finalized payroll months.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setCurrentPassword('');
                setNewPassword('');
                setConfirmNewPassword('');
                setPassError('');
                setPassSuccess('');
                setChangePassOpen(true);
              }}
              className="mt-3 w-full py-2 px-3 rounded-xl bg-blue-600/80 hover:bg-blue-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              Change Owner Password
            </button>
          </div>

          {/* Card 3: Employee Logins Overview */}
          <div className="bg-slate-800/80 backdrop-blur-xs rounded-2xl p-4 border border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Users className="w-4 h-4 text-purple-400" />
                  Employee Portals
                </span>
                <span className="text-[10px] font-bold text-slate-300">
                  {userAccountList.length} Accounts
                </span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-xs px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 font-bold border border-emerald-500/30">
                  {activeEmployeeAccountsCount} Active
                </span>
                <span className="text-xs px-2 py-0.5 rounded-lg bg-amber-500/20 text-amber-300 font-bold border border-amber-500/30">
                  {suspendedEmployeeAccountsCount} Suspended
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-2">
                Employees can only view their own personal salary and attendance.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('employees')}
              className="mt-3 w-full py-2 px-3 rounded-xl bg-slate-700/80 hover:bg-slate-700 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer border border-slate-600/50"
            >
              <Users className="w-3.5 h-3.5 text-purple-400" />
              Manage Employee Logins
            </button>
          </div>

          {/* Card 4: Firebase Configuration */}
          <div className="bg-slate-800/80 backdrop-blur-xs rounded-2xl p-4 border border-slate-700/80 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-1.5">
                <span className="flex items-center gap-1.5 text-slate-300">
                  <Database className="w-4 h-4 text-cyan-400" />
                  Firebase Cloud
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold">
                  Firestore & Auth
                </span>
              </div>
              <div className="text-xs font-bold font-mono text-cyan-300 truncate">
                {firebaseConfig.projectId}
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Rules deployed. Firebase Auth &amp; Cloud Firestore sync active.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setFirebaseGuideOpen(true)}
              className="mt-3 w-full py-2 px-3 rounded-xl bg-cyan-600/80 hover:bg-cyan-600 text-white text-xs font-bold transition-colors flex items-center justify-center gap-1 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Firebase Setup Guide
            </button>
          </div>
        </div>
      </div>

      {/* 1. Consolidated Working Hours & Salary Calculation Rules Form */}
      <form onSubmit={handleSaveSettings} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-blue-600" />
              <span>Working Hours &amp; Salary Calculation Rules</span>
            </h2>
            <p className="text-xs text-slate-500">
              Single source for company profile, shift timings, Shujabad break duration, default monthly target minutes, late grace/deductions &amp; absence rules.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="submit"
              disabled={rulesSaving}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white shadow-xs cursor-pointer transition-colors disabled:opacity-50"
            >
              {rulesSaving ? 'Saving...' : 'Save All Rules'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="font-bold text-slate-700 block mb-1">Company / Office Name</label>
            <input
              type="text"
              value={officeName}
              onChange={(e) => setOfficeName(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Business Owner Name</label>
            <input
              type="text"
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Monthly Salary Basis (Days)
            </label>
            <input
              type="number"
              min="20"
              max="31"
              value={calculationBasisDays}
              onChange={(e) => setCalculationBasisDays(Number(e.target.value))}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Default 30 days: Daily Rate = Monthly / 30
            </span>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Daily Working Duration (Hours)
            </label>
            <input
              type="number"
              min="4"
              max="12"
              value={dailyWorkingHours}
              onChange={(e) => setDailyWorkingHours(Number(e.target.value))}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Default 8 hours: Hourly Rate = Daily / 8
            </span>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Late Grace Period (Minutes)
            </label>
            <input
              type="number"
              min="0"
              max="60"
              value={lateGracePeriodMinutes}
              onChange={(e) => setLateGracePeriodMinutes(Number(e.target.value))}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <span className="text-[10px] text-emerald-600 font-semibold block mt-0.5">
              First 15 mins free. Only excess is deducted.
            </span>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Overtime Multiplier Rate
            </label>
            <input
              type="number"
              step="0.05"
              min="1.0"
              max="2.5"
              value={overtimeMultiplier}
              onChange={(e) => setOvertimeMultiplier(Number(e.target.value))}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <span className="text-[10px] text-slate-400 block mt-0.5">
              1.25x = 125% of hourly rate for extra hours
            </span>
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Default Shift Start</label>
            <input
              type="time"
              value={defaultShiftStart}
              onChange={(e) => setDefaultShiftStart(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">Default Shift End</label>
            <input
              type="time"
              value={defaultShiftEnd}
              onChange={(e) => setDefaultShiftEnd(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Early Departure Grace (Minutes)
            </label>
            <input
              type="number"
              min="0"
              max="60"
              value={earlyDepartureGracePeriodMinutes}
              onChange={(e) => setEarlyDepartureGracePeriodMinutes(Number(e.target.value))}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
            <span className="text-[10px] text-slate-400 block mt-0.5">
              Grace window before early departure deduction
            </span>
          </div>

          {(() => {
            const b = Math.min(360, Math.max(0, Math.round(Number(shujabadBreakDurationMinutes) || 0)));
            const net = Math.max(60, 540 - b);
            const hrs = Math.round((net / 60) * 100) / 100;
            return (
              <div className="sm:col-span-2 md:col-span-3 p-3.5 rounded-xl bg-indigo-50/70 border border-indigo-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <label className="font-bold text-indigo-950 block mb-0.5">
                    Shujabad Department Break Duration (Minutes)
                  </label>
                  <span className="text-[11px] text-indigo-800 block">
                    08:00 AM–05:00 PM · 540m elapsed − {b}m break = <strong>{net}m ({hrs}h) net duty</strong> (never 11h)
                  </span>
                </div>
                <input
                  type="number"
                  min="0"
                  max="360"
                  value={shujabadBreakDurationMinutes}
                  onChange={(e) => setShujabadBreakDurationMinutes(Number(e.target.value))}
                  className="w-32 bg-white p-2.5 border border-indigo-300 rounded-xl font-mono font-bold text-slate-900 focus:outline-hidden focus:border-indigo-500"
                />
              </div>
            );
          })()}
        </div>

        {/* Consolidated Salary Calculation Rules */}
        <div className="pt-4 border-t border-slate-100 space-y-4 text-xs">
          <div className="flex items-center gap-2 font-bold text-slate-800">
            <Clock className="w-4 h-4 text-blue-600" />
            <span>Minutes Bonus, Late &amp; Absence Deduction Rules</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-1.5">
              <span className="font-bold text-emerald-950 block">
                Automatic Extra-Minute Bonus
              </span>
              <div className="bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold text-emerald-800">
                Rate = Basic Salary ÷ Target Mins
              </div>
              <span className="text-[11px] text-emerald-800 block">
                Applied automatically whenever Completed &gt; Target.
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/60 border border-amber-200 space-y-1.5">
              <span className="font-bold text-amber-950 block">
                Automatic Short-Minute Proration
              </span>
              <div className="bg-white border border-amber-300 rounded-lg px-2.5 py-1.5 font-mono text-[11px] font-bold text-amber-900">
                Earned = Basic × MIN(Comp, Target) ÷ Target
              </div>
              <span className="text-[11px] text-amber-900 block">
                Earned basic adjusts proportionally with zero double deduction.
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="font-bold text-slate-800 block">
                Default Monthly Target Minutes
              </label>
              <input
                type="number"
                min={0}
                value={defaultTargetMins}
                onChange={(e) => setDefaultTargetMins(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono font-bold text-slate-900"
              />
              <span className="text-[11px] text-slate-500 block">
                Fallback target when no employee-specific target is set
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-1.5">
              <label className="font-bold text-amber-950 block">Late Deduction Mode</label>
              <select
                value={lateMode}
                onChange={(e) => setLateMode(e.target.value as LateDeductionMode)}
                className="w-full bg-white border border-amber-300 rounded-xl px-3 py-2 font-bold text-slate-900"
              >
                <option value="fixed_per_late">Fixed PKR per Late Incident</option>
                <option value="per_minute">Fixed PKR per Late Minute</option>
                <option value="prorated_basic">Prorated from Basic Salary (per minute)</option>
              </select>
            </div>

            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200 space-y-1.5">
              <label className="font-bold text-amber-950 block">
                Late Rate ({lateMode === 'fixed_per_late' ? 'PKR / Late Day' : lateMode === 'per_minute' ? 'PKR / Late Min' : 'Auto Prorated'})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={lateMode === 'prorated_basic'}
                value={lateRate}
                onChange={(e) => setLateRate(e.target.value)}
                className="w-full bg-white border border-amber-300 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 disabled:opacity-50"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50/40 border border-rose-200 space-y-1.5">
              <label className="font-bold text-rose-950 block">Leave Deduction Mode (Sat &amp; Sun excl.)</label>
              <select
                value={absMode}
                onChange={(e) => setAbsMode(e.target.value as AbsenceDeductionMode)}
                className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 font-bold text-slate-900"
              >
                <option value="prorated_basic">Prorated Daily Basic Salary (Basic / 30)</option>
                <option value="fixed_amount">Fixed PKR per Extra Leave Day</option>
              </select>
              <p className="text-[10px] text-slate-500">
                Defaults to prorated daily basic salary when fixed amount is 0. Attendance-based deductions are disabled.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-rose-50/40 border border-rose-200 space-y-1.5">
              <label className="font-bold text-rose-950 block">
                Leave Deduction ({absMode === 'prorated_basic' ? 'Auto Prorated' : 'PKR / Extra Leave Day'})
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={absMode === 'prorated_basic'}
                value={absAmount}
                onChange={(e) => setAbsAmount(e.target.value)}
                className="w-full bg-white border border-rose-300 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 disabled:opacity-50"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
              <label className="font-bold text-slate-800 block">
                Half-Day Fixed Deduction (PKR)
              </label>
              <input
                type="number"
                min={0}
                step="0.01"
                disabled={absMode === 'prorated_basic'}
                value={halfDayAmount}
                onChange={(e) => setHalfDayAmount(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 font-mono font-bold text-slate-900 disabled:opacity-50"
              />
            </div>
          </div>
        </div>

        {settingsFeedback && (
          <div
            className={`p-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
              settingsFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <span>{settingsFeedback.text}</span>
            <button
              type="button"
              onClick={() => setSettingsFeedback(null)}
              className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}
      </form>

      {/* 1B. User Permissions & Staff Portal Salary Visibility */}
      {isOwner && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="p-5 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Lock className="w-5 h-5 text-indigo-600" />
                <span>User Permissions &amp; Staff Portal Access ({managedAccounts.length})</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Control whether Workers and Department Admins can view their own personal salary dashboard. Department Admins can never view other workers&apos; salaries.
              </p>
            </div>
          </div>

          {unlinkedDeptAdmins.length > 0 && (
            <div className="p-4 bg-indigo-50 border-b border-indigo-200 text-xs text-indigo-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <strong>{unlinkedDeptAdmins.length} Department Admin account(s) need a Staff Profile link</strong>
                <span className="block text-indigo-800">
                  Link each account so they appear in payroll and can view their personal dashboard.
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {unlinkedDeptAdmins.map((acc) => (
                  <button
                    key={acc.uid}
                    type="button"
                    onClick={async () => {
                      const res = await ensureDeptAdminStaffRecord(acc, 0);
                      setPermFeedback(
                        res
                          ? { type: 'success', text: `Linked staff salary profile for @${acc.username}.` }
                          : { type: 'error', text: 'Failed to link staff profile.' }
                      );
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

          {permFeedback && (
            <div
              className={`m-4 p-3 rounded-xl border text-xs font-semibold flex items-center justify-between ${
                permFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              <span>{permFeedback.text}</span>
              <button type="button" onClick={() => setPermFeedback(null)} className="font-bold cursor-pointer">
                ✕
              </button>
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px] border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Account / Username</th>
                  <th className="py-3 px-3">Role</th>
                  <th className="py-3 px-3">Department</th>
                  <th className="py-3 px-3 text-center">Personal Portal Salary</th>
                  <th className="py-3 px-4 text-right">Owner Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {managedAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500">
                      No staff login accounts created yet. Manage accounts in the Employees section.
                    </td>
                  </tr>
                ) : (
                  managedAccounts.map((acc) => {
                    const emp = acc.linkedEmployeeId
                      ? state.employees.find((e) => e.id === acc.linkedEmployeeId)
                      : undefined;
                    const dept = acc.assignedDepartmentId
                      ? state.departments.find((d) => d.id === acc.assignedDepartmentId)
                      : emp
                      ? state.departments.find((d) => d.id === emp.departmentId)
                      : undefined;

                    const deptAdminPersonalAllowed = acc.canViewPersonalSalary ?? true;
                    const allowed =
                      acc.role === 'dept_admin'
                        ? Boolean(emp) && deptAdminPersonalAllowed
                        : (acc.canViewSalary ?? true) && (emp?.canViewSalary ?? true);

                    return (
                      <tr key={acc.uid} className="hover:bg-slate-50">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{emp ? emp.name : `@${acc.username}`}</div>
                          <div className="text-[11px] font-mono text-slate-500">@{acc.username}</div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              acc.role === 'dept_admin'
                                ? 'bg-indigo-100 text-indigo-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {acc.role === 'dept_admin' ? 'Dept Admin' : 'Worker'}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-600">{dept?.name || 'All'}</td>
                        <td className="py-3 px-3 text-center">
                          {allowed ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              <Eye className="w-3 h-3" />
                              <span>Own Salary Allowed</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                              <EyeOff className="w-3 h-3" />
                              <span>Restricted</span>
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {acc.role === 'dept_admin' && !emp ? (
                            <button
                              type="button"
                              onClick={() => ensureDeptAdminStaffRecord(acc, 0)}
                              className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-bold cursor-pointer"
                            >
                              Link Staff Profile
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() =>
                                updateUserSalaryPermission(
                                  acc.uid,
                                  acc.role === 'dept_admin' ? !deptAdminPersonalAllowed : !allowed,
                                  acc.linkedEmployeeId
                                )
                              }
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer ${
                                allowed
                                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200'
                                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                              }`}
                            >
                              {allowed ? 'Revoke Access' : 'Allow Own Salary'}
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
      )}

      {/* 2. Departments Management */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Building className="w-5 h-5 text-indigo-600" />
              <span>Company Departments ({state.departments.length}/4 Active)</span>
            </h2>
            <p className="text-xs text-slate-500">
              1. Shujabad YouTube Automation (Shujabad) · 2. Multan YouTube Automation (Multan) · 3. Multan Facebook Automation (Multan) · 4. Multan E-Commerce (Multan)
            </p>
          </div>
          <button
            type="button"
            disabled={deptSyncing}
            onClick={handleVerifyDepartmentsInDatabase}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-emerald-400 ${deptSyncing ? 'animate-spin' : ''}`} />
            <span>{deptSyncing ? 'Syncing DB...' : 'Verify & Sync 4 Depts to DB'}</span>
          </button>
        </div>

        {deptSyncMessage && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-between gap-2">
            <span>{deptSyncMessage}</span>
            <button
              type="button"
              onClick={() => setDeptSyncMessage('')}
              className="font-bold opacity-70 hover:opacity-100 cursor-pointer"
            >
              ✕
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
          {state.departments.map((dept) => {
            const count = state.employees.filter((e) => e.departmentId === dept.id).length;
            return (
              <div
                key={dept.id}
                className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div
                        className="w-3.5 h-3.5 rounded-full shrink-0"
                        style={{ backgroundColor: dept.color }}
                      />
                      <h4 className="font-bold text-slate-900 text-sm leading-tight">{dept.name}</h4>
                    </div>
                    <span className="font-mono text-xs font-bold text-slate-600 bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0">
                      {dept.code}
                    </span>
                  </div>
                  <span className="inline-block mt-2 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                    Location: {dept.location || 'Office'}
                  </span>
                  {dept.description && (
                    <p className="text-xs text-slate-500 mt-2">{dept.description}</p>
                  )}
                  <span className="text-[11px] font-semibold text-slate-600 mt-2 block">
                    {count} Assigned Employees
                  </span>
                </div>

                <div className="mt-4 pt-3 border-t border-slate-200 flex items-center justify-between">
                  <button
                    onClick={() => toggleDepartmentStatus(dept.id)}
                    className={`text-xs font-bold ${
                      dept.isActive ? 'text-emerald-700' : 'text-slate-400'
                    }`}
                  >
                    {dept.isActive ? 'Active' : 'Deactivated'}
                  </button>

                  <button
                    onClick={() => openEditDept(dept)}
                    className="p-1 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200 transition-colors"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 3. Android APK & Capacitor Tools */}
      <div className="bg-gradient-to-r from-slate-900 to-indigo-950 rounded-2xl p-5 text-white shadow-md border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider">
            <Smartphone className="w-4 h-4" />
            <span>Native Android Packaging Ready</span>
          </div>
          <h3 className="text-base font-bold text-white mt-1">
            Build Native Android APK with Capacitor
          </h3>
          <p className="text-xs text-slate-300 mt-0.5 max-w-xl">
            This project has capacitor.config.ts and Android manifest configs configured. Click to view the full command steps to open in Android Studio and compile your signed release APK.
          </p>
        </div>
        <button
          onClick={onOpenAPKGuide}
          className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white transition-colors cursor-pointer shrink-0 shadow-xs"
        >
          View APK Build Steps
        </button>
      </div>

      {/* 4. Real Database & Firebase Configuration */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
        <div className="flex items-center gap-2.5 pb-2 border-b border-slate-100">
          <Database className="w-5 h-5 text-blue-600" />
          <div>
            <h2 className="text-base font-bold text-slate-900">
              Database Persistence & Cloud Architecture
            </h2>
            <p className="text-xs text-slate-500">
              Offline-first IndexedDB storage + optional Firebase Firestore sync
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-2">
          <div className="flex items-center gap-2 font-semibold text-slate-800">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span>Local Database Status: <strong>Persistent Storage Active</strong></span>
          </div>
          <p className="leading-relaxed">
            All employee profiles, daily check-in records, 15-minute grace deductions, advances and monthly locks are stored safely in browser-level persistent IndexedDB/LocalStorage with automatic version control.
          </p>
          <div className="pt-2 border-t border-slate-200 flex items-center justify-between text-slate-500">
            <span>Cloud Sync: Firebase Firestore Active ({firebaseConfig.projectId})</span>
            <span className="text-[11px] font-mono">Timezone: Asia/Karachi (PKT)</span>
          </div>
        </div>
      </div>

      {/* 4B. Owner-Only Monthly Attendance Period Reset & Archive History */}
      {isOwner && (
        <div className="bg-white rounded-2xl p-5 border border-rose-200/80 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <CalendarDays className="w-5 h-5 text-rose-600" />
                <span>Monthly Attendance Reset &amp; Archive History</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Start a clean monthly attendance cycle for <strong>{formatMonthName(selectedMonth)}</strong>. Automatically archives the month&apos;s records and deductions without touching employees, admins, departments, salaries, or other months.
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200 self-start sm:self-auto">
              Active: {formatMonthName(selectedMonth)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setAttendanceResetModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 border border-rose-200 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reset Monthly Attendance</span>
            </button>

            <button
              type="button"
              onClick={() => setGlobalAttendanceResetModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white transition-colors cursor-pointer shadow-xs"
            >
              <Trash2 className="w-4 h-4" />
              <span>Reset All Attendance</span>
            </button>

            <button
              type="button"
              onClick={() => setCompleteTestResetModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-amber-300 border border-slate-700 transition-colors cursor-pointer shadow-xs"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Complete Test Reset (Dec 2026)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setHistoryInitialView('attendance');
                setAttendanceHistoryModalOpen(true);
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-xs font-bold text-indigo-700 border border-indigo-200 transition-colors cursor-pointer"
            >
              <History className="w-4 h-4" />
              <span>
                View Archived History ({Object.keys(state.attendanceArchives || {}).length + Object.keys(state.payrollArchives || {}).length})
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setReportsSubTab('archives');
                setActiveTab('reports');
              }}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 border border-slate-200 transition-colors cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open Archives in Reports</span>
            </button>
          </div>
        </div>
      )}

      {/* 5. Backup & Restore */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Database className="w-5 h-5 text-blue-600" />
          <span>Backup & Restore Database</span>
        </h2>
        <p className="text-xs text-slate-500">
          Download full JSON backup of all employees, attendance history and payroll records to keep on your computer or phone.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button
            onClick={exportBackupJSON}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>Download Database Backup (JSON)</span>
          </button>

          <label className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 border border-slate-200 transition-colors cursor-pointer">
            <Upload className="w-4 h-4 text-blue-600" />
            <span>Restore from Backup File</span>
            <input
              type="file"
              accept=".json"
              onChange={handleFileImport}
              className="hidden"
            />
          </label>
        </div>
      </div>

      {/* 6. Demo Data Controls */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3">
        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-amber-600" />
          <span>Demo Data Controls</span>
        </h2>
        <p className="text-xs text-slate-500">
          Clearly test attendance marking and salary calculations without mixing with real payroll.
        </p>

        <div className="flex flex-wrap items-center gap-3 pt-2">
          {pendingDemoAction === 'clear' ? (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs">
              <span className="font-semibold text-rose-900">
                Delete all demo employees and sample attendance?
              </span>
              <button
                type="button"
                onClick={() => {
                  clearDemoData();
                  setPendingDemoAction(null);
                  setSettingsFeedback({ type: 'success', text: 'Demo data cleared.' });
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setPendingDemoAction(null)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPendingDemoAction('clear')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-xs font-bold text-rose-700 border border-rose-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Clear All Demo Data</span>
            </button>
          )}

          {pendingDemoAction === 'reset' ? (
            <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs">
              <span className="font-semibold text-amber-900">
                Reset database to clean initial sample state?
              </span>
              <button
                type="button"
                onClick={() => {
                  resetToFreshDemo();
                  setPendingDemoAction(null);
                  setSettingsFeedback({ type: 'success', text: 'Database reset to demo state.' });
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer"
              >
                Confirm Reset
              </button>
              <button
                type="button"
                onClick={() => setPendingDemoAction(null)}
                className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPendingDemoAction('reset')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-bold text-slate-700 border border-slate-200 transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              <span>Reset to Fresh Demo State</span>
            </button>
          )}
        </div>
      </div>

      {/* Add / Edit Department Modal */}
      {deptModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
            <h3 className="text-base font-bold">
              {editingDept ? `Edit Department: ${editingDept.name}` : 'Create New Department'}
            </h3>
            <form onSubmit={handleSaveDept} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Department Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Media Buying, Customer Support"
                  value={deptName}
                  onChange={(e) => setDeptName(e.target.value)}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl focus:outline-hidden focus:border-blue-500 font-bold"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-slate-700 block mb-1">Code</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    placeholder="e.g. MEC"
                    value={deptCode}
                    onChange={(e) => setDeptCode(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono uppercase font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Location</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Multan"
                    value={deptLocation}
                    onChange={(e) => setDeptLocation(e.target.value)}
                    className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold"
                  />
                </div>

                <div>
                  <label className="font-bold text-slate-700 block mb-1">Badge Color</label>
                  <input
                    type="color"
                    value={deptColor}
                    onChange={(e) => setDeptColor(e.target.value)}
                    className="w-full h-10 bg-slate-50 border border-slate-300 rounded-xl cursor-pointer"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  placeholder="Responsibilities of this department"
                  value={deptDescription}
                  onChange={(e) => setDeptDescription(e.target.value)}
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl"
                />
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setDeptModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold"
                >
                  Save Department
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 5. Change Owner Password Modal */}
      {changePassOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white text-slate-900 p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Change Owner Password</h3>
                <p className="text-xs text-slate-500">Update your private owner credentials</p>
              </div>
            </div>

            <form onSubmit={handleOwnerChangePassword} className="mt-4 space-y-3.5 text-xs">
              {passError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{passError}</span>
                </div>
              )}
              {passSuccess && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{passSuccess}</span>
                </div>
              )}

              <div>
                <label className="font-bold text-slate-700 block mb-1">Current Password</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Enter your current owner password"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">New Password (Min. 6 chars)</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Enter strong new password"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div>
                <label className="font-bold text-slate-700 block mb-1">Confirm New Password</label>
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 focus:outline-hidden focus:border-blue-500"
                />
              </div>

              <div className="flex items-center justify-between pt-1">
                <button
                  type="button"
                  onClick={() => setShowPass(!showPass)}
                  className="flex items-center gap-1.5 text-xs text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                >
                  {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4 text-slate-400" />}
                  <span>{showPass ? 'Hide password' : 'Show password'}</span>
                </button>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={passLoading}
                  onClick={() => setChangePassOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={passLoading}
                  className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-md shadow-blue-500/20 disabled:opacity-50"
                >
                  {passLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Lock className="w-4 h-4" />}
                  <span>Update Password</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 6. Update Owner Contact Phone Modal (100% Free, Contact Only) */}
      {phoneUpdateOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-3xl bg-white text-slate-900 p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center gap-3 pb-3 border-b border-slate-100">
              <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-600 flex items-center justify-center">
                <Smartphone className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Update Contact Mobile Number</h3>
                <p className="text-xs text-slate-500">Stored in Owner profile for business records</p>
              </div>
            </div>

            {phoneError && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{phoneError}</span>
              </div>
            )}

            {phoneSuccess && (
              <div className="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{phoneSuccess}</span>
              </div>
            )}

            <form onSubmit={handleUpdateContactPhone} className="mt-4 space-y-3.5 text-xs">
              <div>
                <label className="font-bold text-slate-700 block mb-1">Owner Contact Mobile Number</label>
                <input
                  type="tel"
                  required
                  value={newPhoneInput}
                  onChange={(e) => setNewPhoneInput(e.target.value)}
                  placeholder="+92 300 1234567"
                  className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-mono text-slate-900 font-bold focus:outline-hidden focus:border-emerald-500"
                />
                <span className="text-[10px] text-slate-400 block mt-1">
                  Saved in Owner Profile for direct communication and official records.
                </span>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={phoneLoading}
                  onClick={() => setPhoneUpdateOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={phoneLoading}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 shadow-md shadow-emerald-500/20 disabled:opacity-50"
                >
                  {phoneLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />}
                  <span>Save Contact Number</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 7. Firebase Free Spark Plan Setup Guide Modal */}
      {firebaseGuideOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4">
          <div className="w-full max-w-xl rounded-3xl bg-white text-slate-900 p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-cyan-100 text-cyan-600 flex items-center justify-center">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Firebase Free Spark Plan Guide</h3>
                  <p className="text-xs text-slate-500">100% Free • No Credit Card • Zero Billing Required</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFirebaseGuideOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 flex items-center justify-center font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="mt-4 space-y-4 text-xs">
              <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Provisioned Resources for Digital Emerge Salary</span>
                </div>
                <div className="font-mono text-[11px] text-emerald-950 mt-1 space-y-0.5">
                  <div><strong>Firebase Project:</strong> {firebaseConfig.projectId}</div>
                  <div><strong>Firestore Database ID:</strong> ai-studio-digitalemergency-18fd7da7-530d-4bf7-a71e-437192cb0b4f</div>
                  <div><strong>Authentication Mode:</strong> Email/Password (Free 50,000 MAU)</div>
                  <div><strong>Firestore Rules:</strong> Owner Full Access & Isolated Employee Access</div>
                </div>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-1.5">1. Enable Email/Password Provider (One-Click)</h4>
                <p className="text-slate-600 leading-relaxed">
                  In Firebase Console, make sure Email/Password sign-in provider is enabled:
                </p>
                <ol className="list-decimal ml-5 mt-1.5 space-y-1 text-slate-600">
                  <li>Open <strong>Firebase Console &gt; Build &gt; Authentication &gt; Sign-in method</strong>.</li>
                  <li>Click on <strong>Email/Password</strong> under Sign-in providers.</li>
                  <li>Toggle <strong>Enable</strong> to ON and click <strong>Save</strong>.</li>
                </ol>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-1.5">2. Employee Virtual Account Mapping</h4>
                <p className="text-slate-600 leading-relaxed">
                  Employees log in using their straightforward username (e.g. <span className="font-mono font-bold">hamza.ecommerce</span>). The system connects to Firebase Auth securely in the background without needing real employee email inboxes or SMS phone costs.
                </p>
              </div>

              <div>
                <h4 className="font-bold text-slate-800 text-sm mb-1.5">3. Free Password Reset Emails</h4>
                <p className="text-slate-600 leading-relaxed">
                  Google Firebase sends free official password reset links directly to your registered Gmail (<span className="font-mono font-bold">{ownerConfig?.ownerEmail || 'registered owner Gmail'}</span>) whenever requested.
                </p>
              </div>

              <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
                <a
                  href={`https://console.firebase.google.com/project/${firebaseConfig.projectId}/authentication/providers`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs"
                >
                  <span>Open Firebase Console</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>

                <button
                  type="button"
                  onClick={() => setFirebaseGuideOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
                >
                  Close Guide
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 8. Owner-Only Monthly Attendance Reset & History Modals */}
      {isOwner && (
        <>
          <MonthlyAttendanceResetModal
            isOpen={attendanceResetModalOpen}
            onClose={() => setAttendanceResetModalOpen(false)}
            initialMonth={selectedMonth}
            onOpenHistory={() => setAttendanceHistoryModalOpen(true)}
            onResetSuccess={({ month, deletedCount }) => {
              setSettingsFeedback({
                type: 'success',
                text: `Archived ${deletedCount} record(s) and reset monthly attendance for ${formatMonthName(month)}.`,
              });
            }}
          />
          <GlobalAttendanceResetModal
            isOpen={globalAttendanceResetModalOpen}
            onClose={() => setGlobalAttendanceResetModalOpen(false)}
            onOpenHistory={() => {
              setHistoryInitialView('attendance');
              setAttendanceHistoryModalOpen(true);
            }}
            onResetSuccess={({ deletedCount, archivedMonths }) => {
              setSettingsFeedback({
                type: 'success',
                text: `Cleared all ${deletedCount} test attendance record(s) across ${archivedMonths.length} month(s) and reset attendance calculations to zero.`,
              });
            }}
          />
          <CompleteTestResetModal
            isOpen={completeTestResetModalOpen}
            onClose={() => setCompleteTestResetModalOpen(false)}
            onOpenHistory={() => {
              setHistoryInitialView('payroll');
              setAttendanceHistoryModalOpen(true);
            }}
            onResetSuccess={({ targetNewMonth, attendanceDeletedCount, payrollClearedCount, preservedPaymentsCount }) => {
              setSettingsFeedback({
                type: 'success',
                text: `Previous Testing Period archived (${attendanceDeletedCount} attendance & ${payrollClearedCount} payroll entries cleared). Fresh cycle started from ${formatMonthName(targetNewMonth)} at zero (${preservedPaymentsCount} payment tx preserved).`,
              });
            }}
          />
          <MonthlyAttendanceHistoryModal
            isOpen={attendanceHistoryModalOpen}
            onClose={() => setAttendanceHistoryModalOpen(false)}
            initialView={historyInitialView}
          />
        </>
      )}
    </div>
  );
};

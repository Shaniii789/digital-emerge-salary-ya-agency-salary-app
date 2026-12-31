/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  AdjustmentType,
  AppStateData,
  AttendanceArchiveDoc,
  AttendanceEditEntry,
  AttendanceRecord,
  AttendanceStatus,
  AuditLogEntry,
  CalculatedPayrollRecord,
  Department,
  Employee,
  EmployeeMonthlySnapshotDoc,
  EmployeePayrollSummary,
  MonthlyLeaveRecord,
  MonthlyMinutesRecord,
  OfficeSettings,
  OwnerConfig,
  PaymentMethod,
  PayrollMonthSnapshotDoc,
  PayrollStatus,
  SalaryAdjustment,
  SalaryAuditLogEntry,
  SalaryCalculationRules,
  SalaryChangeRequest,
  SalaryPayment,
  SalaryPaymentStatus,
  SalaryRequestPrivateNote,
  StaffTargetConfig,
  UserAccount,
  UserRole,
  YouTubeEmployeeConfig,
  YouTubeProductionEntry,
  YouTubeScheduleOption,
} from '../types';
import {
  filterOutMonthAttendanceRecords,
  filterOutMonthSpecialWorkingDates,
} from '../utils/attendanceArchive';
import {
  buildAllEmployeeMonthlyPayrolls,
  buildMonthAttendanceRecordsForEmployee,
  calculateAttendanceRecordDeductions,
  calculateMonthlyEmployeePayroll,
  filterWeekdayLeaveDates,
  normalizeMonthlyLeaveRecord,
  summaryToCalculatedPayrollRecord,
} from '../utils/calculations';
import {
  getCurrentMonthString,
  getDatesForMonth,
  getDayOfWeekName,
  getTodayDateString,
  isWeekendDay,
} from '../utils/dateUtils';
import {
  getDepartmentAttendancePolicy,
  isShujabadDepartment,
  validateDepartmentAttendanceInput,
} from '../utils/departmentRules';
import { resolvePrimaryDepartmentId } from '../utils/primaryDepartments';
import {
  DEFAULT_SALARY_RULES,
  ensureRequiredDepartments,
  getInitialAppState,
  loadAppState,
  normalizeDepartmentKey,
  saveAppState,
} from '../utils/storage';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../firebase';
import {
  changeOwnerPasswordInAuth,
  clearAllAuthSessions,
  createAdminAccountInFirebase,
  createDeptAdminAccountInFirebase,
  createEmployeeAccountInFirebase,
  createWorkerUserAuthByDeptAdmin,
  deleteUserAccountFromFirestore,
  fetchOwnerConfigFromFirestore,
  fetchUserAccountFromFirestore,
  getDeptAdminSession,
  getEmployeeSession,
  getRemainingOwnerSessionTimeMs,
  loginDeptAdminWithCredentials,
  loginEmployeeWithCredentials,
  loginOwnerWithEmailPassword,
  registerOwnerWithEmailPassword,
  saveDeptAdminSession,
  saveEmployeeAccountToFirestore,
  saveEmployeeSession,
  saveOwnerSession,
  sendOwnerPasswordReset,
  signOutFirebase,
  updateAdminDeactivateStaffPermissionInFirestore,
  updateEmployeeAccountStatusInFirestore,
  updateMiniAdminAddStaffPermissionInFirestore,
  updateOwnerContactPhoneInFirestore,
  updateUserAssignedDepartmentsInFirestore,
  updateUserRoleInFirestore,
  updateUserSalaryPermissionInFirestore,
} from '../services/firebaseAuthService';
import {
  archiveAndResetAllAttendanceInFirestore,
  archiveAndResetCompleteTestDataInFirestore,
  archiveAndResetMonthlyAttendanceInFirestore,
  CompleteTestResetVerification,
  createWorkerByDeptAdminInFirestore,
  deleteAttendanceFromFirestore,
  deleteEmployeeFromFirestore,
  deleteSalaryAdjustmentFromFirestore,
  deleteSalaryPaymentFromFirestore,
  deleteYouTubeProductionEntry,
  ensureRequiredDepartmentsInFirestore,
  fetchEmployeeProfile,
  deactivateEmployeeInFirestore,
  migrateLocalDataToFirestore,
  reactivateEmployeeInFirestore,
  updateEmployeePhotoOnlyInFirestore,
  uploadEmployeePhotoToStorage,
  verifyAndCreateCompleteTestArchivesInFirestore,
  saveAttendanceToFirestore,
  saveAuditLogToFirestore,
  saveBatchAttendanceToFirestore,
  saveBatchCalculatedPayrollsToFirestore,
  saveDepartmentToFirestore,
  saveEmployeeToFirestore,
  saveMonthlyLeaveToFirestore,
  saveMonthlyMinutesToFirestore,
  saveMonthlyPayrollLockToFirestore,
  savePayrollSnapshotToFirestore,
  saveSalaryAdjustmentToFirestore,
  saveSalaryAuditLogToFirestore,
  saveSalaryChangeRequestToFirestore,
  saveSalaryPaymentToFirestore,
  saveSalaryRequestPrivateNoteToFirestore,
  saveSalaryRulesToFirestore,
  saveSettingsToFirestore,
  saveSpecialWorkingDatesToFirestore,
  saveStaffTargetToFirestore,
  saveYouTubeEmployeeConfig,
  saveYouTubeProductionEntry,
  submitBatchWorkerAttendanceByDeptAdmin,
  submitWorkerAttendanceByDeptAdmin,
  subscribeToAdminData,
  subscribeToCompanyData,
  subscribeToDeptAdminData,
  subscribeToEmployeePortalData,
  subscribeToMiniAdminData,
} from '../services/firestoreSyncService';

export type MainTab =
  | 'dashboard'
  | 'employees'
  | 'minutes'
  | 'payroll'
  | 'reports'
  | 'settings'
  | 'requests';
export type PayrollSubTab = 'management' | 'sheet';
export type ReportsSubTab = 'payroll' | 'late' | 'absences' | 'advances' | 'archives' | 'audit';

interface AppContextType {
  state: AppStateData;
  activeTab: MainTab;
  setActiveTab: (tab: MainTab) => void;
  payrollSubTab: PayrollSubTab;
  setPayrollSubTab: (sub: PayrollSubTab) => void;
  reportsSubTab: ReportsSubTab;
  setReportsSubTab: (sub: ReportsSubTab) => void;
  selectedMonth: string;
  setSelectedMonth: (month: string) => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  selectedDepartmentId: string;
  setSelectedDepartmentId: (deptId: string) => void;

  // Real Multi-User Auth State & RBAC Permissions
  currentUser: UserAccount | null;
  userRole: UserRole | null;
  isAdmin: boolean;
  isMiniAdmin: boolean;
  canViewSalary: boolean;
  canViewPersonalSalary: boolean;
  canAddStaff: boolean;
  canDeactivateStaff: boolean;
  assignedDepartmentId: string | null;
  assignedDepartmentIds: string[];
  activeEmployee: Employee | null;
  isAuthenticated: boolean;
  authInitializing: boolean;
  setIsAuthenticated: (val: boolean) => void;
  verifyPin: (pin: string) => boolean;
  login: (username: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginOwner: (
    emailOrUsername: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  loginAdmin: (
    usernameOrEmail: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  loginDeptAdmin: (
    usernameOrEmail: string,
    password: string,
    expectedRole?: 'admin' | 'mini_admin'
  ) => Promise<{ success: boolean; error?: string }>;
  loginEmployee: (
    username: string,
    password: string
  ) => Promise<{ success: boolean; error?: string }>;
  logout: () => void;
  getRemainingOwnerSessionTimeMs: () => number;

  // Owner-First Authentication & Registration
  ownerConfig: OwnerConfig | null;
  isOwnerRegistered: boolean;
  registerOwner: (
    email: string,
    password: string,
    contactPhone?: string
  ) => Promise<{ success: boolean; error?: string }>;
  sendOwnerPasswordReset: (
    email: string
  ) => Promise<{ success: boolean; error?: string }>;
  changeOwnerPassword: (
    currentPassword: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  updateOwnerPhone: (
    newPhone: string
  ) => Promise<{ success: boolean; error?: string }>;
  verifyOwnerPassword: (password: string) => Promise<boolean>;

  // Owner-Controlled User Account Management (Employees & Department Admins)
  createEmployeeAccount: (
    employeeId: string,
    username: string,
    tempPassword: string,
    email?: string,
    canViewSalary?: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  createDeptAdminAccount: (
    assignedDepartmentId: string,
    username: string,
    tempPassword: string,
    email?: string,
    canAddStaff?: boolean,
    assignedDepartmentIds?: string[]
  ) => Promise<{ success: boolean; error?: string }>;
  createAdminAccount: (
    username: string,
    tempPassword: string,
    email?: string,
    assignedDepartmentIds?: string[]
  ) => Promise<{ success: boolean; error?: string }>;
  updateMiniAdminAddStaffPermission: (
    uid: string,
    canAddStaff: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  updateAdminDeactivateStaffPermission: (
    uid: string,
    canDeactivateStaff: boolean
  ) => Promise<{ success: boolean; error?: string }>;
  updateUserAssignedDepartments: (
    uid: string,
    departmentIds: string[]
  ) => Promise<{ success: boolean; error?: string }>;
  updateUserRole: (
    uid: string,
    role: 'admin' | 'mini_admin'
  ) => Promise<{ success: boolean; error?: string }>;
  updateUserSalaryPermission: (
    uid: string,
    canViewSalary: boolean,
    linkedEmployeeId?: string
  ) => Promise<{ success: boolean; error?: string }>;
  resetEmployeePassword: (
    username: string,
    newPassword: string
  ) => Promise<{ success: boolean; error?: string }>;
  toggleEmployeeAccountStatus: (username: string) => void;
  deleteEmployeeAccount: (username: string) => void;

  // Dark Mode
  darkMode: boolean;
  toggleDarkMode: () => void;

  // Department actions (Owner only)
  addDepartment: (dept: Omit<Department, 'id' | 'createdAt'>) => void;
  updateDepartment: (id: string, updates: Partial<Department>) => void;
  toggleDepartmentStatus: (id: string) => void;
  syncRequiredDepartmentsToDatabase: () => Promise<{
    departments: Department[];
    added: string[];
    updated: string[];
  }>;

  // Employee actions (Owner only)
  addEmployee: (emp: Omit<Employee, 'createdAt' | 'updatedAt'>) => void;
  updateEmployee: (id: string, updates: Partial<Employee>) => void;
  toggleEmployeeStatus: (id: string) => void;
  deactivateEmployee: (id: string, reason?: string) => Promise<{ success: boolean; error?: string }>;
  reactivateEmployee: (id: string) => Promise<{ success: boolean; error?: string }>;
  deleteEmployee: (
    id: string,
    options?: { removeLoginAccount?: boolean }
  ) => Promise<{ success: boolean; error?: string }>;

  // Attendance actions (Owner full control + Dept Admin create/edit within own department)
  markAttendance: (
    employeeId: string,
    date: string,
    status: AttendanceStatus,
    checkInTime?: string | null,
    checkOutTime?: string | null,
    notes?: string,
    correctionReason?: string,
    manualLateMinutes?: number,
    originalDate?: string
  ) => Promise<{ success: boolean; error?: string }>;
  markBatchAttendance: (
    records: Array<{
      employeeId: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      manualLateMinutes?: number;
    }>,
    date: string
  ) => Promise<{ success: boolean; count?: number; error?: string }>;
  submitDeptAdminAttendance: (
    employeeId: string,
    date: string,
    status: AttendanceStatus,
    checkInTime?: string | null,
    notes?: string,
    manualLateMinutes?: number,
    checkOutTime?: string | null,
    correctionReason?: string
  ) => Promise<{ success: boolean; error?: string }>;
  submitBatchDeptAdminAttendance: (
    entries: Array<{
      employeeId: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      notes?: string;
      manualLateMinutes?: number;
    }>,
    date: string
  ) => Promise<{ success: boolean; submittedCount?: number; error?: string }>;
  createWorkerByDeptAdmin: (params: {
    name: string;
    username: string;
    password: string;
    departmentId?: string;
    photoUrl?: string;
    joiningDate?: string;
    shiftStartTime?: string;
    shiftEndTime?: string;
    phone?: string;
  }) => Promise<{ success: boolean; error?: string; employeeId?: string }>;
  ensureDeptAdminStaffRecord: (
    userAccount: UserAccount,
    initialSalary?: number
  ) => Promise<Employee | null>;
  toggleSpecialWorkingDay: (date: string) => void;
  resetMonthlyAttendance: (
    targetMonth: string,
    reason?: string
  ) => Promise<{
    success: boolean;
    deletedCount?: number;
    archiveId?: string;
    error?: string;
  }>;
  resetAllAttendance: (
    reason?: string
  ) => Promise<{
    success: boolean;
    deletedCount?: number;
    archivedMonths?: string[];
    archiveIds?: string[];
    error?: string;
  }>;
  verifyAndCreateTestResetArchives: (params?: {
    targetNewMonth?: string;
    reason?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    attendanceArchiveIds?: string[];
    payrollArchiveId?: string;
    createdCount?: number;
    reusedCount?: number;
    archivedMonths?: string[];
    preservedPaymentsCount?: number;
    preservedPaymentsTotal?: number;
  }>;
  resetCompleteTestData: (params?: {
    targetNewMonth?: string;
    reason?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    targetNewMonth?: string;
    attendanceDeletedCount?: number;
    payrollClearedCount?: number;
    attendanceArchiveIds?: string[];
    payrollArchiveId?: string;
    preservedPaymentsCount?: number;
    preservedPaymentsTotal?: number;
    archivedMonths?: string[];
    deletedCountsByCollection?: Record<string, number>;
    verification?: CompleteTestResetVerification;
  }>;

  // Monthly Date-Wise Ledger modal state
  selectedEmployeeForLedger: Employee | null;
  setSelectedEmployeeForLedger: (emp: Employee | null) => void;
  ledgerModalOpen: boolean;
  setLedgerModalOpen: (open: boolean) => void;

  // Salary Adjustments (Advances, Bonuses, Deductions - Owner only)
  addSalaryAdjustment: (adj: {
    employeeId: string;
    date: string;
    month: string;
    type: AdjustmentType;
    amount: number;
    description: string;
    paymentMethod: PaymentMethod;
  }) => void;
  deleteSalaryAdjustment: (id: string) => void;

  // Strict Owner-Only Salary Management Actions
  setWorkerMonthlySalary: (
    employeeId: string,
    newSalary: number,
    reason?: string
  ) => Promise<{ success: boolean; error?: string }>;
  adjustWorkerSalary: (
    employeeId: string,
    mode: 'increase' | 'decrease',
    value: number,
    isPercent: boolean,
    reason?: string
  ) => Promise<{ success: boolean; error?: string }>;
  recordSalaryPayment: (payment: {
    employeeId: string;
    month: string;
    paidAmount: number;
    status: SalaryPaymentStatus;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  markWorkerSalaryPaidStatus: (
    employeeId: string,
    month: string,
    status: SalaryPaymentStatus,
    paymentMethod?: PaymentMethod,
    notes?: string
  ) => Promise<{ success: boolean; error?: string }>;
  deleteSalaryPayment: (
    paymentId: string,
    reason: string
  ) => Promise<{ success: boolean; error?: string }>;

  // Salary Change Request System (Dept Admin submits, Owner approves/rejects/edits + private note)
  submitSalaryChangeRequest: (payload: {
    employeeId: string;
    proposedSalary: number;
    reason: string;
    requestDate?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  reviewSalaryChangeRequest: (
    requestId: string,
    decision: 'approved' | 'rejected',
    finalProposedSalary?: number,
    ownerPrivateNote?: string
  ) => Promise<{ success: boolean; error?: string }>;
  saveSalaryRequestOwnerNote: (
    requestId: string,
    note: string
  ) => Promise<{ success: boolean; error?: string }>;

  // Monthly Payroll Locking & Immutable Snapshots (Owner only)
  setMonthlyPayrollStatus: (
    month: string,
    status: PayrollStatus,
    ownerNote?: string
  ) => boolean;
  finalizeMonthlyPayroll: (
    month: string,
    ownerNote?: string
  ) => Promise<{ success: boolean; error?: string }>;
  applyPostFinalizationCorrection: (
    month: string,
    reason: string
  ) => Promise<{ success: boolean; error?: string }>;

  // Owner-Only Universal Salary Calculation Rules, Staff Targets, & Single-Value Monthly Minutes
  updateSalaryRules: (
    updates: Partial<SalaryCalculationRules>
  ) => Promise<{ success: boolean; error?: string }>;
  setStaffTargetMinutes: (
    employeeId: string,
    targetMinutes: number
  ) => Promise<{ success: boolean; error?: string }>;
  setMonthlyCompletedMinutes: (
    employeeId: string,
    month: string,
    completedMinutes: number,
    notes?: string
  ) => Promise<{ success: boolean; error?: string }>;
  saveMonthlyMinutesBatch: (params: {
    employeeId: string;
    month: string;
    targetMinutes?: number;
    completedMinutes?: number;
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  saveMonthlyLeaveRecord: (params: {
    employeeId: string;
    month: string;
    leaveDays: number;
    leaveDates?: string[];
    notes?: string;
  }) => Promise<{ success: boolean; error?: string }>;
  updateEmployeePhoto: (
    employeeId: string,
    photoUrl: string
  ) => Promise<{
    success: boolean;
    url?: string;
    storage?: 'firebase_storage' | 'firestore_fallback';
    error?: string;
  }>;

  // Settings (Owner only)
  updateSettings: (newSettings: Partial<OfficeSettings>) => void;

  // YouTube Automation Productivity Actions (Owner only - kept compatible)
  addYouTubeProductionEntry: (entry: {
    employeeId: string;
    month: string;
    date: string;
    periodLabel: string;
    minutes: number;
    notes?: string;
  }) => Promise<void>;
  deleteYouTubeProductionEntry: (id: string) => Promise<void>;
  updateYouTubeEmployeeConfig: (config: {
    employeeId: string;
    targetMinutes: number;
    updateSchedule: YouTubeScheduleOption;
  }) => Promise<void>;

  // Backup & Demo Data Management
  exportBackupJSON: () => void;
  importBackupJSON: (jsonData: string) => boolean;
  clearDemoData: () => void;
  resetToFreshDemo: () => void;

  // Computed Summaries
  monthlySummaries: EmployeePayrollSummary[];
  personalSalarySummary: EmployeePayrollSummary | null;
  personalEmployee: Employee | null;
  todayAttendanceStats: {
    totalActive: number;
    present: number;
    absent: number;
    late: number;
    halfDay: number;
    onLeave: number;
    weeklyOff: number;
    unmarked: number;
    isWeekendToday: boolean;
    departmentsCount: Record<string, number>;
  };

  // Payslip preview modal target
  previewPayslip: EmployeePayrollSummary | null;
  setPreviewPayslip: (summary: EmployeePayrollSummary | null) => void;
}

const AppContext = createContext<AppContextType | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppStateData>(() => loadAppState());
  const [activeTab, setActiveTabState] = useState<MainTab>('dashboard');
  const [payrollSubTab, setPayrollSubTab] = useState<PayrollSubTab>('management');
  const [reportsSubTab, setReportsSubTab] = useState<ReportsSubTab>('payroll');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => {
    const cycle = state.settings?.activeCycleMonth;
    const cur = getCurrentMonthString();
    return cycle && /^\d{4}-\d{2}$/.test(cycle) && cycle > cur ? cycle : cur;
  });
  const [selectedDate, setSelectedDate] = useState<string>(() => {
    const cycle = state.settings?.activeCycleMonth;
    const cur = getCurrentMonthString();
    return cycle && /^\d{4}-\d{2}$/.test(cycle) && cycle > cur
      ? `${cycle}-01`
      : getTodayDateString();
  });
  const [selectedDepartmentId, setSelectedDepartmentId] = useState<string>('all');

  useEffect(() => {
    const cycle = state.settings?.activeCycleMonth;
    const cur = getCurrentMonthString();
    if (cycle && /^\d{4}-\d{2}$/.test(cycle) && cycle > cur) {
      setSelectedMonth((prev) => (prev < cycle ? cycle : prev));
      setSelectedDate((prev) => (prev.slice(0, 7) < cycle ? `${cycle}-01` : prev));
    }
  }, [state.settings?.activeCycleMonth]);

  // Multi-user authentication & persistent session management
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [userRole, setUserRole] = useState<UserRole | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authInitializing, setAuthInitializing] = useState<boolean>(true);
  const [personalEmployee, setPersonalEmployee] = useState<Employee | null>(null);

  const setActiveTab = (tab: MainTab) => {
    if (
      (userRole === 'mini_admin' || userRole === 'dept_admin') &&
      !['dashboard', 'employees', 'minutes'].includes(tab)
    ) {
      return;
    }
    if (
      userRole === 'admin' &&
      !['dashboard', 'employees', 'minutes', 'payroll', 'reports'].includes(tab)
    ) {
      return;
    }
    if (userRole === 'owner' && tab === 'requests') {
      setActiveTabState('payroll');
      return;
    }
    setActiveTabState(tab);
    if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  };

  // Sync remote owner configuration on boot
  useEffect(() => {
    let isMounted = true;
    async function syncRemoteOwner() {
      try {
        const remote = await fetchOwnerConfigFromFirestore();
        if (remote && isMounted) {
          setState((prev) => ({
            ...prev,
            ownerConfig: remote,
          }));
        }
      } catch (err) {
        console.warn('Syncing remote owner config failed:', err);
      }
    }
    syncRemoteOwner();
    return () => {
      isMounted = false;
    };
  }, []);

  // 1. Listen to Firebase Auth state & restore permanent persistent session for Owner, Dept Admin, and Employee
  useEffect(() => {
    let isSubscribed = true;
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (!isSubscribed) return;

      if (!firebaseUser) {
        clearAllAuthSessions();
        setCurrentUser(null);
        setUserRole(null);
        setIsAuthenticated(false);
        setAuthInitializing(false);
        return;
      }

      // Check if authenticated Firebase user is the Business Owner
      const currentOwnerConfig = state.ownerConfig || (await fetchOwnerConfigFromFirestore());
      const isOwner =
        (currentOwnerConfig && currentOwnerConfig.ownerUid === firebaseUser.uid) ||
        (currentOwnerConfig && firebaseUser.email?.toLowerCase() === currentOwnerConfig.ownerEmail?.toLowerCase());

      if (isOwner) {
        const ownerEmail = currentOwnerConfig?.ownerEmail || firebaseUser.email || '';
        const ownerAccount: UserAccount = {
          uid: firebaseUser.uid,
          username: 'owner',
          email: ownerEmail,
          role: 'owner',
          canViewSalary: true,
          phone: currentOwnerConfig?.ownerPhone || '',
          isActive: true,
          createdAt: currentOwnerConfig?.registeredAt || new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };

        saveOwnerSession(firebaseUser.uid, ownerEmail);
        setCurrentUser(ownerAccount);
        setUserRole('owner');
        setIsAuthenticated(true);
        setAuthInitializing(false);
        return;
      }

      // Fetch authoritative RBAC user doc from Firestore
      const remoteUserDoc = await fetchUserAccountFromFirestore(firebaseUser.uid);

      if (remoteUserDoc && remoteUserDoc.role === 'admin') {
        if (!remoteUserDoc.isActive) {
          clearAllAuthSessions();
          await signOutFirebase();
          setCurrentUser(null);
          setUserRole(null);
          setIsAuthenticated(false);
          setAuthInitializing(false);
          return;
        }

        const adminAccount: UserAccount = {
          ...remoteUserDoc,
          role: 'admin',
          canViewSalary: true,
          canViewPersonalSalary: true,
          canAddStaff: false,
          lastLoginAt: new Date().toISOString(),
        };

        saveDeptAdminSession(
          firebaseUser.uid,
          adminAccount.username,
          '',
          true,
          undefined,
          'admin',
          false
        );
        setCurrentUser(adminAccount);
        setUserRole('admin');
        setIsAuthenticated(true);
        setAuthInitializing(false);
        return;
      }

      if (
        remoteUserDoc &&
        (remoteUserDoc.role === 'mini_admin' || remoteUserDoc.role === 'dept_admin')
      ) {
        if (!remoteUserDoc.isActive) {
          clearAllAuthSessions();
          await signOutFirebase();
          setCurrentUser(null);
          setUserRole(null);
          setIsAuthenticated(false);
          setAuthInitializing(false);
          return;
        }

        const miniAdminAccount: UserAccount = {
          ...remoteUserDoc,
          role: 'mini_admin',
          assignedDepartmentId: remoteUserDoc.assignedDepartmentId || '',
          canViewSalary: false,
          canViewPersonalSalary: false,
          canAddStaff: !!remoteUserDoc.canAddStaff,
          lastLoginAt: new Date().toISOString(),
        };

        saveDeptAdminSession(
          firebaseUser.uid,
          miniAdminAccount.username,
          miniAdminAccount.assignedDepartmentId || '',
          false,
          undefined,
          'mini_admin',
          !!miniAdminAccount.canAddStaff
        );
        if (miniAdminAccount.assignedDepartmentId) {
          setSelectedDepartmentId(miniAdminAccount.assignedDepartmentId);
        }
        setCurrentUser(miniAdminAccount);
        setUserRole('mini_admin');
        setIsAuthenticated(true);
        setAuthInitializing(false);
        return;
      }

      // Check local metadata fallback if Firestore read had transient offline cache
      const deptAdminSession = getDeptAdminSession();
      if (!remoteUserDoc && deptAdminSession && deptAdminSession.uid === firebaseUser.uid) {
        if (deptAdminSession.role === 'admin') {
          const restoredAdmin: UserAccount = {
            uid: firebaseUser.uid,
            username: deptAdminSession.username,
            role: 'admin',
            email: firebaseUser.email || '',
            assignedDepartmentId: '',
            canViewSalary: true,
            canViewPersonalSalary: true,
            canAddStaff: false,
            isActive: true,
            createdAt: new Date().toISOString(),
            lastLoginAt: new Date().toISOString(),
          };
          setCurrentUser(restoredAdmin);
          setUserRole('admin');
          setIsAuthenticated(true);
          setAuthInitializing(false);
          return;
        }

        const restoredMiniAdmin: UserAccount = {
          uid: firebaseUser.uid,
          username: deptAdminSession.username,
          role: 'mini_admin',
          email: firebaseUser.email || '',
          assignedDepartmentId: deptAdminSession.assignedDepartmentId || '',
          canViewSalary: false,
          canViewPersonalSalary: false,
          canAddStaff: !!deptAdminSession.canAddStaff,
          isActive: true,
          createdAt: new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };
        if (restoredMiniAdmin.assignedDepartmentId) {
          setSelectedDepartmentId(restoredMiniAdmin.assignedDepartmentId);
        }
        setCurrentUser(restoredMiniAdmin);
        setUserRole('mini_admin');
        setIsAuthenticated(true);
        setAuthInitializing(false);
        return;
      }

      // Employee Session Restoration
      const empSession = getEmployeeSession();
      const username = remoteUserDoc?.username || empSession?.username || firebaseUser.email?.split('@')[0] || 'employee';
      const empId = remoteUserDoc?.linkedEmployeeId || empSession?.employeeId;

      if (remoteUserDoc && !remoteUserDoc.isActive) {
        clearAllAuthSessions();
        await signOutFirebase();
        setCurrentUser(null);
        setUserRole(null);
        setIsAuthenticated(false);
        setAuthInitializing(false);
        return;
      }

      let linkedEmp = state.employees.find(
        (e) =>
          (empId && e.id === empId) ||
          e.linkedUid === firebaseUser.uid ||
          (e.linkedUsername && e.linkedUsername.toLowerCase() === username.toLowerCase())
      );

      if (!linkedEmp) {
        linkedEmp = (await fetchEmployeeProfile({
          employeeId: empId,
          uid: firebaseUser.uid,
          username,
        })) || undefined;
      }

      if (linkedEmp && linkedEmp.loginAccountStatus !== 'suspended' && linkedEmp.status !== 'inactive') {
        const allowedSalary = (remoteUserDoc?.canViewSalary ?? true) && (linkedEmp.canViewSalary ?? true);
        const empAccount: UserAccount = {
          uid: firebaseUser.uid,
          username,
          role: 'employee',
          email: firebaseUser.email || '',
          linkedEmployeeId: linkedEmp.id,
          canViewSalary: allowedSalary,
          isActive: true,
          createdAt: remoteUserDoc?.createdAt || new Date().toISOString(),
          lastLoginAt: new Date().toISOString(),
        };

        setState((prev) => {
          const exists = prev.employees.some((e) => e.id === linkedEmp!.id);
          return {
            ...prev,
            employees: exists
              ? prev.employees.map((e) => (e.id === linkedEmp!.id ? linkedEmp! : e))
              : [...prev.employees, linkedEmp!],
          };
        });

        saveEmployeeSession(firebaseUser.uid, username, linkedEmp.id, allowedSalary);
        setCurrentUser(empAccount);
        setUserRole('employee');
        setIsAuthenticated(true);
        setAuthInitializing(false);
      } else {
        clearAllAuthSessions();
        await signOutFirebase();
        setCurrentUser(null);
        setUserRole(null);
        setIsAuthenticated(false);
        setAuthInitializing(false);
      }
    });

    return () => {
      isSubscribed = false;
      unsubscribe();
    };
  }, [state.ownerConfig?.ownerUid, state.ownerConfig?.ownerEmail]);

  // Dark mode
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('des_dark_mode') === 'true';
  });

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  const toggleDarkMode = () => {
    setDarkMode((prev) => {
      const next = !prev;
      localStorage.setItem('des_dark_mode', String(next));
      return next;
    });
  };

  const [previewPayslip, setPreviewPayslip] = useState<EmployeePayrollSummary | null>(null);
  const [selectedEmployeeForLedger, setSelectedEmployeeForLedger] = useState<Employee | null>(null);
  const [ledgerModalOpen, setLedgerModalOpen] = useState<boolean>(false);

  // Persist local state only for Owner (to avoid caching sensitive full-company state into non-owner sessions)
  useEffect(() => {
    if (!isAuthenticated || userRole === 'owner') {
      saveAppState(state);
    }
  }, [state, isAuthenticated, userRole]);

  // Central Firestore Real-Time Synchronization for Owner (Multi-Device Sync)
  useEffect(() => {
    if (!isAuthenticated || userRole !== 'owner') {
      return;
    }

    let isMounted = true;
    let unsubscribeFn: (() => void) | null = null;

    const initOwnerSync = async () => {
      try {
        await migrateLocalDataToFirestore(state);
        const deptSync = await ensureRequiredDepartmentsInFirestore();
        if (isMounted && deptSync.departments.length > 0) {
          setState((prev) => ({
            ...prev,
            departments: deptSync.departments,
          }));
        }
      } catch (err) {
        console.warn('Auto migration to Firestore notice:', err);
      }

      if (!isMounted) return;

      unsubscribeFn = subscribeToCompanyData({
        onEmployees: (remoteEmployees) => {
          if (remoteEmployees.length > 0) {
            setState((prev) => ({
              ...prev,
              employees: remoteEmployees,
            }));
          }
        },
        onAttendance: (remoteAttendance) => {
          // Replace directly from authoritative Firestore collection so deletions / monthly resets propagate cleanly
          setState((prev) => ({
            ...prev,
            attendance: remoteAttendance,
          }));
        },
        onAdjustments: (remoteAdjustments) => {
          setState((prev) => ({
            ...prev,
            adjustments: remoteAdjustments,
          }));
        },
        onDepartments: (remoteDepartments) => {
          if (remoteDepartments.length > 0) {
            setState((prev) => ({
              ...prev,
              departments: remoteDepartments,
            }));
          }
        },
        onSettings: (remoteSettings) => {
          setState((prev) => ({
            ...prev,
            settings: {
              ...prev.settings,
              ...remoteSettings,
            },
          }));
        },
        onSpecialDates: (dates) => {
          setState((prev) => ({
            ...prev,
            specialWorkingDates: dates,
          }));
        },
        onMonthlyPayrollLocks: (locks) => {
          setState((prev) => ({
            ...prev,
            payrollLocks: locks,
          }));
        },
        onYouTubeProduction: (prodMap) => {
          setState((prev) => ({
            ...prev,
            youtubeProduction: prodMap,
          }));
        },
        onYouTubeConfigs: (cfgMap) => {
          setState((prev) => ({
            ...prev,
            youtubeConfigs: cfgMap,
          }));
        },
        onUserAccounts: (accountsMap) => {
          setState((prev) => ({
            ...prev,
            userAccounts: accountsMap,
          }));
        },
        onSalaryPayments: (payments) => {
          setState((prev) => ({
            ...prev,
            salaryPayments: payments,
          }));
        },
        onSalaryChangeRequests: (requests) => {
          setState((prev) => ({
            ...prev,
            salaryChangeRequests: requests,
          }));
        },
        onSalaryRequestNotes: (notesMap) => {
          setState((prev) => ({
            ...prev,
            salaryRequestNotes: notesMap,
          }));
        },
        onSalaryAuditLogs: (logs) => {
          setState((prev) => ({
            ...prev,
            salaryAuditLogs: logs,
          }));
        },
        onAuditLogs: (logs) => {
          setState((prev) => ({
            ...prev,
            auditLogs: logs,
          }));
        },
        onSalaryRules: (rules) => {
          setState((prev) => ({
            ...prev,
            salaryRules: { ...DEFAULT_SALARY_RULES, ...rules },
          }));
        },
        onStaffTargets: (targets) => {
          setState((prev) => ({
            ...prev,
            staffTargets: targets,
          }));
        },
        onMonthlyMinutes: (minsMap) => {
          setState((prev) => ({
            ...prev,
            monthlyMinutes: minsMap,
          }));
        },
        onMonthlyLeaves: (leavesMap) => {
          setState((prev) => ({
            ...prev,
            monthlyLeaves: leavesMap,
          }));
        },
        onPayrollSnapshots: (snaps) => {
          setState((prev) => ({
            ...prev,
            payrollSnapshots: snaps,
          }));
        },
        onEmployeeSnapshots: (empSnaps) => {
          setState((prev) => ({
            ...prev,
            employeeSnapshots: empSnaps,
          }));
        },
        onCalculatedPayrolls: (calcPayrolls) => {
          setState((prev) => ({
            ...prev,
            calculatedPayrolls: calcPayrolls,
          }));
        },
        onAttendanceArchives: (archivesMap) => {
          setState((prev) => ({
            ...prev,
            attendanceArchives: archivesMap,
          }));
        },
        onPayrollArchives: (archivesMap) => {
          setState((prev) => ({
            ...prev,
            payrollArchives: archivesMap,
          }));
        },
      });
    };

    initOwnerSync();

    return () => {
      isMounted = false;
      unsubscribeFn?.();
    };
  }, [isAuthenticated, userRole]);

  // Real-time ZERO-SALARY synchronization for Mini Admin (and legacy Dept Admin fail-closed)
  const isMiniAdminActive = userRole === 'mini_admin' || userRole === 'dept_admin';
  const activeAssignedDeptIds = useMemo(() => {
    if (!currentUser) return [] as string[];
    if (userRole === 'owner') {
      return ['dept-shujabad-yt', 'dept-youtube', 'dept-ecommerce'];
    }
    const raw =
      Array.isArray(currentUser.assignedDepartmentIds) && currentUser.assignedDepartmentIds.length > 0
        ? currentUser.assignedDepartmentIds
        : currentUser.assignedDepartmentId
          ? [currentUser.assignedDepartmentId]
          : [];
    const normalized = new Set<string>();
    raw.forEach((id) => {
      const clean = (id || '').trim();
      if (!clean) return;
      if (clean === 'dept-shujabad-yt') normalized.add('dept-shujabad-yt');
      else if (clean === 'dept-youtube' || clean === 'dept-facebook') normalized.add('dept-youtube');
      else if (clean === 'dept-ecommerce') normalized.add('dept-ecommerce');
    });
    return Array.from(normalized);
  }, [currentUser, userRole]);
  const activeAssignedDeptKey = activeAssignedDeptIds.slice().sort().join(',');

  useEffect(() => {
    if (!isAuthenticated || !isMiniAdminActive || !currentUser?.uid) {
      return;
    }
    setPersonalEmployee(null);

    const unsubscribe = subscribeToMiniAdminData(activeAssignedDeptIds, currentUser.uid, {
      onUserAccountUpdate: (updatedUser) => {
        if (
          !updatedUser.isActive ||
          !['mini_admin', 'dept_admin', 'admin'].includes(updatedUser.role)
        ) {
          signOutFirebase().then(() => {
            setCurrentUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          });
          return;
        }
        const nextDepts =
          Array.isArray(updatedUser.assignedDepartmentIds) && updatedUser.assignedDepartmentIds.length > 0
            ? updatedUser.assignedDepartmentIds
            : updatedUser.assignedDepartmentId
              ? [updatedUser.assignedDepartmentId]
              : [];
        if (updatedUser.role === 'admin') {
          saveDeptAdminSession(
            updatedUser.uid,
            updatedUser.username,
            nextDepts[0] || '',
            true,
            undefined,
            'admin',
            false,
            nextDepts
          );
          setCurrentUser({
            ...updatedUser,
            role: 'admin',
            assignedDepartmentId: nextDepts[0] || '',
            assignedDepartmentIds: nextDepts,
            canViewSalary: true,
            canViewPersonalSalary: true,
            canAddStaff: false,
          });
          setUserRole('admin');
          return;
        }
        const nextAddStaff = !!updatedUser.canAddStaff;
        const nextDept = nextDepts[0] || '';
        const prevKey = (currentUser.assignedDepartmentIds || [currentUser.assignedDepartmentId || ''])
          .filter(Boolean)
          .slice()
          .sort()
          .join(',');
        const nextKey = nextDepts.filter(Boolean).slice().sort().join(',');
        if (nextAddStaff !== !!currentUser.canAddStaff || nextKey !== prevKey) {
          saveDeptAdminSession(
            updatedUser.uid,
            updatedUser.username,
            nextDept,
            false,
            undefined,
            'mini_admin',
            nextAddStaff,
            nextDepts
          );
          setCurrentUser({
            ...updatedUser,
            role: 'mini_admin',
            assignedDepartmentId: nextDept,
            assignedDepartmentIds: nextDepts,
            canViewSalary: false,
            canViewPersonalSalary: false,
            canAddStaff: nextAddStaff,
          });
        }
      },
      onDepartments: (depts) => {
        setState((prev) => ({ ...prev, departments: depts }));
      },
      onSettings: (settings) => {
        setState((prev) => ({ ...prev, settings: { ...prev.settings, ...settings } }));
      },
      onEmployees: (emps) => {
        setState((prev) => ({
          ...prev,
          employees: emps.map((e) => ({ ...e, monthlySalary: 0 })),
          adjustments: [],
          salaryPayments: [],
          calculatedPayrolls: {},
          employeeSnapshots: {},
          payrollLocks: {},
          salaryRules: DEFAULT_SALARY_RULES,
          salaryChangeRequests: [],
        }));
      },
      onStaffTargets: (targets) => {
        setState((prev) => ({ ...prev, staffTargets: targets }));
      },
      onMonthlyMinutes: (minsMap) => {
        setState((prev) => ({ ...prev, monthlyMinutes: minsMap }));
      },
      onMonthlyLeaves: (leavesMap) => {
        setState((prev) => ({ ...prev, monthlyLeaves: leavesMap }));
      },
    });

    return () => {
      unsubscribe();
    };
  }, [
    isAuthenticated,
    isMiniAdminActive,
    activeAssignedDeptKey,
    currentUser?.uid,
  ]);

  // Real-time read-only salary + operational sync for Admin role (strictly scoped to assigned departments)
  useEffect(() => {
    if (!isAuthenticated || userRole !== 'admin' || !currentUser?.uid) {
      return;
    }

    const unsubscribe = subscribeToAdminData(currentUser.uid, activeAssignedDeptIds, {
      onUserAccountUpdate: (updatedUser) => {
        if (!updatedUser.isActive || !['admin', 'mini_admin', 'dept_admin'].includes(updatedUser.role)) {
          signOutFirebase().then(() => {
            setCurrentUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          });
          return;
        }
        const nextDepts =
          Array.isArray(updatedUser.assignedDepartmentIds) && updatedUser.assignedDepartmentIds.length > 0
            ? updatedUser.assignedDepartmentIds
            : updatedUser.assignedDepartmentId
              ? [updatedUser.assignedDepartmentId]
              : [];
        const prevKey = (currentUser.assignedDepartmentIds || [currentUser.assignedDepartmentId || ''])
          .filter(Boolean)
          .slice()
          .sort()
          .join(',');
        const nextKey = nextDepts.filter(Boolean).slice().sort().join(',');
        if (updatedUser.role !== 'admin') {
          saveDeptAdminSession(
            updatedUser.uid,
            updatedUser.username,
            nextDepts[0] || '',
            false,
            undefined,
            'mini_admin',
            !!updatedUser.canAddStaff,
            nextDepts
          );
          setState((prev) => ({
            ...getInitialAppState(),
            departments: prev.departments,
            settings: prev.settings,
            ownerConfig: prev.ownerConfig,
          }));
          setCurrentUser({
            ...updatedUser,
            role: 'mini_admin',
            assignedDepartmentId: nextDepts[0] || '',
            assignedDepartmentIds: nextDepts,
            canViewSalary: false,
            canViewPersonalSalary: false,
            canAddStaff: !!updatedUser.canAddStaff,
          });
          setUserRole('mini_admin');
        } else if (
          nextKey !== prevKey ||
          !!updatedUser.canDeactivateStaff !== !!currentUser.canDeactivateStaff
        ) {
          saveDeptAdminSession(
            updatedUser.uid,
            updatedUser.username,
            nextDepts[0] || '',
            true,
            undefined,
            'admin',
            false,
            nextDepts
          );
          setCurrentUser({
            ...updatedUser,
            role: 'admin',
            assignedDepartmentId: nextDepts[0] || '',
            assignedDepartmentIds: nextDepts,
            canViewSalary: true,
            canViewPersonalSalary: true,
            canAddStaff: false,
            canDeactivateStaff: !!updatedUser.canDeactivateStaff,
          });
        }
      },
      onDepartments: (depts) => setState((prev) => ({ ...prev, departments: depts })),
      onSettings: (settings) => setState((prev) => ({ ...prev, settings: { ...prev.settings, ...settings } })),
      onSalaryRules: (rules) => setState((prev) => ({ ...prev, salaryRules: { ...DEFAULT_SALARY_RULES, ...rules } })),
      onSpecialDates: (dates) => setState((prev) => ({ ...prev, specialWorkingDates: dates })),
      onEmployees: (emps) => setState((prev) => ({ ...prev, employees: emps })),
      onAdjustments: (adjs) => setState((prev) => ({ ...prev, adjustments: adjs })),
      onSalaryPayments: (payments) => setState((prev) => ({ ...prev, salaryPayments: payments })),
      onStaffTargets: (targets) => setState((prev) => ({ ...prev, staffTargets: targets })),
      onMonthlyMinutes: (minsMap) => setState((prev) => ({ ...prev, monthlyMinutes: minsMap })),
      onMonthlyLeaves: (leavesMap) => setState((prev) => ({ ...prev, monthlyLeaves: leavesMap })),
      onMonthlyPayrollLocks: (locks) => setState((prev) => ({ ...prev, payrollLocks: locks })),
      onEmployeeSnapshots: (snaps) => setState((prev) => ({ ...prev, employeeSnapshots: snaps })),
      onCalculatedPayrolls: (calc) => setState((prev) => ({ ...prev, calculatedPayrolls: calc })),
      onSalaryChangeRequests: (reqs) => setState((prev) => ({ ...prev, salaryChangeRequests: reqs })),
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, userRole, activeAssignedDeptKey, currentUser?.uid]);

  // Real-time scoped synchronization for Employee Portal (Worker reads own salary read-only when permitted by Owner)
  const linkedEmpForPerm = currentUser?.linkedEmployeeId
    ? state.employees.find((e) => e.id === currentUser.linkedEmployeeId)
    : undefined;
  const employeeCanViewSalary =
    (currentUser?.canViewSalary ?? true) && (linkedEmpForPerm?.canViewSalary ?? true);

  useEffect(() => {
    if (!isAuthenticated || userRole !== 'employee' || !currentUser?.linkedEmployeeId || !currentUser?.uid) {
      return;
    }

    const empId = currentUser.linkedEmployeeId;
    const unsubscribe = subscribeToEmployeePortalData(empId, currentUser.uid, employeeCanViewSalary, {
      onUserAccountUpdate: (updatedUser) => {
        if (!updatedUser.isActive) {
          signOutFirebase().then(() => {
            setCurrentUser(null);
            setUserRole(null);
            setIsAuthenticated(false);
          });
          return;
        }
        const nextAllowed = updatedUser.canViewSalary ?? true;
        if (nextAllowed !== (currentUser.canViewSalary ?? true)) {
          saveEmployeeSession(updatedUser.uid, updatedUser.username, empId, nextAllowed);
          setCurrentUser(updatedUser);
        }
      },
      onEmployeeUpdate: (emp) => {
        setState((prev) => {
          const exists = prev.employees.some((e) => e.id === emp.id);
          return {
            ...prev,
            employees: exists
              ? prev.employees.map((e) => (e.id === emp.id ? emp : e))
              : [...prev.employees, emp],
          };
        });
      },
      onDepartments: (depts) => {
        setState((prev) => ({ ...prev, departments: depts }));
      },
      onSettings: (settings) => {
        setState((prev) => ({ ...prev, settings: { ...prev.settings, ...settings } }));
      },
      onSalaryRules: (rules) => {
        setState((prev) => ({ ...prev, salaryRules: { ...DEFAULT_SALARY_RULES, ...rules } }));
      },
      onSpecialDates: (dates) => {
        setState((prev) => ({ ...prev, specialWorkingDates: dates }));
      },
      onMonthlyPayrollLocks: (locks) => {
        setState((prev) => ({ ...prev, payrollLocks: locks }));
      },
      onAttendance: (records) => {
        setState((prev) => {
          const updated: Record<string, AttendanceRecord> = {};
          records.forEach((r) => {
            updated[r.id] = r;
          });
          return {
            ...prev,
            attendance: updated,
          };
        });
      },
      onAdjustments: (adjs) => {
        setState((prev) => ({
          ...prev,
          adjustments: adjs,
        }));
      },
      onSalaryPayments: (payments) => {
        setState((prev) => ({
          ...prev,
          salaryPayments: payments,
        }));
      },
      onStaffTarget: (target) => {
        if (target) {
          setState((prev) => ({
            ...prev,
            staffTargets: { ...(prev.staffTargets || {}), [target.employeeId]: target },
          }));
        }
      },
      onMonthlyMinutes: (records) => {
        setState((prev) => {
          const next = { ...(prev.monthlyMinutes || {}) };
          records.forEach((r) => {
            next[r.id] = r;
          });
          return { ...prev, monthlyMinutes: next };
        });
      },
      onMonthlyLeaves: (records) => {
        setState((prev) => {
          const next = { ...(prev.monthlyLeaves || {}) };
          records.forEach((r) => {
            next[r.id] = r;
          });
          return { ...prev, monthlyLeaves: next };
        });
      },
      onEmployeeSnapshots: (snaps) => {
        setState((prev) => ({
          ...prev,
          employeeSnapshots: { ...(prev.employeeSnapshots || {}), ...snaps },
        }));
      },
      onCalculatedPayrolls: (calcPayrolls) => {
        setState((prev) => ({
          ...prev,
          calculatedPayrolls: { ...(prev.calculatedPayrolls || {}), ...calcPayrolls },
        }));
      },
      onYouTubeProduction: (entries) => {
        setState((prev) => {
          const updated: Record<string, YouTubeProductionEntry> = {};
          entries.forEach((e) => {
            updated[e.id] = e;
          });
          return {
            ...prev,
            youtubeProduction: updated,
          };
        });
      },
      onYouTubeConfig: (config) => {
        if (config) {
          setState((prev) => ({
            ...prev,
            youtubeConfigs: {
              ...(prev.youtubeConfigs || {}),
              [config.employeeId]: config,
            },
          }));
        }
      },
    });

    return () => {
      unsubscribe();
    };
  }, [isAuthenticated, userRole, currentUser?.linkedEmployeeId, currentUser?.uid, employeeCanViewSalary]);

  const activeEmployee: Employee | null =
    currentUser && currentUser.role === 'employee'
      ? state.employees.find(
          (e) =>
            (currentUser.linkedEmployeeId && e.id === currentUser.linkedEmployeeId) ||
            (currentUser.uid && e.linkedUid === currentUser.uid) ||
            (currentUser.username && e.linkedUsername === currentUser.username) ||
            (currentUser.email && e.contact?.email?.toLowerCase() === currentUser.email.toLowerCase())
        ) || null
      : null;

  const isAdmin = userRole === 'admin';
  const isMiniAdmin = userRole === 'mini_admin' || userRole === 'dept_admin';

  // STRICT RBAC SALARY ISOLATION:
  // - Owner & Admin: can view all employee salary info (Admin is strictly read-only for salary/rules/settings).
  // - Mini Admin & legacy Dept Admin: NEVER see ANY salary info (always false, even for own linked record).
  // - Employee: read-only ONLY for own salary when Owner allows.
  const canViewSalary =
    userRole === 'owner' || userRole === 'admin'
      ? true
      : isMiniAdmin
      ? false
      : userRole === 'employee'
      ? (currentUser?.canViewSalary ?? true) && (activeEmployee?.canViewSalary ?? true)
      : false;

  const canViewPersonalSalary =
    userRole === 'owner' || userRole === 'admin'
      ? true
      : isMiniAdmin
      ? false
      : canViewSalary;

  const canAddStaff =
    userRole === 'owner' || userRole === 'admin'
      ? true
      : isMiniAdmin
      ? !!currentUser?.canAddStaff
      : false;

  const canDeactivateStaff =
    userRole === 'owner'
      ? true
      : userRole === 'admin'
      ? !!currentUser?.canDeactivateStaff
      : false;

  const assignedDepartmentIds = activeAssignedDeptIds;
  const assignedDepartmentId =
    userRole === 'owner' ? null : assignedDepartmentIds[0] || null;

  const addAuditLog = (
    category: AuditLogEntry['category'],
    action: string,
    details: string,
    previousValue?: string,
    newValue?: string,
    departmentId?: string
  ) => {
    const actorName =
      userRole === 'owner'
        ? state.settings.ownerName || 'Owner'
        : userRole === 'dept_admin'
        ? `Dept Admin (@${currentUser?.username || 'admin'})`
        : currentUser?.username || 'User';
    const entry: AuditLogEntry = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      timestamp: new Date().toISOString(),
      category,
      action,
      performedBy: actorName,
      performedByUid: currentUser?.uid,
      performedByRole: userRole || undefined,
      departmentId,
      details,
      previousValue,
      newValue,
    };

    setState((prev) => ({
      ...prev,
      auditLogs: [entry, ...prev.auditLogs].slice(0, 500),
    }));

    if (userRole === 'owner') {
      saveAuditLogToFirestore(entry).catch(() => {});
    }
  };

  const recordSalaryAuditLog = async (params: {
    action: string;
    oldValue: string;
    newValue: string;
    employeeId?: string;
    employeeName?: string;
    month?: string;
    reason?: string;
  }) => {
    if (userRole !== 'owner' || !currentUser?.uid) return;
    const entry: SalaryAuditLogEntry = {
      id: `sal-log-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      userUid: currentUser.uid,
      performedBy: state.settings.ownerName || currentUser.email || 'Owner',
      action: params.action,
      employeeId: params.employeeId,
      employeeName: params.employeeName,
      month: params.month,
      oldValue: params.oldValue,
      newValue: params.newValue,
      reason: params.reason,
      timestamp: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      salaryAuditLogs: [entry, ...(prev.salaryAuditLogs || [])].slice(0, 500),
    }));

    try {
      await saveSalaryAuditLogToFirestore(entry);
    } catch (err) {
      console.warn('Failed to persist salaryAuditLog to Firestore:', err);
    }
  };

  const isOwnerRegistered = !!state.ownerConfig?.isRegistered;

  const verifyPin = (_pin: string): boolean => false;

  // 1. FIRST-TIME OWNER REGISTRATION
  const registerOwner = async (
    email: string,
    passwordInput: string,
    contactPhone?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (state.ownerConfig?.isRegistered) {
      return {
        success: false,
        error: 'Only one designated owner account is permitted. Public owner registration is closed.',
      };
    }

    if (passwordInput.trim().length < 6) {
      return { success: false, error: 'Owner password must be at least 6 characters.' };
    }

    try {
      const { user, ownerConfig: newOwnerConfig } = await registerOwnerWithEmailPassword(
        email,
        passwordInput,
        contactPhone
      );

      const ownerAccount: UserAccount = {
        uid: user.uid,
        username: 'owner',
        email: newOwnerConfig.ownerEmail,
        role: 'owner',
        canViewSalary: true,
        phone: newOwnerConfig.ownerPhone || '',
        isActive: true,
        createdAt: newOwnerConfig.registeredAt,
        lastLoginAt: newOwnerConfig.registeredAt,
      };

      setState((prev) => ({
        ...prev,
        ownerConfig: newOwnerConfig,
        userAccounts: {
          ...(prev.userAccounts || {}),
          owner: ownerAccount,
        },
      }));

      saveOwnerSession(user.uid, newOwnerConfig.ownerEmail);
      setCurrentUser(ownerAccount);
      setUserRole('owner');
      setIsAuthenticated(true);

      addAuditLog(
        'auth',
        'Owner Registration Complete',
        `Permanent owner account registered securely via Firebase Email/Password: ${email.trim()}`
      );

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Registration failed.' };
    }
  };

  // 2. OWNER LOGIN WITH EMAIL AND PASSWORD
  const loginOwner = async (
    emailOrUsername: string,
    passwordInput: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanInput = emailOrUsername.trim().toLowerCase();
    const cleanPass = passwordInput.trim();

    if (!cleanInput || !cleanPass) {
      return { success: false, error: 'Please enter your owner email and password.' };
    }

    try {
      const { user, ownerConfig: config } = await loginOwnerWithEmailPassword(cleanInput, cleanPass);

      const ownerAccount: UserAccount = {
        uid: user.uid,
        username: 'owner',
        email: config.ownerEmail || user.email || '',
        role: 'owner',
        canViewSalary: true,
        phone: config.ownerPhone || '',
        isActive: true,
        createdAt: config.registeredAt || new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      };

      setState((prev) => ({
        ...prev,
        ownerConfig: config,
        userAccounts: {
          ...(prev.userAccounts || {}),
          owner: ownerAccount,
        },
      }));

      saveOwnerSession(user.uid, ownerAccount.email || user.email || cleanInput);
      setSelectedDepartmentId('all');
      setActiveTabState('dashboard');
      setCurrentUser(ownerAccount);
      setUserRole('owner');
      setIsAuthenticated(true);

      addAuditLog('auth', 'Owner Login', `Owner authenticated securely via Firebase Auth: ${ownerAccount.email}`);
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
        return { success: false, error: 'Incorrect owner password. Please verify your password or use Forgot Password.' };
      }
      return { success: false, error: err?.message || 'Invalid credentials or login failed.' };
    }
  };

  // 2A. ADMIN LOGIN (Read-only salary view + leaves/minutes management)
  const loginAdmin = async (
    usernameOrEmail: string,
    passwordInput: string
  ): Promise<{ success: boolean; error?: string }> => {
    return loginDeptAdmin(usernameOrEmail, passwordInput, 'admin');
  };

  // 2B. MINI ADMIN / ADMIN LOGIN (fail-closed: legacy dept_admin becomes mini_admin with ZERO salary access)
  const loginDeptAdmin = async (
    usernameOrEmail: string,
    passwordInput: string,
    expectedRole?: 'admin' | 'mini_admin'
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanInput = usernameOrEmail.trim().toLowerCase();
    const cleanPass = passwordInput.trim();

    if (!cleanInput || !cleanPass) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    try {
      const { user, account } = await loginDeptAdminWithCredentials(cleanInput, cleanPass, expectedRole);
      const isAccountAdmin = account.role === 'admin';

      const accountDepts =
        Array.isArray(account.assignedDepartmentIds) && account.assignedDepartmentIds.length > 0
          ? account.assignedDepartmentIds
          : account.assignedDepartmentId
            ? [account.assignedDepartmentId]
            : [];

      const updatedAccount: UserAccount = isAccountAdmin
        ? {
            ...account,
            role: 'admin',
            assignedDepartmentId: accountDepts[0] || '',
            assignedDepartmentIds: accountDepts,
            canViewSalary: true,
            canViewPersonalSalary: true,
            canAddStaff: false,
            lastLoginAt: new Date().toISOString(),
          }
        : {
            ...account,
            role: 'mini_admin',
            assignedDepartmentId: accountDepts[0] || '',
            assignedDepartmentIds: accountDepts,
            canViewSalary: false,
            canViewPersonalSalary: false,
            canAddStaff: !!account.canAddStaff,
            lastLoginAt: new Date().toISOString(),
          };

      // Reset local company cache before scoped role subscription populates only authorized data
      setState((prev) => ({
        ...getInitialAppState(),
        departments: prev.departments,
        settings: prev.settings,
        ownerConfig: prev.ownerConfig,
      }));

      saveDeptAdminSession(
        user.uid,
        updatedAccount.username,
        updatedAccount.assignedDepartmentId || '',
        isAccountAdmin,
        undefined,
        isAccountAdmin ? 'admin' : 'mini_admin',
        !!updatedAccount.canAddStaff,
        updatedAccount.assignedDepartmentIds
      );
      if (updatedAccount.assignedDepartmentId) {
        setSelectedDepartmentId(updatedAccount.assignedDepartmentId);
      }
      setActiveTabState('dashboard');
      setCurrentUser(updatedAccount);
      setUserRole(isAccountAdmin ? 'admin' : 'mini_admin');
      setIsAuthenticated(true);
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
        return { success: false, error: 'Incorrect username or password.' };
      }
      return { success: false, error: msg || 'Authentication failed.' };
    }
  };

  // 2B. EMPLOYEE LOGIN WITH ASSIGNED USERNAME AND PASSWORD
  const loginEmployee = async (
    usernameInput: string,
    passwordInput: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanUsername = usernameInput.trim().toLowerCase();
    const cleanPass = passwordInput.trim();

    if (!cleanUsername || !cleanPass) {
      return { success: false, error: 'Please enter both your username and password.' };
    }

    try {
      const { user, account } = await loginEmployeeWithCredentials(cleanUsername, cleanPass);

      let linkedEmp = state.employees.find(
        (e) =>
          (account.linkedEmployeeId && e.id === account.linkedEmployeeId) ||
          (user.uid && e.linkedUid === user.uid) ||
          (account.username && e.linkedUsername === account.username) ||
          (account.email && e.contact?.email?.toLowerCase() === account.email.toLowerCase())
      );

      if (!linkedEmp) {
        linkedEmp = (await fetchEmployeeProfile({
          employeeId: account.linkedEmployeeId,
          uid: user.uid,
          username: account.username,
        })) || undefined;
      }

      if (!linkedEmp) {
        await signOutFirebase();
        return {
          success: false,
          error: 'Associated employee profile was not found in the database. Please contact the Business Owner.',
        };
      }

      const allowedSalary = (account.canViewSalary ?? true) && (linkedEmp.canViewSalary ?? true);
      const updatedAccount: UserAccount = {
        ...account,
        linkedEmployeeId: linkedEmp.id,
        canViewSalary: allowedSalary,
        lastLoginAt: new Date().toISOString(),
      };

      // Scope local state strictly to this employee (do not keep prior company data)
      setState((prev) => ({
        ...getInitialAppState(),
        departments: prev.departments,
        settings: prev.settings,
        ownerConfig: prev.ownerConfig,
        employees: [linkedEmp!],
      }));

      saveEmployeeSession(updatedAccount.uid, updatedAccount.username, linkedEmp.id, allowedSalary);
      setCurrentUser(updatedAccount);
      setUserRole('employee');
      setIsAuthenticated(true);
      return { success: true };
    } catch (err: any) {
      const msg = err?.message || '';
      if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
        return { success: false, error: 'Incorrect username or password. Please verify your credentials.' };
      }
      return { success: false, error: err?.message || 'Invalid username or password. Please verify credentials.' };
    }
  };

  // 3. SEND OWNER PASSWORD RESET EMAIL
  const sendOwnerPasswordResetLink = async (
    email: string
  ): Promise<{ success: boolean; error?: string }> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Please enter your registered owner email address.' };
    }

    try {
      await sendOwnerPasswordReset(cleanEmail);
      addAuditLog('auth', 'Password Reset Dispatched', `Password reset email sent to: ${cleanEmail}`);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to send password reset email.' };
    }
  };

  // 4. CHANGE OWNER PASSWORD (SENSITIVE)
  const changeOwnerPassword = async (
    currentPasswordInput: string,
    newPasswordInput: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !state.ownerConfig) {
      return { success: false, error: 'Unauthorized: Current owner authentication required.' };
    }

    if (newPasswordInput.trim().length < 6) {
      return { success: false, error: 'New password must be at least 6 characters.' };
    }

    try {
      await changeOwnerPasswordInAuth(currentPasswordInput.trim(), newPasswordInput.trim());
      const now = new Date().toISOString();

      setState((prev) => {
        if (!prev.ownerConfig) return prev;
        return {
          ...prev,
          ownerConfig: {
            ...prev.ownerConfig,
            updatedAt: now,
          },
        };
      });

      addAuditLog('auth', 'Owner Password Changed', 'Owner credentials successfully updated in Firebase Auth.');
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update owner password.' };
    }
  };

  // VERIFY OWNER PASSWORD
  const verifyOwnerPassword = async (passwordInput: string): Promise<boolean> => {
    const ownerEmail = state.ownerConfig?.ownerEmail;
    if (!ownerEmail || !passwordInput.trim()) return false;
    try {
      const cred = await loginOwnerWithEmailPassword(ownerEmail, passwordInput.trim());
      return !!cred.user;
    } catch {
      return false;
    }
  };

  // 5. UPDATE REGISTERED OWNER CONTACT PHONE NUMBER
  const updateOwnerPhone = async (
    newPhone: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !state.ownerConfig) {
      return { success: false, error: 'Unauthorized: Owner session required to change contact phone.' };
    }

    const formatted = newPhone.trim();
    try {
      await updateOwnerContactPhoneInFirestore(formatted);
    } catch (err) {
      console.warn('Firestore phone update warning:', err);
    }

    setState((prev) => {
      if (!prev.ownerConfig) return prev;
      return {
        ...prev,
        ownerConfig: {
          ...prev.ownerConfig,
          ownerPhone: formatted,
          updatedAt: new Date().toISOString(),
        },
      };
    });

    addAuditLog('auth', 'Owner Contact Phone Updated', `Contact phone updated to: ${formatted}`);
    return { success: true };
  };

  // 6. GENERAL UNIFIED LOGIN ROUTE
  const login = async (
    usernameOrEmailInput: string,
    passwordInput: string
  ): Promise<{ success: boolean; error?: string }> => {
    const trimmedInput = usernameOrEmailInput.trim().toLowerCase();
    const cleanPassword = passwordInput.trim();

    if (!trimmedInput || !cleanPassword) {
      return { success: false, error: 'Please enter both username and password.' };
    }

    const designatedOwnerEmail = (state.ownerConfig?.ownerEmail || '').toLowerCase();
    const ownerPrefix = designatedOwnerEmail ? designatedOwnerEmail.split('@')[0] : '';

    const isOwnerInput =
      trimmedInput === 'owner' ||
      trimmedInput === 'admin' ||
      (designatedOwnerEmail && (trimmedInput === designatedOwnerEmail || trimmedInput === ownerPrefix));

    if (isOwnerInput) {
      return await loginOwner(trimmedInput.includes('@') ? trimmedInput : (designatedOwnerEmail || trimmedInput), cleanPassword);
    }

    return await loginEmployee(trimmedInput, cleanPassword);
  };

  const logout = async () => {
    const wasOwner = userRole === 'owner';
    clearAllAuthSessions();
    try {
      await signOutFirebase();
    } catch {
      // ignore
    }
    setCurrentUser(null);
    setUserRole(null);
    setIsAuthenticated(false);
    setActiveTabState('dashboard');
    if (wasOwner) {
      addAuditLog('auth', 'User Logged Out', 'Active session terminated securely.');
    }
  };

  // OWNER-CONTROLLED USER ACCOUNT MANAGEMENT (EMPLOYEES + DEPARTMENT ADMINS)
  const createEmployeeAccount = async (
    employeeId: string,
    usernameInput: string,
    tempPasswordInput: string,
    email?: string,
    canViewSalaryFlag: boolean = true
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the owner has permission to create employee accounts.' };
    }

    const cleanUsername = usernameInput.trim().toLowerCase();
    if (cleanUsername.length < 3) {
      return { success: false, error: 'Username must be at least 3 characters.' };
    }
    if (!/^[a-z0-9_.]+$/.test(cleanUsername)) {
      return { success: false, error: 'Username can only contain letters, numbers, dots, and underscores.' };
    }
    if (cleanUsername === 'owner' || cleanUsername === 'admin') {
      return { success: false, error: 'Username "owner" and "admin" are reserved for owner.' };
    }

    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Employee record not found.' };
    }

    if (tempPasswordInput.length < 6) {
      return { success: false, error: 'Temporary password must be at least 6 characters.' };
    }

    try {
      const newAccount = await createEmployeeAccountInFirebase(
        employeeId,
        cleanUsername,
        tempPasswordInput,
        email,
        canViewSalaryFlag
      );

      const updatedEmp: Employee = {
        ...emp,
        loginAccountStatus: 'active',
        linkedUsername: cleanUsername,
        linkedUid: newAccount.uid,
        canViewSalary: canViewSalaryFlag,
      };

      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) => (e.id === employeeId ? updatedEmp : e)),
        userAccounts: {
          ...(prev.userAccounts || {}),
          [cleanUsername]: newAccount,
        },
      }));

      saveEmployeeToFirestore(updatedEmp).catch((err) =>
        console.warn('Failed to sync updated employee account status to Firestore:', err)
      );

      addAuditLog(
        'auth',
        'Employee Account Created',
        `Owner created Firebase Auth account for ${emp.name} (${emp.id}): username @${cleanUsername}`
      );

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to create employee account in Firebase.' };
    }
  };

  const createDeptAdminAccount = async (
    deptId: string,
    usernameInput: string,
    tempPasswordInput: string,
    email?: string,
    canAddStaffFlag: boolean = false,
    assignedDeptIdsInput?: string[]
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can create Mini Admin accounts.' };
    }

    const cleanUsername = usernameInput.trim().toLowerCase();
    if (cleanUsername.length < 3) {
      return { success: false, error: 'Username must be at least 3 characters.' };
    }
    if (!/^[a-z0-9_.]+$/.test(cleanUsername)) {
      return { success: false, error: 'Username can only contain letters, numbers, dots, and underscores.' };
    }
    if (cleanUsername === 'owner' || cleanUsername === 'admin') {
      return { success: false, error: 'Username "owner" and "admin" are reserved.' };
    }

    const cleanDeptList =
      Array.isArray(assignedDeptIdsInput) && assignedDeptIdsInput.length > 0
        ? Array.from(new Set(assignedDeptIdsInput.map((d) => (d || '').trim()).filter(Boolean)))
        : deptId?.trim()
          ? [deptId.trim()]
          : [];
    if (cleanDeptList.length === 0) {
      return { success: false, error: 'Assign at least one department.' };
    }

    if (tempPasswordInput.length < 6) {
      return { success: false, error: 'Temporary password must be at least 6 characters.' };
    }

    try {
      const newAccount = await createDeptAdminAccountInFirebase(
        cleanDeptList[0],
        cleanUsername,
        tempPasswordInput,
        email,
        false,
        '',
        !!canAddStaffFlag,
        cleanDeptList
      );

      setState((prev) => ({
        ...prev,
        userAccounts: {
          ...(prev.userAccounts || {}),
          [cleanUsername]: newAccount,
        },
      }));

      addAuditLog(
        'auth',
        'Mini Admin Account Created',
        `Owner created Mini Admin @${cleanUsername} for ${cleanDeptList.join(', ')} · Add Staff: ${canAddStaffFlag ? 'Allowed' : 'Disabled'} · Salary Access: Permanently Blocked`
      );

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to create Mini Admin account.' };
    }
  };

  const createAdminAccount = async (
    usernameInput: string,
    tempPasswordInput: string,
    email?: string,
    assignedDeptIdsInput?: string[]
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can create Admin accounts.' };
    }

    const cleanUsername = usernameInput.trim().toLowerCase();
    if (cleanUsername.length < 3 || !/^[a-z0-9_.]+$/.test(cleanUsername)) {
      return { success: false, error: 'Username must be at least 3 characters (letters, numbers, dots, underscores).' };
    }
    if (cleanUsername === 'owner') {
      return { success: false, error: 'Username "owner" is reserved.' };
    }
    if (tempPasswordInput.length < 6) {
      return { success: false, error: 'Temporary password must be at least 6 characters.' };
    }
    const cleanDeptList = Array.from(
      new Set((assignedDeptIdsInput || []).map((d) => (d || '').trim()).filter(Boolean))
    );
    if (cleanDeptList.length === 0) {
      return { success: false, error: 'Assign at least one department.' };
    }

    try {
      const newAccount = await createAdminAccountInFirebase(
        cleanUsername,
        tempPasswordInput,
        email,
        cleanDeptList
      );
      setState((prev) => ({
        ...prev,
        userAccounts: {
          ...(prev.userAccounts || {}),
          [cleanUsername]: newAccount,
        },
      }));
      addAuditLog(
        'auth',
        'Admin Account Created',
        `Owner created Admin @${cleanUsername} for ${cleanDeptList.join(', ')} (View salary & edit leaves/minutes; no basic salary/rules/settings edits)`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to create Admin account.' };
    }
  };

  const updateMiniAdminAddStaffPermission = async (
    uid: string,
    allowed: boolean
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can change Mini Admin permissions.' };
    }
    try {
      await updateMiniAdminAddStaffPermissionInFirestore(uid, allowed);
      setState((prev) => {
        const nextAccounts = { ...(prev.userAccounts || {}) };
        Object.keys(nextAccounts).forEach((uname) => {
          if (nextAccounts[uname].uid === uid) {
            nextAccounts[uname] = { ...nextAccounts[uname], canAddStaff: !!allowed };
          }
        });
        return { ...prev, userAccounts: nextAccounts };
      });
      addAuditLog(
        'auth',
        'Mini Admin Staff Creation Permission Updated',
        `Owner set Add New Staff permission for ${uid} to ${allowed ? 'ALLOWED' : 'DISABLED'}`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update permission.' };
    }
  };

  const updateAdminDeactivateStaffPermission = async (
    uid: string,
    allowed: boolean
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can change Admin permissions.' };
    }
    try {
      await updateAdminDeactivateStaffPermissionInFirestore(uid, allowed);
      setState((prev) => {
        const nextAccounts = { ...(prev.userAccounts || {}) };
        Object.keys(nextAccounts).forEach((uname) => {
          if (nextAccounts[uname].uid === uid) {
            nextAccounts[uname] = { ...nextAccounts[uname], canDeactivateStaff: !!allowed };
          }
        });
        return { ...prev, userAccounts: nextAccounts };
      });
      addAuditLog(
        'auth',
        'Admin Deactivate Staff Permission Updated',
        `Owner set Deactivate Employee permission for ${uid} to ${allowed ? 'ALLOWED' : 'DISABLED'}`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update permission.' };
    }
  };

  const updateUserAssignedDepartments = async (
    uid: string,
    departmentIds: string[]
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can assign departments.' };
    }
    const cleanList = Array.from(
      new Set((departmentIds || []).map((id) => (id || '').trim()).filter(Boolean))
    );
    try {
      await updateUserAssignedDepartmentsInFirestore(uid, cleanList);
      setState((prev) => {
        const nextAccounts = { ...(prev.userAccounts || {}) };
        Object.keys(nextAccounts).forEach((uname) => {
          if (nextAccounts[uname].uid === uid) {
            nextAccounts[uname] = {
              ...nextAccounts[uname],
              assignedDepartmentIds: cleanList,
              assignedDepartmentId: cleanList[0] || '',
            };
          }
        });
        return { ...prev, userAccounts: nextAccounts };
      });
      addAuditLog(
        'auth',
        'Department Assignment Updated',
        `Owner assigned departments [${cleanList.join(', ') || 'None'}] to user ${uid}`
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update assigned departments.' };
    }
  };

  const updateUserRole = async (
    uid: string,
    role: 'admin' | 'mini_admin'
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can change account roles.' };
    }
    try {
      await updateUserRoleInFirestore(uid, role);
      setState((prev) => {
        const nextAccounts = { ...(prev.userAccounts || {}) };
        Object.keys(nextAccounts).forEach((uname) => {
          if (nextAccounts[uname].uid === uid) {
            nextAccounts[uname] = {
              ...nextAccounts[uname],
              role,
              canViewSalary: role === 'admin',
              canViewPersonalSalary: role === 'admin',
              canAddStaff: role === 'admin' ? false : nextAccounts[uname].canAddStaff,
            };
          }
        });
        return { ...prev, userAccounts: nextAccounts };
      });
      addAuditLog('auth', 'Account Role Changed', `Owner updated role for ${uid} to ${role}`);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update account role.' };
    }
  };

  /**
   * Owner helper: Provisions a linked staff salary record for an existing legacy Dept Admin account
   * so they appear in Owner payroll/minutes calculations and get their personal live salary dashboard.
   */
  const ensureDeptAdminStaffRecord = async (
    userAccount: UserAccount,
    initialSalary: number = 0
  ): Promise<Employee | null> => {
    if (userRole !== 'owner' || userAccount.role !== 'dept_admin' || !userAccount.assignedDepartmentId) {
      return null;
    }

    if (userAccount.linkedEmployeeId) {
      const existing = state.employees.find((e) => e.id === userAccount.linkedEmployeeId);
      if (existing) return existing;
    }

    const dept = state.departments.find((d) => d.id === userAccount.assignedDepartmentId);
    const staffId = userAccount.linkedEmployeeId || `DES-ADM-${dept?.code || 'DEPT'}-${Date.now().toString().slice(-4)}`;
    const now = new Date().toISOString();

    const deptPolicy = getDepartmentAttendancePolicy(
      userAccount.assignedDepartmentId,
      state.settings,
      state.departments,
      dept?.name
    );

    const adminStaffRecord: Employee = {
      id: staffId,
      name: userAccount.username.replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      departmentId: userAccount.assignedDepartmentId,
      staffType: 'dept_admin',
      monthlySalary: Math.max(0, Math.round(initialSalary || 0)),
      joiningDate: getTodayDateString(),
      shiftStartTime: deptPolicy.officialShiftStart,
      shiftEndTime: deptPolicy.officialShiftEnd,
      dailyWorkingHours: deptPolicy.dailyWorkingHours,
      workingDaysPerWeek: deptPolicy.workingDaysPerWeek,
      status: 'active',
      contact: { paymentMethod: 'Bank Transfer', email: userAccount.email },
      loginAccountStatus: userAccount.isActive ? 'active' : 'suspended',
      linkedUsername: userAccount.username,
      linkedUid: userAccount.uid,
      canViewSalary: true,
      createdAt: now,
      updatedAt: now,
    };

    const updatedAccount: UserAccount = {
      ...userAccount,
      linkedEmployeeId: staffId,
    };

    await saveEmployeeToFirestore(adminStaffRecord);
    await saveEmployeeAccountToFirestore(updatedAccount);

    setState((prev) => ({
      ...prev,
      employees: prev.employees.some((e) => e.id === staffId)
        ? prev.employees
        : [...prev.employees, adminStaffRecord],
      userAccounts: {
        ...(prev.userAccounts || {}),
        [userAccount.username.toLowerCase()]: updatedAccount,
      },
    }));

    return adminStaffRecord;
  };

  const updateUserSalaryPermission = async (
    uid: string,
    allowed: boolean,
    linkedEmployeeId?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only Owner can grant or revoke salary viewing permissions.' };
    }

    const targetAccount = Object.values(state.userAccounts || {}).find((a) => a.uid === uid);
    if (
      targetAccount?.role === 'mini_admin' ||
      targetAccount?.role === 'dept_admin'
    ) {
      return {
        success: false,
        error: 'Mini Admin accounts can never view salary information. Promote to Admin if salary viewing is required.',
      };
    }
    const isDeptAdminTarget = false;
    const currentAllowed = targetAccount?.canViewSalary ?? true;
    const oldPerm = targetAccount ? (currentAllowed ? 'Allowed' : 'Restricted') : 'Unknown';

    try {
      await updateUserSalaryPermissionInFirestore(uid, allowed, linkedEmployeeId, isDeptAdminTarget);

      setState((prev) => {
        const nextAccounts = { ...(prev.userAccounts || {}) };
        Object.keys(nextAccounts).forEach((uname) => {
          if (nextAccounts[uname].uid === uid) {
            if (isDeptAdminTarget) {
              nextAccounts[uname] = {
                ...nextAccounts[uname],
                canViewSalary: false,
                canViewPersonalSalary: allowed,
              };
            } else {
              nextAccounts[uname] = { ...nextAccounts[uname], canViewSalary: allowed };
            }
          }
        });
        return {
          ...prev,
          userAccounts: nextAccounts,
          employees: linkedEmployeeId
            ? prev.employees.map((e) =>
                e.id === linkedEmployeeId ? { ...e, canViewSalary: allowed } : e
              )
            : prev.employees,
        };
      });

      await recordSalaryAuditLog({
        action: isDeptAdminTarget
          ? 'Dept Admin Personal Salary View Updated'
          : 'Salary View Permission Updated',
        employeeId: linkedEmployeeId,
        employeeName: targetAccount ? `@${targetAccount.username}` : uid,
        oldValue: oldPerm,
        newValue: allowed ? 'Read-Only Allowed' : 'Restricted (Hidden)',
        reason: 'Owner updated salary visibility policy',
      });

      addAuditLog(
        'auth',
        isDeptAdminTarget
          ? 'Dept Admin Personal Salary Visibility Updated'
          : 'Salary Visibility Permission Updated',
        `Owner set ${isDeptAdminTarget ? 'personal ' : ''}salary read-only visibility for ${targetAccount ? `@${targetAccount.username}` : uid} to ${allowed ? 'ALLOWED' : 'RESTRICTED'}`
      );

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to update permission.' };
    }
  };

  const resetEmployeePassword = async (
    username: string,
    newPassword: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only owner can reset passwords.' };
    }
    const cleanUsername = username.trim().toLowerCase();
    const acc = state.userAccounts ? state.userAccounts[cleanUsername] : null;
    if (!acc) return { success: false, error: 'User account not found.' };
    if (newPassword.length < 6) return { success: false, error: 'New password must be at least 6 characters.' };

    setState((prev) => ({
      ...prev,
      userAccounts: {
        ...(prev.userAccounts || {}),
        [cleanUsername]: {
          ...acc,
          mustChangePassword: true,
        },
      },
    }));

    addAuditLog('auth', 'Password Reset', `Owner reset password for account: @${cleanUsername}`);
    return { success: true };
  };

  const toggleEmployeeAccountStatus = (username: string) => {
    if (userRole !== 'owner') return;
    const cleanUsername = username.trim().toLowerCase();
    const acc = state.userAccounts ? state.userAccounts[cleanUsername] : null;
    if (!acc) return;
    const newStatus = !acc.isActive;

    updateEmployeeAccountStatusInFirestore(acc.uid, newStatus).catch(console.warn);

    const targetEmp = acc.linkedEmployeeId
      ? state.employees.find((e) => e.id === acc.linkedEmployeeId)
      : undefined;
    if (targetEmp) {
      const updatedEmp: Employee = {
        ...targetEmp,
        loginAccountStatus: newStatus ? 'active' : 'suspended',
      };
      saveEmployeeToFirestore(updatedEmp).catch(console.warn);
    }

    setState((prev) => ({
      ...prev,
      employees: acc.linkedEmployeeId
        ? prev.employees.map((e) =>
            e.id === acc.linkedEmployeeId
              ? { ...e, loginAccountStatus: newStatus ? 'active' : 'suspended' }
              : e
          )
        : prev.employees,
      userAccounts: {
        ...(prev.userAccounts || {}),
        [cleanUsername]: {
          ...acc,
          isActive: newStatus,
        },
      },
    }));

    addAuditLog(
      'auth',
      'Account Status Toggled',
      `Owner set account @${cleanUsername} to ${newStatus ? 'ACTIVE' : 'SUSPENDED'}`
    );
  };

  const deleteEmployeeAccount = (username: string) => {
    if (userRole !== 'owner') return;
    const cleanUsername = username.trim().toLowerCase();
    const acc = state.userAccounts ? state.userAccounts[cleanUsername] : null;
    if (!acc) return;

    deleteUserAccountFromFirestore(acc.uid).catch(console.warn);

    const targetEmp = acc.linkedEmployeeId
      ? state.employees.find((e) => e.id === acc.linkedEmployeeId)
      : undefined;
    if (targetEmp) {
      const updatedEmp: Employee = {
        ...targetEmp,
        loginAccountStatus: 'no_account',
        linkedUsername: undefined,
        linkedUid: undefined,
      };
      saveEmployeeToFirestore(updatedEmp).catch(console.warn);
    }

    setState((prev) => {
      const updated = { ...(prev.userAccounts || {}) };
      delete updated[cleanUsername];
      return {
        ...prev,
        employees: acc.linkedEmployeeId
          ? prev.employees.map((e) =>
              e.id === acc.linkedEmployeeId
                ? { ...e, loginAccountStatus: 'no_account', linkedUsername: undefined, linkedUid: undefined }
                : e
            )
          : prev.employees,
        userAccounts: updated,
      };
    });

    addAuditLog('auth', 'Account Deleted', `Owner removed login credentials for: @${cleanUsername}`);
  };

  // DEPARTMENT ACTIONS (OWNER ONLY)
  const syncRequiredDepartmentsToDatabase = async (): Promise<{
    departments: Department[];
    added: string[];
    updated: string[];
  }> => {
    if (userRole !== 'owner') {
      return { departments: state.departments, added: [], updated: [] };
    }
    const result = await ensureRequiredDepartmentsInFirestore();
    setState((prev) => ({
      ...prev,
      departments: result.departments,
    }));
    if (result.added.length > 0 || result.updated.length > 0) {
      addAuditLog(
        'department',
        'Departments Database Verified',
        `Added: ${result.added.join(', ') || 'None'}; Updated location: ${result.updated.join(', ') || 'None'}`
      );
    }
    return result;
  };

  const addDepartment = (dept: Omit<Department, 'id' | 'createdAt'>) => {
    if (userRole !== 'owner') return;
    const normNew = normalizeDepartmentKey(dept.name);
    const existingMatch = state.departments.find(
      (d) => normalizeDepartmentKey(d.name) === normNew || d.code.toUpperCase() === dept.code.toUpperCase()
    );
    if (existingMatch) {
      return;
    }

    const newId = `dept-${Date.now()}`;
    const newDept: Department = {
      ...dept,
      id: newId,
      createdAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      departments: ensureRequiredDepartments([...prev.departments, newDept]),
    }));

    saveDepartmentToFirestore(newDept).catch((err) =>
      console.warn('Failed to save department to Firestore:', err)
    );

    addAuditLog('department', 'Department Created', `Added department: ${dept.name} (${dept.code})`);
  };

  const updateDepartment = (id: string, updates: Partial<Department>) => {
    if (userRole !== 'owner') return;
    const target = state.departments.find((d) => d.id === id);
    if (!target) return;

    const updatedDept: Department = { ...target, ...updates };

    setState((prev) => ({
      ...prev,
      departments: prev.departments.map((d) => (d.id === id ? updatedDept : d)),
    }));

    saveDepartmentToFirestore(updatedDept).catch((err) =>
      console.warn('Failed to update department in Firestore:', err)
    );

    addAuditLog('department', 'Department Updated', `Updated department ${target.name}`, JSON.stringify(target), JSON.stringify(updates));
  };

  const toggleDepartmentStatus = (id: string) => {
    if (userRole !== 'owner') return;
    const target = state.departments.find((d) => d.id === id);
    if (!target) return;
    const newStatus = !target.isActive;

    updateDepartment(id, { isActive: newStatus });
    addAuditLog('department', 'Department Status Toggled', `${target.name} set to ${newStatus ? 'Active' : 'Inactive'}`);
  };

  // EMPLOYEE ACTIONS (Owner: full; Admin: create new in assigned depts + update photo only)
  const addEmployee = (emp: Omit<Employee, 'createdAt' | 'updatedAt'>) => {
    if (userRole !== 'owner' && userRole !== 'admin') return;
    if (userRole === 'admin') {
      const targetPrimary =
        emp.departmentId === 'dept-facebook' ? 'dept-youtube' : emp.departmentId;
      if (!activeAssignedDeptIds.includes(targetPrimary)) return;
    }
    const now = new Date().toISOString();
    const newEmp: Employee = {
      ...emp,
      canViewSalary: emp.canViewSalary ?? true,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      employees: [...prev.employees, newEmp],
    }));

    saveEmployeeToFirestore(newEmp).catch((err) =>
      console.warn('Failed to sync new employee to Firestore:', err)
    );

    if (userRole === 'owner') {
      recordSalaryAuditLog({
        action: 'Worker Initial Salary Added',
        employeeId: newEmp.id,
        employeeName: newEmp.name,
        oldValue: 'Rs. 0 (New Worker)',
        newValue: `Rs. ${newEmp.monthlySalary.toLocaleString()}`,
        reason: 'Worker registered by Owner',
      });

      addAuditLog(
        'employee',
        'Employee Added',
        `Registered employee ${newEmp.name} (ID: ${newEmp.id}, Dept: ${newEmp.departmentId}, Salary: Rs. ${newEmp.monthlySalary.toLocaleString()})`
      );
    }
  };

  const updateEmployee = (id: string, updates: Partial<Employee>) => {
    if (userRole !== 'owner') return;
    const target = state.employees.find((e) => e.id === id);
    if (!target) return;

    const updatedEmp: Employee = {
      ...target,
      ...updates,
      updatedAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === id ? updatedEmp : e)),
    }));

    saveEmployeeToFirestore(updatedEmp).catch((err) =>
      console.warn('Failed to sync updated employee to Firestore:', err)
    );

    if (typeof updates.monthlySalary === 'number' && updates.monthlySalary !== target.monthlySalary) {
      recordSalaryAuditLog({
        action: 'Worker Monthly Salary Edited',
        employeeId: target.id,
        employeeName: target.name,
        oldValue: `Rs. ${target.monthlySalary.toLocaleString()}`,
        newValue: `Rs. ${updates.monthlySalary.toLocaleString()}`,
        reason: 'Updated via Employee Profile by Owner',
      });
    }

    addAuditLog(
      'employee',
      'Employee Updated',
      `Modified profile of ${target.name} (ID: ${id})`
    );
  };

  const updateEmployeePhoto = async (
    employeeId: string,
    photoUrl: string
  ): Promise<{
    success: boolean;
    url?: string;
    storage?: 'firebase_storage' | 'firestore_fallback';
    error?: string;
  }> => {
    if (userRole !== 'owner' && userRole !== 'admin') {
      return {
        success: false,
        error: 'Unauthorized: Only Owner or authorized Admin can change employee photos.',
      };
    }
    const target = state.employees.find((e) => e.id === employeeId);
    if (!target) {
      return { success: false, error: 'Employee record not found.' };
    }
    if (userRole === 'admin') {
      const targetPrimary = resolvePrimaryDepartmentId(target.departmentId);
      if (!activeAssignedDeptIds.includes(targetPrimary)) {
        return {
          success: false,
          error: 'Unauthorized: Employee is outside your assigned department(s).',
        };
      }
    }
    const rawUrl = (photoUrl || '').trim();
    const now = new Date().toISOString();
    try {
      let finalUrl = rawUrl;
      let storageMode: 'firebase_storage' | 'firestore_fallback' | undefined;

      if (rawUrl && rawUrl.startsWith('data:image/')) {
        const uploaded = await uploadEmployeePhotoToStorage(employeeId, rawUrl);
        finalUrl = uploaded.url;
        storageMode = uploaded.storage;
      }

      await updateEmployeePhotoOnlyInFirestore(employeeId, finalUrl);
      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) =>
          e.id === employeeId ? { ...e, photoUrl: finalUrl, updatedAt: now } : e
        ),
      }));
      if (userRole === 'owner') {
        addAuditLog(
          'employee',
          finalUrl ? 'Employee Photo Updated' : 'Employee Photo Removed',
          `${finalUrl ? 'Updated' : 'Removed'} profile photo for ${target.name} (${employeeId})`,
          undefined,
          undefined,
          target.departmentId
        );
      }
      return { success: true, url: finalUrl, storage: storageMode };
    } catch (err: any) {
      console.error('Failed to save employee photo:', err);
      return {
        success: false,
        error: err?.message || 'Failed to save profile photo. Please try again.',
      };
    }
  };

  const saveMonthlyLeaveRecord = async (params: {
    employeeId: string;
    month: string;
    leaveDays: number;
    leaveDates?: string[];
    notes?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (
      userRole !== 'owner' &&
      userRole !== 'admin' &&
      userRole !== 'mini_admin' &&
      userRole !== 'dept_admin'
    ) {
      return { success: false, error: 'Unauthorized: Cannot update monthly leave days.' };
    }
    const emp = state.employees.find((e) => e.id === params.employeeId);
    if (!emp) {
      return { success: false, error: 'Employee not found.' };
    }
    if (
      userRole === 'admin' ||
      userRole === 'mini_admin' ||
      userRole === 'dept_admin'
    ) {
      const targetPrimary = resolvePrimaryDepartmentId(emp.departmentId);
      if (!activeAssignedDeptIds.includes(targetPrimary)) {
        return { success: false, error: 'Unauthorized: Employee is outside your assigned department(s).' };
      }
    }
    const recordId = `${params.employeeId}_${params.month}`;
    const hasDates = Array.isArray(params.leaveDates) && params.leaveDates.length > 0;
    const weekdayDates = hasDates ? filterWeekdayLeaveDates(params.leaveDates) : [];
    const safeDays = hasDates
      ? weekdayDates.length
      : Math.max(0, Math.min(31, Math.round((Number(params.leaveDays) || 0) * 100) / 100));

    const record: MonthlyLeaveRecord = normalizeMonthlyLeaveRecord(
      {
        id: recordId,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        month: params.month,
        leaveDays: safeDays,
        leaveDates: weekdayDates.length > 0 ? weekdayDates : undefined,
        notes: params.notes || '',
        linkedUid: emp.linkedUid || undefined,
        updatedAt: new Date().toISOString(),
        updatedBy:
          userRole === 'owner'
            ? state.settings.ownerName || currentUser?.username || 'Owner'
            : currentUser?.username || (userRole === 'admin' ? 'Admin' : 'Mini Admin'),
      },
      recordId
    );

    setState((prev) => ({
      ...prev,
      monthlyLeaves: {
        ...(prev.monthlyLeaves || {}),
        [recordId]: record,
      },
    }));

    try {
      await saveMonthlyLeaveToFirestore(record);
      if (userRole === 'owner') {
        addAuditLog(
          'salary',
          'Monthly Leave Days Updated',
          `${emp.name} (${params.month}): ${record.leaveDays} extra leave day(s) (Sat/Sun excluded)`
        );
      }
      return { success: true };
    } catch (err: any) {
      console.error('Failed to save monthly leave record:', err);
      return { success: false, error: err?.message || 'Failed to save monthly leave record.' };
    }
  };

  const toggleEmployeeStatus = (id: string) => {
    if (userRole !== 'owner') return;
    const target = state.employees.find((e) => e.id === id);
    if (!target) return;
    const newStatus = target.status === 'active' ? 'inactive' : 'active';
    updateEmployee(id, { status: newStatus });
  };

  const deactivateEmployee = async (
    id: string,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' && !(userRole === 'admin' && canDeactivateStaff)) {
      return {
        success: false,
        error: 'Unauthorized: You do not have permission to deactivate employees.',
      };
    }
    const target = state.employees.find((e) => e.id === id);
    if (!target) {
      return { success: false, error: 'Employee not found.' };
    }
    if (userRole === 'admin') {
      const targetPrimary = resolvePrimaryDepartmentId(target.departmentId);
      if (!activeAssignedDeptIds.includes(targetPrimary)) {
        return {
          success: false,
          error: 'Unauthorized: Employee is outside your assigned department(s).',
        };
      }
    }

    const now = new Date().toISOString();
    const actorName =
      userRole === 'owner'
        ? state.settings.ownerName || currentUser?.username || 'Owner'
        : currentUser?.username || 'Admin';
    const actorUid = currentUser?.uid || auth.currentUser?.uid || '';
    const actorRole: 'owner' | 'admin' = userRole === 'owner' ? 'owner' : 'admin';

    try {
      await deactivateEmployeeInFirestore(id, {
        deactivatedAt: now,
        deactivatedBy: actorName,
        deactivatedByUid: actorUid,
        deactivatedByRole: actorRole,
      });

      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) =>
          e.id === id
            ? {
                ...e,
                status: 'inactive',
                deactivatedAt: now,
                deactivatedBy: actorName,
                deactivatedByUid: actorUid,
                deactivatedByRole: actorRole,
                updatedAt: now,
              }
            : e
        ),
      }));

      if (userRole === 'owner') {
        addAuditLog(
          'employee',
          'Employee Deactivated',
          `Deactivated employee ${target.name} (${id}) by ${actorName} at ${now}${reason?.trim() ? ` · Reason: ${reason.trim()}` : ''} · Historical salary, payment, leave & minutes records preserved.`,
          'active',
          'inactive',
          target.departmentId
        );
      }
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to deactivate employee.' };
    }
  };

  const reactivateEmployee = async (
    id: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can reactivate employees.' };
    }
    const target = state.employees.find((e) => e.id === id);
    if (!target) {
      return { success: false, error: 'Employee not found.' };
    }
    try {
      await reactivateEmployeeInFirestore(id);
      const now = new Date().toISOString();
      setState((prev) => ({
        ...prev,
        employees: prev.employees.map((e) =>
          e.id === id ? { ...e, status: 'active', updatedAt: now } : e
        ),
      }));
      addAuditLog(
        'employee',
        'Employee Reactivated',
        `Owner reactivated employee ${target.name} (${id}) back to active status.`,
        'inactive',
        'active',
        target.departmentId
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to reactivate employee.' };
    }
  };

  const deleteEmployee = async (
    id: string,
    options?: { removeLoginAccount?: boolean }
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can permanently delete employees.' };
    }
    const target = state.employees.find((e) => e.id === id);
    if (!target) {
      return { success: false, error: 'Employee not found.' };
    }

    const shouldRemoveLogin = options?.removeLoginAccount === true;
    const now = new Date().toISOString();
    const actorName = state.settings.ownerName || currentUser?.username || 'Owner';

    try {
      // Strictly delete ONLY the employee directory record (/employees & /employeeProfiles).
      // Preserve ALL historical salaryPayments, calculatedPayrolls, monthlyLeaves, monthlyMinutes, adjustments & audit logs!
      await deleteEmployeeFromFirestore(id);

      setState((prev) => {
        const updatedEmployees = prev.employees.filter((e) => e.id !== id);
        const updatedAccounts = { ...(prev.userAccounts || {}) };
        if (shouldRemoveLogin) {
          Object.keys(updatedAccounts).forEach((uname) => {
            if (updatedAccounts[uname].linkedEmployeeId === id) {
              deleteUserAccountFromFirestore(updatedAccounts[uname].uid).catch(() => {});
              delete updatedAccounts[uname];
            }
          });
        }
        return {
          ...prev,
          employees: updatedEmployees,
          userAccounts: updatedAccounts,
        };
      });

      addAuditLog(
        'employee',
        'Employee Permanently Deleted',
        `${actorName} permanently deleted employee profile ${target.name} (${id}) at ${now}. Historical salary records, payments, monthly leave history, and minutes history were preserved.${shouldRemoveLogin ? ' Linked app login record was removed per explicit confirmation.' : ' Linked login account record was preserved.'}`,
        target.status,
        'deleted',
        target.departmentId
      );
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete employee.' };
    }
  };

  const formatAttendanceAuditSummary = (rec: {
    date: string;
    status: AttendanceStatus;
    checkInTime: string | null;
    checkOutTime: string | null;
    notes?: string;
  }) => {
    const base = `${rec.date} · ${rec.status.replace('_', ' ').toUpperCase()} · In: ${rec.checkInTime || '--:--'} · Out: ${rec.checkOutTime || '--:--'}`;
    return rec.notes?.trim() ? `${base} · Notes: ${rec.notes.trim()}` : base;
  };

  const extractReadableAttendanceError = (err: any, fallback: string): string => {
    const raw = err?.message || '';
    if (raw.startsWith('{')) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.error) {
          if (String(parsed.error).toLowerCase().includes('permission')) {
            return 'Database permission denied while saving attendance. Please verify your login session or department rules.';
          }
          return String(parsed.error);
        }
      } catch {
        // ignore JSON parse error
      }
    }
    if (err?.code === 'permission-denied' || raw.toLowerCase().includes('permission')) {
      return 'Database permission denied while saving attendance. Please verify your login session or department rules.';
    }
    return raw || fallback;
  };

  // ATTENDANCE ACTIONS (OWNER FULL CONTROL + DEPT ADMIN CREATE & EDIT IN OWN DEPT)
  const markAttendance = async (
    employeeId: string,
    date: string,
    status: AttendanceStatus,
    checkInTime: string | null = null,
    checkOutTime: string | null = null,
    notes?: string,
    correctionReason?: string,
    manualLateMinutes?: number,
    originalDate?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Only the Owner can edit or mark unrestricted attendance.' };
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return { success: false, error: 'Please select a valid attendance date (YYYY-MM-DD).' };
    }
    const employee = state.employees.find((e) => e.id === employeeId);
    if (!employee) {
      return { success: false, error: 'Employee not found.' };
    }

    const month = date.substring(0, 7);
    const lock = state.payrollLocks[month];
    if (lock && lock.status !== 'draft') {
      return { success: false, error: `Month ${month} payroll is finalized.` };
    }
    if (originalDate && originalDate !== date) {
      const origMonth = originalDate.substring(0, 7);
      const origLock = state.payrollLocks[origMonth];
      if (origLock && origLock.status !== 'draft') {
        return { success: false, error: `Original month ${origMonth} payroll is finalized.` };
      }
    }

    const dept = state.departments.find((d) => d.id === employee.departmentId);
    const validation = validateDepartmentAttendanceInput({
      employee,
      status,
      checkInTime,
      manualLateMinutes,
      settings: state.settings,
      departments: state.departments,
      departmentName: dept?.name,
      role: 'owner',
    });
    if (!validation.valid) {
      return { success: false, error: validation.error };
    }

    const resolvedCheckIn = validation.effectiveCheckInTime;
    const resolvedManualLate = validation.effectiveLateMinutes ?? manualLateMinutes;
    const resolvedCheckOut =
      status === 'absent' ||
      status === 'paid_leave' ||
      status === 'unpaid_leave' ||
      status === 'weekly_off' ||
      status === 'holiday'
        ? null
        : checkOutTime;

    const calc = calculateAttendanceRecordDeductions(
      employee,
      status,
      resolvedCheckIn,
      resolvedCheckOut,
      state.settings,
      state.salaryRules,
      resolvedManualLate,
      dept?.name
    );

    const recordId = `${employeeId}_${date}`;
    const sourceRecordId =
      originalDate && originalDate !== date ? `${employeeId}_${originalDate}` : recordId;
    const existing = state.attendance[sourceRecordId] || state.attendance[recordId];
    const previousTargetRecord = state.attendance[recordId];
    const previousSourceRecord = state.attendance[sourceRecordId];
    const resolvedNotes = notes !== undefined ? notes : existing?.notes || '';
    const now = new Date().toISOString();
    const ownerName = state.settings.ownerName || 'Owner';

    const hasExistingRecord = Boolean(existing && existing.status !== 'not_marked');
    const isModified =
      hasExistingRecord &&
      (existing!.date !== date ||
        existing!.status !== status ||
        (existing!.checkInTime || null) !== resolvedCheckIn ||
        (existing!.checkOutTime || null) !== resolvedCheckOut ||
        (existing!.notes || '') !== resolvedNotes ||
        (existing!.manualLateMinutes ?? 0) !== (resolvedManualLate ?? 0));

    const newSummary = formatAttendanceAuditSummary({
      date,
      status,
      checkInTime: resolvedCheckIn,
      checkOutTime: resolvedCheckOut,
      notes: resolvedNotes,
    });
    const oldSummary = hasExistingRecord
      ? formatAttendanceAuditSummary({
          date: existing!.date,
          status: existing!.status,
          checkInTime: existing!.checkInTime,
          checkOutTime: existing!.checkOutTime,
          notes: existing!.notes,
        })
      : undefined;

    const prevHistory = existing?.editHistory || [];
    const editEntry: AttendanceEditEntry | null =
      isModified && oldSummary
        ? {
            editedAt: now,
            editedBy: ownerName,
            editedByUid: currentUser?.uid,
            editedByRole: 'owner',
            reason: correctionReason?.trim() || 'Edited by Owner',
            oldValue: oldSummary,
            newValue: newSummary,
          }
        : null;

    const newRecord: AttendanceRecord = {
      id: recordId,
      employeeId,
      departmentId: employee.departmentId,
      date,
      dayName: getDayOfWeekName(date),
      status,
      checkInTime: resolvedCheckIn,
      checkOutTime: resolvedCheckOut,
      manualLateMinutes:
        status === 'late'
          ? resolvedManualLate ?? existing?.manualLateMinutes
          : undefined,
      actualLateMinutes: calc.actualLateMinutes,
      chargeableLateMinutes: calc.chargeableLateMinutes,
      actualEarlyMinutes: calc.actualEarlyMinutes,
      chargeableEarlyMinutes: calc.chargeableEarlyMinutes,
      overtimeMinutes: calc.overtimeMinutes,
      lateDeduction: calc.lateDeduction,
      earlyDeduction: calc.earlyDeduction,
      absenceDeduction: calc.absenceDeduction,
      halfDayDeduction: calc.halfDayDeduction,
      unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
      totalDeduction: calc.totalDeduction,
      overtimeEarnings: calc.overtimeEarnings,
      deductionReason: calc.deductionReason,
      notes: resolvedNotes,
      isCorrected: isModified || Boolean(existing?.isCorrected),
      correctionReason:
        correctionReason?.trim() ||
        (isModified ? 'Updated by Owner' : existing?.correctionReason),
      submittedByUid: existing?.submittedByUid || currentUser?.uid,
      lastEditedBy: isModified ? ownerName : existing?.lastEditedBy,
      lastEditedByUid: isModified ? currentUser?.uid : existing?.lastEditedByUid,
      lastEditedByRole: isModified ? 'owner' : existing?.lastEditedByRole,
      lastEditedAt: isModified ? now : existing?.lastEditedAt,
      editHistory: editEntry ? [editEntry, ...prevHistory].slice(0, 25) : prevHistory,
      updatedAt: now,
      updatedBy: ownerName,
    };

    // Optimistic UI update while persisting directly to Firestore
    setState((prev) => {
      const nextAtt = { ...prev.attendance, [recordId]: newRecord };
      if (originalDate && originalDate !== date && sourceRecordId !== recordId) {
        delete nextAtt[sourceRecordId];
      }
      return {
        ...prev,
        attendance: nextAtt,
      };
    });

    try {
      await saveAttendanceToFirestore(newRecord);
      if (originalDate && originalDate !== date && sourceRecordId !== recordId) {
        await deleteAttendanceFromFirestore(sourceRecordId);
      }

      addAuditLog(
        'attendance',
        isModified ? 'Attendance Edited (Owner)' : 'Attendance Marked',
        `${employee.name} on ${date}: ${status.toUpperCase()} (In: ${resolvedCheckIn || '--:--'}, Out: ${resolvedCheckOut || '--:--'}${calc.chargeableLateMinutes > 0 ? `, ${calc.chargeableLateMinutes}m late` : ''})${correctionReason ? ` — Reason: ${correctionReason}` : ''}`,
        oldSummary,
        newSummary,
        employee.departmentId
      );

      return { success: true };
    } catch (err: any) {
      // Roll back optimistic state so UI accurately reflects database failure
      setState((prev) => {
        const rolledBack = { ...prev.attendance };
        if (previousTargetRecord) {
          rolledBack[recordId] = previousTargetRecord;
        } else {
          delete rolledBack[recordId];
        }
        if (originalDate && originalDate !== date && sourceRecordId !== recordId) {
          if (previousSourceRecord) {
            rolledBack[sourceRecordId] = previousSourceRecord;
          } else {
            delete rolledBack[sourceRecordId];
          }
        }
        return {
          ...prev,
          attendance: rolledBack,
        };
      });

      return {
        success: false,
        error: extractReadableAttendanceError(err, 'Failed to save attendance record to database.'),
      };
    }
  };

  const markBatchAttendance = async (
    records: Array<{
      employeeId: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      checkOutTime?: string | null;
      manualLateMinutes?: number;
    }>,
    date: string
  ): Promise<{ success: boolean; count?: number; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Only the Owner can mark batch attendance.' };
    }
    const previousAttendance = state.attendance;
    const updatedMap = { ...state.attendance };
    const savedRecordsList: AttendanceRecord[] = [];
    let count = 0;

    records.forEach((item) => {
      const emp = state.employees.find((e) => e.id === item.employeeId);
      if (!emp) return;

      const dept = state.departments.find((d) => d.id === emp.departmentId);
      const validation = validateDepartmentAttendanceInput({
        employee: emp,
        status: item.status,
        checkInTime: item.checkInTime ?? null,
        manualLateMinutes: item.manualLateMinutes,
        settings: state.settings,
        departments: state.departments,
        departmentName: dept?.name,
        role: 'owner',
      });
      if (!validation.valid) return;

      const calc = calculateAttendanceRecordDeductions(
        emp,
        item.status,
        validation.effectiveCheckInTime,
        item.checkOutTime || null,
        state.settings,
        state.salaryRules,
        validation.effectiveLateMinutes ?? item.manualLateMinutes,
        dept?.name
      );

      const recordId = `${item.employeeId}_${date}`;
      const rec: AttendanceRecord = {
        id: recordId,
        employeeId: item.employeeId,
        departmentId: emp.departmentId,
        date,
        dayName: getDayOfWeekName(date),
        status: item.status,
        checkInTime: validation.effectiveCheckInTime,
        checkOutTime: item.checkOutTime || null,
        manualLateMinutes: validation.effectiveLateMinutes ?? item.manualLateMinutes,
        actualLateMinutes: calc.actualLateMinutes,
        chargeableLateMinutes: calc.chargeableLateMinutes,
        actualEarlyMinutes: calc.actualEarlyMinutes,
        chargeableEarlyMinutes: calc.chargeableEarlyMinutes,
        overtimeMinutes: calc.overtimeMinutes,
        lateDeduction: calc.lateDeduction,
        earlyDeduction: calc.earlyDeduction,
        absenceDeduction: calc.absenceDeduction,
        halfDayDeduction: calc.halfDayDeduction,
        unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
        totalDeduction: calc.totalDeduction,
        overtimeEarnings: calc.overtimeEarnings,
        deductionReason: calc.deductionReason,
        submittedByUid: currentUser?.uid,
        updatedAt: new Date().toISOString(),
        updatedBy: state.settings.ownerName || 'Owner',
      };
      updatedMap[recordId] = rec;
      savedRecordsList.push(rec);
      count++;
    });

    if (savedRecordsList.length === 0) {
      return { success: false, error: 'No valid unmarked records to save.' };
    }

    setState((prev) => ({
      ...prev,
      attendance: updatedMap,
    }));

    try {
      await saveBatchAttendanceToFirestore(savedRecordsList);
      addAuditLog('attendance', 'Batch Attendance Marked', `Marked attendance for ${count} employees on ${date}`);
      return { success: true, count };
    } catch (err: any) {
      setState((prev) => ({
        ...prev,
        attendance: previousAttendance,
      }));
      return {
        success: false,
        error: extractReadableAttendanceError(err, 'Failed to save batch attendance records to database.'),
      };
    }
  };

  /**
   * Department Admin attendance submission & editing for workers in their assigned department.
   * Supports correcting check-in/out times (including 2-5 min adjustments), status, and notes, with audit trail.
   */
  const submitDeptAdminAttendance = async (
    employeeId: string,
    date: string,
    status: AttendanceStatus,
    checkInTime: string | null = null,
    notes?: string,
    manualLateMinutes?: number,
    checkOutTime?: string | null,
    correctionReason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'dept_admin' || !assignedDepartmentId || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Department Admin permissions required.' };
    }

    const month = date.substring(0, 7);
    const lock = state.payrollLocks[month];
    if (lock && lock.status !== 'draft') {
      return { success: false, error: `Month ${month} payroll is finalized. Contact Owner for attendance adjustments.` };
    }

    const worker = state.employees.find(
      (e) =>
        e.id === employeeId &&
        e.departmentId === assignedDepartmentId &&
        e.staffType !== 'dept_admin'
    );
    if (!worker) {
      return { success: false, error: 'Worker does not belong to your assigned department.' };
    }

    const dept = state.departments.find((d) => d.id === assignedDepartmentId);
    const recordId = `${employeeId}_${date}`;
    const existing = state.attendance[recordId];
    const policy = getDepartmentAttendancePolicy(
      assignedDepartmentId,
      state.settings,
      state.departments,
      dept?.name
    );

    // Allow preserving an existing Owner-set non-Shujabad status (e.g. special_work) while adjusting times/notes
    const validationRole: 'owner' | 'dept_admin' =
      !policy.isShujabad &&
      existing &&
      existing.status === status &&
      !policy.deptAdminAllowedStatuses.includes(status)
        ? 'owner'
        : 'dept_admin';

    const validation = validateDepartmentAttendanceInput({
      employee: worker,
      status,
      checkInTime,
      manualLateMinutes,
      settings: state.settings,
      departments: state.departments,
      departmentName: dept?.name,
      role: validationRole,
    });
    if (!validation.valid) {
      return { success: false, error: validation.error || 'Invalid attendance status or check-in for your department.' };
    }

    const resolvedCheckIn = validation.effectiveCheckInTime;
    const resolvedManualLate = validation.effectiveLateMinutes ?? manualLateMinutes;
    const resolvedCheckOut =
      status === 'absent' ||
      status === 'paid_leave' ||
      status === 'unpaid_leave' ||
      status === 'weekly_off' ||
      status === 'holiday'
        ? null
        : checkOutTime !== undefined
        ? checkOutTime
        : existing?.checkOutTime ?? null;

    const calc = calculateAttendanceRecordDeductions(
      worker,
      status,
      resolvedCheckIn,
      resolvedCheckOut,
      state.settings,
      state.salaryRules,
      resolvedManualLate,
      dept?.name
    );

    const resolvedNotes = notes !== undefined ? notes : existing?.notes || '';
    const now = new Date().toISOString();
    const adminLabel = `Dept Admin (@${currentUser.username})`;
    const hasExisting = Boolean(existing && existing.status !== 'not_marked');
    const isModified =
      hasExisting &&
      (existing!.status !== status ||
        (existing!.checkInTime || null) !== resolvedCheckIn ||
        (existing!.checkOutTime || null) !== resolvedCheckOut ||
        (existing!.notes || '') !== resolvedNotes ||
        (existing!.manualLateMinutes ?? 0) !== (resolvedManualLate ?? 0));

    const newSummary = formatAttendanceAuditSummary({
      date,
      status,
      checkInTime: resolvedCheckIn,
      checkOutTime: resolvedCheckOut,
      notes: resolvedNotes,
    });
    const oldSummary = hasExisting
      ? formatAttendanceAuditSummary({
          date: existing!.date,
          status: existing!.status,
          checkInTime: existing!.checkInTime,
          checkOutTime: existing!.checkOutTime,
          notes: existing!.notes,
        })
      : undefined;

    const prevHistory = existing?.editHistory || [];
    const editEntry: AttendanceEditEntry | null =
      isModified && oldSummary
        ? {
            editedAt: now,
            editedBy: adminLabel,
            editedByUid: currentUser.uid,
            editedByRole: 'dept_admin',
            reason: correctionReason?.trim() || 'Edited by Department Admin',
            oldValue: oldSummary,
            newValue: newSummary,
          }
        : null;

    const newRecord: AttendanceRecord = {
      id: recordId,
      employeeId,
      departmentId: assignedDepartmentId,
      date,
      dayName: getDayOfWeekName(date),
      status,
      checkInTime: resolvedCheckIn,
      checkOutTime: resolvedCheckOut,
      manualLateMinutes: status === 'late' ? resolvedManualLate : undefined,
      actualLateMinutes: calc.actualLateMinutes,
      chargeableLateMinutes: calc.chargeableLateMinutes,
      actualEarlyMinutes: calc.actualEarlyMinutes,
      chargeableEarlyMinutes: calc.chargeableEarlyMinutes,
      overtimeMinutes: calc.overtimeMinutes,
      lateDeduction: calc.lateDeduction,
      earlyDeduction: calc.earlyDeduction,
      absenceDeduction: calc.absenceDeduction,
      halfDayDeduction: calc.halfDayDeduction,
      unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
      totalDeduction: calc.totalDeduction,
      overtimeEarnings: calc.overtimeEarnings,
      deductionReason: calc.deductionReason,
      notes: resolvedNotes,
      isCorrected: isModified || Boolean(existing?.isCorrected),
      correctionReason:
        correctionReason?.trim() ||
        (isModified ? 'Updated by Department Admin' : existing?.correctionReason),
      submittedByUid: existing?.submittedByUid || currentUser.uid,
      lastEditedBy: isModified ? adminLabel : existing?.lastEditedBy,
      lastEditedByUid: isModified ? currentUser.uid : existing?.lastEditedByUid,
      lastEditedByRole: isModified ? 'dept_admin' : existing?.lastEditedByRole,
      lastEditedAt: isModified ? now : existing?.lastEditedAt,
      editHistory: editEntry ? [editEntry, ...prevHistory].slice(0, 25) : prevHistory,
      updatedAt: now,
      updatedBy: adminLabel,
    };

    try {
      await submitWorkerAttendanceByDeptAdmin(newRecord);
      setState((prev) => ({
        ...prev,
        attendance: {
          ...prev.attendance,
          [recordId]: newRecord,
        },
      }));
      addAuditLog(
        'attendance',
        isModified ? 'Attendance Edited (Dept Admin)' : 'Attendance Marked (Dept Admin)',
        `${worker.name} on ${date}: ${status.toUpperCase()} (In: ${resolvedCheckIn || '--:--'}, Out: ${resolvedCheckOut || '--:--'})${correctionReason ? ` — Reason: ${correctionReason}` : ''}`,
        oldSummary,
        newSummary,
        assignedDepartmentId
      );
      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: extractReadableAttendanceError(err, 'Failed to save attendance record.'),
      };
    }
  };

  /**
   * Department Admin Batch CREATE-ONLY attendance submission for selected workers in their own department.
   */
  const submitBatchDeptAdminAttendance = async (
    entries: Array<{
      employeeId: string;
      status: AttendanceStatus;
      checkInTime?: string | null;
      notes?: string;
      manualLateMinutes?: number;
    }>,
    date: string
  ): Promise<{ success: boolean; submittedCount?: number; error?: string }> => {
    if (userRole !== 'dept_admin' || !assignedDepartmentId || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Department Admin permissions required.' };
    }
    if (!entries || entries.length === 0) {
      return { success: false, error: 'Please select at least one worker to submit attendance.' };
    }

    const month = date.substring(0, 7);
    const lock = state.payrollLocks[month];
    if (lock && lock.status !== 'draft') {
      return { success: false, error: `Month ${month} payroll is finalized. Contact Owner for attendance adjustments.` };
    }

    const dept = state.departments.find((d) => d.id === assignedDepartmentId);
    const recordsToCreate: AttendanceRecord[] = [];
    const now = new Date().toISOString();

    for (const entry of entries) {
      const worker = state.employees.find(
        (e) => e.id === entry.employeeId && e.departmentId === assignedDepartmentId
      );
      if (!worker) {
        return {
          success: false,
          error: `Worker ${entry.employeeId} does not belong to your assigned department.`,
        };
      }

      const recordId = `${entry.employeeId}_${date}`;
      const existing = state.attendance[recordId];
      if (existing && existing.status !== 'not_marked') {
        return {
          success: false,
          error: `${worker.name}'s attendance on ${date} is already submitted and locked (Owner Only to edit).`,
        };
      }

      const validation = validateDepartmentAttendanceInput({
        employee: worker,
        status: entry.status,
        checkInTime: entry.checkInTime ?? null,
        manualLateMinutes: entry.manualLateMinutes,
        settings: state.settings,
        departments: state.departments,
        departmentName: dept?.name,
        role: 'dept_admin',
      });
      if (!validation.valid) {
        return {
          success: false,
          error: `${worker.name}: ${validation.error}`,
        };
      }

      const resolvedCheckIn = validation.effectiveCheckInTime;
      const resolvedManualLate = validation.effectiveLateMinutes ?? entry.manualLateMinutes;
      const calc = calculateAttendanceRecordDeductions(
        worker,
        entry.status,
        resolvedCheckIn,
        null,
        state.settings,
        state.salaryRules,
        resolvedManualLate,
        dept?.name
      );

      recordsToCreate.push({
        id: recordId,
        employeeId: entry.employeeId,
        departmentId: assignedDepartmentId,
        date,
        dayName: getDayOfWeekName(date),
        status: entry.status,
        checkInTime: resolvedCheckIn,
        checkOutTime: null,
        manualLateMinutes: resolvedManualLate,
        actualLateMinutes: calc.actualLateMinutes,
        chargeableLateMinutes: calc.chargeableLateMinutes,
        actualEarlyMinutes: 0,
        chargeableEarlyMinutes: 0,
        overtimeMinutes: 0,
        lateDeduction: calc.lateDeduction,
        earlyDeduction: 0,
        absenceDeduction: calc.absenceDeduction,
        halfDayDeduction: calc.halfDayDeduction,
        unpaidLeaveDeduction: calc.unpaidLeaveDeduction,
        totalDeduction: calc.totalDeduction,
        overtimeEarnings: 0,
        deductionReason: calc.deductionReason,
        notes: entry.notes || '',
        submittedByUid: currentUser.uid,
        updatedAt: now,
        updatedBy: `Dept Admin (@${currentUser.username})`,
      });
    }

    try {
      await submitBatchWorkerAttendanceByDeptAdmin(recordsToCreate);
      setState((prev) => {
        const nextAttendance = { ...prev.attendance };
        recordsToCreate.forEach((rec) => {
          nextAttendance[rec.id] = rec;
        });
        return {
          ...prev,
          attendance: nextAttendance,
        };
      });
      return { success: true, submittedCount: recordsToCreate.length };
    } catch (err: any) {
      return {
        success: false,
        error: extractReadableAttendanceError(err, 'Failed to submit batch attendance records.'),
      };
    }
  };

  /**
   * Owner-Only Manual Monthly Attendance Reset + Archive:
   * - Archives the selected month's attendance records, worked hours, overtime, late minutes & deductions.
   * - Deletes ONLY that month's attendance records and month-scoped special working dates.
   * - Preserves all employees, admins, accounts, roles, departments, salaries, monthlyMinutes, adjustments, and other months.
   */
  const resetMonthlyAttendance = async (
    targetMonth: string,
    reason?: string
  ): Promise<{
    success: boolean;
    deletedCount?: number;
    archiveId?: string;
    error?: string;
  }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only the Business Owner can reset monthly attendance.' };
    }
    if (!/^\d{4}-\d{2}$/.test(targetMonth)) {
      return { success: false, error: 'Invalid attendance month format. Expected YYYY-MM.' };
    }

    const monthLock = state.payrollLocks?.[targetMonth];
    if (monthLock && (monthLock.isFinalized || monthLock.status !== 'draft')) {
      return {
        success: false,
        error: `Payroll for ${targetMonth} is finalized (${monthLock.status}). Reopen the month in Payroll Console before resetting its attendance.`,
      };
    }

    const { removedRecords } = filterOutMonthAttendanceRecords(
      state.attendance,
      targetMonth
    );
    const { remaining: remainingSpecialDates, clearedDates } = filterOutMonthSpecialWorkingDates(
      state.specialWorkingDates,
      targetMonth
    );

    const ownerDisplayName = state.settings.ownerName || currentUser.username || 'Owner';

    try {
      const { archiveDoc, deletedIds } = await archiveAndResetMonthlyAttendanceInFirestore({
        targetMonth,
        archivedBy: ownerDisplayName,
        archivedByUid: currentUser.uid,
        reason,
        localMonthRecords: removedRecords,
        employees: state.employees,
        departments: state.departments,
        nextSpecialWorkingDates: remainingSpecialDates,
        specialWorkingDatesCleared: clearedDates,
      });

      const deletedIdSet = new Set(deletedIds);
      const prefix = `${targetMonth}-`;

      setState((prev) => {
        const nextAtt: Record<string, AttendanceRecord> = {};
        Object.entries(prev.attendance).forEach(([k, rec]) => {
          if (!rec) return;
          const matchesMonth = rec.date?.startsWith(prefix);
          const inDeletedSet = deletedIdSet.has(rec.id || k);
          if (!matchesMonth && !inDeletedSet) {
            nextAtt[k] = rec;
          }
        });

        const { remaining: nextSpecial } = filterOutMonthSpecialWorkingDates(
          prev.specialWorkingDates,
          targetMonth
        );

        const nextState: AppStateData = {
          ...prev,
          attendance: nextAtt,
          specialWorkingDates: nextSpecial,
          attendanceArchives: {
            ...(prev.attendanceArchives || {}),
            [archiveDoc.id]: archiveDoc,
          },
        };
        saveAppState(nextState);
        return nextState;
      });

      addAuditLog(
        'attendance',
        'Monthly Attendance Reset',
        `Owner archived & reset ${deletedIds.length} attendance record(s) for ${targetMonth} (Archive ID: ${archiveDoc.id})${reason?.trim() ? ` — Reason: ${reason.trim()}` : ''}`,
        `${deletedIds.length} attendance records`,
        `0 attendance records (Archived cleanly to ${archiveDoc.id})`
      );

      return {
        success: true,
        deletedCount: deletedIds.length,
        archiveId: archiveDoc.id,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to archive and reset monthly attendance.',
      };
    }
  };

  /**
   * Owner-Only Safe Global Test Attendance Reset ("Reset All Attendance"):
   * - Archives all existing marked attendance records across all dates/months by YYYY-MM month before deletion.
   * - Clears ONLY attendance records (`attendance`) and attendance-specific date overrides (`specialWorkingDates`).
   * - Resets all derived attendance counts, hours, overtime, late minutes, and deductions to zero.
   * - NEVER deletes or modifies employees, admins, owner, accounts, permissions, departments, salaries, payments, adjustments, monthlyMinutes, staffTargets, or settings.
   */
  const resetAllAttendance = async (
    reason?: string
  ): Promise<{
    success: boolean;
    deletedCount?: number;
    archivedMonths?: string[];
    archiveIds?: string[];
    error?: string;
  }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return {
        success: false,
        error: 'Unauthorized: Only the Business Owner can reset all attendance.',
      };
    }

    const ownerDisplayName = state.settings.ownerName || currentUser.username || 'Owner';

    try {
      const { archiveDocs, deletedIds, archivedMonths } =
        await archiveAndResetAllAttendanceInFirestore({
          archivedBy: ownerDisplayName,
          archivedByUid: currentUser.uid,
          reason,
          localAttendanceMap: state.attendance,
          localSpecialWorkingDates: state.specialWorkingDates,
          employees: state.employees,
          departments: state.departments,
          fallbackMonth: selectedMonth,
        });

      const archiveMapToAdd: Record<string, AttendanceArchiveDoc> = {};
      archiveDocs.forEach((docItem) => {
        archiveMapToAdd[docItem.id] = docItem;
      });

      setState((prev) => {
        const nextState: AppStateData = {
          ...prev,
          attendance: {},
          specialWorkingDates: {},
          attendanceArchives: {
            ...(prev.attendanceArchives || {}),
            ...archiveMapToAdd,
          },
        };
        saveAppState(nextState);
        return nextState;
      });

      const archiveIdList = archiveDocs.map((a) => a.id);
      addAuditLog(
        'attendance',
        'Reset All Test Attendance',
        `Owner archived & cleared all ${deletedIds.length} attendance record(s) across ${archivedMonths.length} month(s)${archiveIdList.length > 0 ? ` (Backup Archive IDs: ${archiveIdList.join(', ')})` : ''}${reason?.trim() ? ` — Reason: ${reason.trim()}` : ''}`,
        `${deletedIds.length} attendance records`,
        `0 attendance records across all dates/months`
      );

      return {
        success: true,
        deletedCount: deletedIds.length,
        archivedMonths,
        archiveIds: archiveIdList,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to archive and reset all attendance.',
      };
    }
  };

  /**
   * STAGE 1 ONLY (SAFE — ZERO DELETIONS):
   * Builds, sanitizes, validates (zero undefined fields), writes & server-verifies
   * Previous Testing Period archives in Firestore without modifying or deleting any test data.
   * Retries reuse matching archives cleanly to prevent duplicates.
   */
  const verifyAndCreateTestResetArchives = async (params?: {
    targetNewMonth?: string;
    reason?: string;
  }): Promise<{
    success: boolean;
    error?: string;
    attendanceArchiveIds?: string[];
    payrollArchiveId?: string;
    createdCount?: number;
    reusedCount?: number;
    archivedMonths?: string[];
    preservedPaymentsCount?: number;
    preservedPaymentsTotal?: number;
  }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return {
        success: false,
        error: 'Unauthorized: Only the Business Owner can create test reset archives.',
      };
    }

    const targetNewMonth = params?.targetNewMonth || '2026-12';
    if (!/^\d{4}-\d{2}$/.test(targetNewMonth)) {
      return {
        success: false,
        error: 'Invalid target start month format. Expected YYYY-MM.',
      };
    }

    const ownerDisplayName = state.settings.ownerName || currentUser.username || 'Owner';
    const cleanReason = params?.reason?.trim();

    try {
      const stageResult = await verifyAndCreateCompleteTestArchivesInFirestore({
        targetNewMonth,
        archivedBy: ownerDisplayName,
        archivedByUid: currentUser.uid,
        reason: cleanReason,
        localState: state,
      });

      const attendanceArchiveMapToAdd: Record<string, AttendanceArchiveDoc> = {};
      stageResult.attendanceArchiveDocs.forEach((docItem) => {
        attendanceArchiveMapToAdd[docItem.id] = docItem;
      });

      setState((prev) => {
        const nextState: AppStateData = {
          ...prev,
          attendanceArchives: {
            ...(prev.attendanceArchives || {}),
            ...attendanceArchiveMapToAdd,
          },
          payrollArchives: {
            ...(prev.payrollArchives || {}),
            [stageResult.payrollArchiveDoc.id]: stageResult.payrollArchiveDoc,
          },
        };
        saveAppState(nextState);
        return nextState;
      });

      return {
        success: true,
        attendanceArchiveIds: stageResult.attendanceArchiveDocs.map((a) => a.id),
        payrollArchiveId: stageResult.payrollArchiveDoc.id,
        createdCount: stageResult.createdCount,
        reusedCount: stageResult.reusedCount,
        archivedMonths: stageResult.archivedMonths,
        preservedPaymentsCount: stageResult.preservedPaymentsCount,
        preservedPaymentsTotal: stageResult.preservedPaymentsTotal,
      };
    } catch (err: any) {
      const rawMsg = err?.message || 'Archive verification failed. No attendance or payroll data was modified.';
      let friendlyMsg = rawMsg;
      if (typeof rawMsg === 'string' && rawMsg.startsWith('{') && rawMsg.includes('operationType')) {
        try {
          const parsed = JSON.parse(rawMsg);
          friendlyMsg = `Firestore access error at ${parsed.path || 'archives'}: ${parsed.error || 'Permission denied'}. No data was reset.`;
        } catch {
          // keep original message
        }
      }
      return {
        success: false,
        error: friendlyMsg,
      };
    }
  };

  /**
   * COMPLETE OWNER-ONLY TEST DATA RESET:
   * - Archives ALL test attendance (`attendanceArchives`) AND test payroll calculations (`payrollArchives`)
   *   labeled "Previous Testing Period" and verifies archives exist on server before deletion.
   * - Clears ONLY test attendance & test payroll calculation collections.
   * - Sets active cycle month to December 2026 (`2026-12`) so all calculations start fresh at zero.
   * - NEVER deletes or modifies actual salaryPayments transactions, employees, admins, owner,
   *   departments, staffTargets, youtubeConfigs, salaryRules, or audit logs.
   */
  const resetCompleteTestData = async (params?: {
    targetNewMonth?: string;
    reason?: string;
  }): Promise<{
    success: boolean;
    error?: string;
    targetNewMonth?: string;
    attendanceDeletedCount?: number;
    payrollClearedCount?: number;
    attendanceArchiveIds?: string[];
    payrollArchiveId?: string;
    preservedPaymentsCount?: number;
    preservedPaymentsTotal?: number;
    archivedMonths?: string[];
    deletedCountsByCollection?: Record<string, number>;
    verification?: CompleteTestResetVerification;
  }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return {
        success: false,
        error: 'Unauthorized: Only the Business Owner can perform a complete test data reset.',
      };
    }

    const targetNewMonth = params?.targetNewMonth || '2026-12';
    if (!/^\d{4}-\d{2}$/.test(targetNewMonth)) {
      return {
        success: false,
        error: 'Invalid target start month format. Expected YYYY-MM.',
      };
    }

    const ownerDisplayName = state.settings.ownerName || currentUser.username || 'Owner';
    const cleanReason = params?.reason?.trim();

    try {
      const result = await archiveAndResetCompleteTestDataInFirestore({
        targetNewMonth,
        archivedBy: ownerDisplayName,
        archivedByUid: currentUser.uid,
        reason: cleanReason,
        localState: state,
      });

      const attendanceArchiveMapToAdd: Record<string, AttendanceArchiveDoc> = {};
      result.attendanceArchiveDocs.forEach((docItem) => {
        attendanceArchiveMapToAdd[docItem.id] = docItem;
      });

      setState((prev) => {
        const nextState: AppStateData = {
          ...prev,
          // Cleared testing collections (started fresh at zero)
          attendance: {},
          specialWorkingDates: {},
          adjustments: [],
          monthlyMinutes: {},
          youtubeProduction: {},
          payrollLocks: {},
          payrollSnapshots: {},
          employeeSnapshots: {},
          salaryChangeRequests: [],
          salaryRequestNotes: {},
          // Added immutable backup archives ("Previous Testing Period")
          attendanceArchives: {
            ...(prev.attendanceArchives || {}),
            ...attendanceArchiveMapToAdd,
          },
          payrollArchives: {
            ...(prev.payrollArchives || {}),
            [result.payrollArchiveDoc.id]: result.payrollArchiveDoc,
          },
          // Updated active cycle month cleanly without touching other office settings
          settings: {
            ...prev.settings,
            activeCycleMonth: targetNewMonth,
            lastTestResetAt: result.lastTestResetAt,
          },
        };
        saveAppState(nextState);
        return nextState;
      });

      setSelectedMonth(targetNewMonth);
      setSelectedDate(`${targetNewMonth}-01`);

      const attendanceDeletedCount = result.deletedCountsByCollection.attendance || 0;
      const payrollClearedCount = Math.max(
        0,
        result.totalDeletedCount - attendanceDeletedCount
      );
      const attendanceArchiveIds = result.attendanceArchiveDocs.map((a) => a.id);

      addAuditLog(
        'settings',
        `Complete Test Data Reset -> ${targetNewMonth}`,
        `Owner archived Previous Testing Period (Attendance Archives: ${attendanceArchiveIds.length}, Payroll Archive: ${result.payrollArchiveDoc.id}), cleared ${attendanceDeletedCount} attendance record(s) and ${payrollClearedCount} test payroll entries, preserved ${result.preservedPaymentsCount} payment transaction(s) (PKR ${result.preservedPaymentsTotal}), and activated fresh cycle ${targetNewMonth}${cleanReason ? ` — Reason: ${cleanReason}` : ''}`,
        `${result.totalDeletedCount} test documents across ${result.archivedMonths.length} month(s)`,
        `0 test records; Active Cycle: ${targetNewMonth}`
      );

      await recordSalaryAuditLog({
        action: `Complete Test Data Reset (${targetNewMonth} Fresh Cycle)`,
        employeeId: 'SYSTEM',
        employeeName: 'Company-Wide Payroll',
        month: targetNewMonth,
        oldValue: `Test cycle archived (${result.archivedMonths.join(', ') || 'none'})`,
        newValue: `Fresh cycle ${targetNewMonth} initialized at zero (Preserved payments: ${result.preservedPaymentsCount})`,
        reason: cleanReason || 'Previous Testing Period cleared to start fresh from December 2026',
      });

      return {
        success: true,
        targetNewMonth,
        attendanceDeletedCount,
        payrollClearedCount,
        attendanceArchiveIds,
        payrollArchiveId: result.payrollArchiveDoc.id,
        preservedPaymentsCount: result.preservedPaymentsCount,
        preservedPaymentsTotal: result.preservedPaymentsTotal,
        archivedMonths: result.archivedMonths,
        deletedCountsByCollection: result.deletedCountsByCollection,
        verification: result.verification,
      };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Failed to execute complete test data reset.',
      };
    }
  };

  /**
   * Department Admin Worker Onboarding (Strict: own department only, role 'employee', zero salary set until Owner configures).
   */
  const createWorkerByDeptAdmin = async (params: {
    name: string;
    username: string;
    password: string;
    departmentId?: string;
    photoUrl?: string;
    joiningDate?: string;
    shiftStartTime?: string;
    shiftEndTime?: string;
    phone?: string;
  }): Promise<{ success: boolean; error?: string; employeeId?: string }> => {
    if (!isMiniAdmin || !canAddStaff) {
      return { success: false, error: 'Unauthorized: Owner has not enabled Add New Staff permission for your account.' };
    }
    const requestedDept = (params.departmentId || '').trim();
    const targetDeptId = requestedDept || activeAssignedDeptIds[0] || '';
    const targetPrimary = targetDeptId === 'dept-facebook' ? 'dept-youtube' : targetDeptId;
    if (!targetDeptId || !activeAssignedDeptIds.includes(targetPrimary)) {
      return { success: false, error: 'Unauthorized: Selected department is not assigned to your account.' };
    }
    const cleanName = params.name.trim();
    const cleanUsername = params.username.trim().toLowerCase();
    const cleanPass = params.password.trim();

    if (!cleanName) {
      return { success: false, error: 'Worker full name is required.' };
    }
    if (cleanUsername.length < 3 || !/^[a-z0-9_.]+$/.test(cleanUsername)) {
      return { success: false, error: 'Username must be at least 3 characters (letters, numbers, dots, underscores).' };
    }
    if (cleanUsername === 'owner' || cleanUsername === 'admin') {
      return { success: false, error: 'Reserved username cannot be used.' };
    }
    if (cleanPass.length < 6) {
      return { success: false, error: 'Password must be at least 6 characters.' };
    }

    const dept = state.departments.find((d) => d.id === targetDeptId);
    const deptCode = dept?.code || 'WRK';
    const workerId = `DES-${deptCode}-${Date.now().toString().slice(-5)}`;
    const now = new Date().toISOString();
    const deptPolicy = getDepartmentAttendancePolicy(
      targetDeptId,
      state.settings,
      state.departments,
      dept?.name
    );

    try {
      const workerStub: Employee = {
        id: workerId,
        name: cleanName,
        departmentId: targetDeptId,
        staffType: 'worker',
        monthlySalary: 0, // Strict RBAC: Mini Admin never enters or sees salary
        photoUrl: params.photoUrl || '',
        joiningDate: params.joiningDate || getTodayDateString(),
        shiftStartTime: deptPolicy.isShujabad
          ? deptPolicy.officialShiftStart
          : params.shiftStartTime || deptPolicy.officialShiftStart,
        shiftEndTime: deptPolicy.isShujabad
          ? deptPolicy.officialShiftEnd
          : params.shiftEndTime || deptPolicy.officialShiftEnd,
        dailyWorkingHours: deptPolicy.dailyWorkingHours,
        workingDaysPerWeek: deptPolicy.workingDaysPerWeek,
        status: 'active',
        contact: {
          paymentMethod: 'Bank Transfer',
          phone: params.phone?.trim() || '',
        },
        loginAccountStatus: 'active',
        linkedUsername: cleanUsername,
        canViewSalary: true,
        createdAt: now,
        updatedAt: now,
      };

      await createWorkerByDeptAdminInFirestore(workerStub);
      const userAccount = await createWorkerUserAuthByDeptAdmin(workerId, cleanUsername, cleanPass);

      const syncedWorker: Employee = {
        ...workerStub,
        linkedUid: userAccount.uid,
      };

      setState((prev) => ({
        ...prev,
        employees: [...prev.employees, syncedWorker],
      }));

      return { success: true, employeeId: workerId };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to create worker account.' };
    }
  };

  const toggleSpecialWorkingDay = (date: string) => {
    if (userRole !== 'owner') return;
    const currentMap = { ...(state.specialWorkingDates || {}) };
    const isCurrentlySpecial = !!currentMap[date];
    if (isCurrentlySpecial) {
      delete currentMap[date];
    } else {
      currentMap[date] = true;
    }

    setState((prev) => ({
      ...prev,
      specialWorkingDates: currentMap,
    }));

    saveSpecialWorkingDatesToFirestore(currentMap).catch((err) =>
      console.warn('Failed to save special working dates to Firestore:', err)
    );

    addAuditLog(
      'attendance',
      'Special Working Day Toggled',
      `Date ${date} (${getDayOfWeekName(date)}) was updated by owner`
    );
  };

  // SALARY ADJUSTMENTS (OWNER ONLY)
  const addSalaryAdjustment = (adj: {
    employeeId: string;
    date: string;
    month: string;
    type: AdjustmentType;
    amount: number;
    description: string;
    paymentMethod: PaymentMethod;
  }) => {
    if (userRole !== 'owner') return;
    const numAmount = parseFloat(String(adj.amount));
    if (isNaN(numAmount) || numAmount < 1) {
      return;
    }
    const cleanAmount = Math.round(numAmount * 100) / 100;
    const emp = state.employees.find((e) => e.id === adj.employeeId);
    const newAdj: SalaryAdjustment = {
      id: `adj-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      ...adj,
      departmentId: emp?.departmentId,
      amount: cleanAmount,
      status: 'active',
      createdAt: new Date().toISOString(),
      createdBy: state.settings.ownerName || 'Owner',
    };

    setState((prev) => ({
      ...prev,
      adjustments: [newAdj, ...prev.adjustments],
    }));

    saveSalaryAdjustmentToFirestore(newAdj).catch((err) =>
      console.warn('Failed to sync adjustment to Firestore:', err)
    );

    recordSalaryAuditLog({
      action: `Salary ${adj.type.toUpperCase()} Added`,
      employeeId: adj.employeeId,
      employeeName: emp?.name,
      month: adj.month,
      oldValue: 'Rs. 0',
      newValue: `Rs. ${cleanAmount.toLocaleString()} (${adj.type})`,
      reason: adj.description,
    });

    addAuditLog(
      'advance',
      `Salary ${adj.type.toUpperCase()}`,
      `Recorded ${adj.type} of Rs. ${cleanAmount.toLocaleString()} for ${emp ? emp.name : adj.employeeId}: "${adj.description}"`
    );
  };

  const deleteSalaryAdjustment = (id: string) => {
    if (userRole !== 'owner') return;
    const target = state.adjustments.find((a) => a.id === id);
    if (!target) return;
    const emp = state.employees.find((e) => e.id === target.employeeId);

    setState((prev) => ({
      ...prev,
      adjustments: prev.adjustments.filter((a) => a.id !== id),
    }));

    deleteSalaryAdjustmentFromFirestore(id).catch((err) =>
      console.warn('Failed to delete adjustment from Firestore:', err)
    );

    recordSalaryAuditLog({
      action: `Salary ${target.type.toUpperCase()} Deleted`,
      employeeId: target.employeeId,
      employeeName: emp?.name,
      month: target.month,
      oldValue: `Rs. ${target.amount.toLocaleString()} (${target.description})`,
      newValue: 'Deleted',
      reason: 'Removed by Owner',
    });

    addAuditLog('advance', 'Adjustment Cancelled', `Removed adjustment ${id} (Rs. ${target.amount})`);
  };

  // ==========================================
  // STRICT OWNER-ONLY SALARY MANAGEMENT ACTIONS
  // ==========================================

  const setWorkerMonthlySalary = async (
    employeeId: string,
    newSalary: number,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Owner can edit worker salaries.' };
    }
    const cleanSalary = Math.round(Number(newSalary));
    if (isNaN(cleanSalary) || cleanSalary <= 0) {
      return { success: false, error: 'Monthly salary must be greater than PKR 0.' };
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Worker record not found.' };
    }

    const oldSalary = emp.monthlySalary;
    const updatedEmp: Employee = {
      ...emp,
      monthlySalary: cleanSalary,
      updatedAt: new Date().toISOString(),
    };

    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === employeeId ? updatedEmp : e)),
    }));

    try {
      await saveEmployeeToFirestore(updatedEmp);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save salary in Firestore.' };
    }

    await recordSalaryAuditLog({
      action: 'Monthly Salary Updated',
      employeeId: emp.id,
      employeeName: emp.name,
      oldValue: `Rs. ${oldSalary.toLocaleString()}`,
      newValue: `Rs. ${cleanSalary.toLocaleString()}`,
      reason: reason || 'Direct salary update by Owner',
    });

    addAuditLog(
      'salary',
      'Salary Updated',
      `Owner updated monthly salary for ${emp.name} (${emp.id})`,
      `Rs. ${oldSalary.toLocaleString()}`,
      `Rs. ${cleanSalary.toLocaleString()}`
    );

    return { success: true };
  };

  const adjustWorkerSalary = async (
    employeeId: string,
    mode: 'increase' | 'decrease',
    value: number,
    isPercent: boolean,
    reason?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Owner can increase or decrease salaries.' };
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Worker record not found.' };
    }
    const numericVal = Number(value);
    if (isNaN(numericVal) || numericVal <= 0) {
      return { success: false, error: 'Adjustment amount or percentage must be greater than 0.' };
    }

    const delta = isPercent ? Math.round((emp.monthlySalary * numericVal) / 100) : Math.round(numericVal);
    const nextSalary = mode === 'increase' ? emp.monthlySalary + delta : emp.monthlySalary - delta;

    if (nextSalary <= 0) {
      return { success: false, error: 'Resulting salary cannot be zero or negative.' };
    }

    const label = `${mode === 'increase' ? '+' : '-'}${isPercent ? `${numericVal}%` : `Rs. ${delta.toLocaleString()}`}`;
    return setWorkerMonthlySalary(
      employeeId,
      nextSalary,
      reason ? `${label}: ${reason}` : `Salary ${mode} (${label}) by Owner`
    );
  };

  const recordSalaryPayment = async (payment: {
    employeeId: string;
    month: string;
    paidAmount: number;
    status: SalaryPaymentStatus;
    paymentDate: string;
    paymentMethod: PaymentMethod;
    referenceNumber?: string;
    notes?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only the Owner can record salary payments.' };
    }
    const emp = state.employees.find((e) => e.id === payment.employeeId);
    if (!emp) {
      return { success: false, error: 'Worker record not found.' };
    }
    const cleanPaid = Math.round(Number(payment.paidAmount) * 100) / 100;
    if (isNaN(cleanPaid) || cleanPaid < 0) {
      return { success: false, error: 'Payment amount cannot be negative.' };
    }
    if (payment.status === 'paid' && cleanPaid <= 0) {
      return { success: false, error: 'Paid amount must be greater than PKR 0 when marking Paid.' };
    }

    const dept = state.departments.find((d) => d.id === emp.departmentId);
    const empIsShujabad = isShujabadDepartment(emp.departmentId, dept?.name, state.departments);
    const monthDatesForEmp = getDatesForMonth(payment.month);
    const recsForEmp = monthDatesForEmp.map((date) => {
      const rec = state.attendance[`${emp.id}_${date}`];
      if (rec) return rec;
      const isWknd = !empIsShujabad && isWeekendDay(date) && !state.specialWorkingDates?.[date];
      return {
        id: `${emp.id}_${date}`,
        employeeId: emp.id,
        departmentId: emp.departmentId,
        date,
        status: (isWknd ? 'weekly_off' : 'not_marked') as AttendanceStatus,
        checkInTime: null,
        checkOutTime: null,
        actualLateMinutes: 0,
        chargeableLateMinutes: 0,
        actualEarlyMinutes: 0,
        chargeableEarlyMinutes: 0,
        overtimeMinutes: 0,
        lateDeduction: 0,
        earlyDeduction: 0,
        absenceDeduction: 0,
        halfDayDeduction: 0,
        unpaidLeaveDeduction: 0,
        totalDeduction: 0,
        overtimeEarnings: 0,
        updatedAt: '',
        updatedBy: '',
      };
    });
    const summary = calculateMonthlyEmployeePayroll(
      emp,
      payment.month,
      recsForEmp,
      state.adjustments,
      state.settings,
      dept?.name || 'Department',
      state.specialWorkingDates,
      state.youtubeProduction,
      state.youtubeConfigs,
      {
        salaryRules: state.salaryRules,
        staffTargets: state.staffTargets,
        monthlyMinutes: state.monthlyMinutes,
        payrollLocks: state.payrollLocks,
        employeeSnapshots: state.employeeSnapshots,
        salaryPayments: state.salaryPayments,
      }
    );

    const now = new Date().toISOString();
    const newPayment: SalaryPayment = {
      id: `pay-${emp.id}-${payment.month}-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      departmentId: emp.departmentId,
      month: payment.month,
      grossSalary: summary.grossSalary,
      netPayable: summary.netPayableSalary,
      paidAmount: cleanPaid,
      status: payment.status,
      paymentDate: payment.paymentDate || getTodayDateString(),
      paymentMethod: payment.paymentMethod,
      referenceNumber: payment.referenceNumber?.trim() || '',
      notes: payment.notes?.trim() || '',
      recordedBy: state.settings.ownerName || 'Owner',
      recordedByUid: currentUser.uid,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      salaryPayments: [newPayment, ...(prev.salaryPayments || [])],
    }));

    try {
      await saveSalaryPaymentToFirestore(newPayment);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save salary payment to Firestore.' };
    }

    await recordSalaryAuditLog({
      action: 'Salary Payment Recorded',
      employeeId: emp.id,
      employeeName: emp.name,
      month: payment.month,
      oldValue: 'Pending',
      newValue: `${payment.status.toUpperCase()} - Rs. ${cleanPaid.toLocaleString()} (${payment.paymentMethod})`,
      reason: payment.notes || 'Recorded by Owner',
    });

    addAuditLog(
      'salary',
      'Salary Payment Recorded',
      `Owner recorded ${payment.status.toUpperCase()} payment of Rs. ${cleanPaid.toLocaleString()} for ${emp.name} (${payment.month})`
    );

    return { success: true };
  };

  const markWorkerSalaryPaidStatus = async (
    employeeId: string,
    month: string,
    status: SalaryPaymentStatus,
    paymentMethod?: PaymentMethod,
    notes?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only the Owner can mark salaries as paid or unpaid.' };
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Worker not found.' };
    }

    const existingPayments = (state.salaryPayments || []).filter(
      (p) => p.employeeId === employeeId && p.month === month
    );

    if (status === 'unpaid') {
      // Update any paid records for this worker+month to unpaid with paidAmount 0
      const now = new Date().toISOString();
      const updatedList = existingPayments.map((p) => ({
        ...p,
        status: 'unpaid' as SalaryPaymentStatus,
        paidAmount: 0,
        notes: notes || 'Marked Unpaid by Owner',
        updatedAt: now,
      }));

      if (updatedList.length > 0) {
        setState((prev) => ({
          ...prev,
          salaryPayments: (prev.salaryPayments || []).map((p) => {
            const match = updatedList.find((u) => u.id === p.id);
            return match || p;
          }),
        }));
        for (const u of updatedList) {
          await saveSalaryPaymentToFirestore(u);
        }
      }

      await recordSalaryAuditLog({
        action: 'Salary Marked Unpaid',
        employeeId: emp.id,
        employeeName: emp.name,
        month,
        oldValue: existingPayments.some((p) => p.status === 'paid') ? 'PAID' : 'UNPAID',
        newValue: 'UNPAID (Rs. 0)',
        reason: notes || 'Marked unpaid by Owner',
      });

      addAuditLog('salary', 'Salary Marked Unpaid', `Owner marked ${emp.name} (${month}) as UNPAID`);
      return { success: true };
    }

    // Marking as PAID: compute netPayable and record remainder if not already fully paid
    const summary = monthlySummaries.find((s) => s.employeeId === employeeId && selectedMonth === month);
    const totalAlreadyPaid = existingPayments
      .filter((p) => p.status === 'paid')
      .reduce((sum, p) => sum + p.paidAmount, 0);

    let netPay = summary?.netPayableSalary;
    if (netPay === undefined) {
      const dept = state.departments.find((d) => d.id === emp.departmentId);
      const recs = buildMonthAttendanceRecordsForEmployee(
        emp,
        month,
        state.attendance,
        state.departments,
        state.specialWorkingDates,
        dept?.name
      );
      const computed = calculateMonthlyEmployeePayroll(
        emp,
        month,
        recs,
        state.adjustments,
        state.settings,
        dept?.name || 'Department',
        state.specialWorkingDates,
        state.youtubeProduction,
        state.youtubeConfigs,
        {
          salaryRules: state.salaryRules,
          staffTargets: state.staffTargets,
          monthlyMinutes: state.monthlyMinutes,
          payrollLocks: state.payrollLocks,
          employeeSnapshots: state.employeeSnapshots,
          salaryPayments: state.salaryPayments,
        }
      );
      netPay = computed.netPayableSalary;
    }

    const remaining = Math.max(0, Math.round((netPay - totalAlreadyPaid) * 100) / 100);
    if (remaining <= 0 && existingPayments.some((p) => p.status === 'paid')) {
      return { success: true };
    }

    return recordSalaryPayment({
      employeeId,
      month,
      paidAmount: remaining > 0 ? remaining : Math.max(0, netPay),
      status: 'paid',
      paymentDate: getTodayDateString(),
      paymentMethod: paymentMethod || emp.contact.paymentMethod || 'Bank Transfer',
      notes: notes || `Full monthly salary paid for ${month}`,
    });
  };

  const deleteSalaryPayment = async (
    paymentId: string,
    reason: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Owner can delete salary payment records.' };
    }
    const target = (state.salaryPayments || []).find((p) => p.id === paymentId);
    if (!target) {
      return { success: false, error: 'Salary payment record not found.' };
    }
    if (!reason.trim()) {
      return { success: false, error: 'A deletion reason is required for audit logging.' };
    }

    setState((prev) => ({
      ...prev,
      salaryPayments: (prev.salaryPayments || []).filter((p) => p.id !== paymentId),
    }));

    try {
      await deleteSalaryPaymentFromFirestore(paymentId);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to delete payment record.' };
    }

    await recordSalaryAuditLog({
      action: 'Salary Payment Entry Deleted',
      employeeId: target.employeeId,
      employeeName: target.employeeName,
      month: target.month,
      oldValue: `${target.status.toUpperCase()} - Rs. ${target.paidAmount.toLocaleString()} (${target.paymentDate})`,
      newValue: 'Deleted',
      reason: reason.trim(),
    });

    addAuditLog(
      'salary',
      'Salary Entry Deleted',
      `Owner deleted salary payment ${paymentId} for ${target.employeeName} (${target.month}): Reason - ${reason.trim()}`
    );

    return { success: true };
  };

  // SALARY CHANGE REQUEST SYSTEM
  const submitSalaryChangeRequest = async (payload: {
    employeeId: string;
    proposedSalary: number;
    reason: string;
    requestDate?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (!currentUser || (userRole !== 'dept_admin' && userRole !== 'owner')) {
      return { success: false, error: 'Unauthorized: Only Department Admins or Owner can submit salary requests.' };
    }
    const emp = state.employees.find((e) => e.id === payload.employeeId);
    if (!emp) {
      return { success: false, error: 'Worker not found.' };
    }
    if (userRole === 'dept_admin' && emp.departmentId !== currentUser.assignedDepartmentId) {
      return { success: false, error: 'You can only submit requests for workers in your assigned department.' };
    }
    const cleanProposed = Math.round(Number(payload.proposedSalary));
    if (isNaN(cleanProposed) || cleanProposed <= 0) {
      return { success: false, error: 'Proposed salary must be greater than PKR 0.' };
    }
    if (!payload.reason.trim()) {
      return { success: false, error: 'Please provide a clear reason for the salary change request.' };
    }

    const dept = state.departments.find((d) => d.id === emp.departmentId);
    const now = new Date().toISOString();
    const canReadCurrent = userRole === 'owner' || canViewSalary;

    const req: SalaryChangeRequest = {
      id: `sreq-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`,
      employeeId: emp.id,
      workerName: emp.name,
      departmentId: emp.departmentId,
      departmentName: dept?.name || 'Department',
      currentSalary: canReadCurrent ? emp.monthlySalary : null,
      proposedSalary: cleanProposed,
      reason: payload.reason.trim(),
      requestDate: payload.requestDate || getTodayDateString(),
      status: 'pending',
      requestedByUid: currentUser.uid,
      requestedByName:
        userRole === 'owner'
          ? state.settings.ownerName || 'Owner'
          : `@${currentUser.username} (Dept Admin)`,
      createdAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      salaryChangeRequests: [req, ...(prev.salaryChangeRequests || [])],
    }));

    try {
      await saveSalaryChangeRequestToFirestore(req);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to submit salary change request.' };
    }

    if (userRole === 'owner') {
      await recordSalaryAuditLog({
        action: 'Salary Change Request Created',
        employeeId: emp.id,
        employeeName: emp.name,
        oldValue: `Rs. ${emp.monthlySalary.toLocaleString()}`,
        newValue: `Proposed Rs. ${cleanProposed.toLocaleString()}`,
        reason: req.reason,
      });
    }

    return { success: true };
  };

  const saveSalaryRequestOwnerNote = async (
    requestId: string,
    noteText: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Private request notes are strictly Owner-only.' };
    }
    const noteObj: SalaryRequestPrivateNote = {
      requestId,
      note: noteText.trim(),
      updatedAt: new Date().toISOString(),
      updatedByUid: currentUser.uid,
    };
    setState((prev) => ({
      ...prev,
      salaryRequestNotes: {
        ...(prev.salaryRequestNotes || {}),
        [requestId]: noteObj,
      },
    }));
    try {
      await saveSalaryRequestPrivateNoteToFirestore(noteObj);
      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save private note.' };
    }
  };

  const reviewSalaryChangeRequest = async (
    requestId: string,
    decision: 'approved' | 'rejected',
    finalProposedSalary?: number,
    ownerPrivateNote?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only the Business Owner can approve or reject salary requests.' };
    }

    const req = (state.salaryChangeRequests || []).find((r) => r.id === requestId);
    if (!req) {
      return { success: false, error: 'Salary request not found.' };
    }

    const emp = state.employees.find((e) => e.id === req.employeeId);
    const oldSalary = emp ? emp.monthlySalary : (req.currentSalary || 0);
    const chosenSalary =
      finalProposedSalary !== undefined && !isNaN(Number(finalProposedSalary)) && Number(finalProposedSalary) > 0
        ? Math.round(Number(finalProposedSalary))
        : req.proposedSalary;

    const now = new Date().toISOString();
    const updatedReq: SalaryChangeRequest = {
      ...req,
      proposedSalary: chosenSalary,
      approvedSalary: decision === 'approved' ? chosenSalary : undefined,
      status: decision,
      reviewedByUid: currentUser.uid,
      reviewedByName: state.settings.ownerName || 'Owner',
      reviewedAt: now,
      updatedAt: now,
    };

    setState((prev) => ({
      ...prev,
      salaryChangeRequests: (prev.salaryChangeRequests || []).map((r) =>
        r.id === requestId ? updatedReq : r
      ),
    }));

    try {
      await saveSalaryChangeRequestToFirestore(updatedReq);

      if (ownerPrivateNote && ownerPrivateNote.trim()) {
        await saveSalaryRequestOwnerNote(requestId, ownerPrivateNote);
      }

      if (decision === 'approved' && emp) {
        const updatedEmp: Employee = {
          ...emp,
          monthlySalary: chosenSalary,
          updatedAt: now,
        };
        setState((prev) => ({
          ...prev,
          employees: prev.employees.map((e) => (e.id === emp.id ? updatedEmp : e)),
        }));
        await saveEmployeeToFirestore(updatedEmp);

        await recordSalaryAuditLog({
          action: 'Salary Change Request Approved',
          employeeId: emp.id,
          employeeName: emp.name,
          oldValue: `Rs. ${oldSalary.toLocaleString()}`,
          newValue: `Rs. ${chosenSalary.toLocaleString()}`,
          reason: req.reason,
        });

        addAuditLog(
          'salary',
          'Salary Request Approved',
          `Owner approved salary change for ${emp.name} (Requested by ${req.requestedByName})`,
          `Rs. ${oldSalary.toLocaleString()}`,
          `Rs. ${chosenSalary.toLocaleString()}`
        );
      } else {
        await recordSalaryAuditLog({
          action: 'Salary Change Request Rejected',
          employeeId: req.employeeId,
          employeeName: req.workerName,
          oldValue: `Rs. ${oldSalary.toLocaleString()}`,
          newValue: `Rejected proposal Rs. ${chosenSalary.toLocaleString()} (Salary unchanged)`,
          reason: req.reason,
        });

        addAuditLog(
          'salary',
          'Salary Request Rejected',
          `Owner rejected salary change request for ${req.workerName} (Proposed: Rs. ${chosenSalary.toLocaleString()})`
        );
      }

      return { success: true };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to process salary request review.' };
    }
  };

  // MONTHLY PAYROLL LOCKING & IMMUTABLE SNAPSHOTS (OWNER ONLY)
  const buildMonthSummariesForEmployees = (month: string): EmployeePayrollSummary[] => {
    const { summaries } = buildAllEmployeeMonthlyPayrolls({
      employees: state.employees,
      month,
      attendance: state.attendance,
      adjustments: state.adjustments,
      settings: state.settings,
      departments: state.departments,
      specialWorkingDates: state.specialWorkingDates,
      youtubeProduction: state.youtubeProduction,
      youtubeConfigs: state.youtubeConfigs,
      options: {
        salaryRules: state.salaryRules,
        staffTargets: state.staffTargets,
        monthlyMinutes: state.monthlyMinutes,
        payrollLocks: undefined, // Compute live fresh values for snapshot creation
        employeeSnapshots: undefined,
        salaryPayments: state.salaryPayments,
      },
      updatedBy: state.settings.ownerName || 'Owner',
    });
    return summaries;
  };

  const finalizeMonthlyPayroll = async (
    month: string,
    ownerNote?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only the Business Owner can finalize monthly payroll.' };
    }
    const now = new Date().toISOString();
    const ownerName = state.settings.ownerName || 'Owner';
    const liveSummaries = buildMonthSummariesForEmployees(month);

    const empSnapshots: EmployeeMonthlySnapshotDoc[] = [];
    const empSnapMap: Record<string, EmployeeMonthlySnapshotDoc> = {};

    let totalBasic = 0;
    let totalBonuses = 0;
    let totalDeductions = 0;
    let totalEstimatedPayroll = 0;

    liveSummaries.forEach((summary) => {
      const emp = state.employees.find((e) => e.id === summary.employeeId);
      const frozenSummary: EmployeePayrollSummary = {
        ...summary,
        isFinalized: true,
        finalizedAt: now,
        finalizedBy: ownerName,
        correctionReason: ownerNote || null,
      };
      const snapDoc: EmployeeMonthlySnapshotDoc = {
        id: `${month}_${summary.employeeId}`,
        month,
        employeeId: summary.employeeId,
        departmentId: summary.departmentId,
        linkedUid: emp?.linkedUid,
        summary: frozenSummary,
        finalizedAt: now,
        finalizedBy: ownerName,
        finalizedByUid: currentUser.uid,
        correctionReason: ownerNote,
      };
      empSnapshots.push(snapDoc);
      empSnapMap[snapDoc.id] = snapDoc;

      totalBasic += frozenSummary.basicSalary;
      totalBonuses += frozenSummary.totalBonuses;
      totalDeductions += frozenSummary.totalDeductions;
      totalEstimatedPayroll += frozenSummary.estimatedPayableSalary;
    });

    const headerDoc: PayrollMonthSnapshotDoc = {
      month,
      status: 'finalized',
      finalizedAt: now,
      finalizedBy: ownerName,
      finalizedByUid: currentUser.uid,
      totalEmployees: liveSummaries.length,
      totalBasicSalary: Math.round(totalBasic * 100) / 100,
      totalBonuses: Math.round(totalBonuses * 100) / 100,
      totalDeductions: Math.round(totalDeductions * 100) / 100,
      totalEstimatedPayroll: Math.round(totalEstimatedPayroll * 100) / 100,
      correctionReason: ownerNote,
    };

    const existingLock = state.payrollLocks[month];
    const updatedLock = {
      month,
      status: existingLock?.status === 'paid' ? ('paid' as PayrollStatus) : ('approved' as PayrollStatus),
      isFinalized: true,
      lockedAt: existingLock?.lockedAt || now,
      lockedBy: existingLock?.lockedBy || ownerName,
      approvedAt: now,
      approvedBy: ownerName,
      paidAt: existingLock?.paidAt || null,
      notes: ownerNote || existingLock?.notes || 'Finalized immutable monthly payroll snapshot',
    };

    setState((prev) => ({
      ...prev,
      payrollSnapshots: {
        ...(prev.payrollSnapshots || {}),
        [month]: headerDoc,
      },
      employeeSnapshots: {
        ...(prev.employeeSnapshots || {}),
        ...empSnapMap,
      },
      payrollLocks: {
        ...prev.payrollLocks,
        [month]: updatedLock,
      },
    }));

    try {
      await savePayrollSnapshotToFirestore(headerDoc, empSnapshots);
      await saveMonthlyPayrollLockToFirestore(month, updatedLock);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to persist payroll snapshot.' };
    }

    await recordSalaryAuditLog({
      action: 'Monthly Payroll Finalized (Snapshot Frozen)',
      month,
      oldValue: 'Draft (Live)',
      newValue: `Finalized (${liveSummaries.length} staff · Total Net ${totalEstimatedPayroll.toLocaleString()})`,
      reason: ownerNote || 'Finalized by Owner',
    });

    addAuditLog(
      'payroll',
      'Payroll Finalized',
      `Month ${month} payroll finalized as immutable snapshot by ${ownerName} (${liveSummaries.length} staff, net Rs. ${totalEstimatedPayroll.toLocaleString()})`
    );

    return { success: true };
  };

  const applyPostFinalizationCorrection = async (
    month: string,
    reason: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner' || !currentUser?.uid) {
      return { success: false, error: 'Unauthorized: Only Owner can authorize post-finalization corrections.' };
    }
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      return { success: false, error: 'Please provide an audit reason to reopen/correct a finalized month.' };
    }

    const now = new Date().toISOString();
    const ownerName = state.settings.ownerName || 'Owner';
    const existingSnap = state.payrollSnapshots?.[month];
    const updatedLock = {
      month,
      status: 'draft' as PayrollStatus,
      isFinalized: false,
      lockedAt: null,
      lockedBy: null,
      approvedAt: null,
      approvedBy: null,
      paidAt: null,
      notes: `Reopened for Owner correction: ${cleanReason}`,
    };

    setState((prev) => ({
      ...prev,
      payrollLocks: {
        ...prev.payrollLocks,
        [month]: updatedLock,
      },
    }));

    try {
      await saveMonthlyPayrollLockToFirestore(month, updatedLock);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to reopen finalized payroll.' };
    }

    await recordSalaryAuditLog({
      action: 'Post-Finalization Correction Authorized',
      month,
      oldValue: existingSnap
        ? `Finalized (Rs. ${existingSnap.totalEstimatedPayroll.toLocaleString()})`
        : 'Finalized',
      newValue: 'Reopened to Draft for Owner Correction',
      reason: cleanReason,
    });

    addAuditLog(
      'payroll',
      'Payroll Correction Authorized',
      `Owner (${ownerName}) reopened finalized month ${month}. Reason: ${cleanReason}`
    );

    return { success: true };
  };

  const setMonthlyPayrollStatus = (
    month: string,
    status: PayrollStatus,
    ownerNote?: string
  ): boolean => {
    if (userRole !== 'owner') return false;
    const now = new Date().toISOString();
    const existing = state.payrollLocks[month];

    const updatedLock = {
      month,
      status,
      isFinalized: status === 'approved' || status === 'paid',
      lockedAt: status !== 'draft' ? (existing?.lockedAt || now) : null,
      lockedBy: status !== 'draft' ? (existing?.lockedBy || state.settings.ownerName) : null,
      approvedAt: status === 'approved' || status === 'paid' ? now : null,
      approvedBy: status === 'approved' || status === 'paid' ? state.settings.ownerName : null,
      paidAt: status === 'paid' ? now : null,
      notes: ownerNote || existing?.notes,
    };

    if (status === 'approved' || status === 'paid') {
      finalizeMonthlyPayroll(month, ownerNote).catch(console.warn);
      return true;
    }

    setState((prev) => ({
      ...prev,
      payrollLocks: {
        ...prev.payrollLocks,
        [month]: updatedLock,
      },
    }));

    saveMonthlyPayrollLockToFirestore(month, updatedLock as any).catch((err) =>
      console.warn('Failed to save payroll lock to Firestore:', err)
    );

    addAuditLog(
      'payroll',
      `Payroll ${status.toUpperCase()}`,
      `Month ${month} payroll marked as ${status.toUpperCase()} by ${state.settings.ownerName}${ownerNote ? ` (Note: ${ownerNote})` : ''}`
    );

    return true;
  };

  // OWNER-ONLY SALARY CALCULATION RULES, STAFF TARGETS & SINGLE-VALUE MONTHLY MINUTES
  const updateSalaryRules = async (
    updates: Partial<SalaryCalculationRules>
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only the Business Owner can modify salary calculation rules.' };
    }
    const oldRules = state.salaryRules || DEFAULT_SALARY_RULES;
    const rawBreak =
      updates.shujabadBreakDurationMinutes !== undefined
        ? updates.shujabadBreakDurationMinutes
        : oldRules.shujabadBreakDurationMinutes ?? state.settings.shujabadBreakDurationMinutes ?? 60;
    const sanitizedBreak = Math.min(360, Math.max(0, Math.round(Number(rawBreak) || 0)));

    const nextRules: SalaryCalculationRules = {
      ...oldRules,
      ...updates,
      extraMinuteBonusRate: Math.max(0, Number(updates.extraMinuteBonusRate ?? oldRules.extraMinuteBonusRate) || 0),
      shortageMinuteDeductionRate: Math.max(
        0,
        Number(updates.shortageMinuteDeductionRate ?? oldRules.shortageMinuteDeductionRate) || 0
      ),
      lateDeductionRate: Math.max(0, Number(updates.lateDeductionRate ?? oldRules.lateDeductionRate) || 0),
      lateGracePeriodMinutes: Math.max(
        0,
        Math.round(Number(updates.lateGracePeriodMinutes ?? oldRules.lateGracePeriodMinutes) || 0)
      ),
      absenceDeductionAmount: Math.max(
        0,
        Number(updates.absenceDeductionAmount ?? oldRules.absenceDeductionAmount) || 0
      ),
      halfDayDeductionAmount: Math.max(
        0,
        Number(updates.halfDayDeductionAmount ?? oldRules.halfDayDeductionAmount ?? 0) || 0
      ),
      defaultMonthlyTargetMinutes: Math.max(
        0,
        Math.round(Number(updates.defaultMonthlyTargetMinutes ?? oldRules.defaultMonthlyTargetMinutes) || 0)
      ),
      shujabadBreakDurationMinutes: sanitizedBreak,
      ratesConfiguredByOwner: updates.ratesConfiguredByOwner ?? true,
      updatedAt: new Date().toISOString(),
      updatedBy: state.settings.ownerName || 'Owner',
    };

    const nextSettings: OfficeSettings = {
      ...state.settings,
      shujabadBreakDurationMinutes: sanitizedBreak,
    };

    setState((prev) => ({
      ...prev,
      salaryRules: nextRules,
      settings: nextSettings,
    }));

    try {
      await saveSalaryRulesToFirestore(nextRules);
      if (updates.shujabadBreakDurationMinutes !== undefined) {
        await saveSettingsToFirestore(nextSettings);
      }
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save salary rules.' };
    }

    await recordSalaryAuditLog({
      action: 'Salary Calculation Rules Updated',
      oldValue: `Extra: Auto (Basic/Target), Shortage: Rs.${oldRules.shortageMinuteDeductionRate}/m, Late: ${oldRules.lateDeductionMode} Rs.${oldRules.lateDeductionRate}, Abs: ${oldRules.absenceDeductionMode} Rs.${oldRules.absenceDeductionAmount}, Shujabad Break: ${oldRules.shujabadBreakDurationMinutes ?? 60}m`,
      newValue: `Extra: Auto (Basic/Target), Shortage: Rs.${nextRules.shortageMinuteDeductionRate}/m, Late: ${nextRules.lateDeductionMode} Rs.${nextRules.lateDeductionRate}, Abs: ${nextRules.absenceDeductionMode} Rs.${nextRules.absenceDeductionAmount}, Shujabad Break: ${sanitizedBreak}m`,
      reason: 'Owner updated automated salary calculation rates',
    });

    addAuditLog(
      'settings',
      'Salary Rules Updated',
      `Owner updated automated rates: Shortage Min Rs.${nextRules.shortageMinuteDeductionRate}/m, Shujabad Break ${sanitizedBreak}m`
    );

    return { success: true };
  };

  const setStaffTargetMinutes = async (
    employeeId: string,
    targetMinutes: number
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only Owner can configure monthly target minutes.' };
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Staff member not found.' };
    }
    const cleanTarget = Math.max(0, Math.round(Number(targetMinutes) || 0));
    const prevTarget = state.staffTargets?.[employeeId]?.targetMinutes ?? state.youtubeConfigs?.[employeeId]?.targetMinutes ?? 0;

    const targetDoc: StaffTargetConfig = {
      employeeId,
      departmentId: emp.departmentId,
      targetMinutes: cleanTarget,
      updatedAt: new Date().toISOString(),
      updatedBy: state.settings.ownerName || 'Owner',
    };

    setState((prev) => ({
      ...prev,
      staffTargets: {
        ...(prev.staffTargets || {}),
        [employeeId]: targetDoc,
      },
    }));

    try {
      await saveStaffTargetToFirestore(targetDoc);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save target minutes.' };
    }

    await recordSalaryAuditLog({
      action: 'Monthly Target Minutes Updated',
      employeeId,
      employeeName: emp.name,
      oldValue: `${prevTarget} min`,
      newValue: `${cleanTarget} min`,
      reason: 'Target minutes updated by Owner',
    });

    return { success: true };
  };

  const setMonthlyCompletedMinutes = async (
    employeeId: string,
    month: string,
    completedMinutes: number,
    notes?: string
  ): Promise<{ success: boolean; error?: string }> => {
    if (userRole !== 'owner') {
      return { success: false, error: 'Unauthorized: Only Owner can enter or update working minutes.' };
    }
    const lock = state.payrollLocks[month];
    if (lock && (lock.isFinalized || lock.status !== 'draft')) {
      return { success: false, error: `Month ${month} payroll is finalized. Reopen with correction reason first.` };
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Staff member not found.' };
    }

    const cleanMinutes = Math.max(0, Math.round(Number(completedMinutes) || 0));
    const recordId = `${employeeId}_${month}`;
    const prevMinutes =
      state.monthlyMinutes?.[recordId]?.completedMinutes ??
      state.youtubeProduction?.[recordId]?.minutes ??
      0;

    const now = new Date().toISOString();
    const record: MonthlyMinutesRecord = {
      id: recordId,
      employeeId,
      departmentId: emp.departmentId,
      month,
      completedMinutes: cleanMinutes,
      notes: notes?.trim() || '',
      updatedAt: now,
      updatedBy: state.settings.ownerName || 'Owner',
    };

    setState((prev) => ({
      ...prev,
      monthlyMinutes: {
        ...(prev.monthlyMinutes || {}),
        [recordId]: record,
      },
    }));

    try {
      await saveMonthlyMinutesToFirestore(record);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to save completed minutes.' };
    }

    await recordSalaryAuditLog({
      action: 'Monthly Completed Minutes Replaced',
      employeeId,
      employeeName: emp.name,
      month,
      oldValue: `${prevMinutes} min`,
      newValue: `${cleanMinutes} min`,
      reason: notes || 'Single monthly completed minutes value updated by Owner',
    });

    return { success: true };
  };

  const saveMonthlyMinutesBatch = async (params: {
    employeeId: string;
    month: string;
    targetMinutes?: number;
    completedMinutes?: number;
    notes?: string;
  }): Promise<{ success: boolean; error?: string }> => {
    if (
      userRole !== 'owner' &&
      userRole !== 'admin' &&
      userRole !== 'mini_admin' &&
      userRole !== 'dept_admin'
    ) {
      return { success: false, error: 'Unauthorized: Cannot save working minutes.' };
    }
    const { employeeId, month } = params;
    const isOwnerCaller = userRole === 'owner';
    if (isOwnerCaller) {
      const lock = state.payrollLocks[month];
      if (lock && (lock.isFinalized || lock.status !== 'draft')) {
        return { success: false, error: `Month ${month} payroll is finalized. Reopen with correction reason first.` };
      }
    }
    const emp = state.employees.find((e) => e.id === employeeId);
    if (!emp) {
      return { success: false, error: 'Staff member not found.' };
    }
    if (
      userRole === 'admin' ||
      userRole === 'mini_admin' ||
      userRole === 'dept_admin'
    ) {
      const targetPrimary = resolvePrimaryDepartmentId(emp.departmentId);
      if (!activeAssignedDeptIds.includes(targetPrimary)) {
        return { success: false, error: 'Unauthorized: Employee is outside your assigned department(s).' };
      }
    }

    const now = new Date().toISOString();
    const actorName = isOwnerCaller
      ? state.settings.ownerName || 'Owner'
      : currentUser?.username || (userRole === 'admin' ? 'Admin' : 'Mini Admin');
    const recordId = `${employeeId}_${month}`;
    const existingRec = state.monthlyMinutes?.[recordId];

    // Non-Owner (Admin / Mini Admin): strictly persist ONLY non-salary monthlyMinutes!
    // Never touch staffTargets, youtubeProduction, calculatedPayrolls, or salaryAuditLogs.
    if (!isOwnerCaller) {
      const cleanCompletedOnly =
        params.completedMinutes !== undefined
          ? Math.max(0, Math.round(Number(params.completedMinutes) || 0))
          : existingRec?.completedMinutes ?? 0;
      const nonSalaryRecord: MonthlyMinutesRecord = {
        id: recordId,
        employeeId,
        departmentId: emp.departmentId,
        month,
        completedMinutes: cleanCompletedOnly,
        notes: params.notes?.trim() ?? existingRec?.notes ?? '',
        updatedAt: now,
        updatedBy: actorName,
      };
      setState((prev) => ({
        ...prev,
        monthlyMinutes: {
          ...(prev.monthlyMinutes || {}),
          [recordId]: nonSalaryRecord,
        },
      }));
      try {
        await saveMonthlyMinutesToFirestore(nonSalaryRecord);
        return { success: true };
      } catch (err: any) {
        return { success: false, error: err?.message || 'Failed to save monthly completed minutes.' };
      }
    }

    const ownerName = actorName;
    const deptName = state.departments.find((d) => d.id === emp.departmentId)?.name || 'Department';

    const existingTargetDoc = state.staffTargets?.[employeeId];
    const prevTarget =
      existingTargetDoc?.targetMinutes ??
      state.youtubeConfigs?.[employeeId]?.targetMinutes ??
      state.salaryRules?.defaultMonthlyTargetMinutes ??
      0;
    const cleanTarget =
      params.targetMinutes !== undefined
        ? Math.max(0, Math.round(Number(params.targetMinutes) || 0))
        : prevTarget;

    const nextTargetDoc: StaffTargetConfig | null =
      params.targetMinutes !== undefined
        ? {
            employeeId,
            departmentId: emp.departmentId,
            targetMinutes: cleanTarget,
            updatedAt: now,
            updatedBy: ownerName,
          }
        : null;

    const cleanCompleted =
      params.completedMinutes !== undefined
        ? Math.max(0, Math.round(Number(params.completedMinutes) || 0))
        : existingRec?.completedMinutes ?? 0;

    const nextRecord: MonthlyMinutesRecord = {
      id: recordId,
      employeeId,
      departmentId: emp.departmentId,
      month,
      completedMinutes: cleanCompleted,
      notes: params.notes?.trim() ?? existingRec?.notes ?? '',
      updatedAt: now,
      updatedBy: ownerName,
    };

    const existingYt = state.youtubeProduction?.[recordId];
    const shouldSyncYt = Boolean(existingYt) || deptName.toLowerCase().includes('youtube');
    const syncedYtEntry: YouTubeProductionEntry | null = shouldSyncYt
      ? {
          id: recordId,
          employeeId,
          month,
          date: getTodayDateString(),
          periodLabel: 'Monthly Production Total',
          minutes: cleanCompleted,
          notes: nextRecord.notes || existingYt?.notes || '',
          createdAt: existingYt?.createdAt || now,
          createdBy: existingYt?.createdBy || ownerName,
          updatedAt: now,
          updatedBy: ownerName,
          history: existingYt?.history || [],
        }
      : null;

    const nextTargetsMap: Record<string, StaffTargetConfig> = {
      ...(state.staffTargets || {}),
      ...(nextTargetDoc ? { [employeeId]: nextTargetDoc } : {}),
    };
    const nextMonthlyMinsMap: Record<string, MonthlyMinutesRecord> = {
      ...(state.monthlyMinutes || {}),
      [recordId]: nextRecord,
    };
    const recsForEmp = buildMonthAttendanceRecordsForEmployee(
      emp,
      month,
      state.attendance,
      state.departments,
      state.specialWorkingDates,
      deptName
    );
    const updatedSummary = calculateMonthlyEmployeePayroll(
      emp,
      month,
      recsForEmp,
      state.adjustments,
      state.settings,
      deptName,
      state.specialWorkingDates,
      syncedYtEntry
        ? { ...(state.youtubeProduction || {}), [recordId]: syncedYtEntry }
        : state.youtubeProduction,
      state.youtubeConfigs,
      {
        salaryRules: state.salaryRules,
        staffTargets: nextTargetsMap,
        monthlyMinutes: nextMonthlyMinsMap,
        payrollLocks: state.payrollLocks,
        employeeSnapshots: state.employeeSnapshots,
        salaryPayments: state.salaryPayments,
      }
    );
    const calcDoc = summaryToCalculatedPayrollRecord(updatedSummary, emp, ownerName, now);

    setState((prev) => ({
      ...prev,
      staffTargets: nextTargetDoc
        ? { ...(prev.staffTargets || {}), [employeeId]: nextTargetDoc }
        : prev.staffTargets,
      monthlyMinutes: {
        ...(prev.monthlyMinutes || {}),
        [recordId]: nextRecord,
      },
      youtubeProduction: syncedYtEntry
        ? { ...(prev.youtubeProduction || {}), [recordId]: syncedYtEntry }
        : prev.youtubeProduction,
      calculatedPayrolls: {
        ...(prev.calculatedPayrolls || {}),
        [calcDoc.id]: calcDoc,
      },
    }));

    try {
      if (nextTargetDoc) {
        await saveStaffTargetToFirestore(nextTargetDoc);
      }
      await saveMonthlyMinutesToFirestore(nextRecord);
      if (syncedYtEntry) {
        await saveYouTubeProductionEntry(syncedYtEntry);
      }
      await saveBatchCalculatedPayrollsToFirestore([calcDoc]);
    } catch (err: any) {
      return { success: false, error: err?.message || 'Failed to persist minutes & payroll calculations.' };
    }

    await recordSalaryAuditLog({
      action: 'Target & Monthly Minutes Saved',
      employeeId,
      employeeName: emp.name,
      month,
      oldValue: `Target ${prevTarget}m · Completed ${existingRec?.completedMinutes ?? 0}m`,
      newValue: `Target ${cleanTarget}m · Completed ${cleanCompleted}m (Earned Basic Rs. ${updatedSummary.earnedBasicSalary.toLocaleString()})`,
      reason: params.notes?.trim() || 'Unified minutes & salary recalculation saved by Owner',
    });

    return { success: true };
  };

  // SETTINGS (OWNER ONLY)
  const updateSettings = (newSettings: Partial<OfficeSettings>) => {
    if (userRole !== 'owner') return;
    const sanitizedBreak =
      newSettings.shujabadBreakDurationMinutes !== undefined
        ? Math.min(360, Math.max(0, Math.round(Number(newSettings.shujabadBreakDurationMinutes) || 0)))
        : state.settings.shujabadBreakDurationMinutes ?? state.salaryRules?.shujabadBreakDurationMinutes ?? 60;

    const updated: OfficeSettings = {
      ...state.settings,
      ...newSettings,
      shujabadBreakDurationMinutes: sanitizedBreak,
    };

    const nextRules: SalaryCalculationRules | null =
      newSettings.shujabadBreakDurationMinutes !== undefined
        ? {
            ...(state.salaryRules || DEFAULT_SALARY_RULES),
            shujabadBreakDurationMinutes: sanitizedBreak,
            updatedAt: new Date().toISOString(),
            updatedBy: updated.ownerName || 'Owner',
          }
        : null;

    setState((prev) => ({
      ...prev,
      settings: updated,
      ...(nextRules ? { salaryRules: nextRules } : {}),
    }));

    saveSettingsToFirestore(updated).catch((err) =>
      console.warn('Failed to save settings to Firestore:', err)
    );
    if (nextRules) {
      saveSalaryRulesToFirestore(nextRules).catch((err) =>
        console.warn('Failed to sync Shujabad break duration to salaryRules:', err)
      );
    }

    addAuditLog('settings', 'Settings Updated', 'Owner updated office/payroll configuration');
  };

  // YOUTUBE AUTOMATION PRODUCTIVITY ACTIONS (OWNER ONLY)
  const addYouTubeProductionEntry = async (entry: {
    employeeId: string;
    month: string;
    date: string;
    periodLabel: string;
    minutes: number;
    notes?: string;
  }) => {
    if (userRole !== 'owner') return;
    const lock = state.payrollLocks[entry.month];
    if (lock && lock.status !== 'draft') {
      return;
    }

    const cleanMinutes = Math.max(0, Math.round(Number(entry.minutes) || 0));
    const recordId = `${entry.employeeId}_${entry.month}`;
    const existing = state.youtubeProduction?.[recordId] ||
      Object.values(state.youtubeProduction || {}).find(
        (e) => e.employeeId === entry.employeeId && e.month === entry.month
      );

    const previousMinutes = existing ? Number(existing.minutes) || 0 : 0;
    const historyList = existing?.history ? [...existing.history] : [];

    if (existing && previousMinutes !== cleanMinutes) {
      historyList.push({
        timestamp: new Date().toISOString(),
        previousMinutes,
        newMinutes: cleanMinutes,
        editedBy: state.settings.ownerName || 'Owner',
        notes: entry.notes || 'Updated completed minutes',
      });
    }

    const now = new Date().toISOString();
    const newEntry: YouTubeProductionEntry = {
      id: recordId,
      employeeId: entry.employeeId,
      month: entry.month,
      date: entry.date || getTodayDateString(),
      periodLabel: entry.periodLabel || 'Monthly Production Total',
      minutes: cleanMinutes,
      notes: entry.notes || existing?.notes || '',
      createdAt: existing?.createdAt || now,
      createdBy: existing?.createdBy || state.settings.ownerName || 'Owner',
      updatedAt: now,
      updatedBy: state.settings.ownerName || 'Owner',
      history: historyList,
    };

    const emp = state.employees.find((e) => e.id === entry.employeeId);
    const syncedMonthlyRecord: MonthlyMinutesRecord = {
      id: recordId,
      employeeId: entry.employeeId,
      departmentId: emp?.departmentId || '',
      month: entry.month,
      completedMinutes: cleanMinutes,
      notes: entry.notes || existing?.notes || '',
      updatedAt: now,
      updatedBy: state.settings.ownerName || 'Owner',
    };

    setState((prev) => ({
      ...prev,
      youtubeProduction: {
        ...(prev.youtubeProduction || {}),
        [recordId]: newEntry,
      },
      monthlyMinutes: {
        ...(prev.monthlyMinutes || {}),
        [recordId]: syncedMonthlyRecord,
      },
    }));

    try {
      await saveYouTubeProductionEntry(newEntry);
      await saveMonthlyMinutesToFirestore(syncedMonthlyRecord);
    } catch (err) {
      console.warn('Failed to sync YouTube production entry to Firestore:', err);
    }
    addAuditLog(
      'salary',
      existing ? 'YouTube Production Minutes Updated' : 'YouTube Production Minutes Set',
      `Owner ${existing ? `updated monthly completed minutes from ${previousMinutes}m to ${cleanMinutes}m` : `set monthly completed minutes to ${cleanMinutes}m`} for ${emp ? emp.name : entry.employeeId} (${entry.month})`,
      existing ? `${previousMinutes} minutes` : undefined,
      `${cleanMinutes} minutes`
    );
  };

  const deleteYouTubeProductionEntryAction = async (id: string) => {
    if (userRole !== 'owner') return;

    const existing = state.youtubeProduction?.[id];
    setState((prev) => {
      const updated = { ...(prev.youtubeProduction || {}) };
      delete updated[id];
      return {
        ...prev,
        youtubeProduction: updated,
      };
    });

    try {
      await deleteYouTubeProductionEntry(id);
    } catch (err) {
      console.warn('Failed to delete YouTube production entry from Firestore:', err);
    }

    addAuditLog(
      'salary',
      'Production Entry Removed',
      `Owner removed production entry ${id} (${existing ? `${existing.minutes} mins` : ''})`
    );
  };

  const updateYouTubeEmployeeConfig = async (config: {
    employeeId: string;
    targetMinutes: number;
    updateSchedule: YouTubeScheduleOption;
  }) => {
    if (userRole !== 'owner') return;

    const cleanTarget = Math.max(1, Math.round(Number(config.targetMinutes) || 600));
    const newConfig: YouTubeEmployeeConfig = {
      employeeId: config.employeeId,
      targetMinutes: cleanTarget,
      updateSchedule: config.updateSchedule,
      updatedAt: new Date().toISOString(),
    };

    const emp = state.employees.find((e) => e.id === config.employeeId);
    const nowIso = new Date().toISOString();
    const syncedTargetDoc: StaffTargetConfig = {
      employeeId: config.employeeId,
      departmentId: emp?.departmentId || '',
      targetMinutes: cleanTarget,
      updateSchedule: config.updateSchedule,
      updatedAt: nowIso,
      updatedBy: state.settings.ownerName || 'Owner',
    };

    setState((prev) => ({
      ...prev,
      youtubeConfigs: {
        ...(prev.youtubeConfigs || {}),
        [config.employeeId]: newConfig,
      },
      staffTargets: {
        ...(prev.staffTargets || {}),
        [config.employeeId]: syncedTargetDoc,
      },
    }));

    try {
      await saveYouTubeEmployeeConfig(newConfig);
      await saveStaffTargetToFirestore(syncedTargetDoc);
    } catch (err) {
      console.warn('Failed to sync YouTube employee config to Firestore:', err);
    }
    addAuditLog(
      'settings',
      'YouTube Target Updated',
      `Owner set monthly target to ${cleanTarget} mins with ${config.updateSchedule} review for ${emp ? emp.name : config.employeeId}`
    );
  };

  // BACKUP & RESTORE (OWNER ONLY)
  const exportBackupJSON = () => {
    if (userRole !== 'owner') return;
    const jsonString = `data:text/json;charset=utf-8,${encodeURIComponent(
      JSON.stringify(state, null, 2)
    )}`;
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', jsonString);
    downloadAnchor.setAttribute(
      'download',
      `Digital_Emerge_Salary_Backup_${getTodayDateString()}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();

    addAuditLog('settings', 'Database Backup Exported', 'Full JSON backup downloaded');
  };

  const importBackupJSON = (jsonData: string): boolean => {
    if (userRole !== 'owner') return false;
    try {
      const parsed = JSON.parse(jsonData) as AppStateData;
      if (!parsed.departments || !parsed.employees || !parsed.attendance) {
        throw new Error('Invalid backup schema');
      }
      setState(parsed);
      saveAppState(parsed);
      addAuditLog('settings', 'Database Restored', 'Full database restored from JSON backup');
      return true;
    } catch (err) {
      console.error('Import failed:', err);
      return false;
    }
  };

  const clearDemoData = () => {
    if (userRole !== 'owner') return;
    setState((prev) => {
      const realEmployees = prev.employees.filter((e) => !e.isDemo);
      const demoEmpIds = new Set(prev.employees.filter((e) => e.isDemo).map((e) => e.id));

      const realAttendance: Record<string, AttendanceRecord> = {};
      Object.entries(prev.attendance).forEach(([key, rec]) => {
        if (!demoEmpIds.has(rec.employeeId)) {
          realAttendance[key] = rec;
        }
      });

      const realAdjustments = prev.adjustments.filter((a) => !demoEmpIds.has(a.employeeId));

      return {
        ...prev,
        employees: realEmployees,
        attendance: realAttendance,
        adjustments: realAdjustments,
      };
    });

    addAuditLog('settings', 'Demo Data Cleared', 'Removed all sample demo employee and attendance records');
  };

  const resetToFreshDemo = () => {
    if (userRole !== 'owner') return;
    const fresh = getInitialAppState();
    setState(fresh);
    saveAppState(fresh);
    addAuditLog('settings', 'Reset to Fresh Demo', 'Restored initial schema');
  };

  // COMPUTED SUMMARIES (CENTRALIZED SINGLE SOURCE OF TRUTH)
  const deptMap: Record<string, string> = {};
  state.departments.forEach((d) => {
    deptMap[d.id] = d.name;
  });

  const buildRecordsForEmp = (employee: Employee): AttendanceRecord[] =>
    buildMonthAttendanceRecordsForEmployee(
      employee,
      selectedMonth,
      state.attendance,
      state.departments,
      state.specialWorkingDates,
      deptMap[employee.departmentId]
    );

  const calcOptions = {
    salaryRules: state.salaryRules,
    staffTargets: state.staffTargets,
    monthlyMinutes: state.monthlyMinutes,
    monthlyLeaves: state.monthlyLeaves,
    payrollLocks: state.payrollLocks,
    employeeSnapshots: state.employeeSnapshots,
    salaryPayments: state.salaryPayments,
  };

  // Owner & Admin see ALL employees in monthlySummaries (Admin is read-only!).
  // Mini Admin & legacy Dept Admin NEVER compute or expose ANY salary summary ([]).
  const visibleEmployeesForSummaries =
    userRole === 'owner' || userRole === 'admin'
      ? state.employees
      : userRole === 'employee' && activeEmployee
      ? [activeEmployee]
      : [];

  const monthlySummaries: EmployeePayrollSummary[] = visibleEmployeesForSummaries.map((employee) =>
    calculateMonthlyEmployeePayroll(
      employee,
      selectedMonth,
      buildRecordsForEmp(employee),
      state.adjustments,
      state.settings,
      deptMap[employee.departmentId] || 'Department',
      state.specialWorkingDates,
      state.youtubeProduction,
      state.youtubeConfigs,
      calcOptions
    )
  );

  // Automatic Real-Time Persistence to Centralized `/calculatedPayrolls/{month}_{employeeId}` Collection (Owner session)
  // Signature-guarded so it runs ONLY when any payroll figure actually changes (no loops).
  useEffect(() => {
    if (!isAuthenticated || userRole !== 'owner' || state.employees.length === 0) {
      return;
    }

    const ownerName = state.settings.ownerName || 'Owner';
    const existingMap = state.calculatedPayrolls || {};
    const changedRecords: CalculatedPayrollRecord[] = [];
    const nextPatch: Record<string, CalculatedPayrollRecord> = {};

    const toCompareSig = (r: CalculatedPayrollRecord) =>
      [
        r.employeeName,
        r.departmentId,
        r.departmentName,
        r.basicSalary,
        r.monthlyLeaveDays,
        r.leaveDeduction,
        r.minutesDeduction,
        r.finalRemainingSalary,
        r.earnedBasicSalary,
        r.shortageSalaryReduction,
        r.targetMinutes,
        r.completedMinutes,
        r.extraMinutes,
        r.shortageMinutes,
        r.totalActualLateMinutes,
        r.totalChargeableLateMinutes,
        r.lateDeductions,
        r.absenceDeductions,
        r.totalAttendanceDeductions,
        r.otherApprovedDeductions,
        r.totalDeductions,
        r.extraMinuteBonus,
        r.performanceBonus,
        r.otherApprovedBonuses,
        r.totalBonuses,
        r.estimatedPayableSalary,
        r.netPayableSalary,
        r.paidAmount,
        r.remainingPayableBalance,
        r.isFinalized ? 1 : 0,
      ].join('|');

    monthlySummaries.forEach((summary) => {
      const emp = state.employees.find((e) => e.id === summary.employeeId);
      const nextDoc = summaryToCalculatedPayrollRecord(summary, emp, ownerName);
      const prevDoc = existingMap[nextDoc.id];
      if (!prevDoc || toCompareSig(prevDoc) !== toCompareSig(nextDoc)) {
        changedRecords.push(nextDoc);
        nextPatch[nextDoc.id] = nextDoc;
      }
    });

    if (changedRecords.length === 0) return;

    const timer = setTimeout(() => {
      setState((prev) => ({
        ...prev,
        calculatedPayrolls: {
          ...(prev.calculatedPayrolls || {}),
          ...nextPatch,
        },
      }));
      saveBatchCalculatedPayrollsToFirestore(changedRecords).catch((err) =>
        console.warn('Auto-sync calculatedPayrolls notice:', err)
      );
    }, 150);

    return () => clearTimeout(timer);
  }, [
    isAuthenticated,
    userRole,
    selectedMonth,
    state.employees,
    state.departments,
    state.attendance,
    state.adjustments,
    state.settings,
    state.salaryRules,
    state.staffTargets,
    state.monthlyMinutes,
    state.monthlyLeaves,
    state.payrollLocks,
    state.employeeSnapshots,
    state.salaryPayments,
    state.specialWorkingDates,
    state.youtubeProduction,
    state.youtubeConfigs,
  ]);

  const personalTargetStaffRecord: Employee | null =
    userRole === 'employee' ? activeEmployee : null;

  const personalSalarySummary: EmployeePayrollSummary | null =
    personalTargetStaffRecord && canViewPersonalSalary
      ? calculateMonthlyEmployeePayroll(
          personalTargetStaffRecord,
          selectedMonth,
          buildRecordsForEmp(personalTargetStaffRecord),
          state.adjustments,
          state.settings,
          deptMap[personalTargetStaffRecord.departmentId] || 'Department',
          state.specialWorkingDates,
          state.youtubeProduction,
          state.youtubeConfigs,
          calcOptions
        )
      : null;

  // TODAY ATTENDANCE METRICS
  const today = getTodayDateString();
  const todayIsWeekend = isWeekendDay(today);
  const todayIsSpecialWork = state.specialWorkingDates?.[today] === true;
  const activeEmployees = state.employees.filter((e) => {
    if (e.status !== 'active') return false;
    if (userRole === 'dept_admin' && assignedDepartmentId) {
      return e.departmentId === assignedDepartmentId;
    }
    return true;
  });

  let todayPresent = 0;
  let todayAbsent = 0;
  let todayLate = 0;
  let todayHalfDay = 0;
  let todayOnLeave = 0;
  let todayUnmarked = 0;
  let todayWeeklyOff = 0;
  const deptCount: Record<string, number> = {};

  state.departments.forEach((d) => {
    deptCount[d.id] = 0;
  });

  activeEmployees.forEach((emp) => {
    if (deptCount[emp.departmentId] !== undefined) {
      deptCount[emp.departmentId] += 1;
    } else {
      deptCount[emp.departmentId] = 1;
    }

    const rec = state.attendance[`${emp.id}_${today}`];
    if (rec) {
      if (rec.status === 'present' || rec.status === 'special_work') {
        todayPresent += 1;
        if (rec.chargeableLateMinutes > 0) {
          todayLate += 1;
        }
      } else if (rec.status === 'late') {
        todayPresent += 1;
        todayLate += 1;
      } else if (rec.status === 'absent') {
        todayAbsent += 1;
      } else if (rec.status === 'half_day') {
        todayHalfDay += 1;
      } else if (rec.status === 'weekly_off') {
        todayWeeklyOff += 1;
      } else if (rec.status === 'paid_leave' || rec.status === 'unpaid_leave' || rec.status === 'holiday') {
        todayOnLeave += 1;
      } else if (rec.status === 'not_marked') {
        todayUnmarked += 1;
      }
    } else {
      const empIsShujabad = isShujabadDepartment(emp.departmentId, deptMap[emp.departmentId], state.departments);
      if (!empIsShujabad && todayIsWeekend && !todayIsSpecialWork) {
        todayWeeklyOff += 1;
      } else {
        todayUnmarked += 1;
      }
    }
  });

  const viewerIsShujabadAdmin =
    userRole === 'dept_admin' &&
    isShujabadDepartment(assignedDepartmentId || undefined, undefined, state.departments);

  const todayAttendanceStats = {
    totalActive: activeEmployees.length,
    present: todayPresent,
    absent: todayAbsent,
    late: todayLate,
    halfDay: todayHalfDay,
    onLeave: todayOnLeave,
    weeklyOff: todayWeeklyOff,
    unmarked: todayUnmarked,
    isWeekendToday: !viewerIsShujabadAdmin && todayIsWeekend && !todayIsSpecialWork,
    departmentsCount: deptCount,
  };

  return (
    <AppContext.Provider
      value={{
        state,
        activeTab,
        setActiveTab,
        payrollSubTab,
        setPayrollSubTab,
        reportsSubTab,
        setReportsSubTab,
        selectedMonth,
        setSelectedMonth,
        selectedDate,
        setSelectedDate,
        selectedDepartmentId,
        setSelectedDepartmentId,
        currentUser,
        userRole,
        isAdmin,
        isMiniAdmin,
        canViewSalary,
        canViewPersonalSalary,
        canAddStaff,
        canDeactivateStaff,
        assignedDepartmentId,
        assignedDepartmentIds,
        activeEmployee,
        isAuthenticated,
        authInitializing,
        setIsAuthenticated,
        verifyPin,
        login,
        loginOwner,
        loginAdmin,
        loginDeptAdmin,
        loginEmployee,
        logout,
        getRemainingOwnerSessionTimeMs,
        ownerConfig: state.ownerConfig || null,
        isOwnerRegistered,
        registerOwner,
        sendOwnerPasswordReset: sendOwnerPasswordResetLink,
        changeOwnerPassword,
        updateOwnerPhone,
        verifyOwnerPassword,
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
        darkMode,
        toggleDarkMode,
        addDepartment,
        updateDepartment,
        toggleDepartmentStatus,
        syncRequiredDepartmentsToDatabase,
        addEmployee,
        updateEmployee,
        toggleEmployeeStatus,
        deactivateEmployee,
        reactivateEmployee,
        deleteEmployee,
        markAttendance,
        markBatchAttendance,
        submitDeptAdminAttendance,
        submitBatchDeptAdminAttendance,
        createWorkerByDeptAdmin,
        ensureDeptAdminStaffRecord,
        addSalaryAdjustment,
        deleteSalaryAdjustment,
        setWorkerMonthlySalary,
        adjustWorkerSalary,
        recordSalaryPayment,
        markWorkerSalaryPaidStatus,
        deleteSalaryPayment,
        submitSalaryChangeRequest,
        reviewSalaryChangeRequest,
        saveSalaryRequestOwnerNote,
        setMonthlyPayrollStatus,
        finalizeMonthlyPayroll,
        applyPostFinalizationCorrection,
        updateSalaryRules,
        setStaffTargetMinutes,
        setMonthlyCompletedMinutes,
        saveMonthlyMinutesBatch,
        saveMonthlyLeaveRecord,
        updateEmployeePhoto,
        updateSettings,
        addYouTubeProductionEntry,
        deleteYouTubeProductionEntry: deleteYouTubeProductionEntryAction,
        updateYouTubeEmployeeConfig,
        exportBackupJSON,
        importBackupJSON,
        clearDemoData,
        resetToFreshDemo,
        toggleSpecialWorkingDay,
        resetMonthlyAttendance,
        resetAllAttendance,
        verifyAndCreateTestResetArchives,
        resetCompleteTestData,
        selectedEmployeeForLedger,
        setSelectedEmployeeForLedger,
        ledgerModalOpen,
        setLedgerModalOpen,
        monthlySummaries,
        personalSalarySummary,
        personalEmployee,
        todayAttendanceStats,
        previewPayslip,
        setPreviewPayslip,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextType {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return ctx;
}

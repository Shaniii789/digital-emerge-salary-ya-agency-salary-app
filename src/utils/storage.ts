/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  AppStateData,
  AttendanceRecord,
  Department,
  Employee,
  OfficeSettings,
  SalaryAdjustment,
  SalaryCalculationRules,
  UserAccount,
  OwnerConfig,
  MonthlyLeaveRecord,
  MonthlyMinutesRecord,
} from '../types';
import { normalizeMonthlyLeaveRecord, normalizeMonthlyMinutesRecord } from './calculations';

const STORAGE_KEY = 'digital_emerge_salary_v2';
const LEGACY_STORAGE_KEY = 'digital_emerge_salary_v1';
const OLDEST_LEGACY_KEY = 'digital_emergency_salary_v1';

export const DEFAULT_DEPARTMENTS: Department[] = [
  {
    id: 'dept-shujabad-yt',
    name: 'Shujabad YouTube Automation',
    code: 'SYT',
    location: 'Shujabad',
    color: '#dc2626',
    description: 'Shujabad YouTube Automation production, editing, and channel management',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'dept-youtube',
    name: 'Multan YouTube Automation',
    code: 'MYT',
    location: 'Multan',
    color: '#e11d48',
    description: 'Multan YouTube Automation video editing, script writing, voiceover, and operations',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'dept-facebook',
    name: 'Multan Facebook Automation',
    code: 'MFB',
    location: 'Multan',
    color: '#4f46e5',
    description: 'Multan Facebook Automation pages, creatives, reels, and campaign optimization',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'dept-ecommerce',
    name: 'Multan E-Commerce',
    code: 'MEC',
    location: 'Multan',
    color: '#2563eb',
    description: 'Multan E-Commerce stores, inventory, order processing, and product research',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
  },
];

export function normalizeDepartmentKey(name?: string): string {
  return (name || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Ensures strictly the 4 canonical company departments exist cleanly without duplicating
 * existing departments or overwriting existing department records/IDs.
 */
export function ensureRequiredDepartments(existing: Department[] = []): Department[] {
  const byId = new Map<string, Department>();
  const byNormalizedName = new Map<string, Department>();

  existing.forEach((d) => {
    if (!d?.id) return;
    byId.set(d.id, d);
    const norm = normalizeDepartmentKey(d.name);
    if (norm && !byNormalizedName.has(norm)) {
      byNormalizedName.set(norm, d);
    }
  });

  return DEFAULT_DEPARTMENTS.map((canon) => {
    const prev = byId.get(canon.id) || byNormalizedName.get(normalizeDepartmentKey(canon.name));
    if (prev) {
      return {
        ...prev,
        name: prev.name || canon.name,
        code: prev.code || canon.code,
        location: prev.location || canon.location,
        color: prev.color || canon.color,
        isActive: prev.isActive ?? true,
      };
    }
    return { ...canon };
  });
}

export const DEFAULT_SALARY_RULES: SalaryCalculationRules = {
  extraMinuteBonusRate: 0,
  shortageMinuteDeductionRate: 0,
  lateDeductionMode: 'fixed_per_late',
  lateDeductionRate: 0,
  lateGracePeriodMinutes: 15,
  absenceDeductionMode: 'fixed_amount',
  absenceDeductionAmount: 0,
  halfDayDeductionAmount: 0,
  defaultMonthlyTargetMinutes: 0,
  shujabadBreakDurationMinutes: 60,
  ratesConfiguredByOwner: false,
};

export const DEFAULT_SETTINGS: OfficeSettings = {
  officeName: 'Digital Emerge Salary Hub',
  ownerName: 'Business Owner',
  currencyCode: 'PKR',
  calculationBasisDays: 30, // 30 days formula
  dailyWorkingHours: 8, // 8 hours daily
  lateGracePeriodMinutes: 15, // 15-minute free grace period
  earlyDepartureGracePeriodMinutes: 0,
  overtimeMultiplier: 1.25,
  defaultShiftStart: '09:00',
  defaultShiftEnd: '17:00',
  shujabadBreakDurationMinutes: 60,
  adminPin: '', // No default or hardcoded PIN in production
  timezone: 'Asia/Karachi',
  enableCloudSync: false,
  firebaseProjectId: '',
  darkMode: false,
};

export const DEFAULT_USER_ACCOUNTS: Record<string, UserAccount> = {};

export const DEFAULT_OWNER_CONFIG: OwnerConfig = {
  ownerUid: '',
  ownerEmail: '',
  ownerPhone: '',
  isRegistered: true,
  registeredAt: '',
  updatedAt: '',
};

/**
 * Builds initial default state with zero demo employees.
 */
export function getInitialAppState(): AppStateData {
  return {
    departments: DEFAULT_DEPARTMENTS,
    employees: [], // Zero sample/demo employees. Only owner-created employees appear.
    employeeProfiles: [],
    attendance: {},
    attendanceArchives: {},
    payrollArchives: {},
    adjustments: [],
    salaryPayments: [],
    salaryChangeRequests: [],
    salaryRequestNotes: {},
    salaryAuditLogs: [],
    salaryRules: { ...DEFAULT_SALARY_RULES },
    staffTargets: {},
    monthlyMinutes: {},
    monthlyLeaves: {},
    calculatedPayrolls: {},
    payrollSnapshots: {},
    employeeSnapshots: {},
    payrollLocks: {},
    userAccounts: {},
    youtubeProduction: {},
    youtubeConfigs: {},
    ownerConfig: DEFAULT_OWNER_CONFIG,
    auditLogs: [
      {
        id: 'log-001',
        timestamp: new Date().toISOString(),
        category: 'settings',
        action: 'System Initialized',
        performedBy: 'System',
        details: 'Digital Emerge Salary initialized with zero-trust owner-first architecture. No demo data seeded.',
      },
    ],
    settings: DEFAULT_SETTINGS,
    version: 4,
  };
}

/**
 * Loads saved state from localStorage, purging any sample/demo employees.
 */
export function loadAppState(): AppStateData {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
    }
    if (!raw) {
      raw = localStorage.getItem(OLDEST_LEGACY_KEY);
    }
    if (!raw) {
      const fresh = getInitialAppState();
      saveAppState(fresh);
      return fresh;
    }
    const parsed = JSON.parse(raw) as AppStateData;
    // Basic schema guarantee
    if (!parsed.departments || !parsed.employees || !parsed.attendance) {
      const fresh = getInitialAppState();
      saveAppState(fresh);
      return fresh;
    }

    // Permanently filter out any demo or sample employees
    if (parsed.employees && parsed.employees.length > 0) {
      const realEmployees = parsed.employees.filter((emp) => !emp.isDemo && !emp.id.startsWith('DES-EC-1') && !emp.id.startsWith('DES-FB-2') && !emp.id.startsWith('DES-YT-3'));
      const removedIds = new Set(
        parsed.employees.filter((emp) => emp.isDemo || emp.id.startsWith('DES-EC-1') || emp.id.startsWith('DES-FB-2') || emp.id.startsWith('DES-YT-3')).map((e) => e.id)
      );

      if (removedIds.size > 0) {
        parsed.employees = realEmployees;
        // Clean up attendance records for demo employees
        const cleanedAttendance: Record<string, AttendanceRecord> = {};
        Object.entries(parsed.attendance || {}).forEach(([k, rec]) => {
          if (!removedIds.has(rec.employeeId)) {
            cleanedAttendance[k] = rec;
          }
        });
        parsed.attendance = cleanedAttendance;

        // Clean up adjustments for demo employees
        if (parsed.adjustments) {
          parsed.adjustments = parsed.adjustments.filter((adj) => !removedIds.has(adj.employeeId));
        }
      }
    }

    // Migrate legacy officeName branding if stored
    if (parsed.settings?.officeName && parsed.settings.officeName.includes('Emergency')) {
      parsed.settings.officeName = parsed.settings.officeName.replace(/Emergency/g, 'Emerge');
    }
    // Purge old demo PIN
    if (parsed.settings?.adminPin === '1234') {
      parsed.settings.adminPin = '';
    }

    if (!parsed.ownerConfig || !parsed.ownerConfig.isRegistered) {
      parsed.ownerConfig = DEFAULT_OWNER_CONFIG;
    }

    parsed.departments = ensureRequiredDepartments(parsed.departments);
    parsed.employeeProfiles = parsed.employeeProfiles || [];
    parsed.salaryPayments = parsed.salaryPayments || [];
    parsed.salaryChangeRequests = parsed.salaryChangeRequests || [];
    parsed.salaryRequestNotes = parsed.salaryRequestNotes || {};
    parsed.salaryAuditLogs = parsed.salaryAuditLogs || [];
    parsed.salaryRules = {
      ...DEFAULT_SALARY_RULES,
      ...(parsed.salaryRules || {}),
    };
    parsed.staffTargets = parsed.staffTargets || {};
    const migratedMonthlyMinutes: Record<string, MonthlyMinutesRecord> = {};
    Object.entries(parsed.monthlyMinutes || {}).forEach(([k, v]) => {
      if (v) {
        const norm = normalizeMonthlyMinutesRecord(v, k);
        migratedMonthlyMinutes[norm.id || k] = norm;
      }
    });
    // Also preserve legacy youtubeProduction entries if not already present in monthlyMinutes
    const empDeptById = new Map<string, string>();
    (parsed.employees || []).forEach((e) => {
      if (e?.id) empDeptById.set(e.id, e.departmentId || '');
    });
    Object.values(parsed.youtubeProduction || {}).forEach((yt) => {
      if (yt?.employeeId && yt?.month) {
        const key = `${yt.employeeId}_${yt.month}`;
        const existing = migratedMonthlyMinutes[key];
        if ((!existing || existing.completedMinutes === 0) && (yt.minutes || 0) > 0) {
          migratedMonthlyMinutes[key] = {
            id: key,
            employeeId: yt.employeeId,
            departmentId: empDeptById.get(yt.employeeId) || existing?.departmentId || '',
            month: yt.month,
            completedMinutes: Math.max(0, Math.round(Number(yt.minutes) || 0)),
            notes: existing?.notes || yt.notes || '',
            updatedAt: yt.updatedAt || existing?.updatedAt || new Date().toISOString(),
            updatedBy: yt.updatedBy || existing?.updatedBy || 'System',
          };
        }
      }
    });
    parsed.monthlyMinutes = migratedMonthlyMinutes;
    const migratedMonthlyLeaves: Record<string, MonthlyLeaveRecord> = {};
    Object.entries(parsed.monthlyLeaves || {}).forEach(([k, v]) => {
      if (v) {
        const norm = normalizeMonthlyLeaveRecord(v, k);
        migratedMonthlyLeaves[norm.id || k] = norm;
      }
    });
    parsed.monthlyLeaves = migratedMonthlyLeaves;
    parsed.calculatedPayrolls = parsed.calculatedPayrolls || {};
    parsed.payrollSnapshots = parsed.payrollSnapshots || {};
    parsed.employeeSnapshots = parsed.employeeSnapshots || {};
    parsed.payrollLocks = parsed.payrollLocks || {};
    parsed.attendanceArchives = parsed.attendanceArchives || {};
    parsed.payrollArchives = parsed.payrollArchives || {};

    saveAppState(parsed);
    return parsed;
  } catch (err) {
    console.error('Failed to load local app state:', err);
    return getInitialAppState();
  }
}

/**
 * Saves state persistently
 */
export function saveAppState(state: AppStateData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to persist app state:', err);
  }
}

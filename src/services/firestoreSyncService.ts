/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../firebase';
import { dataUrlToBlob } from '../components/EmployeeAvatar';
import {
  AppStateData,
  AttendanceArchiveDoc,
  AttendanceRecord,
  AuditLogEntry,
  CalculatedPayrollRecord,
  Department,
  Employee,
  EmployeeMonthlySnapshotDoc,
  EmployeeProfileProjection,
  MonthlyLeaveRecord,
  MonthlyMinutesRecord,
  MonthlyPayrollLock,
  OfficeSettings,
  PayrollArchiveDoc,
  PayrollMonthSnapshotDoc,
  SalaryAdjustment,
  SalaryAuditLogEntry,
  SalaryCalculationRules,
  SalaryChangeRequest,
  SalaryPayment,
  SalaryRequestPrivateNote,
  StaffTargetConfig,
  UserAccount,
  YouTubeEmployeeConfig,
  YouTubeProductionEntry,
} from '../types';
import {
  assertNoUndefinedDeep,
  buildAllAttendanceBackupArchives,
  buildMonthlyAttendanceArchive,
  buildPreviousTestingPayrollArchive,
  computeStableArchiveSignature,
  sanitizeForFirestore,
  toSafeFiniteNumber,
  validateAttendanceArchivePayload,
  validatePayrollArchivePayload,
} from '../utils/attendanceArchive';
import { normalizeMonthlyLeaveRecord, normalizeMonthlyMinutesRecord } from '../utils/calculations';
import {
  DEFAULT_DEPARTMENTS,
  ensureRequiredDepartments,
  normalizeDepartmentKey,
} from '../utils/storage';
import { expandDepartmentIdsForQuery } from '../utils/primaryDepartments';

/**
 * Recursively strips undefined properties across objects AND nested arrays
 * while preserving 0, false, "", null, and Dates for Firestore compatibility.
 */
function cleanForFirestore<T>(obj: T): T {
  return sanitizeForFirestore(obj);
}

export function toEmployeeProfileProjection(emp: Employee): EmployeeProfileProjection {
  return {
    id: emp.id,
    name: emp.name,
    departmentId: emp.departmentId,
    staffType: emp.staffType || 'worker',
    joiningDate: emp.joiningDate,
    shiftStartTime: emp.shiftStartTime,
    shiftEndTime: emp.shiftEndTime,
    dailyWorkingHours: emp.dailyWorkingHours,
    workingDaysPerWeek: emp.workingDaysPerWeek,
    status: emp.status,
    loginAccountStatus: emp.loginAccountStatus,
    linkedUsername: emp.linkedUsername,
    linkedUid: emp.linkedUid,
    canViewSalary: emp.canViewSalary ?? true,
    photoUrl: emp.photoUrl,
    deactivatedAt: emp.deactivatedAt,
    deactivatedBy: emp.deactivatedBy,
    deactivatedByUid: emp.deactivatedByUid,
    deactivatedByRole: emp.deactivatedByRole,
    updatedAt: emp.updatedAt || new Date().toISOString(),
  };
}

export function profileProjectionToEmployee(profile: EmployeeProfileProjection): Employee {
  return {
    id: profile.id,
    name: profile.name,
    departmentId: profile.departmentId,
    staffType: profile.staffType || 'worker',
    monthlySalary: 0, // Masked when salary visibility is restricted
    joiningDate: profile.joiningDate || '',
    shiftStartTime: profile.shiftStartTime || '09:00',
    shiftEndTime: profile.shiftEndTime || '17:00',
    dailyWorkingHours: profile.dailyWorkingHours || 8,
    workingDaysPerWeek: profile.workingDaysPerWeek || 5,
    status: profile.status || 'active',
    contact: {
      paymentMethod: 'Bank Transfer',
    },
    loginAccountStatus: profile.loginAccountStatus,
    linkedUsername: profile.linkedUsername,
    linkedUid: profile.linkedUid,
    canViewSalary: profile.canViewSalary ?? true,
    photoUrl: profile.photoUrl,
    deactivatedAt: profile.deactivatedAt,
    deactivatedBy: profile.deactivatedBy,
    deactivatedByUid: profile.deactivatedByUid,
    deactivatedByRole: profile.deactivatedByRole,
    createdAt: profile.updatedAt || '',
    updatedAt: profile.updatedAt || '',
  };
}

// ==========================================
// 1. INDIVIDUAL ENTITY SYNC (OWNER WRITES)
// ==========================================

export async function saveEmployeeToFirestore(employee: Employee): Promise<void> {
  if (!employee?.id) return;
  const now = employee.updatedAt || new Date().toISOString();
  const docRef = doc(db, 'employees', employee.id);
  const data = cleanForFirestore({
    ...employee,
    canViewSalary: employee.canViewSalary ?? true,
    updatedAt: now,
  });
  await setDoc(docRef, data, { merge: true });

  // Also maintain non-salary projection for restricted Dept Admins & Workers
  const profileRef = doc(db, 'employeeProfiles', employee.id);
  const profileData = cleanForFirestore(toEmployeeProfileProjection({ ...employee, updatedAt: now }));
  await setDoc(profileRef, profileData, { merge: true });
}

export async function deleteEmployeeFromFirestore(employeeId: string): Promise<void> {
  if (!employeeId) return;
  await deleteDoc(doc(db, 'employees', employeeId));
  try {
    await deleteDoc(doc(db, 'employeeProfiles', employeeId));
  } catch {
    // non-blocking
  }
}

/**
 * Uploads a compressed employee profile photo to the configured Firebase Storage bucket
 * and returns its download URL. If the Storage bucket is not enabled, blocked by CORS,
 * or lacks Storage rules, safely falls back to the compact JPEG data URL so the photo
 * still persists in Firestore instead of failing silently.
 */
export async function uploadEmployeePhotoToStorage(
  employeeId: string,
  compressedDataUrl: string
): Promise<{ url: string; storage: 'firebase_storage' | 'firestore_fallback' }> {
  const cleanDataUrl = (compressedDataUrl || '').trim();
  if (!cleanDataUrl || !cleanDataUrl.startsWith('data:image/')) {
    return { url: cleanDataUrl, storage: 'firebase_storage' };
  }

  try {
    const blob = dataUrlToBlob(cleanDataUrl);
    const safeId = employeeId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const path = `employee-photos/${safeId}/${Date.now()}.jpg`;
    const fileRef = storageRef(storage, path);

    const uploadWithTimeout = Promise.race([
      uploadBytes(fileRef, blob, {
        contentType: 'image/jpeg',
        cacheControl: 'public, max-age=31536000',
      }).then(() => getDownloadURL(fileRef)),
      new Promise<never>((_, reject) => {
        window.setTimeout(
          () => reject(new Error('Firebase Storage upload timed out.')),
          10000
        );
      }),
    ]);

    const downloadUrl = await uploadWithTimeout;
    return { url: downloadUrl, storage: 'firebase_storage' };
  } catch (err: any) {
    console.warn(
      'Firebase Storage upload unavailable (falling back to compact Firestore photoUrl):',
      err?.code || err?.message || err
    );
    return { url: cleanDataUrl, storage: 'firestore_fallback' };
  }
}

/**
 * Updates ONLY `photoUrl` and `updatedAt` on both `/employees` and `/employeeProfiles`.
 * Safe for authorized Admin users who cannot alter basic salary or contract fields.
 */
export async function updateEmployeePhotoOnlyInFirestore(
  employeeId: string,
  photoUrl: string
): Promise<void> {
  if (!employeeId) return;
  const now = new Date().toISOString();
  const payload = { photoUrl: photoUrl || '', updatedAt: now };
  await updateDoc(doc(db, 'employees', employeeId), payload);
  try {
    await updateDoc(doc(db, 'employeeProfiles', employeeId), payload);
  } catch {
    // non-blocking if profile projection is missing
  }
}

/**
 * Soft-deactivates an employee with audit metadata (who & when) on both /employees and /employeeProfiles.
 * Never deletes historical salary, payment, leave, minutes, or audit records.
 * Matches Firestore rule allowlist for authorized Admins with `canDeactivateStaff == true`.
 */
export async function deactivateEmployeeInFirestore(
  employeeId: string,
  meta: {
    deactivatedAt: string;
    deactivatedBy: string;
    deactivatedByUid: string;
    deactivatedByRole: 'owner' | 'admin';
  }
): Promise<void> {
  if (!employeeId) return;
  const payload = {
    status: 'inactive',
    deactivatedAt: meta.deactivatedAt,
    deactivatedBy: meta.deactivatedBy,
    deactivatedByUid: meta.deactivatedByUid,
    deactivatedByRole: meta.deactivatedByRole,
    updatedAt: meta.deactivatedAt,
  };
  await updateDoc(doc(db, 'employees', employeeId), payload);
  try {
    await updateDoc(doc(db, 'employeeProfiles', employeeId), payload);
  } catch {
    // non-blocking if profile projection is missing
  }
}

/**
 * Owner-only reactivation restoring a soft-deactivated employee back to active status.
 */
export async function reactivateEmployeeInFirestore(employeeId: string): Promise<void> {
  if (!employeeId) return;
  const payload = {
    status: 'active',
    updatedAt: new Date().toISOString(),
  };
  await updateDoc(doc(db, 'employees', employeeId), payload);
  try {
    await updateDoc(doc(db, 'employeeProfiles', employeeId), payload);
  } catch {
    // non-blocking if profile projection is missing
  }
}

export async function saveAttendanceToFirestore(record: AttendanceRecord): Promise<void> {
  if (!record?.id) {
    throw new Error('Invalid attendance record ID.');
  }
  const docRef = doc(db, 'attendance', record.id);
  const data = cleanForFirestore({
    ...record,
    updatedAt: record.updatedAt || new Date().toISOString(),
  });
  try {
    await setDoc(docRef, data);
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${record.id}`);
    }
    throw err;
  }
}

export async function deleteAttendanceFromFirestore(recordId: string): Promise<void> {
  if (!recordId) return;
  try {
    await deleteDoc(doc(db, 'attendance', recordId));
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.DELETE, `attendance/${recordId}`);
    }
    throw err;
  }
}

export async function saveBatchAttendanceToFirestore(records: AttendanceRecord[]): Promise<void> {
  if (!records || records.length === 0) return;
  const chunkSize = 400;
  try {
    for (let i = 0; i < records.length; i += chunkSize) {
      const chunk = records.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        if (r?.id) {
          const ref = doc(db, 'attendance', r.id);
          batch.set(ref, cleanForFirestore(r));
        }
      }
      await batch.commit();
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, 'attendance');
    }
    throw err;
  }
}

export async function saveSalaryAdjustmentToFirestore(adjustment: SalaryAdjustment): Promise<void> {
  if (!adjustment?.id) return;
  const docRef = doc(db, 'adjustments', adjustment.id);
  const data = cleanForFirestore({
    ...adjustment,
  });
  await setDoc(docRef, data, { merge: true });
}

export async function deleteSalaryAdjustmentFromFirestore(adjustmentId: string): Promise<void> {
  if (!adjustmentId) return;
  await deleteDoc(doc(db, 'adjustments', adjustmentId));
}

export async function saveSalaryPaymentToFirestore(payment: SalaryPayment): Promise<void> {
  if (!payment?.id) return;
  const docRef = doc(db, 'salaryPayments', payment.id);
  const data = cleanForFirestore({
    ...payment,
    updatedAt: payment.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function deleteSalaryPaymentFromFirestore(paymentId: string): Promise<void> {
  if (!paymentId) return;
  await deleteDoc(doc(db, 'salaryPayments', paymentId));
}

export async function saveSalaryChangeRequestToFirestore(req: SalaryChangeRequest): Promise<void> {
  if (!req?.id) return;
  const docRef = doc(db, 'salaryChangeRequests', req.id);
  const data = cleanForFirestore({
    ...req,
    updatedAt: req.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveSalaryRequestPrivateNoteToFirestore(note: SalaryRequestPrivateNote): Promise<void> {
  if (!note?.requestId) return;
  const docRef = doc(db, 'salaryRequestNotes', note.requestId);
  const data = cleanForFirestore({
    ...note,
    updatedAt: note.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveSalaryAuditLogToFirestore(entry: SalaryAuditLogEntry): Promise<void> {
  if (!entry?.id) return;
  const docRef = doc(db, 'salaryAuditLogs', entry.id);
  const data = cleanForFirestore(entry);
  await setDoc(docRef, data);
}

export async function saveAuditLogToFirestore(entry: AuditLogEntry): Promise<void> {
  if (!entry?.id) return;
  const docRef = doc(db, 'auditLogs', entry.id);
  await setDoc(docRef, cleanForFirestore(entry));
}

export async function saveDepartmentToFirestore(department: Department): Promise<void> {
  if (!department?.id) return;
  const docRef = doc(db, 'departments', department.id);
  const data = cleanForFirestore({
    ...department,
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveSettingsToFirestore(settings: OfficeSettings): Promise<void> {
  const docRef = doc(db, 'settings', 'office_settings');
  const data = cleanForFirestore({
    ...settings,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveMonthlyPayrollLockToFirestore(month: string, lock: MonthlyPayrollLock): Promise<void> {
  if (!month) return;
  const docRef = doc(db, 'payrollLocks', month);
  const data = cleanForFirestore({
    ...lock,
    month,
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveSpecialWorkingDatesToFirestore(datesMap: Record<string, boolean>): Promise<void> {
  const docRef = doc(db, 'settings', 'special_working_dates');
  await setDoc(docRef, { dates: datesMap, updatedAt: new Date().toISOString() });
}

/**
 * Owner-only atomic monthly attendance archive + reset.
 * 1. Fetches any server-side /attendance records in targetMonth so records added by Dept Admins on other devices are included.
 * 2. Builds an immutable AttendanceArchiveDoc and persists it FIRST (or atomically in a single writeBatch <= 450 ops).
 * 3. Deletes ONLY `/attendance` documents within `targetMonth` (plus month-scoped specialWorkingDates if any).
 * Never deletes users, employees, departments, salaries, monthlyMinutes, adjustments, or other months' attendance.
 */
export async function archiveAndResetMonthlyAttendanceInFirestore(params: {
  targetMonth: string;
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  localMonthRecords: AttendanceRecord[];
  employees: Employee[];
  departments: Department[];
  nextSpecialWorkingDates: Record<string, boolean>;
  specialWorkingDatesCleared: string[];
}): Promise<{ archiveDoc: AttendanceArchiveDoc; deletedIds: string[] }> {
  const {
    targetMonth,
    archivedBy,
    archivedByUid,
    reason,
    localMonthRecords,
    employees,
    departments,
    nextSpecialWorkingDates,
    specialWorkingDatesCleared,
  } = params;

  const startDate = `${targetMonth}-01`;
  const endDate = `${targetMonth}-31`;

  // Merge remote server docs + local month records cleanly so no multi-device record is skipped
  const mergedById = new Map<string, AttendanceRecord>();
  localMonthRecords.forEach((rec) => {
    if (rec?.id && rec.date?.startsWith(`${targetMonth}-`)) {
      mergedById.set(rec.id, rec);
    }
  });

  try {
    const qMonth = query(
      collection(db, 'attendance'),
      where('date', '>=', startDate),
      where('date', '<=', endDate)
    );
    const snap = await getDocs(qMonth);
    snap.forEach((d) => {
      const rec = d.data() as AttendanceRecord;
      const docId = rec?.id || d.id;
      if (docId) {
        mergedById.set(docId, { ...rec, id: docId });
      }
    });
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.LIST, 'attendance');
    }
    throw err;
  }

  const allMonthRecords = Array.from(mergedById.values());
  const allMonthIds = allMonthRecords.map((r) => r.id);

  const monthSig = computeStableArchiveSignature(
    JSON.stringify({
      targetMonth,
      archivedByUid,
      specialWorkingDatesCleared,
      records: allMonthRecords
        .map((r) => `${r.id}|${r.date}|${r.status}|${r.updatedAt || ''}`)
        .sort(),
    })
  );

  const rawArchiveDoc = buildMonthlyAttendanceArchive({
    month: targetMonth,
    archivedBy,
    archivedByUid,
    reason,
    records: allMonthRecords,
    employees,
    departments,
    specialWorkingDatesCleared,
    archiveId: `${targetMonth}_reset_${monthSig}`,
  });

  const archiveDoc = validateAttendanceArchivePayload(rawArchiveDoc, archivedByUid);
  const archiveRef = doc(db, 'attendanceArchives', archiveDoc.id);
  const specialDatesRef = doc(db, 'settings', 'special_working_dates');
  const shouldUpdateSpecialDates = specialWorkingDatesCleared.length > 0;

  let archiveAlreadyExists = false;
  try {
    const existingArchive = await getDocFromServer(archiveRef);
    archiveAlreadyExists = existingArchive.exists();
  } catch {
    archiveAlreadyExists = false;
  }

  const totalBatchOps =
    (archiveAlreadyExists ? 0 : 1) + allMonthIds.length + (shouldUpdateSpecialDates ? 1 : 0);

  try {
    if (!archiveAlreadyExists && totalBatchOps <= 450) {
      // Atomic single writeBatch: archive create + month attendance deletions (+ optional special dates update)
      const batch = writeBatch(db);
      batch.set(archiveRef, archiveDoc);
      allMonthIds.forEach((id) => {
        batch.delete(doc(db, 'attendance', id));
      });
      if (shouldUpdateSpecialDates) {
        batch.set(specialDatesRef, {
          dates: nextSpecialWorkingDates,
          updatedAt: new Date().toISOString(),
        });
      }
      await batch.commit();
    } else {
      // Save and server-verify immutable archive FIRST before deleting any record
      if (!archiveAlreadyExists) {
        await setDoc(archiveRef, archiveDoc);
      }
      const verifySnap = await getDocFromServer(archiveRef);
      if (!verifySnap.exists()) {
        throw new Error('Archive verification failed before attendance reset. No attendance records were deleted.');
      }

      const chunkSize = 400;
      for (let i = 0; i < allMonthIds.length; i += chunkSize) {
        const chunk = allMonthIds.slice(i, i + chunkSize);
        const delBatch = writeBatch(db);
        chunk.forEach((id) => {
          delBatch.delete(doc(db, 'attendance', id));
        });
        await delBatch.commit();
      }

      if (shouldUpdateSpecialDates) {
        await setDoc(specialDatesRef, {
          dates: nextSpecialWorkingDates,
          updatedAt: new Date().toISOString(),
        });
      }
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, `attendanceArchives/${archiveDoc.id}`);
    }
    throw err;
  }

  return { archiveDoc, deletedIds: allMonthIds };
}

/**
 * Owner-only safe global attendance reset ("Reset All Attendance"):
 * 1. Fetches ALL documents in `/attendance` and `/settings/special_working_dates` across all months/dates.
 * 2. Builds immutable per-month AttendanceArchiveDoc backups and persists + verifies them BEFORE any deletions.
 * 3. Deletes ONLY `/attendance` documents and clears `settings/special_working_dates` to `{}`.
 * Never deletes or modifies users, employees, admins, departments, salaries, monthlyMinutes, adjustments, or payments.
 */
export async function archiveAndResetAllAttendanceInFirestore(params: {
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  localAttendanceMap: Record<string, AttendanceRecord>;
  localSpecialWorkingDates?: Record<string, boolean>;
  employees: Employee[];
  departments: Department[];
  fallbackMonth?: string;
}): Promise<{
  archiveDocs: AttendanceArchiveDoc[];
  deletedIds: string[];
  archivedMonths: string[];
  clearedSpecialDates: string[];
}> {
  const {
    archivedBy,
    archivedByUid,
    reason,
    localAttendanceMap,
    localSpecialWorkingDates,
    employees,
    departments,
    fallbackMonth,
  } = params;

  const mergedById = new Map<string, AttendanceRecord>();
  Object.entries(localAttendanceMap || {}).forEach(([key, rec]) => {
    const id = rec?.id || key;
    if (id && rec) {
      mergedById.set(id, { ...rec, id });
    }
  });

  const remoteDocIdsToDelete = new Set<string>();
  try {
    const allAttSnap = await getDocs(collection(db, 'attendance'));
    allAttSnap.forEach((d) => {
      remoteDocIdsToDelete.add(d.id);
      const rec = d.data() as AttendanceRecord;
      const docId = rec?.id || d.id;
      if (docId && rec) {
        mergedById.set(docId, { ...rec, id: docId });
      }
    });
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.LIST, 'attendance');
    }
    throw err;
  }

  let mergedSpecialDates: Record<string, boolean> = { ...(localSpecialWorkingDates || {}) };
  try {
    const specialSnap = await getDoc(doc(db, 'settings', 'special_working_dates'));
    if (specialSnap.exists()) {
      const remoteDates = (specialSnap.data()?.dates || {}) as Record<string, boolean>;
      Object.entries(remoteDates).forEach(([k, v]) => {
        if (v) mergedSpecialDates[k] = true;
      });
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.GET, 'settings/special_working_dates');
    }
    throw err;
  }

  const allRecords = Array.from(mergedById.values());
  const allDocIdsToDelete = Array.from(
    new Set([...allRecords.map((r) => r.id).filter(Boolean), ...Array.from(remoteDocIdsToDelete)])
  );

  const { archiveDocs: rawArchiveDocs, distinctMonths, clearedSpecialDates } =
    buildAllAttendanceBackupArchives({
      archivedBy,
      archivedByUid,
      reason,
      records: allRecords,
      employees,
      departments,
      specialWorkingDates: mergedSpecialDates,
      fallbackMonth,
    });

  const validatedArchives = rawArchiveDocs.map((arch) =>
    validateAttendanceArchivePayload(arch, archivedByUid)
  );

  const specialDatesRef = doc(db, 'settings', 'special_working_dates');
  const shouldClearSpecialDates = clearedSpecialDates.length > 0;
  const nowIso = new Date().toISOString();

  if (validatedArchives.length === 0 && allDocIdsToDelete.length === 0 && !shouldClearSpecialDates) {
    return {
      archiveDocs: [],
      deletedIds: [],
      archivedMonths: [],
      clearedSpecialDates: [],
    };
  }

  // Save + server-verify ALL backup archives idempotently BEFORE deleting any attendance record
  const verifiedArchiveDocs: AttendanceArchiveDoc[] = [];
  try {
    for (const arch of validatedArchives) {
      const archiveRef = doc(db, 'attendanceArchives', arch.id);
      const existingSnap = await getDocFromServer(archiveRef).catch(() => null);
      if (existingSnap?.exists()) {
        verifiedArchiveDocs.push(existingSnap.data() as AttendanceArchiveDoc);
        continue;
      }
      await setDoc(archiveRef, arch);
      const verifySnap = await getDocFromServer(archiveRef);
      if (!verifySnap.exists()) {
        throw new Error(
          `Backup archive verification failed (${arch.id}) before clearing attendance. No attendance records were deleted.`
        );
      }
      verifiedArchiveDocs.push(arch);
    }

    const chunkSize = 400;
    for (let i = 0; i < allDocIdsToDelete.length; i += chunkSize) {
      const chunk = allDocIdsToDelete.slice(i, i + chunkSize);
      const delBatch = writeBatch(db);
      chunk.forEach((id) => {
        delBatch.delete(doc(db, 'attendance', id));
      });
      await delBatch.commit();
    }

    if (shouldClearSpecialDates) {
      await setDoc(specialDatesRef, { dates: {}, updatedAt: nowIso });
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, 'attendanceArchives');
    }
    throw err;
  }

  return {
    archiveDocs: verifiedArchiveDocs,
    deletedIds: allDocIdsToDelete,
    archivedMonths: distinctMonths,
    clearedSpecialDates,
  };
}

export interface CompleteTestResetVerification {
  allClearedCollectionsZero: boolean;
  preservedCountsUnchanged: boolean;
  activeCycleMonthSaved: string;
  remainingCounts: {
    attendance: number;
    specialWorkingDates: number;
    adjustments: number;
    monthlyMinutes: number;
    youtubeProduction: number;
    payrollLocks: number;
    payrollSnapshots: number;
    employeePayrollSnapshots: number;
    salaryChangeRequests: number;
    salaryRequestNotes: number;
  };
  preservedCounts: {
    employeesBefore: number;
    employeesAfter: number;
    departmentsBefore: number;
    departmentsAfter: number;
    salaryPaymentsBefore: number;
    salaryPaymentsAfter: number;
    salaryPaymentsTotalBefore: number;
    salaryPaymentsTotalAfter: number;
  };
}

export interface VerifiedCompleteTestArchivesResult {
  attendanceArchiveDocs: AttendanceArchiveDoc[];
  payrollArchiveDoc: PayrollArchiveDoc;
  createdCount: number;
  reusedCount: number;
  archivedMonths: string[];
  clearedSpecialDates: string[];
  preservedPaymentsCount: number;
  preservedPaymentsTotal: number;
  employeesBeforeCount: number;
  departmentsBeforeCount: number;
  salaryPaymentsBeforeCount: number;
  targetsByCollection: Array<{ col: string; ids: string[] }>;
}

/**
 * Checks whether an already-persisted archive in Firestore matches the current un-reset
 * testing dataset (created after lastTestResetAt) so retries after a failed run never
 * create duplicate archive documents.
 */
function findMatchingExistingAttendanceArchive(
  candidate: AttendanceArchiveDoc,
  existingArchives: AttendanceArchiveDoc[],
  lastResetIso: string
): AttendanceArchiveDoc | null {
  const byId = existingArchives.find((a) => a.id === candidate.id);
  if (byId) return byId;

  const candFirstId = candidate.records[0]?.id || '';
  const candLastId = candidate.records[candidate.records.length - 1]?.id || '';

  return (
    existingArchives.find((a) => {
      if (lastResetIso && a.archivedAt <= lastResetIso) return false;
      if (a.month !== candidate.month) return false;
      if ((a.periodLabel || '') !== (candidate.periodLabel || '')) return false;
      if (a.recordCount !== candidate.recordCount) return false;
      if (a.totalStaffAffected !== candidate.totalStaffAffected) return false;
      if (
        (a.summaryTotals?.totalWorkedMinutes ?? 0) !==
          (candidate.summaryTotals?.totalWorkedMinutes ?? 0) ||
        (a.summaryTotals?.totalAttendanceDeductions ?? 0) !==
          (candidate.summaryTotals?.totalAttendanceDeductions ?? 0)
      ) {
        return false;
      }
      if (candidate.recordCount > 0) {
        const exFirst = a.records?.[0]?.id || '';
        const exLast = a.records?.[a.records.length - 1]?.id || '';
        if (exFirst !== candFirstId || exLast !== candLastId) return false;
      }
      return true;
    }) || null
  );
}

function findMatchingExistingPayrollArchive(
  candidate: PayrollArchiveDoc,
  existingArchives: PayrollArchiveDoc[],
  lastResetIso: string
): PayrollArchiveDoc | null {
  const byId = existingArchives.find((a) => a.id === candidate.id);
  if (byId) return byId;

  return (
    existingArchives.find((a) => {
      if (lastResetIso && a.archivedAt <= lastResetIso) return false;
      if (a.periodLabel !== candidate.periodLabel) return false;
      if (a.newCycleStartMonth !== candidate.newCycleStartMonth) return false;
      if (JSON.stringify(a.months || []) !== JSON.stringify(candidate.months || [])) return false;
      if ((a.employeeSummaries?.length || 0) !== candidate.employeeSummaries.length) return false;
      if ((a.preservedPaymentsCount ?? 0) !== candidate.preservedPaymentsCount) return false;
      if ((a.preservedPaymentsTotal ?? 0) !== candidate.preservedPaymentsTotal) return false;
      return true;
    }) || null
  );
}

/**
 * STAGE 1 ONLY (SAFE — ZERO DELETIONS):
 * Fetches testing collections, builds "Previous Testing Period" attendance & payroll archives,
 * recursively sanitizes & strictly validates every field (0 undefined fields), prevents duplicates
 * on retries, writes archives to Firestore, and verifies each document exists via getDocFromServer.
 */
export async function verifyAndCreateCompleteTestArchivesInFirestore(params: {
  targetNewMonth: string;
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  localState: AppStateData;
}): Promise<VerifiedCompleteTestArchivesResult> {
  const { targetNewMonth, archivedBy, archivedByUid, reason, localState } = params;
  const nowIso = new Date().toISOString();

  if (!/^\d{4}-\d{2}$/.test(targetNewMonth)) {
    throw new Error('Invalid target start month format. Expected YYYY-MM.');
  }
  if (!archivedByUid) {
    throw new Error('Owner authentication UID is required to create verified archives.');
  }

  const fetchCollectionDocs = async <T>(
    collectionName: string
  ): Promise<Array<{ id: string; data: T }>> => {
    try {
      const snap = await getDocs(collection(db, collectionName));
      return snap.docs.map((d) => ({ id: d.id, data: d.data() as T }));
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.LIST, collectionName);
      }
      throw err;
    }
  };

  // 1. Fetch remote collections + existing archives (strictly read-only; zero deletes)
  const [
    remoteAttDocs,
    remoteAdjDocs,
    remoteMinsDocs,
    remoteYtProdDocs,
    remoteLockDocs,
    remotePayrollSnapDocs,
    remoteEmpSnapDocs,
    remoteCalcPayrollDocs,
    remoteReqDocs,
    remoteReqNoteDocs,
    remotePayDocs,
    remoteEmpDocs,
    remoteDeptDocs,
    remoteAttArchiveDocs,
    remotePayrollArchiveDocs,
    specialDatesSnap,
  ] = await Promise.all([
    fetchCollectionDocs<AttendanceRecord>('attendance'),
    fetchCollectionDocs<SalaryAdjustment>('adjustments'),
    fetchCollectionDocs<MonthlyMinutesRecord>('monthlyMinutes'),
    fetchCollectionDocs<YouTubeProductionEntry>('youtubeProduction'),
    fetchCollectionDocs<MonthlyPayrollLock>('payrollLocks'),
    fetchCollectionDocs<PayrollMonthSnapshotDoc>('payrollSnapshots'),
    fetchCollectionDocs<EmployeeMonthlySnapshotDoc>('employeePayrollSnapshots'),
    fetchCollectionDocs<CalculatedPayrollRecord>('calculatedPayrolls'),
    fetchCollectionDocs<SalaryChangeRequest>('salaryChangeRequests'),
    fetchCollectionDocs<SalaryRequestPrivateNote>('salaryRequestNotes'),
    fetchCollectionDocs<SalaryPayment>('salaryPayments'),
    fetchCollectionDocs<Employee>('employees'),
    fetchCollectionDocs<Department>('departments'),
    fetchCollectionDocs<AttendanceArchiveDoc>('attendanceArchives'),
    fetchCollectionDocs<PayrollArchiveDoc>('payrollArchives'),
    getDoc(doc(db, 'settings', 'special_working_dates')).catch((err: any) => {
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.GET, 'settings/special_working_dates');
      }
      throw err;
    }),
  ]);

  const employeesBeforeCount = remoteEmpDocs.length;
  const departmentsBeforeCount = remoteDeptDocs.length;
  const salaryPaymentsBeforeCount = remotePayDocs.length;

  // Merge preserved employees & departments (local + remote) for faithful archive labeling
  const empById = new Map<string, Employee>();
  (localState.employees || []).forEach((e) => {
    if (e?.id) empById.set(e.id, e);
  });
  remoteEmpDocs.forEach((d) => {
    if (d.data?.id) empById.set(d.data.id, d.data);
  });

  const deptById = new Map<string, Department>();
  (localState.departments || []).forEach((d) => {
    if (d?.id) deptById.set(d.id, d);
  });
  remoteDeptDocs.forEach((d) => {
    if (d.data?.id) deptById.set(d.data.id, d.data);
  });

  const mergedEmployees = Array.from(empById.values());
  const mergedDepartments = ensureRequiredDepartments(Array.from(deptById.values()));

  // Merge payments strictly READ-ONLY so warnings & archive counts reflect all server+local payouts
  const payById = new Map<string, SalaryPayment>();
  (localState.salaryPayments || []).forEach((p) => {
    if (p?.id) payById.set(p.id, p);
  });
  remotePayDocs.forEach((d) => {
    const id = d.data?.id || d.id;
    if (id && d.data) payById.set(id, { ...d.data, id });
  });
  const preservedPayments = Array.from(payById.values());
  const preservedPaymentsTotal = Math.max(
    0,
    Math.round(
      preservedPayments.reduce((sum, p) => sum + toSafeFiniteNumber(p?.paidAmount, 0), 0) * 100
    ) / 100
  );

  // Merge all testing-period records across local + remote
  const attMap = new Map<string, AttendanceRecord>();
  Object.entries(localState.attendance || {}).forEach(([k, rec]) => {
    const id = rec?.id || k;
    if (id && rec) attMap.set(id, { ...rec, id });
  });
  const remoteAttDocIds = new Set<string>();
  remoteAttDocs.forEach((d) => {
    remoteAttDocIds.add(d.id);
    const id = d.data?.id || d.id;
    if (id && d.data) attMap.set(id, { ...d.data, id });
  });

  const mergedSpecialDates: Record<string, boolean> = {
    ...(localState.specialWorkingDates || {}),
  };
  if (specialDatesSnap.exists()) {
    const rDates = (specialDatesSnap.data()?.dates || {}) as Record<string, boolean>;
    Object.entries(rDates).forEach(([k, v]) => {
      if (v) mergedSpecialDates[k] = true;
    });
  }

  const adjMap = new Map<string, SalaryAdjustment>();
  (localState.adjustments || []).forEach((a) => {
    if (a?.id) adjMap.set(a.id, a);
  });
  remoteAdjDocs.forEach((d) => {
    const id = d.data?.id || d.id;
    if (id && d.data) adjMap.set(id, { ...d.data, id });
  });

  const minsObj: Record<string, MonthlyMinutesRecord> = {};
  Object.entries(localState.monthlyMinutes || {}).forEach(([k, v]) => {
    if (v) minsObj[k] = normalizeMonthlyMinutesRecord(v, k);
  });
  remoteMinsDocs.forEach((d) => {
    if (d.data) minsObj[d.id] = normalizeMonthlyMinutesRecord(d.data, d.id);
  });

  const ytProdObj: Record<string, YouTubeProductionEntry> = {
    ...(localState.youtubeProduction || {}),
  };
  remoteYtProdDocs.forEach((d) => {
    if (d.data) ytProdObj[d.id] = d.data;
  });

  const locksObj: Record<string, MonthlyPayrollLock> = {
    ...(localState.payrollLocks || {}),
  };
  remoteLockDocs.forEach((d) => {
    if (d.data) locksObj[d.id] = d.data;
  });

  const payrollSnapsObj: Record<string, PayrollMonthSnapshotDoc> = {
    ...(localState.payrollSnapshots || {}),
  };
  remotePayrollSnapDocs.forEach((d) => {
    if (d.data) payrollSnapsObj[d.id] = d.data;
  });

  const empSnapsObj: Record<string, EmployeeMonthlySnapshotDoc> = {
    ...(localState.employeeSnapshots || {}),
  };
  remoteEmpSnapDocs.forEach((d) => {
    if (d.data) empSnapsObj[d.id] = d.data;
  });

  const reqIds = Array.from(
    new Set([
      ...(localState.salaryChangeRequests || []).map((r) => r.id).filter(Boolean),
      ...remoteReqDocs.map((d) => d.id),
    ])
  );
  const reqNoteIds = Array.from(
    new Set([
      ...Object.keys(localState.salaryRequestNotes || {}).filter(Boolean),
      ...remoteReqNoteDocs.map((d) => d.id),
    ])
  );

  // 2. Build & validate immutable Archives labeled "Previous Testing Period"
  const cleanReason =
    reason?.trim() ||
    `Previous Testing Period archived prior to starting fresh cycle (${targetNewMonth})`;

  const {
    archiveDocs: rawAttendanceArchiveDocs,
    distinctMonths: archivedMonths,
    clearedSpecialDates,
  } = buildAllAttendanceBackupArchives({
    archivedBy,
    archivedByUid,
    reason: cleanReason,
    periodLabel: 'Previous Testing Period',
    records: Array.from(attMap.values()),
    employees: mergedEmployees,
    departments: mergedDepartments,
    specialWorkingDates: mergedSpecialDates,
    fallbackMonth: localState.settings?.activeCycleMonth || nowIso.slice(0, 7),
    archivedAt: nowIso,
  });

  const validatedAttendanceArchiveDocs = rawAttendanceArchiveDocs.map((arch) =>
    validateAttendanceArchivePayload(arch, archivedByUid)
  );

  const rawPayrollArchiveDoc = buildPreviousTestingPayrollArchive({
    archivedBy,
    archivedByUid,
    reason: cleanReason,
    newCycleStartMonth: targetNewMonth,
    employees: mergedEmployees,
    departments: mergedDepartments,
    attendanceRecords: Array.from(attMap.values()),
    specialWorkingDates: mergedSpecialDates,
    adjustments: Array.from(adjMap.values()),
    monthlyMinutes: minsObj,
    staffTargets: localState.staffTargets || {},
    salaryRules: localState.salaryRules || {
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
      updatedAt: nowIso,
      updatedBy: archivedBy,
    },
    settings: localState.settings,
    payrollLocks: locksObj,
    payrollSnapshots: payrollSnapsObj,
    employeeSnapshots: empSnapsObj,
    youtubeProduction: ytProdObj,
    youtubeConfigs: localState.youtubeConfigs,
    salaryChangeRequestsCount: reqIds.length,
    salaryRequestNotesCount: reqNoteIds.length,
    preservedPayments,
    fallbackMonth: localState.settings?.activeCycleMonth || nowIso.slice(0, 7),
    archivedAt: nowIso,
    lastTestResetAt: localState.settings?.lastTestResetAt || '',
  });

  const validatedPayrollArchiveDoc = validatePayrollArchivePayload(
    rawPayrollArchiveDoc,
    archivedByUid
  );

  // 3. Persist & server-verify ALL archives BEFORE any reset deletion (with duplicate prevention!)
  const existingAttArchives = remoteAttArchiveDocs.map((d) => ({ ...d.data, id: d.data?.id || d.id }));
  const existingPayrollArchives = remotePayrollArchiveDocs.map((d) => ({
    ...d.data,
    id: d.data?.id || d.id,
  }));
  const lastResetIso = localState.settings?.lastTestResetAt || '';

  const finalAttendanceArchiveDocs: AttendanceArchiveDoc[] = [];
  let createdCount = 0;
  let reusedCount = 0;

  for (const arch of validatedAttendanceArchiveDocs) {
    const matchedExisting = findMatchingExistingAttendanceArchive(
      arch,
      existingAttArchives,
      lastResetIso
    );
    const targetId = matchedExisting ? matchedExisting.id : arch.id;
    const ref = doc(db, 'attendanceArchives', targetId);

    try {
      const serverCheck = await getDocFromServer(ref).catch(() => null);
      if (serverCheck?.exists()) {
        finalAttendanceArchiveDocs.push(serverCheck.data() as AttendanceArchiveDoc);
        reusedCount += 1;
        continue;
      }

      // Final deep undefined check right before setDoc()
      assertNoUndefinedDeep(arch, `attendanceArchives/${arch.id}`);
      await setDoc(ref, arch);
      const verifySnap = await getDocFromServer(ref);
      if (!verifySnap.exists()) {
        throw new Error(
          `Attendance archive verification failed (${arch.id}). Aborting reset; no test records were deleted.`
        );
      }
      finalAttendanceArchiveDocs.push(arch);
      createdCount += 1;
    } catch (err: any) {
      if (err?.code === 'permission-denied') {
        handleFirestoreError(err, OperationType.WRITE, `attendanceArchives/${targetId}`);
      }
      throw new Error(
        `Archive creation failed for attendanceArchives/${targetId}: ${err?.message || 'Unknown error'}. No attendance or payroll data was cleared.`
      );
    }
  }

  let finalPayrollArchiveDoc: PayrollArchiveDoc;
  const matchedPayrollExisting = findMatchingExistingPayrollArchive(
    validatedPayrollArchiveDoc,
    existingPayrollArchives,
    lastResetIso
  );
  const targetPayrollId = matchedPayrollExisting
    ? matchedPayrollExisting.id
    : validatedPayrollArchiveDoc.id;
  const payrollArchiveRef = doc(db, 'payrollArchives', targetPayrollId);

  try {
    const serverPayrollCheck = await getDocFromServer(payrollArchiveRef).catch(() => null);
    if (serverPayrollCheck?.exists()) {
      finalPayrollArchiveDoc = serverPayrollCheck.data() as PayrollArchiveDoc;
      reusedCount += 1;
    } else {
      assertNoUndefinedDeep(
        validatedPayrollArchiveDoc,
        `payrollArchives/${validatedPayrollArchiveDoc.id}`
      );
      await setDoc(payrollArchiveRef, validatedPayrollArchiveDoc);
      const payrollSnap = await getDocFromServer(payrollArchiveRef);
      if (!payrollSnap.exists()) {
        throw new Error(
          `Payroll archive verification failed (${validatedPayrollArchiveDoc.id}). Aborting reset; no test records were deleted.`
        );
      }
      finalPayrollArchiveDoc = validatedPayrollArchiveDoc;
      createdCount += 1;
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, `payrollArchives/${targetPayrollId}`);
    }
    throw new Error(
      `Archive creation failed for payrollArchives/${targetPayrollId}: ${err?.message || 'Unknown error'}. No attendance or payroll data was cleared.`
    );
  }

  const targetsByCollection: Array<{ col: string; ids: string[] }> = [
    {
      col: 'attendance',
      ids: Array.from(
        new Set([...Array.from(attMap.keys()), ...Array.from(remoteAttDocIds)])
      ).filter(Boolean),
    },
    { col: 'adjustments', ids: Array.from(adjMap.keys()).filter(Boolean) },
    { col: 'monthlyMinutes', ids: Object.keys(minsObj).filter(Boolean) },
    { col: 'youtubeProduction', ids: Object.keys(ytProdObj).filter(Boolean) },
    { col: 'payrollLocks', ids: Object.keys(locksObj).filter(Boolean) },
    { col: 'payrollSnapshots', ids: Object.keys(payrollSnapsObj).filter(Boolean) },
    { col: 'employeePayrollSnapshots', ids: Object.keys(empSnapsObj).filter(Boolean) },
    {
      col: 'calculatedPayrolls',
      ids: Array.from(
        new Set([
          ...Object.keys(localState.calculatedPayrolls || {}),
          ...remoteCalcPayrollDocs.map((d) => d.id),
        ])
      ).filter(Boolean),
    },
    { col: 'salaryChangeRequests', ids: reqIds.filter(Boolean) },
    { col: 'salaryRequestNotes', ids: reqNoteIds.filter(Boolean) },
  ];

  return {
    attendanceArchiveDocs: finalAttendanceArchiveDocs,
    payrollArchiveDoc: finalPayrollArchiveDoc,
    createdCount,
    reusedCount,
    archivedMonths,
    clearedSpecialDates,
    preservedPaymentsCount: preservedPayments.length,
    preservedPaymentsTotal,
    employeesBeforeCount,
    departmentsBeforeCount,
    salaryPaymentsBeforeCount,
    targetsByCollection,
  };
}

/**
 * COMPLETE OWNER-ONLY TEST DATA RESET:
 * 1. Runs `verifyAndCreateCompleteTestArchivesInFirestore` FIRST (sanitizes, validates, deduplicates,
 *    writes & server-verifies every archive via getDocFromServer BEFORE any delete can run).
 * 2. Performs targeted chunked deletions ONLY on testing collections:
 *    - attendance, settings/special_working_dates, adjustments, monthlyMinutes, youtubeProduction,
 *      payrollLocks, payrollSnapshots, employeePayrollSnapshots, salaryChangeRequests, salaryRequestNotes.
 * 3. Sets `settings/office_settings.activeCycleMonth = targetNewMonth` (default '2026-12') and `lastTestResetAt`.
 * 4. NEVER deletes or modifies: owner_config, users, employees, employeeProfiles, departments,
 *    staffTargets, youtubeConfigs, settings/salary_rules, salaryPayments, archives, or auditLogs.
 * 5. Runs post-reset verification confirming cleared collections == 0 and preserved counts & payment totals unchanged.
 */
export async function archiveAndResetCompleteTestDataInFirestore(params: {
  targetNewMonth: string;
  archivedBy: string;
  archivedByUid: string;
  reason?: string;
  localState: AppStateData;
}): Promise<{
  attendanceArchiveDocs: AttendanceArchiveDoc[];
  payrollArchiveDoc: PayrollArchiveDoc;
  deletedCountsByCollection: Record<string, number>;
  totalDeletedCount: number;
  archivedMonths: string[];
  clearedSpecialDates: string[];
  preservedPaymentsCount: number;
  preservedPaymentsTotal: number;
  lastTestResetAt: string;
  verification: CompleteTestResetVerification;
}> {
  const { targetNewMonth, archivedBy, archivedByUid, reason, localState } = params;
  const nowIso = new Date().toISOString();

  // STEP A: Create & server-verify ALL archives FIRST. If anything fails here, nothing is deleted!
  const archiveStage = await verifyAndCreateCompleteTestArchivesInFirestore({
    targetNewMonth,
    archivedBy,
    archivedByUid,
    reason,
    localState,
  });

  // Extra safety guard: re-verify every archive exists on server before deleting anything
  for (const arch of archiveStage.attendanceArchiveDocs) {
    const snap = await getDocFromServer(doc(db, 'attendanceArchives', arch.id));
    if (!snap.exists()) {
      throw new Error(
        `Safety abort: Attendance archive ${arch.id} not found on server. No data was deleted.`
      );
    }
  }
  const payrollVerifySnap = await getDocFromServer(
    doc(db, 'payrollArchives', archiveStage.payrollArchiveDoc.id)
  );
  if (!payrollVerifySnap.exists()) {
    throw new Error(
      `Safety abort: Payroll archive ${archiveStage.payrollArchiveDoc.id} not found on server. No data was deleted.`
    );
  }

  // STEP B: Targeted deletions across ONLY the 9 testing collections + special working dates + activeCycleMonth update
  const deleteOps: Array<{ col: string; id: string }> = [];
  const deletedCountsByCollection: Record<string, number> = {};
  archiveStage.targetsByCollection.forEach(({ col, ids }) => {
    deletedCountsByCollection[col] = ids.length;
    ids.forEach((id) => deleteOps.push({ col, id }));
  });

  try {
    const chunkSize = 400;
    for (let i = 0; i < deleteOps.length; i += chunkSize) {
      const chunk = deleteOps.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      chunk.forEach(({ col, id }) => {
        batch.delete(doc(db, col, id));
      });
      await batch.commit();
    }

    const settingsBatch = writeBatch(db);
    settingsBatch.set(doc(db, 'settings', 'special_working_dates'), {
      dates: {},
      updatedAt: nowIso,
    });
    settingsBatch.set(
      doc(db, 'settings', 'office_settings'),
      cleanForFirestore({
        ...localState.settings,
        activeCycleMonth: targetNewMonth,
        lastTestResetAt: nowIso,
        updatedAt: nowIso,
      }),
      { merge: true }
    );
    await settingsBatch.commit();
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.DELETE, 'test-data-reset');
    }
    throw err;
  }

  // STEP C: Post-reset verification on Firestore collections & preserved records/payments
  const [
    remAtt,
    remAdj,
    remMins,
    remYt,
    remLocks,
    remPSnaps,
    remESnaps,
    remReqs,
    remNotes,
    remSpecialSnap,
    afterEmps,
    afterDepts,
    afterPays,
    afterSettingsSnap,
  ] = await Promise.all([
    getDocs(collection(db, 'attendance')),
    getDocs(collection(db, 'adjustments')),
    getDocs(collection(db, 'monthlyMinutes')),
    getDocs(collection(db, 'youtubeProduction')),
    getDocs(collection(db, 'payrollLocks')),
    getDocs(collection(db, 'payrollSnapshots')),
    getDocs(collection(db, 'employeePayrollSnapshots')),
    getDocs(collection(db, 'salaryChangeRequests')),
    getDocs(collection(db, 'salaryRequestNotes')),
    getDocFromServer(doc(db, 'settings', 'special_working_dates')),
    getDocs(collection(db, 'employees')),
    getDocs(collection(db, 'departments')),
    getDocs(collection(db, 'salaryPayments')),
    getDocFromServer(doc(db, 'settings', 'office_settings')),
  ]);

  const specialRemainingCount = remSpecialSnap.exists()
    ? Object.values((remSpecialSnap.data()?.dates || {}) as Record<string, boolean>).filter(Boolean).length
    : 0;

  const remainingCounts = {
    attendance: remAtt.size,
    specialWorkingDates: specialRemainingCount,
    adjustments: remAdj.size,
    monthlyMinutes: remMins.size,
    youtubeProduction: remYt.size,
    payrollLocks: remLocks.size,
    payrollSnapshots: remPSnaps.size,
    employeePayrollSnapshots: remESnaps.size,
    salaryChangeRequests: remReqs.size,
    salaryRequestNotes: remNotes.size,
  };

  const salaryPaymentsTotalAfter = Math.max(
    0,
    Math.round(
      afterPays.docs.reduce(
        (sum, d) => sum + toSafeFiniteNumber((d.data() as SalaryPayment)?.paidAmount, 0),
        0
      ) * 100
    ) / 100
  );

  const allClearedCollectionsZero = Object.values(remainingCounts).every((c) => c === 0);
  const preservedCounts = {
    employeesBefore: archiveStage.employeesBeforeCount,
    employeesAfter: afterEmps.size,
    departmentsBefore: archiveStage.departmentsBeforeCount,
    departmentsAfter: afterDepts.size,
    salaryPaymentsBefore: archiveStage.salaryPaymentsBeforeCount,
    salaryPaymentsAfter: afterPays.size,
    salaryPaymentsTotalBefore: archiveStage.preservedPaymentsTotal,
    salaryPaymentsTotalAfter,
  };
  const preservedCountsUnchanged =
    preservedCounts.employeesAfter >= preservedCounts.employeesBefore &&
    preservedCounts.departmentsAfter >= preservedCounts.departmentsBefore &&
    preservedCounts.salaryPaymentsAfter === preservedCounts.salaryPaymentsBefore &&
    preservedCounts.salaryPaymentsTotalAfter === preservedCounts.salaryPaymentsTotalBefore;

  const activeCycleMonthSaved = afterSettingsSnap.exists()
    ? String(afterSettingsSnap.data()?.activeCycleMonth || '')
    : '';

  return {
    attendanceArchiveDocs: archiveStage.attendanceArchiveDocs,
    payrollArchiveDoc: archiveStage.payrollArchiveDoc,
    deletedCountsByCollection,
    totalDeletedCount: deleteOps.length,
    archivedMonths: archiveStage.archivedMonths,
    clearedSpecialDates: archiveStage.clearedSpecialDates,
    preservedPaymentsCount: afterPays.size,
    preservedPaymentsTotal: salaryPaymentsTotalAfter,
    lastTestResetAt: nowIso,
    verification: {
      allClearedCollectionsZero,
      preservedCountsUnchanged,
      activeCycleMonthSaved,
      remainingCounts,
      preservedCounts,
    },
  };
}

export async function saveYouTubeProductionEntry(entry: YouTubeProductionEntry): Promise<void> {
  if (!entry?.id) return;
  const docRef = doc(db, 'youtubeProduction', entry.id);
  const data = cleanForFirestore({
    ...entry,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function deleteYouTubeProductionEntry(entryId: string): Promise<void> {
  if (!entryId) return;
  await deleteDoc(doc(db, 'youtubeProduction', entryId));
}

export async function saveYouTubeEmployeeConfig(config: YouTubeEmployeeConfig): Promise<void> {
  if (!config?.employeeId) return;
  const docRef = doc(db, 'youtubeConfigs', config.employeeId);
  const data = cleanForFirestore({
    ...config,
    updatedAt: new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveSalaryRulesToFirestore(rules: SalaryCalculationRules): Promise<void> {
  const docRef = doc(db, 'settings', 'salary_rules');
  const data = cleanForFirestore({
    ...rules,
    updatedAt: rules.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveStaffTargetToFirestore(target: StaffTargetConfig): Promise<void> {
  if (!target?.employeeId) return;
  const docRef = doc(db, 'staffTargets', target.employeeId);
  const data = cleanForFirestore({
    ...target,
    updatedAt: target.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data, { merge: true });
}

export async function saveMonthlyMinutesToFirestore(record: MonthlyMinutesRecord): Promise<void> {
  if (!record?.id) return;
  const docRef = doc(db, 'monthlyMinutes', record.id);
  // Single editable monthly value per employee/admin — overwrite cleanly (never sum)
  const cleanRecord = normalizeMonthlyMinutesRecord(record, record.id);
  const data = cleanForFirestore({
    ...cleanRecord,
    updatedAt: cleanRecord.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data);
}

export async function saveMonthlyLeaveToFirestore(record: MonthlyLeaveRecord): Promise<void> {
  if (!record?.id) return;
  const docRef = doc(db, 'monthlyLeaves', record.id);
  const cleanRecord = normalizeMonthlyLeaveRecord(record, record.id);
  const data = cleanForFirestore({
    ...cleanRecord,
    updatedAt: cleanRecord.updatedAt || new Date().toISOString(),
  });
  await setDoc(docRef, data);
}

export async function deleteMonthlyLeaveFromFirestore(recordId: string): Promise<void> {
  if (!recordId) return;
  await deleteDoc(doc(db, 'monthlyLeaves', recordId));
}

export async function savePayrollSnapshotToFirestore(
  header: PayrollMonthSnapshotDoc,
  employeeSnapshots: EmployeeMonthlySnapshotDoc[]
): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(db, 'payrollSnapshots', header.month), cleanForFirestore(header));
  employeeSnapshots.forEach((snap) => {
    if (snap?.id) {
      batch.set(doc(db, 'employeePayrollSnapshots', snap.id), cleanForFirestore(snap));
    }
  });
  await batch.commit();
}

export async function saveBatchCalculatedPayrollsToFirestore(
  records: CalculatedPayrollRecord[]
): Promise<void> {
  if (!records || records.length === 0) return;
  const chunkSize = 400;
  try {
    for (let i = 0; i < records.length; i += chunkSize) {
      const slice = records.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      slice.forEach((rec) => {
        if (rec?.id) {
          batch.set(doc(db, 'calculatedPayrolls', rec.id), cleanForFirestore(rec));
        }
      });
      await batch.commit();
    }
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, 'calculatedPayrolls');
    }
    throw err;
  }
}

export async function deleteCalculatedPayrollsForEmployeeInFirestore(
  employeeId: string
): Promise<void> {
  if (!employeeId) return;
  try {
    const q = query(collection(db, 'calculatedPayrolls'), where('employeeId', '==', employeeId));
    const snap = await getDocs(q);
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.DELETE, `calculatedPayrolls?employeeId=${employeeId}`);
    }
    console.warn('deleteCalculatedPayrollsForEmployeeInFirestore notice:', err);
  }
}

/**
 * Department Admin attendance submission & editing within assigned department.
 * Supports creating new attendance records and updating existing records (e.g. small time adjustments, status, notes).
 */
export async function submitWorkerAttendanceByDeptAdmin(record: AttendanceRecord): Promise<void> {
  if (!record?.id) throw new Error('Invalid attendance record ID.');
  const ref = doc(db, 'attendance', record.id);
  try {
    await setDoc(ref, cleanForFirestore(record));
  } catch (err: any) {
    if (err?.code === 'permission-denied') {
      handleFirestoreError(err, OperationType.WRITE, `attendance/${record.id}`);
    }
    throw err;
  }
}

/**
 * Department Admin Batch Create-Only attendance submission for multiple selected workers on the same date.
 */
export async function submitBatchWorkerAttendanceByDeptAdmin(records: AttendanceRecord[]): Promise<void> {
  if (!records || records.length === 0) {
    throw new Error('Select at least one worker to submit attendance.');
  }
  const concurrency = 10;
  for (let i = 0; i < records.length; i += concurrency) {
    const slice = records.slice(i, i + concurrency);
    await Promise.all(
      slice.map(async (rec) => {
        if (!rec?.id) {
          throw new Error('Invalid attendance record ID in batch.');
        }
        await submitWorkerAttendanceByDeptAdmin(rec);
      })
    );
  }
}

/**
 * Department Admin creates non-salary worker profile + zero-salary Employee stub strictly in own dept.
 */
export async function createWorkerByDeptAdminInFirestore(workerStub: Employee): Promise<void> {
  if (!workerStub?.id) throw new Error('Invalid worker ID.');
  const now = workerStub.updatedAt || new Date().toISOString();
  const profileData = cleanForFirestore(
    toEmployeeProfileProjection({
      ...workerStub,
      staffType: 'worker',
      updatedAt: now,
    })
  );
  const employeeStubData = cleanForFirestore({
    ...workerStub,
    staffType: 'worker',
    monthlySalary: 0, // Enforced by Firestore rules: Dept Admin can never set non-zero salary
    updatedAt: now,
  });

  await setDoc(doc(db, 'employeeProfiles', workerStub.id), profileData);
  await setDoc(doc(db, 'employees', workerStub.id), employeeStubData);
}

// ==========================================
// 2. EMPLOYEE PROFILE RESOLUTION
// ==========================================

export async function fetchEmployeeProfile(options: {
  employeeId?: string;
  uid?: string;
  username?: string;
}): Promise<Employee | null> {
  const { employeeId, uid, username } = options;

  // 1. Direct fetch from employees (if salary permission is active) or fallback to employeeProfiles
  if (employeeId) {
    try {
      const snap = await getDoc(doc(db, 'employees', employeeId));
      if (snap.exists()) {
        return snap.data() as Employee;
      }
    } catch {
      // Permission denied if salary view restricted -> try non-salary projection
    }

    try {
      const profSnap = await getDoc(doc(db, 'employeeProfiles', employeeId));
      if (profSnap.exists()) {
        return profileProjectionToEmployee(profSnap.data() as EmployeeProfileProjection);
      }
    } catch (err) {
      console.warn(`Direct employeeProfiles lookup failed for ${employeeId}:`, err);
    }
  }

  // 2. Lookup by linked Firebase Auth UID
  if (uid) {
    try {
      const qUid = query(collection(db, 'employees'), where('linkedUid', '==', uid));
      const snapUid = await getDocs(qUid);
      if (!snapUid.empty) {
        return snapUid.docs[0].data() as Employee;
      }
    } catch {
      // Fallback to employeeProfiles
    }

    try {
      const qProfUid = query(collection(db, 'employeeProfiles'), where('linkedUid', '==', uid));
      const snapProfUid = await getDocs(qProfUid);
      if (!snapProfUid.empty) {
        return profileProjectionToEmployee(snapProfUid.docs[0].data() as EmployeeProfileProjection);
      }
    } catch (err) {
      console.warn(`Employee lookup by linkedUid failed for ${uid}:`, err);
    }
  }

  // 3. Lookup by linkedUsername
  if (username) {
    const cleanUsername = username.trim().toLowerCase();
    try {
      const qUname = query(collection(db, 'employees'), where('linkedUsername', '==', cleanUsername));
      const snapUname = await getDocs(qUname);
      if (!snapUname.empty) {
        return snapUname.docs[0].data() as Employee;
      }
    } catch {
      // Fallback to employeeProfiles
    }

    try {
      const qProfUname = query(collection(db, 'employeeProfiles'), where('linkedUsername', '==', cleanUsername));
      const snapProfUname = await getDocs(qProfUname);
      if (!snapProfUname.empty) {
        return profileProjectionToEmployee(snapProfUname.docs[0].data() as EmployeeProfileProjection);
      }
    } catch (err) {
      console.warn(`Employee lookup by linkedUsername failed for ${username}:`, err);
    }
  }

  return null;
}

// ==========================================
// 3. SEEDING / MIGRATION OF LOCAL DATA
// ==========================================

let deptBackfillInFlight = false;

/**
 * Checks the live Firestore `/departments` collection and non-destructively writes any missing
 * canonical department (specifically `Multan E-Commerce` / `dept-ecommerce`) or missing `location`
 * field without duplicating or altering existing 3 departments or their records.
 */
export async function ensureRequiredDepartmentsInFirestore(): Promise<{
  departments: Department[];
  added: string[];
  updated: string[];
}> {
  const added: string[] = [];
  const updated: string[] = [];
  const existingDocs: Department[] = [];

  try {
    const deptSnap = await getDocs(collection(db, 'departments'));
    deptSnap.forEach((d) => {
      existingDocs.push(d.data() as Department);
    });

    const byId = new Map<string, Department>();
    const byNormName = new Map<string, Department>();
    existingDocs.forEach((d) => {
      if (!d?.id) return;
      byId.set(d.id, d);
      const norm = normalizeDepartmentKey(d.name);
      if (norm && !byNormName.has(norm)) {
        byNormName.set(norm, d);
      }
    });

    for (const canon of DEFAULT_DEPARTMENTS) {
      const prev = byId.get(canon.id) || byNormName.get(normalizeDepartmentKey(canon.name));
      if (!prev) {
        const newDept: Department = {
          ...canon,
          createdAt: new Date().toISOString(),
        };
        await setDoc(doc(db, 'departments', canon.id), cleanForFirestore(newDept), { merge: true });
        existingDocs.push(newDept);
        added.push(canon.name);
      } else if (!prev.location && canon.location) {
        await setDoc(
          doc(db, 'departments', prev.id),
          { location: canon.location },
          { merge: true }
        );
        prev.location = canon.location;
        updated.push(canon.name);
      }
    }
  } catch (err) {
    console.warn('ensureRequiredDepartmentsInFirestore notice:', err);
  }

  return {
    departments: ensureRequiredDepartments(existingDocs),
    added,
    updated,
  };
}

export async function migrateLocalDataToFirestore(localState: AppStateData): Promise<{
  migratedEmployees: number;
  migratedAttendance: number;
  migratedAdjustments: number;
}> {
  let migratedEmployees = 0;
  let migratedAttendance = 0;
  let migratedAdjustments = 0;

  try {
    // Always verify & persist missing canonical departments (e.g. Multan E-Commerce)
    // even when employees collection already has records.
    await ensureRequiredDepartmentsInFirestore();

    const existingSnap = await getDocs(collection(db, 'employees'));
    const existingProfileSnap = await getDocs(collection(db, 'employeeProfiles'));
    const existingProfileMap = new Map(
      existingProfileSnap.docs.map((d) => [d.id, d.data() as EmployeeProfileProjection])
    );

    if (!existingSnap.empty) {
      // Ensure non-salary projections exist & stay synchronized for all existing Firestore employees
      for (const d of existingSnap.docs) {
        const emp = d.data() as Employee;
        if (emp?.id && !emp.isDemo) {
          const existingProf = existingProfileMap.get(emp.id);
          if (
            !existingProf ||
            existingProf.departmentId !== emp.departmentId ||
            existingProf.status !== emp.status ||
            existingProf.name !== emp.name ||
            (existingProf.staffType || 'worker') !== (emp.staffType || 'worker')
          ) {
            await setDoc(
              doc(db, 'employeeProfiles', emp.id),
              cleanForFirestore(toEmployeeProfileProjection(emp)),
              { merge: true }
            );
          }
        }
      }

      const existingIds = new Set(existingSnap.docs.map((d) => d.id));
      if (localState.employees && localState.employees.length > 0) {
        for (const emp of localState.employees) {
          if (emp?.id && !existingIds.has(emp.id) && !emp.isDemo) {
            await saveEmployeeToFirestore(emp);
            migratedEmployees++;
          }
        }
      }
      return { migratedEmployees, migratedAttendance: 0, migratedAdjustments: 0 };
    }

    if (localState.employees && localState.employees.length > 0) {
      for (const emp of localState.employees) {
        if (emp?.id && !emp.isDemo && !emp.id.startsWith('DES-EC-1') && !emp.id.startsWith('DES-FB-2') && !emp.id.startsWith('DES-YT-3')) {
          await saveEmployeeToFirestore(emp);
          migratedEmployees++;
        }
      }
    }

    if (localState.departments && localState.departments.length > 0) {
      for (const dept of localState.departments) {
        if (dept?.id) {
          await saveDepartmentToFirestore(dept);
        }
      }
    }

    if (localState.settings) {
      await saveSettingsToFirestore(localState.settings);
    }

    if (localState.specialWorkingDates) {
      await saveSpecialWorkingDatesToFirestore(localState.specialWorkingDates);
    }

    if (localState.attendance) {
      const records = Object.values(localState.attendance);
      if (records.length > 0) {
        await saveBatchAttendanceToFirestore(records);
        migratedAttendance = records.length;
      }
    }

    if (localState.adjustments && localState.adjustments.length > 0) {
      for (const adj of localState.adjustments) {
        if (adj?.id) {
          await saveSalaryAdjustmentToFirestore(adj);
          migratedAdjustments++;
        }
      }
    }

    if (localState.payrollLocks) {
      for (const [month, lock] of Object.entries(localState.payrollLocks)) {
        if (month && lock) {
          await saveMonthlyPayrollLockToFirestore(month, lock);
        }
      }
    }
  } catch (err) {
    console.warn('Migration to Firestore encountered an issue:', err);
  }

  return { migratedEmployees, migratedAttendance, migratedAdjustments };
}

// ==========================================
// 4. REAL-TIME DATA SUBSCRIPTIONS
// ==========================================

export interface CompanyDataListeners {
  onEmployees: (employees: Employee[]) => void;
  onAttendance: (attendanceMap: Record<string, AttendanceRecord>) => void;
  onAdjustments: (adjustments: SalaryAdjustment[]) => void;
  onDepartments: (departments: Department[]) => void;
  onSettings: (settings: OfficeSettings) => void;
  onSalaryRules?: (rules: SalaryCalculationRules) => void;
  onStaffTargets?: (targets: Record<string, StaffTargetConfig>) => void;
  onMonthlyMinutes?: (minutesMap: Record<string, MonthlyMinutesRecord>) => void;
  onMonthlyLeaves?: (leavesMap: Record<string, MonthlyLeaveRecord>) => void;
  onPayrollSnapshots?: (snapshots: Record<string, PayrollMonthSnapshotDoc>) => void;
  onEmployeeSnapshots?: (snapshots: Record<string, EmployeeMonthlySnapshotDoc>) => void;
  onCalculatedPayrolls?: (records: Record<string, CalculatedPayrollRecord>) => void;
  onMonthlyPayrollLocks: (locks: Record<string, MonthlyPayrollLock>) => void;
  onSpecialDates: (datesMap: Record<string, boolean>) => void;
  onYouTubeProduction?: (productionMap: Record<string, YouTubeProductionEntry>) => void;
  onYouTubeConfigs?: (configsMap: Record<string, YouTubeEmployeeConfig>) => void;
  onUserAccounts?: (accountsMap: Record<string, UserAccount>) => void;
  onSalaryPayments?: (payments: SalaryPayment[]) => void;
  onSalaryChangeRequests?: (requests: SalaryChangeRequest[]) => void;
  onSalaryRequestNotes?: (notesMap: Record<string, SalaryRequestPrivateNote>) => void;
  onSalaryAuditLogs?: (logs: SalaryAuditLogEntry[]) => void;
  onAuditLogs?: (logs: AuditLogEntry[]) => void;
  onAttendanceArchives?: (archivesMap: Record<string, AttendanceArchiveDoc>) => void;
  onPayrollArchives?: (archivesMap: Record<string, PayrollArchiveDoc>) => void;
  onError?: (err: any) => void;
}

export function subscribeToCompanyData(listeners: CompanyDataListeners): () => void {
  const unsubscribers: Unsubscribe[] = [];

  // 1. Employees Collection Listener
  try {
    const unsubEmp = onSnapshot(
      collection(db, 'employees'),
      (snapshot) => {
        const employees: Employee[] = [];
        snapshot.forEach((d) => {
          const emp = d.data() as Employee;
          if (
            emp.isDemo ||
            emp.id.startsWith('DES-EC-1') ||
            emp.id.startsWith('DES-FB-2') ||
            emp.id.startsWith('DES-YT-3') ||
            (emp.name &&
              [
                'Muhammad Hamza',
                'Ayesha Tariq',
                'Bilal Ahmed',
                'Zainab Noor',
                'Usman Ali',
                'Fatima Zahra',
              ].includes(emp.name))
          ) {
            deleteDoc(doc(db, 'employees', d.id)).catch(() => {});
          } else {
            employees.push(emp);
          }
        });
        listeners.onEmployees(employees);
      },
      (err) => {
        console.warn('Employees listener error:', err);
        listeners.onError?.(err);
      }
    );
    unsubscribers.push(unsubEmp);
  } catch (err) {
    console.warn('Failed to attach employees listener:', err);
  }

  // 2. Attendance Collection Listener
  try {
    const unsubAtt = onSnapshot(
      collection(db, 'attendance'),
      (snapshot) => {
        const attMap: Record<string, AttendanceRecord> = {};
        snapshot.forEach((d) => {
          attMap[d.id] = d.data() as AttendanceRecord;
        });
        listeners.onAttendance(attMap);
      },
      (err) => {
        console.warn('Attendance listener error:', err);
        listeners.onError?.(err);
      }
    );
    unsubscribers.push(unsubAtt);
  } catch (err) {
    console.warn('Failed to attach attendance listener:', err);
  }

  // 3. Adjustments Collection Listener
  try {
    const unsubAdj = onSnapshot(
      collection(db, 'adjustments'),
      (snapshot) => {
        const adjs: SalaryAdjustment[] = [];
        snapshot.forEach((d) => {
          adjs.push(d.data() as SalaryAdjustment);
        });
        adjs.sort((a, b) => (b.createdAt || b.date).localeCompare(a.createdAt || a.date));
        listeners.onAdjustments(adjs);
      },
      (err) => {
        console.warn('Adjustments listener error:', err);
        listeners.onError?.(err);
      }
    );
    unsubscribers.push(unsubAdj);
  } catch (err) {
    console.warn('Failed to attach adjustments listener:', err);
  }

  // 4. Departments Collection Listener (non-destructively ensures the 4 required departments exist in DB)
  try {
    const unsubDept = onSnapshot(
      collection(db, 'departments'),
      (snapshot) => {
        const depts: Department[] = [];
        snapshot.forEach((d) => {
          depts.push(d.data() as Department);
        });
        const normalized = ensureRequiredDepartments(depts);
        listeners.onDepartments(normalized);

        // If any of the 4 required departments or their locations is missing from Firestore, persist once cleanly
        const byId = new Map(depts.map((d) => [d.id, d]));
        const byNorm = new Map(depts.map((d) => [normalizeDepartmentKey(d.name), d]));
        const needsDbBackfill = DEFAULT_DEPARTMENTS.some((canon) => {
          const match = byId.get(canon.id) || byNorm.get(normalizeDepartmentKey(canon.name));
          return !match || (!match.location && Boolean(canon.location));
        });

        if (needsDbBackfill && !deptBackfillInFlight) {
          deptBackfillInFlight = true;
          ensureRequiredDepartmentsInFirestore()
            .catch(() => {})
            .finally(() => {
              deptBackfillInFlight = false;
            });
        }
      },
      (err) => {
        console.warn('Departments listener error:', err);
        listeners.onError?.(err);
      }
    );
    unsubscribers.push(unsubDept);
  } catch (err) {
    console.warn('Failed to attach departments listener:', err);
  }

  // 5. Settings Listener
  try {
    const unsubSet = onSnapshot(
      doc(db, 'settings', 'office_settings'),
      (snapshot) => {
        if (snapshot.exists()) {
          listeners.onSettings(snapshot.data() as OfficeSettings);
        }
      },
      (err) => {
        console.warn('Settings listener error:', err);
        listeners.onError?.(err);
      }
    );
    unsubscribers.push(unsubSet);
  } catch (err) {
    console.warn('Failed to attach settings listener:', err);
  }

  // 6. Special Working Dates Listener
  try {
    const unsubSpecial = onSnapshot(
      doc(db, 'settings', 'special_working_dates'),
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data();
          if (data && data.dates) {
            listeners.onSpecialDates(data.dates);
          }
        }
      },
      (err) => {
        console.warn('Special dates listener error:', err);
      }
    );
    unsubscribers.push(unsubSpecial);
  } catch (err) {
    console.warn('Failed to attach special dates listener:', err);
  }

  // 7. Payroll Locks Collection Listener
  try {
    const unsubLocks = onSnapshot(
      collection(db, 'payrollLocks'),
      (snapshot) => {
        const locks: Record<string, MonthlyPayrollLock> = {};
        snapshot.forEach((d) => {
          locks[d.id] = d.data() as MonthlyPayrollLock;
        });
        listeners.onMonthlyPayrollLocks(locks);
      },
      (err) => {
        console.warn('MonthlyPayrollLocks listener error:', err);
      }
    );
    unsubscribers.push(unsubLocks);
  } catch (err) {
    console.warn('Failed to attach payroll locks listener:', err);
  }

  // 8. YouTube Production Collection Listener
  try {
    const unsubYTProd = onSnapshot(
      collection(db, 'youtubeProduction'),
      (snapshot) => {
        const prodMap: Record<string, YouTubeProductionEntry> = {};
        snapshot.forEach((d) => {
          prodMap[d.id] = d.data() as YouTubeProductionEntry;
        });
        listeners.onYouTubeProduction?.(prodMap);
      },
      (err) => {
        console.warn('YouTubeProduction listener error:', err);
      }
    );
    unsubscribers.push(unsubYTProd);
  } catch (err) {
    console.warn('Failed to attach youtubeProduction listener:', err);
  }

  // 9. YouTube Employee Configurations Listener
  try {
    const unsubYTCfg = onSnapshot(
      collection(db, 'youtubeConfigs'),
      (snapshot) => {
        const cfgMap: Record<string, YouTubeEmployeeConfig> = {};
        snapshot.forEach((d) => {
          cfgMap[d.id] = d.data() as YouTubeEmployeeConfig;
        });
        listeners.onYouTubeConfigs?.(cfgMap);
      },
      (err) => {
        console.warn('YouTubeConfigs listener error:', err);
      }
    );
    unsubscribers.push(unsubYTCfg);
  } catch (err) {
    console.warn('Failed to attach youtubeConfigs listener:', err);
  }

  // 10. Users / RBAC Accounts Collection Listener
  try {
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snapshot) => {
        const map: Record<string, UserAccount> = {};
        snapshot.forEach((d) => {
          const u = d.data() as UserAccount;
          if (u?.username) {
            map[u.username.toLowerCase()] = u;
          }
        });
        listeners.onUserAccounts?.(map);
      },
      (err) => {
        console.warn('Users listener error:', err);
      }
    );
    unsubscribers.push(unsubUsers);
  } catch (err) {
    console.warn('Failed to attach users listener:', err);
  }

  // 11. Salary Payments Collection Listener
  try {
    const unsubPayments = onSnapshot(
      collection(db, 'salaryPayments'),
      (snapshot) => {
        const payments: SalaryPayment[] = [];
        snapshot.forEach((d) => {
          payments.push(d.data() as SalaryPayment);
        });
        payments.sort((a, b) => (b.createdAt || b.paymentDate).localeCompare(a.createdAt || a.paymentDate));
        listeners.onSalaryPayments?.(payments);
      },
      (err) => {
        console.warn('SalaryPayments listener error:', err);
      }
    );
    unsubscribers.push(unsubPayments);
  } catch (err) {
    console.warn('Failed to attach salaryPayments listener:', err);
  }

  // 12. Salary Change Requests Collection Listener
  try {
    const unsubReqs = onSnapshot(
      collection(db, 'salaryChangeRequests'),
      (snapshot) => {
        const reqs: SalaryChangeRequest[] = [];
        snapshot.forEach((d) => {
          reqs.push(d.data() as SalaryChangeRequest);
        });
        reqs.sort((a, b) => (b.createdAt || b.requestDate).localeCompare(a.createdAt || a.requestDate));
        listeners.onSalaryChangeRequests?.(reqs);
      },
      (err) => {
        console.warn('SalaryChangeRequests listener error:', err);
      }
    );
    unsubscribers.push(unsubReqs);
  } catch (err) {
    console.warn('Failed to attach salaryChangeRequests listener:', err);
  }

  // 13. Owner-Only Private Notes Listener
  try {
    const unsubNotes = onSnapshot(
      collection(db, 'salaryRequestNotes'),
      (snapshot) => {
        const notesMap: Record<string, SalaryRequestPrivateNote> = {};
        snapshot.forEach((d) => {
          notesMap[d.id] = d.data() as SalaryRequestPrivateNote;
        });
        listeners.onSalaryRequestNotes?.(notesMap);
      },
      (err) => {
        console.warn('SalaryRequestNotes listener error:', err);
      }
    );
    unsubscribers.push(unsubNotes);
  } catch (err) {
    console.warn('Failed to attach salaryRequestNotes listener:', err);
  }

  // 14. Immutable Salary Audit Logs Listener
  try {
    const unsubSalaryLogs = onSnapshot(
      collection(db, 'salaryAuditLogs'),
      (snapshot) => {
        const logs: SalaryAuditLogEntry[] = [];
        snapshot.forEach((d) => {
          logs.push(d.data() as SalaryAuditLogEntry);
        });
        logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        listeners.onSalaryAuditLogs?.(logs);
      },
      (err) => {
        console.warn('SalaryAuditLogs listener error:', err);
      }
    );
    unsubscribers.push(unsubSalaryLogs);
  } catch (err) {
    console.warn('Failed to attach salaryAuditLogs listener:', err);
  }

  // 15. General Audit Logs Listener
  try {
    const unsubGeneralLogs = onSnapshot(
      collection(db, 'auditLogs'),
      (snapshot) => {
        const logs: AuditLogEntry[] = [];
        snapshot.forEach((d) => {
          logs.push(d.data() as AuditLogEntry);
        });
        logs.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        if (logs.length > 0) {
          listeners.onAuditLogs?.(logs);
        }
      },
      (err) => {
        console.warn('AuditLogs listener error:', err);
      }
    );
    unsubscribers.push(unsubGeneralLogs);
  } catch (err) {
    console.warn('Failed to attach auditLogs listener:', err);
  }

  // 16. Salary Calculation Rules Listener
  try {
    const unsubRules = onSnapshot(
      doc(db, 'settings', 'salary_rules'),
      (snapshot) => {
        if (snapshot.exists()) {
          listeners.onSalaryRules?.(snapshot.data() as SalaryCalculationRules);
        }
      },
      (err) => console.warn('SalaryRules listener error:', err)
    );
    unsubscribers.push(unsubRules);
  } catch (err) {
    console.warn('Failed to attach salary_rules listener:', err);
  }

  // 17. Staff Targets Collection Listener
  try {
    const unsubTargets = onSnapshot(
      collection(db, 'staffTargets'),
      (snapshot) => {
        const map: Record<string, StaffTargetConfig> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as StaffTargetConfig;
        });
        listeners.onStaffTargets?.(map);
      },
      (err) => console.warn('StaffTargets listener error:', err)
    );
    unsubscribers.push(unsubTargets);
  } catch (err) {
    console.warn('Failed to attach staffTargets listener:', err);
  }

  // 18. Monthly Minutes Collection Listener
  try {
    const unsubMins = onSnapshot(
      collection(db, 'monthlyMinutes'),
      (snapshot) => {
        const map: Record<string, MonthlyMinutesRecord> = {};
        snapshot.forEach((d) => {
          map[d.id] = normalizeMonthlyMinutesRecord(d.data(), d.id);
        });
        listeners.onMonthlyMinutes?.(map);
      },
      (err) => console.warn('MonthlyMinutes listener error:', err)
    );
    unsubscribers.push(unsubMins);
  } catch (err) {
    console.warn('Failed to attach monthlyMinutes listener:', err);
  }

  // 18b. Monthly Leaves Collection Listener
  try {
    const unsubLeaves = onSnapshot(
      collection(db, 'monthlyLeaves'),
      (snapshot) => {
        const map: Record<string, MonthlyLeaveRecord> = {};
        snapshot.forEach((d) => {
          map[d.id] = normalizeMonthlyLeaveRecord(d.data(), d.id);
        });
        listeners.onMonthlyLeaves?.(map);
      },
      (err) => console.warn('MonthlyLeaves listener error:', err)
    );
    unsubscribers.push(unsubLeaves);
  } catch (err) {
    console.warn('Failed to attach monthlyLeaves listener:', err);
  }

  // 19. Payroll Snapshots Collection Listener
  try {
    const unsubSnapHeaders = onSnapshot(
      collection(db, 'payrollSnapshots'),
      (snapshot) => {
        const map: Record<string, PayrollMonthSnapshotDoc> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as PayrollMonthSnapshotDoc;
        });
        listeners.onPayrollSnapshots?.(map);
      },
      (err) => console.warn('PayrollSnapshots listener error:', err)
    );
    unsubscribers.push(unsubSnapHeaders);
  } catch (err) {
    console.warn('Failed to attach payrollSnapshots listener:', err);
  }

  // 20. Per-Employee Payroll Snapshots Listener
  try {
    const unsubEmpSnaps = onSnapshot(
      collection(db, 'employeePayrollSnapshots'),
      (snapshot) => {
        const map: Record<string, EmployeeMonthlySnapshotDoc> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as EmployeeMonthlySnapshotDoc;
        });
        listeners.onEmployeeSnapshots?.(map);
      },
      (err) => console.warn('EmployeePayrollSnapshots listener error:', err)
    );
    unsubscribers.push(unsubEmpSnaps);
  } catch (err) {
    console.warn('Failed to attach employeePayrollSnapshots listener:', err);
  }

  // 21. Owner-Only Monthly Attendance Archives Listener
  try {
    const unsubArchives = onSnapshot(
      collection(db, 'attendanceArchives'),
      (snapshot) => {
        const map: Record<string, AttendanceArchiveDoc> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as AttendanceArchiveDoc;
        });
        listeners.onAttendanceArchives?.(map);
      },
      (err) => console.warn('AttendanceArchives listener error:', err)
    );
    unsubscribers.push(unsubArchives);
  } catch (err) {
    console.warn('Failed to attach attendanceArchives listener:', err);
  }

  // 22. Owner-Only Testing Payroll Archives Listener
  try {
    const unsubPayrollArchives = onSnapshot(
      collection(db, 'payrollArchives'),
      (snapshot) => {
        const map: Record<string, PayrollArchiveDoc> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as PayrollArchiveDoc;
        });
        listeners.onPayrollArchives?.(map);
      },
      (err) => console.warn('PayrollArchives listener error:', err)
    );
    unsubscribers.push(unsubPayrollArchives);
  } catch (err) {
    console.warn('Failed to attach payrollArchives listener:', err);
  }

  // 23. Centralized Calculated Payrolls Listener
  try {
    const unsubCalcPayrolls = onSnapshot(
      collection(db, 'calculatedPayrolls'),
      (snapshot) => {
        const map: Record<string, CalculatedPayrollRecord> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as CalculatedPayrollRecord;
        });
        listeners.onCalculatedPayrolls?.(map);
      },
      (err) => console.warn('CalculatedPayrolls listener error:', err)
    );
    unsubscribers.push(unsubCalcPayrolls);
  } catch (err) {
    console.warn('Failed to attach calculatedPayrolls listener:', err);
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // cleanup safe
      }
    });
  };
}

export function subscribeToEmployeePortalData(
  employeeId: string,
  uid: string,
  canViewSalary: boolean,
  callbacks: {
    onUserAccountUpdate?: (account: UserAccount) => void;
    onEmployeeUpdate?: (employee: Employee) => void;
    onDepartments?: (departments: Department[]) => void;
    onSettings?: (settings: OfficeSettings) => void;
    onSalaryRules?: (rules: SalaryCalculationRules) => void;
    onSpecialDates?: (datesMap: Record<string, boolean>) => void;
    onAttendance: (records: AttendanceRecord[]) => void;
    onAdjustments: (adjustments: SalaryAdjustment[]) => void;
    onSalaryPayments?: (payments: SalaryPayment[]) => void;
    onStaffTarget?: (target: StaffTargetConfig | null) => void;
    onMonthlyMinutes?: (records: MonthlyMinutesRecord[]) => void;
    onMonthlyLeaves?: (records: MonthlyLeaveRecord[]) => void;
    onEmployeeSnapshots?: (snapshots: Record<string, EmployeeMonthlySnapshotDoc>) => void;
    onCalculatedPayrolls?: (records: Record<string, CalculatedPayrollRecord>) => void;
    onMonthlyPayrollLocks?: (locks: Record<string, MonthlyPayrollLock>) => void;
    onYouTubeProduction?: (entries: YouTubeProductionEntry[]) => void;
    onYouTubeConfig?: (config: YouTubeEmployeeConfig | null) => void;
  }
): () => void {
  const unsubscribers: Unsubscribe[] = [];

  if (uid) {
    try {
      const unsubUser = onSnapshot(doc(db, 'users', uid), (snap) => {
        if (snap.exists()) {
          callbacks.onUserAccountUpdate?.(snap.data() as UserAccount);
        }
      });
      unsubscribers.push(unsubUser);
    } catch (err) {
      console.warn('Employee user doc listener error:', err);
    }
  }

  try {
    const unsubDept = onSnapshot(collection(db, 'departments'), (snap) => {
      const depts: Department[] = [];
      snap.forEach((d) => depts.push(d.data() as Department));
      callbacks.onDepartments?.(ensureRequiredDepartments(depts));
    });
    unsubscribers.push(unsubDept);
  } catch (err) {
    console.warn('Employee departments listener error:', err);
  }

  try {
    const unsubSet = onSnapshot(doc(db, 'settings', 'office_settings'), (snap) => {
      if (snap.exists()) {
        callbacks.onSettings?.(snap.data() as OfficeSettings);
      }
    });
    unsubscribers.push(unsubSet);
  } catch (err) {
    console.warn('Employee settings listener error:', err);
  }

  try {
    const unsubRules = onSnapshot(doc(db, 'settings', 'salary_rules'), (snap) => {
      if (snap.exists()) {
        callbacks.onSalaryRules?.(snap.data() as SalaryCalculationRules);
      }
    });
    unsubscribers.push(unsubRules);
  } catch {
    // non-blocking
  }

  try {
    const unsubSpecial = onSnapshot(doc(db, 'settings', 'special_working_dates'), (snap) => {
      if (snap.exists() && snap.data()?.dates) {
        callbacks.onSpecialDates?.(snap.data().dates);
      }
    });
    unsubscribers.push(unsubSpecial);
  } catch {
    // non-blocking
  }

  try {
    const unsubLocks = onSnapshot(collection(db, 'payrollLocks'), (snap) => {
      const locks: Record<string, MonthlyPayrollLock> = {};
      snap.forEach((d) => {
        locks[d.id] = d.data() as MonthlyPayrollLock;
      });
      callbacks.onMonthlyPayrollLocks?.(locks);
    });
    unsubscribers.push(unsubLocks);
  } catch {
    // non-blocking
  }

  if (canViewSalary) {
    try {
      const unsubEmp = onSnapshot(
        doc(db, 'employees', employeeId),
        (snap) => {
          if (snap.exists()) {
            callbacks.onEmployeeUpdate?.(snap.data() as Employee);
          }
        },
        () => {}
      );
      unsubscribers.push(unsubEmp);
    } catch {
      // ignore
    }
  } else {
    try {
      const unsubProf = onSnapshot(doc(db, 'employeeProfiles', employeeId), (snap) => {
        if (snap.exists()) {
          callbacks.onEmployeeUpdate?.(profileProjectionToEmployee(snap.data() as EmployeeProfileProjection));
        }
      });
      unsubscribers.push(unsubProf);
    } catch {
      // ignore
    }
  }

  try {
    const qAtt = query(collection(db, 'attendance'), where('employeeId', '==', employeeId));
    const unsubAtt = onSnapshot(qAtt, (snapshot) => {
      const records: AttendanceRecord[] = [];
      snapshot.forEach((d) => {
        records.push(d.data() as AttendanceRecord);
      });
      callbacks.onAttendance(records);
    });
    unsubscribers.push(unsubAtt);
  } catch (err) {
    console.warn('Employee attendance subscription error:', err);
  }

  if (canViewSalary) {
    try {
      const qAdj = query(collection(db, 'adjustments'), where('employeeId', '==', employeeId));
      const unsubAdj = onSnapshot(qAdj, (snapshot) => {
        const adjs: SalaryAdjustment[] = [];
        snapshot.forEach((d) => {
          adjs.push(d.data() as SalaryAdjustment);
        });
        callbacks.onAdjustments(adjs);
      });
      unsubscribers.push(unsubAdj);
    } catch (err) {
      console.warn('Employee adjustments subscription error:', err);
    }

    try {
      const qPay = query(collection(db, 'salaryPayments'), where('employeeId', '==', employeeId));
      const unsubPay = onSnapshot(qPay, (snapshot) => {
        const pays: SalaryPayment[] = [];
        snapshot.forEach((d) => {
          pays.push(d.data() as SalaryPayment);
        });
        pays.sort((a, b) => (b.createdAt || b.paymentDate).localeCompare(a.createdAt || a.paymentDate));
        callbacks.onSalaryPayments?.(pays);
      });
      unsubscribers.push(unsubPay);
    } catch (err) {
      console.warn('Employee salary payments subscription error:', err);
    }

    try {
      const unsubTarget = onSnapshot(doc(db, 'staffTargets', employeeId), (snap) => {
        callbacks.onStaffTarget?.(snap.exists() ? (snap.data() as StaffTargetConfig) : null);
      });
      unsubscribers.push(unsubTarget);
    } catch {
      // non-blocking
    }

    try {
      const qMins = query(collection(db, 'monthlyMinutes'), where('employeeId', '==', employeeId));
      const unsubMins = onSnapshot(qMins, (snapshot) => {
        const records: MonthlyMinutesRecord[] = [];
        snapshot.forEach((d) => records.push(normalizeMonthlyMinutesRecord(d.data(), d.id)));
        callbacks.onMonthlyMinutes?.(records);
      });
      unsubscribers.push(unsubMins);
    } catch {
      // non-blocking
    }

    try {
      const qLeaves = query(collection(db, 'monthlyLeaves'), where('employeeId', '==', employeeId));
      const unsubLeaves = onSnapshot(qLeaves, (snapshot) => {
        const records: MonthlyLeaveRecord[] = [];
        snapshot.forEach((d) => records.push(normalizeMonthlyLeaveRecord(d.data(), d.id)));
        callbacks.onMonthlyLeaves?.(records);
      });
      unsubscribers.push(unsubLeaves);
    } catch {
      // non-blocking
    }

    try {
      const qSnaps = query(collection(db, 'employeePayrollSnapshots'), where('employeeId', '==', employeeId));
      const unsubSnaps = onSnapshot(qSnaps, (snapshot) => {
        const map: Record<string, EmployeeMonthlySnapshotDoc> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as EmployeeMonthlySnapshotDoc;
        });
        callbacks.onEmployeeSnapshots?.(map);
      });
      unsubscribers.push(unsubSnaps);
    } catch {
      // non-blocking
    }

    try {
      const qCalc = query(collection(db, 'calculatedPayrolls'), where('employeeId', '==', employeeId));
      const unsubCalc = onSnapshot(qCalc, (snapshot) => {
        const map: Record<string, CalculatedPayrollRecord> = {};
        snapshot.forEach((d) => {
          map[d.id] = d.data() as CalculatedPayrollRecord;
        });
        callbacks.onCalculatedPayrolls?.(map);
      });
      unsubscribers.push(unsubCalc);
    } catch {
      // non-blocking
    }

    try {
      const qYT = query(collection(db, 'youtubeProduction'), where('employeeId', '==', employeeId));
      const unsubYT = onSnapshot(qYT, (snapshot) => {
        const entries: YouTubeProductionEntry[] = [];
        snapshot.forEach((d) => {
          entries.push(d.data() as YouTubeProductionEntry);
        });
        callbacks.onYouTubeProduction?.(entries);
      });
      unsubscribers.push(unsubYT);
    } catch (err) {
      console.warn('Employee YouTube production subscription error:', err);
    }
  } else {
    callbacks.onAdjustments([]);
    callbacks.onSalaryPayments?.([]);
    callbacks.onYouTubeProduction?.([]);
    callbacks.onMonthlyMinutes?.([]);
    callbacks.onCalculatedPayrolls?.({});
  }

  try {
    const unsubYTCfg = onSnapshot(doc(db, 'youtubeConfigs', employeeId), (snapshot) => {
      if (snapshot.exists()) {
        callbacks.onYouTubeConfig?.(snapshot.data() as YouTubeEmployeeConfig);
      } else {
        callbacks.onYouTubeConfig?.(null);
      }
    });
    unsubscribers.push(unsubYTCfg);
  } catch (err) {
    console.warn('Employee YouTube config subscription error:', err);
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // cleanup safe
      }
    });
  };
}

/**
 * Mini Admin (and legacy Dept Admin, fail-closed) real-time subscriptions:
 * STRICT ZERO-SALARY ISOLATION:
 * - Subscribes ONLY to users/{uid}, departments, settings/office_settings,
 *   employeeProfiles (names & photos only), staffTargets, monthlyMinutes, and monthlyLeaves.
 * - NEVER attaches listeners to employees, adjustments, salaryPayments, calculatedPayrolls,
 *   employeePayrollSnapshots, payrollSnapshots, payrollLocks, settings/salary_rules,
 *   salaryChangeRequests, salaryAuditLogs, payrollArchives, or attendanceArchives.
 */
export function subscribeToMiniAdminData(
  assignedDepartmentIds: string | string[],
  uid: string,
  callbacks: {
    onUserAccountUpdate?: (account: UserAccount) => void;
    onDepartments?: (departments: Department[]) => void;
    onSettings?: (settings: OfficeSettings) => void;
    onEmployees: (employees: Employee[]) => void;
    onStaffTargets?: (targets: Record<string, StaffTargetConfig>) => void;
    onMonthlyMinutes?: (records: Record<string, MonthlyMinutesRecord>) => void;
    onMonthlyLeaves?: (records: Record<string, MonthlyLeaveRecord>) => void;
  }
): () => void {
  const unsubscribers: Unsubscribe[] = [];
  const rawList = Array.isArray(assignedDepartmentIds)
    ? assignedDepartmentIds
    : assignedDepartmentIds
      ? [assignedDepartmentIds]
      : [];
  const expandedDeptIds = expandDepartmentIdsForQuery(rawList).slice(0, 10);

  if (uid) {
    try {
      const unsubUser = onSnapshot(doc(db, 'users', uid), (snap) => {
        if (snap.exists()) {
          callbacks.onUserAccountUpdate?.(snap.data() as UserAccount);
        }
      });
      unsubscribers.push(unsubUser);
    } catch (err) {
      console.warn('MiniAdmin user listener error:', err);
    }
  }

  try {
    const unsubDept = onSnapshot(collection(db, 'departments'), (snap) => {
      const depts: Department[] = [];
      snap.forEach((d) => depts.push(d.data() as Department));
      callbacks.onDepartments?.(ensureRequiredDepartments(depts));
    });
    unsubscribers.push(unsubDept);
  } catch {
    // ignore
  }

  try {
    const unsubSet = onSnapshot(doc(db, 'settings', 'office_settings'), (snap) => {
      if (snap.exists()) {
        callbacks.onSettings?.(snap.data() as OfficeSettings);
      }
    });
    unsubscribers.push(unsubSet);
  } catch {
    // ignore
  }

  // Fail-closed: if Owner has not assigned any department, return empty datasets with zero queries
  if (expandedDeptIds.length === 0) {
    callbacks.onEmployees([]);
    callbacks.onStaffTargets?.({});
    callbacks.onMonthlyMinutes?.({});
    callbacks.onMonthlyLeaves?.({});
    return () => {
      unsubscribers.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // cleanup safe
        }
      });
    };
  }

  // Non-salary worker directory (names, photos, IDs, department only — monthlySalary forced to 0)
  try {
    const qProf = query(collection(db, 'employeeProfiles'), where('departmentId', 'in', expandedDeptIds));
    const unsubProf = onSnapshot(qProf, (snap) => {
      const list: Employee[] = [];
      snap.forEach((d) => {
        const projected = profileProjectionToEmployee(d.data() as EmployeeProfileProjection);
        list.push({ ...projected, monthlySalary: 0 });
      });
      callbacks.onEmployees(list);
    });
    unsubscribers.push(unsubProf);
  } catch (err) {
    console.warn('MiniAdmin employeeProfiles listener error:', err);
  }

  // Target minutes (non-salary operational metric, scoped to assigned departments)
  try {
    const qTargets = query(collection(db, 'staffTargets'), where('departmentId', 'in', expandedDeptIds));
    const unsubTargets = onSnapshot(
      qTargets,
      (snap) => {
        const map: Record<string, StaffTargetConfig> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as StaffTargetConfig;
        });
        callbacks.onStaffTargets?.(map);
      },
      () => callbacks.onStaffTargets?.({})
    );
    unsubscribers.push(unsubTargets);
  } catch {
    callbacks.onStaffTargets?.({});
  }

  // Monthly Completed Minutes (non-salary operational input, scoped to assigned departments)
  try {
    const qMins = query(collection(db, 'monthlyMinutes'), where('departmentId', 'in', expandedDeptIds));
    const unsubMins = onSnapshot(
      qMins,
      (snap) => {
        const map: Record<string, MonthlyMinutesRecord> = {};
        snap.forEach((d) => {
          map[d.id] = normalizeMonthlyMinutesRecord(d.data(), d.id);
        });
        callbacks.onMonthlyMinutes?.(map);
      },
      () => callbacks.onMonthlyMinutes?.({})
    );
    unsubscribers.push(unsubMins);
  } catch {
    callbacks.onMonthlyMinutes?.({});
  }

  // Monthly Extra Leave Days (Sat/Sun excluded, non-salary operational input, scoped to assigned departments)
  try {
    const qLeaves = query(collection(db, 'monthlyLeaves'), where('departmentId', 'in', expandedDeptIds));
    const unsubLeaves = onSnapshot(
      qLeaves,
      (snap) => {
        const map: Record<string, MonthlyLeaveRecord> = {};
        snap.forEach((d) => {
          map[d.id] = normalizeMonthlyLeaveRecord(d.data(), d.id);
        });
        callbacks.onMonthlyLeaves?.(map);
      },
      () => callbacks.onMonthlyLeaves?.({})
    );
    unsubscribers.push(unsubLeaves);
  } catch {
    callbacks.onMonthlyLeaves?.({});
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // cleanup safe
      }
    });
  };
}

/**
 * Admin real-time subscriptions:
 * - Read-only access to salary collections STRICTLY inside Owner-assigned departments.
 * - Full read/write access to monthly leaves & monthly minutes inside assigned departments.
 * - Never subscribes to Owner-only audit logs, user directory, or archives.
 */
export function subscribeToAdminData(
  uid: string,
  assignedDepartmentIds: string[],
  callbacks: {
    onUserAccountUpdate?: (account: UserAccount) => void;
    onDepartments?: (departments: Department[]) => void;
    onSettings?: (settings: OfficeSettings) => void;
    onSalaryRules?: (rules: SalaryCalculationRules) => void;
    onSpecialDates?: (datesMap: Record<string, boolean>) => void;
    onEmployees: (employees: Employee[]) => void;
    onAdjustments: (adjustments: SalaryAdjustment[]) => void;
    onSalaryPayments: (payments: SalaryPayment[]) => void;
    onStaffTargets?: (targets: Record<string, StaffTargetConfig>) => void;
    onMonthlyMinutes?: (records: Record<string, MonthlyMinutesRecord>) => void;
    onMonthlyLeaves?: (records: Record<string, MonthlyLeaveRecord>) => void;
    onMonthlyPayrollLocks?: (locks: Record<string, MonthlyPayrollLock>) => void;
    onEmployeeSnapshots?: (snapshots: Record<string, EmployeeMonthlySnapshotDoc>) => void;
    onCalculatedPayrolls?: (records: Record<string, CalculatedPayrollRecord>) => void;
    onSalaryChangeRequests?: (requests: SalaryChangeRequest[]) => void;
  }
): () => void {
  const unsubscribers: Unsubscribe[] = [];
  const expandedDeptIds = expandDepartmentIdsForQuery(assignedDepartmentIds || []).slice(0, 10);

  if (uid) {
    try {
      const unsubUser = onSnapshot(doc(db, 'users', uid), (snap) => {
        if (snap.exists()) {
          callbacks.onUserAccountUpdate?.(snap.data() as UserAccount);
        }
      });
      unsubscribers.push(unsubUser);
    } catch {
      // ignore
    }
  }

  try {
    unsubscribers.push(
      onSnapshot(collection(db, 'departments'), (snap) => {
        const depts: Department[] = [];
        snap.forEach((d) => depts.push(d.data() as Department));
        callbacks.onDepartments?.(ensureRequiredDepartments(depts));
      })
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(doc(db, 'settings', 'office_settings'), (snap) => {
        if (snap.exists()) callbacks.onSettings?.(snap.data() as OfficeSettings);
      })
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(doc(db, 'settings', 'salary_rules'), (snap) => {
        if (snap.exists()) callbacks.onSalaryRules?.(snap.data() as SalaryCalculationRules);
      })
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(doc(db, 'settings', 'special_working_dates'), (snap) => {
        if (snap.exists() && snap.data()?.dates) callbacks.onSpecialDates?.(snap.data().dates);
      })
    );
  } catch {
    // ignore
  }

  // Fail-closed: if Owner has not assigned any department to this Admin, return empty datasets
  if (expandedDeptIds.length === 0) {
    callbacks.onEmployees([]);
    callbacks.onAdjustments([]);
    callbacks.onSalaryPayments([]);
    callbacks.onStaffTargets?.({});
    callbacks.onMonthlyMinutes?.({});
    callbacks.onMonthlyLeaves?.({});
    callbacks.onMonthlyPayrollLocks?.({});
    callbacks.onEmployeeSnapshots?.({});
    callbacks.onCalculatedPayrolls?.({});
    callbacks.onSalaryChangeRequests?.([]);
    return () => {
      unsubscribers.forEach((unsub) => {
        try {
          unsub();
        } catch {
          // cleanup safe
        }
      });
    };
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'employees'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const list: Employee[] = [];
          snap.forEach((d) => list.push(d.data() as Employee));
          callbacks.onEmployees(list);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'adjustments'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const list: SalaryAdjustment[] = [];
          snap.forEach((d) => list.push(d.data() as SalaryAdjustment));
          callbacks.onAdjustments(list);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'salaryPayments'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const list: SalaryPayment[] = [];
          snap.forEach((d) => list.push(d.data() as SalaryPayment));
          list.sort((a, b) => (b.createdAt || b.paymentDate).localeCompare(a.createdAt || a.paymentDate));
          callbacks.onSalaryPayments(list);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'staffTargets'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const map: Record<string, StaffTargetConfig> = {};
          snap.forEach((d) => {
            map[d.id] = d.data() as StaffTargetConfig;
          });
          callbacks.onStaffTargets?.(map);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'monthlyMinutes'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const map: Record<string, MonthlyMinutesRecord> = {};
          snap.forEach((d) => {
            map[d.id] = normalizeMonthlyMinutesRecord(d.data(), d.id);
          });
          callbacks.onMonthlyMinutes?.(map);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'monthlyLeaves'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const map: Record<string, MonthlyLeaveRecord> = {};
          snap.forEach((d) => {
            map[d.id] = normalizeMonthlyLeaveRecord(d.data(), d.id);
          });
          callbacks.onMonthlyLeaves?.(map);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(collection(db, 'payrollLocks'), (snap) => {
        const map: Record<string, MonthlyPayrollLock> = {};
        snap.forEach((d) => {
          map[d.id] = d.data() as MonthlyPayrollLock;
        });
        callbacks.onMonthlyPayrollLocks?.(map);
      })
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'employeePayrollSnapshots'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const map: Record<string, EmployeeMonthlySnapshotDoc> = {};
          snap.forEach((d) => {
            map[d.id] = d.data() as EmployeeMonthlySnapshotDoc;
          });
          callbacks.onEmployeeSnapshots?.(map);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'calculatedPayrolls'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const map: Record<string, CalculatedPayrollRecord> = {};
          snap.forEach((d) => {
            map[d.id] = d.data() as CalculatedPayrollRecord;
          });
          callbacks.onCalculatedPayrolls?.(map);
        }
      )
    );
  } catch {
    // ignore
  }

  try {
    unsubscribers.push(
      onSnapshot(
        query(collection(db, 'salaryChangeRequests'), where('departmentId', 'in', expandedDeptIds)),
        (snap) => {
          const list: SalaryChangeRequest[] = [];
          snap.forEach((d) => list.push(d.data() as SalaryChangeRequest));
          callbacks.onSalaryChangeRequests?.(list);
        }
      )
    );
  } catch {
    // ignore
  }

  return () => {
    unsubscribers.forEach((unsub) => {
      try {
        unsub();
      } catch {
        // cleanup safe
      }
    });
  };
}

/**
 * Legacy alias preserved safely — delegates strictly to zero-salary Mini Admin subscriptions!
 */
export function subscribeToDeptAdminData(
  assignedDepartmentId: string,
  uid: string,
  _linkedEmployeeId: string | undefined,
  _canViewPersonalSalary: boolean,
  callbacks: {
    onUserAccountUpdate?: (account: UserAccount) => void;
    onDepartments?: (departments: Department[]) => void;
    onSettings?: (settings: OfficeSettings) => void;
    onSalaryRules?: (rules: SalaryCalculationRules) => void;
    onSpecialDates?: (datesMap: Record<string, boolean>) => void;
    onEmployees: (employees: Employee[]) => void;
    onPersonalEmployee?: (employee: Employee | null) => void;
    onAttendance: (attendanceMap: Record<string, AttendanceRecord>) => void;
    onAdjustments: (adjustments: SalaryAdjustment[]) => void;
    onSalaryPayments: (payments: SalaryPayment[]) => void;
    onStaffTarget?: (target: StaffTargetConfig | null) => void;
    onMonthlyMinutes?: (records: MonthlyMinutesRecord[]) => void;
    onMonthlyLeaves?: (records: MonthlyLeaveRecord[]) => void;
    onEmployeeSnapshots?: (snapshots: Record<string, EmployeeMonthlySnapshotDoc>) => void;
    onCalculatedPayrolls?: (records: Record<string, CalculatedPayrollRecord>) => void;
    onMonthlyPayrollLocks?: (locks: Record<string, MonthlyPayrollLock>) => void;
  }
): () => void {
  callbacks.onPersonalEmployee?.(null);
  callbacks.onAttendance({});
  callbacks.onAdjustments([]);
  callbacks.onSalaryPayments([]);
  callbacks.onEmployeeSnapshots?.({});
  callbacks.onCalculatedPayrolls?.({});
  callbacks.onMonthlyPayrollLocks?.({});

  return subscribeToMiniAdminData(assignedDepartmentId, uid, {
    onUserAccountUpdate: callbacks.onUserAccountUpdate,
    onDepartments: callbacks.onDepartments,
    onSettings: callbacks.onSettings,
    onEmployees: callbacks.onEmployees,
    onMonthlyMinutes: (map) => callbacks.onMonthlyMinutes?.(Object.values(map)),
    onMonthlyLeaves: (map) => callbacks.onMonthlyLeaves?.(Object.values(map)),
  });
}

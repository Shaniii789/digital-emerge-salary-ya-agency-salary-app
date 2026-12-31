/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Department, Employee, UserAccount } from '../types';

export type PrimaryDepartmentId =
  | 'dept-shujabad-yt'
  | 'dept-youtube'
  | 'dept-ecommerce';

export interface PrimaryDepartmentMeta {
  id: PrimaryDepartmentId;
  name: string;
  shortLabel: string;
  location: string;
  accentHex: string;
  description: string;
  /**
   * Underlying Firestore departmentIds mapped into this primary department card.
   * Keeps legacy 'dept-facebook' employees visible and preserved without deleting any DB records.
   */
  memberDepartmentIds: string[];
}

export const PRIMARY_DEPARTMENTS: PrimaryDepartmentMeta[] = [
  {
    id: 'dept-shujabad-yt',
    name: 'Video Editing Department Shujabad',
    shortLabel: 'Video Editing · Shujabad',
    location: 'Shujabad',
    accentHex: '#2563eb',
    description: 'Shujabad video editing team, monthly leaves, and minutes.',
    memberDepartmentIds: ['dept-shujabad-yt'],
  },
  {
    id: 'dept-youtube',
    name: 'Video Editing Department Multan',
    shortLabel: 'Video Editing · Multan',
    location: 'Multan',
    accentHex: '#0f766e',
    description: 'Multan video editing team, monthly leaves, and minutes.',
    memberDepartmentIds: ['dept-youtube', 'dept-facebook'],
  },
  {
    id: 'dept-ecommerce',
    name: 'E-Commerce Department Multan',
    shortLabel: 'E-Commerce · Multan',
    location: 'Multan',
    accentHex: '#4f46e5',
    description: 'Multan e-commerce team, monthly leaves, and minutes.',
    memberDepartmentIds: ['dept-ecommerce'],
  },
];

/**
 * Resolves any stored departmentId (including legacy 'dept-facebook') to one of the 3 primary department IDs.
 */
export function resolvePrimaryDepartmentId(deptId?: string | null): PrimaryDepartmentId {
  const clean = (deptId || '').trim();
  if (clean === 'dept-shujabad-yt') return 'dept-shujabad-yt';
  if (clean === 'dept-ecommerce') return 'dept-ecommerce';
  return 'dept-youtube';
}

export function getPrimaryDepartmentById(deptId?: string | null): PrimaryDepartmentMeta | undefined {
  if (!deptId) return undefined;
  const resolved = resolvePrimaryDepartmentId(deptId);
  return PRIMARY_DEPARTMENTS.find((d) => d.id === resolved);
}

/**
 * Returns the normalized primary department IDs assigned to a user.
 * Backward compatible with legacy single `assignedDepartmentId`.
 */
export function getUserAssignedDepartmentIds(
  account?: Pick<UserAccount, 'role' | 'assignedDepartmentId' | 'assignedDepartmentIds'> | null
): PrimaryDepartmentId[] {
  if (!account) return [];
  if (account.role === 'owner') {
    return PRIMARY_DEPARTMENTS.map((d) => d.id);
  }
  const rawList: string[] = [];
  if (Array.isArray(account.assignedDepartmentIds) && account.assignedDepartmentIds.length > 0) {
    rawList.push(...account.assignedDepartmentIds);
  } else if (account.assignedDepartmentId && account.assignedDepartmentId.trim()) {
    rawList.push(account.assignedDepartmentId.trim());
  }
  const unique = new Set<PrimaryDepartmentId>();
  rawList.forEach((id) => {
    const clean = id.trim();
    if (!clean) return;
    if (clean === 'dept-shujabad-yt') unique.add('dept-shujabad-yt');
    else if (clean === 'dept-youtube' || clean === 'dept-facebook') unique.add('dept-youtube');
    else if (clean === 'dept-ecommerce') unique.add('dept-ecommerce');
  });
  return Array.from(unique);
}

/**
 * Expands primary department IDs into all underlying Firestore `departmentId` values
 * (so legacy 'dept-facebook' records remain accessible under 'dept-youtube').
 */
export function expandDepartmentIdsForQuery(primaryIds: string[]): string[] {
  const expanded = new Set<string>();
  primaryIds.forEach((id) => {
    const clean = (id || '').trim();
    if (!clean) return;
    expanded.add(clean);
    if (clean === 'dept-youtube') {
      expanded.add('dept-facebook');
    }
  });
  return Array.from(expanded);
}

/**
 * Checks whether an employee belongs to the selected primary department card.
 */
export function employeeMatchesPrimaryDepartment(
  emp: Pick<Employee, 'departmentId'>,
  primaryDeptId: string
): boolean {
  const meta = PRIMARY_DEPARTMENTS.find((d) => d.id === primaryDeptId);
  if (!meta) return emp.departmentId === primaryDeptId;
  return meta.memberDepartmentIds.includes(emp.departmentId);
}

/**
 * Returns the exact 3 PrimaryDepartmentMeta items this user is authorized to see.
 */
export function getVisiblePrimaryDepartments(
  role: string | null | undefined,
  assignedPrimaryIds: string[]
): PrimaryDepartmentMeta[] {
  if (role === 'owner') return PRIMARY_DEPARTMENTS;
  if (!assignedPrimaryIds || assignedPrimaryIds.length === 0) return [];
  const allowed = new Set(assignedPrimaryIds);
  return PRIMARY_DEPARTMENTS.filter((d) => allowed.has(d.id));
}

/**
 * Display name helper that maps raw Firestore dept IDs to the clean 3-department naming.
 */
export function getDepartmentDisplayName(
  deptId?: string | null,
  departments?: Department[]
): string {
  const primary = PRIMARY_DEPARTMENTS.find((d) =>
    d.memberDepartmentIds.includes((deptId || '').trim())
  );
  if (primary) return primary.name;
  return departments?.find((d) => d.id === deptId)?.name || 'Department';
}

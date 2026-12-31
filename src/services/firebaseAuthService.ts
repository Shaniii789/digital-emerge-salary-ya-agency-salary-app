/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  updatePassword,
  reauthenticateWithCredential,
  EmailAuthProvider,
  User,
} from 'firebase/auth';
import { getApps, initializeApp } from 'firebase/app';
import { getAuth as getSecondaryAuth, createUserWithEmailAndPassword as createSecondaryUser, signOut as secondarySignOut } from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, firebaseConfig } from '../firebase';
import { OwnerConfig, UserAccount } from '../types';

/**
 * Session storage keys and 24-hour duration constant
 */
export const OWNER_SESSION_STORAGE_KEY = 'des_owner_session_v1';
export const DEPT_ADMIN_SESSION_STORAGE_KEY = 'des_dept_admin_session_v1';
export const EMPLOYEE_SESSION_STORAGE_KEY = 'des_employee_session_v1';
export const OWNER_SESSION_DURATION_MS = 24 * 60 * 60 * 1000; // Exactly 24 hours (86,400,000 milliseconds)

export interface OwnerSessionMetadata {
  uid: string;
  email: string;
  role: 'owner';
  loginTimestamp: number;
  expiryTimestamp: number;
}

export interface DeptAdminSessionMetadata {
  uid: string;
  username: string;
  role: 'admin' | 'mini_admin' | 'dept_admin';
  assignedDepartmentId: string;
  assignedDepartmentIds?: string[];
  linkedEmployeeId?: string;
  canViewSalary: boolean;
  canAddStaff?: boolean;
  loginTimestamp: number;
}

export interface EmployeeSessionMetadata {
  uid: string;
  username: string;
  role: 'employee';
  employeeId: string;
  canViewSalary: boolean;
  loginTimestamp: number;
}

/**
 * Creates and stores a permanent Owner persistent session record in localStorage.
 * Does NOT store passwords, secrets, or plain text credentials.
 */
export function saveOwnerSession(uid: string, email: string): OwnerSessionMetadata {
  const now = Date.now();
  const session: OwnerSessionMetadata = {
    uid,
    email: email.toLowerCase(),
    role: 'owner',
    loginTimestamp: now,
    expiryTimestamp: now + 10 * 365 * 24 * 60 * 60 * 1000, // Permanent 10-year session window
  };
  localStorage.setItem(OWNER_SESSION_STORAGE_KEY, JSON.stringify(session));
  localStorage.removeItem(DEPT_ADMIN_SESSION_STORAGE_KEY);
  localStorage.removeItem(EMPLOYEE_SESSION_STORAGE_KEY);
  localStorage.setItem(
    'des_auth_session',
    JSON.stringify({ uid, role: 'owner', username: 'owner', email: session.email })
  );
  return session;
}

/**
 * Retrieves stored Owner session metadata from localStorage.
 */
export function getOwnerSession(): OwnerSessionMetadata | null {
  try {
    const raw = localStorage.getItem(OWNER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as OwnerSessionMetadata;
    if (!parsed || parsed.role !== 'owner' || !parsed.uid) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Checks if a stored Owner session metadata is active.
 */
export function isOwnerSessionValid(): boolean {
  const session = getOwnerSession();
  return !!(session && session.uid && session.role === 'owner');
}

/**
 * Calculates remaining time in milliseconds for the Owner session.
 */
export function getRemainingOwnerSessionTimeMs(): number {
  const session = getOwnerSession();
  if (!session) return 0;
  return Math.max(0, session.expiryTimestamp - Date.now());
}

/**
 * Creates and stores an Admin or Mini Admin session record.
 * Mini Admin & legacy Dept Admin NEVER have salary view access (`canViewSalary` forced false).
 */
export function saveDeptAdminSession(
  uid: string,
  username: string,
  assignedDepartmentId: string,
  canViewSalary: boolean = false,
  linkedEmployeeId?: string,
  role: 'admin' | 'mini_admin' | 'dept_admin' = 'mini_admin',
  canAddStaff: boolean = false,
  assignedDepartmentIds?: string[]
): DeptAdminSessionMetadata {
  const effectiveCanViewSalary = role === 'admin' ? true : false;
  const normalizedDepts = Array.isArray(assignedDepartmentIds) && assignedDepartmentIds.length > 0
    ? Array.from(new Set(assignedDepartmentIds.map((d) => (d || '').trim()).filter(Boolean)))
    : assignedDepartmentId
      ? [assignedDepartmentId.trim()]
      : [];
  const session: DeptAdminSessionMetadata = {
    uid,
    username: username.toLowerCase(),
    role,
    assignedDepartmentId: normalizedDepts[0] || assignedDepartmentId || '',
    assignedDepartmentIds: normalizedDepts,
    linkedEmployeeId,
    canViewSalary: effectiveCanViewSalary,
    canAddStaff: role === 'admin' ? false : !!canAddStaff,
    loginTimestamp: Date.now(),
  };
  localStorage.setItem(DEPT_ADMIN_SESSION_STORAGE_KEY, JSON.stringify(session));
  localStorage.removeItem(OWNER_SESSION_STORAGE_KEY);
  localStorage.removeItem(EMPLOYEE_SESSION_STORAGE_KEY);
  localStorage.setItem(
    'des_auth_session',
    JSON.stringify({
      uid,
      role,
      username: session.username,
      assignedDepartmentId: session.assignedDepartmentId,
      assignedDepartmentIds: session.assignedDepartmentIds,
      linkedEmployeeId,
      canViewSalary: effectiveCanViewSalary,
      canAddStaff: session.canAddStaff,
    })
  );
  return session;
}

/**
 * Retrieves stored Admin / Mini Admin / legacy Dept Admin session metadata from localStorage.
 */
export function getDeptAdminSession(): DeptAdminSessionMetadata | null {
  try {
    const raw = localStorage.getItem(DEPT_ADMIN_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DeptAdminSessionMetadata;
    if (
      !parsed ||
      !parsed.uid ||
      !['admin', 'mini_admin', 'dept_admin'].includes(parsed.role)
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Creates and stores an Employee session record.
 */
export function saveEmployeeSession(
  uid: string,
  username: string,
  employeeId: string,
  canViewSalary: boolean = true
): EmployeeSessionMetadata {
  const session: EmployeeSessionMetadata = {
    uid,
    username: username.toLowerCase(),
    role: 'employee',
    employeeId,
    canViewSalary,
    loginTimestamp: Date.now(),
  };
  localStorage.setItem(EMPLOYEE_SESSION_STORAGE_KEY, JSON.stringify(session));
  localStorage.removeItem(OWNER_SESSION_STORAGE_KEY);
  localStorage.removeItem(DEPT_ADMIN_SESSION_STORAGE_KEY);
  localStorage.setItem(
    'des_auth_session',
    JSON.stringify({ uid, role: 'employee', username: session.username, employeeId, canViewSalary })
  );
  return session;
}

/**
 * Retrieves stored Employee session metadata from localStorage.
 */
export function getEmployeeSession(): EmployeeSessionMetadata | null {
  try {
    const raw = localStorage.getItem(EMPLOYEE_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as EmployeeSessionMetadata;
    if (!parsed || parsed.role !== 'employee') return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Clears all authentication session tokens & local metadata.
 */
export function clearAllAuthSessions(): void {
  localStorage.removeItem(OWNER_SESSION_STORAGE_KEY);
  localStorage.removeItem(DEPT_ADMIN_SESSION_STORAGE_KEY);
  localStorage.removeItem(EMPLOYEE_SESSION_STORAGE_KEY);
  localStorage.removeItem('des_auth_session');
}

/**
 * Normalizes username to a virtual Firebase Auth email format on the Spark free plan.
 * e.g., 'bilal.ads' -> 'bilal.ads@digitalemerge.internal'
 */
export function normalizeEmployeeEmail(usernameOrEmail: string): string {
  const clean = usernameOrEmail.trim().toLowerCase();
  if (clean.includes('@')) {
    return clean;
  }
  return `${clean}@digitalemerge.internal`;
}

/**
 * Checks Firestore for existing designated owner configuration
 */
export async function fetchOwnerConfigFromFirestore(): Promise<OwnerConfig | null> {
  try {
    const docRef = doc(db, 'system', 'owner_config');
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      return snap.data() as OwnerConfig;
    }
    return null;
  } catch (err: any) {
    console.warn('Unable to fetch owner_config from Firestore:', err?.message || err);
    return null;
  }
}

/**
 * Fetches current user RBAC doc from Firestore users/{uid}
 */
export async function fetchUserAccountFromFirestore(uid: string): Promise<UserAccount | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (snap.exists()) {
      return snap.data() as UserAccount;
    }
    return null;
  } catch (err: any) {
    console.warn(`Unable to fetch user profile for ${uid}:`, err?.message || err);
    return null;
  }
}

/**
 * First-Time Owner Registration using 100% Free Firebase Email/Password Authentication
 */
export async function registerOwnerWithEmailPassword(
  email: string,
  pass: string,
  contactPhone?: string
): Promise<{ user: User; ownerConfig: OwnerConfig }> {
  const cleanEmail = email.trim().toLowerCase();

  // 1. Create Firebase Auth user on Spark Free Plan
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, pass);
  const user = cred.user;

  // 2. Prepare permanent OwnerConfig
  const now = new Date().toISOString();
  const ownerConfig: OwnerConfig = {
    ownerUid: user.uid,
    ownerEmail: cleanEmail,
    ownerPhone: contactPhone?.trim() || '',
    isRegistered: true,
    registeredAt: now,
    updatedAt: now,
  };

  // 3. Persist to Firestore
  await saveOwnerRegistrationToFirestore(ownerConfig);

  return { user, ownerConfig };
}

/**
 * Saves permanent initial owner registration to Firestore
 */
export async function saveOwnerRegistrationToFirestore(ownerConfig: OwnerConfig): Promise<void> {
  try {
    // 1. Singleton system config
    await setDoc(doc(db, 'system', 'owner_config'), ownerConfig);

    // 2. Owner user profile
    const userDoc: UserAccount = {
      uid: ownerConfig.ownerUid,
      username: 'owner',
      email: ownerConfig.ownerEmail,
      role: 'owner',
      canViewSalary: true,
      phone: ownerConfig.ownerPhone || '',
      isActive: true,
      createdAt: ownerConfig.registeredAt,
      lastLoginAt: ownerConfig.registeredAt,
    };
    await setDoc(doc(db, 'users', ownerConfig.ownerUid), userDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'system/owner_config');
  }
}

/**
 * Signs in the Business Owner using Email and Private Password
 */
export async function loginOwnerWithEmailPassword(
  emailOrUsername: string,
  pass: string
): Promise<{ user: User; ownerConfig: OwnerConfig }> {
  const cleanInput = emailOrUsername.trim().toLowerCase();
  let cleanEmail = cleanInput;
  if (!cleanEmail.includes('@')) {
    const existing = await fetchOwnerConfigFromFirestore();
    cleanEmail = existing?.ownerEmail || cleanInput;
  }

  // 1. Firebase Auth Sign-in
  const cred = await signInWithEmailAndPassword(auth, cleanEmail, pass);
  const user = cred.user;

  // 2. Fetch owner_config from Firestore
  let ownerConfig = await fetchOwnerConfigFromFirestore();
  if (!ownerConfig) {
    ownerConfig = {
      ownerUid: user.uid,
      ownerEmail: user.email || cleanEmail,
      ownerPhone: '',
      isRegistered: true,
      registeredAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  }

  // 3. Update or ensure owner document in users collection
  try {
    const userDocRef = doc(db, 'users', user.uid);
    const userSnap = await getDoc(userDocRef);
    if (!userSnap.exists()) {
      await setDoc(userDocRef, {
        uid: user.uid,
        username: 'owner',
        email: user.email || cleanEmail,
        role: 'owner',
        canViewSalary: true,
        phone: ownerConfig.ownerPhone || '',
        isActive: true,
        createdAt: ownerConfig.registeredAt || new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
      });
    } else {
      await updateDoc(userDocRef, {
        lastLoginAt: new Date().toISOString(),
      });
    }
  } catch (err) {
    console.warn('Owner users doc sync warning:', err);
  }

  return { user, ownerConfig };
}

/**
 * Sends a free password reset email using Firebase Auth
 */
export async function sendOwnerPasswordReset(email: string): Promise<void> {
  const cleanEmail = email.trim().toLowerCase();
  await sendPasswordResetEmail(auth, cleanEmail);
}

/**
 * Updates the Owner's private password in Firebase Authentication
 */
export async function changeOwnerPasswordInAuth(
  currentPass: string,
  newPass: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('No authenticated owner session found.');
  }

  const credential = EmailAuthProvider.credential(user.email, currentPass);
  await reauthenticateWithCredential(user, credential);

  await updatePassword(user, newPass);

  try {
    await updateDoc(doc(db, 'system', 'owner_config'), {
      updatedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.warn('Failed to update timestamp in Firestore:', err);
  }
}

/**
 * Updates registered owner contact phone number in Firestore (contact purpose only)
 */
export async function updateOwnerContactPhoneInFirestore(newPhone: string): Promise<void> {
  try {
    const now = new Date().toISOString();
    await updateDoc(doc(db, 'system', 'owner_config'), {
      ownerPhone: newPhone.trim(),
      updatedAt: now,
    });
    if (auth.currentUser) {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        phone: newPhone.trim(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'system/owner_config');
  }
}

/**
 * Provisions a secondary Firebase Auth user without logging out the Owner.
 */
async function createSecondaryAuthUser(authEmail: string, tempPassword: string, cleanUsername: string): Promise<string> {
  const secondaryAppName = 'EmployeeProvisioningApp';
  let secondaryApp = getApps().find((app) => app.name === secondaryAppName);
  if (!secondaryApp) {
    secondaryApp = initializeApp(firebaseConfig, secondaryAppName);
  }
  const secAuth = getSecondaryAuth(secondaryApp);

  try {
    const cred = await createSecondaryUser(secAuth, authEmail, tempPassword);
    const uid = cred.user.uid;
    await secondarySignOut(secAuth);
    return uid;
  } catch (err: any) {
    await secondarySignOut(secAuth);
    if (err?.code === 'auth/email-already-in-use') {
      throw new Error(`The username / email "@${cleanUsername}" already has a Firebase Auth account.`);
    }
    throw err;
  }
}

/**
 * Creates an employee authentication account on Firebase Spark Plan
 * Uses a secondary Firebase App instance so the current owner is NEVER logged out.
 */
export async function createEmployeeAccountInFirebase(
  empId: string,
  username: string,
  tempPassword: string,
  empEmail?: string,
  canViewSalary: boolean = true
): Promise<UserAccount> {
  const cleanUsername = username.trim().toLowerCase();
  const authEmail = empEmail?.trim().toLowerCase() || normalizeEmployeeEmail(cleanUsername);

  const employeeUid = await createSecondaryAuthUser(authEmail, tempPassword, cleanUsername);

  const now = new Date().toISOString();
  const account: UserAccount = {
    uid: employeeUid,
    username: cleanUsername,
    role: 'employee',
    email: authEmail,
    linkedEmployeeId: empId,
    canViewSalary,
    isActive: true,
    createdAt: now,
  };

  await saveEmployeeAccountToFirestore(account);

  // Link employee document & non-salary profile projection with UID and Username
  try {
    await setDoc(
      doc(db, 'employees', empId),
      {
        linkedUid: employeeUid,
        linkedUsername: cleanUsername,
        loginAccountStatus: 'active',
        canViewSalary,
        updatedAt: now,
      },
      { merge: true }
    );
    await setDoc(
      doc(db, 'employeeProfiles', empId),
      {
        linkedUid: employeeUid,
        linkedUsername: cleanUsername,
        loginAccountStatus: 'active',
        canViewSalary,
        updatedAt: now,
      },
      { merge: true }
    );
  } catch (err) {
    console.warn('Employee doc link warning:', err);
  }

  return account;
}

/**
 * Creates a Mini Admin account (ZERO salary access enforced in Firestore rules & UI).
 * `canAddStaff` defaults to false; Owner explicitly grants it when needed.
 */
export async function createDeptAdminAccountInFirebase(
  assignedDepartmentId: string,
  username: string,
  tempPassword: string,
  email?: string,
  _canViewSalary: boolean = false,
  linkedEmployeeId?: string,
  canAddStaff: boolean = false,
  assignedDepartmentIds?: string[]
): Promise<UserAccount> {
  const cleanUsername = username.trim().toLowerCase();
  const authEmail = email?.trim().toLowerCase() || normalizeEmployeeEmail(cleanUsername);

  const uid = await createSecondaryAuthUser(authEmail, tempPassword, cleanUsername);

  const normalizedDepts = Array.isArray(assignedDepartmentIds) && assignedDepartmentIds.length > 0
    ? Array.from(new Set(assignedDepartmentIds.map((d) => (d || '').trim()).filter(Boolean)))
    : assignedDepartmentId
      ? [assignedDepartmentId.trim()]
      : [];

  const now = new Date().toISOString();
  const account: UserAccount = {
    uid,
    username: cleanUsername,
    role: 'mini_admin',
    email: authEmail,
    assignedDepartmentId: normalizedDepts[0] || '',
    assignedDepartmentIds: normalizedDepts,
    linkedEmployeeId: linkedEmployeeId || '',
    canViewSalary: false,
    canViewPersonalSalary: false,
    canAddStaff: !!canAddStaff,
    isActive: true,
    createdAt: now,
  };

  await saveEmployeeAccountToFirestore(account);
  return account;
}

/**
 * Creates an Admin account (read-only salary viewing + leaves/minutes management in assigned depts;
 * CANNOT change basic salary, salary rules, Owner settings, user permissions, or delete records).
 */
export async function createAdminAccountInFirebase(
  username: string,
  tempPassword: string,
  email?: string,
  assignedDepartmentIds?: string[]
): Promise<UserAccount> {
  const cleanUsername = username.trim().toLowerCase();
  const authEmail = email?.trim().toLowerCase() || normalizeEmployeeEmail(cleanUsername);

  const uid = await createSecondaryAuthUser(authEmail, tempPassword, cleanUsername);

  const normalizedDepts = Array.isArray(assignedDepartmentIds) && assignedDepartmentIds.length > 0
    ? Array.from(new Set(assignedDepartmentIds.map((d) => (d || '').trim()).filter(Boolean)))
    : [];

  const now = new Date().toISOString();
  const account: UserAccount = {
    uid,
    username: cleanUsername,
    role: 'admin',
    email: authEmail,
    assignedDepartmentId: normalizedDepts[0] || '',
    assignedDepartmentIds: normalizedDepts,
    canViewSalary: true,
    canViewPersonalSalary: true,
    canAddStaff: false,
    isActive: true,
    createdAt: now,
  };

  await saveEmployeeAccountToFirestore(account);
  return account;
}

/**
 * Allows an Admin or authorized Mini Admin to onboard a new Worker Auth account strictly inside their assigned department.
 * Notice: Worker Auth creation runs on secondary Firebase App instance so the caller stays signed in.
 */
export async function createWorkerUserAuthByDeptAdmin(
  empId: string,
  username: string,
  tempPassword: string,
  email?: string
): Promise<UserAccount> {
  const cleanUsername = username.trim().toLowerCase();
  const authEmail = email?.trim().toLowerCase() || normalizeEmployeeEmail(cleanUsername);
  const workerUid = await createSecondaryAuthUser(authEmail, tempPassword, cleanUsername);

  const now = new Date().toISOString();
  const account: UserAccount = {
    uid: workerUid,
    username: cleanUsername,
    role: 'employee',
    email: authEmail,
    linkedEmployeeId: empId,
    assignedDepartmentId: '',
    assignedDepartmentIds: [],
    canAddStaff: false,
    canViewSalary: true,
    isActive: true,
    createdAt: now,
  };

  await saveEmployeeAccountToFirestore(account);
  return account;
}

/**
 * Signs in an Admin or Mini Admin (or legacy Dept Admin) using username/email and password via Firebase Auth
 */
export async function loginDeptAdminWithCredentials(
  usernameOrEmail: string,
  password: string,
  expectedRole?: 'admin' | 'mini_admin'
): Promise<{ user: User; account: UserAccount }> {
  const cleanInput = usernameOrEmail.trim().toLowerCase();

  const ownerDoc = await fetchOwnerConfigFromFirestore();
  const designatedEmail = ownerDoc?.ownerEmail?.toLowerCase();
  if (
    cleanInput === 'owner' ||
    (designatedEmail && (cleanInput === designatedEmail || cleanInput === designatedEmail.split('@')[0]))
  ) {
    throw new Error('This is the Business Owner account. Please switch to the "Owner" tab above.');
  }

  const normalizedEmail = normalizeEmployeeEmail(cleanInput);
  const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  const user = cred.user;

  const userDocRef = doc(db, 'users', user.uid);
  const userSnap = await getDoc(userDocRef);
  if (!userSnap.exists()) {
    await signOut(auth);
    throw new Error('Account record was not found. Contact the Business Owner.');
  }

  const account = userSnap.data() as UserAccount;

  if (account.role === 'owner' || (designatedEmail && user.email?.toLowerCase() === designatedEmail)) {
    await signOut(auth);
    throw new Error('This is the Business Owner account. Please switch to the "Owner" tab above.');
  }

  if (account.role === 'employee') {
    await signOut(auth);
    throw new Error('This is an Employee account. Please switch to the "Worker" tab above.');
  }

  const isLegacyOrMini = account.role === 'mini_admin' || account.role === 'dept_admin';
  const isAdminAccount = account.role === 'admin';

  if (!isLegacyOrMini && !isAdminAccount) {
    await signOut(auth);
    throw new Error('This account is not configured as an active Admin or Mini Admin.');
  }

  if (expectedRole === 'admin' && !isAdminAccount) {
    await signOut(auth);
    throw new Error('This is a Mini Admin account. Please switch to the "Mini Admin" tab above.');
  }

  if (expectedRole === 'mini_admin' && !isLegacyOrMini) {
    await signOut(auth);
    throw new Error('This is an Admin account. Please switch to the "Admin" tab above.');
  }

  if (!account.isActive) {
    await signOut(auth);
    throw new Error('Your account has been suspended by the Business Owner.');
  }

  try {
    await updateDoc(userDocRef, {
      lastLoginAt: new Date().toISOString(),
    });
  } catch {
    // Non-blocking
  }

  return { user, account };
}

/**
 * Signs in an Employee using assigned username/email and password via Firebase Auth
 */
export async function loginEmployeeWithCredentials(
  usernameOrEmail: string,
  password: string
): Promise<{ user: User; account: UserAccount }> {
  const cleanInput = usernameOrEmail.trim().toLowerCase();

  const ownerDoc = await fetchOwnerConfigFromFirestore();
  const designatedEmail = ownerDoc?.ownerEmail?.toLowerCase();
  if (
    cleanInput === 'owner' ||
    (designatedEmail && (cleanInput === designatedEmail || cleanInput === designatedEmail.split('@')[0]))
  ) {
    throw new Error('This is the Business Owner account. Please switch to the "Owner Login" tab above.');
  }

  const normalizedEmail = normalizeEmployeeEmail(cleanInput);

  const cred = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  const user = cred.user;

  const userDocRef = doc(db, 'users', user.uid);
  let account: UserAccount;
  try {
    const userSnap = await getDoc(userDocRef);
    if (userSnap.exists()) {
      account = userSnap.data() as UserAccount;
    } else {
      account = {
        uid: user.uid,
        username: cleanInput.split('@')[0],
        role: 'employee',
        email: normalizedEmail,
        canViewSalary: true,
        isActive: true,
        createdAt: new Date().toISOString(),
      };
    }
  } catch {
    account = {
      uid: user.uid,
      username: cleanInput.split('@')[0],
      role: 'employee',
      email: normalizedEmail,
      canViewSalary: true,
      isActive: true,
      createdAt: new Date().toISOString(),
    };
  }

  if (account.role === 'owner' || (designatedEmail && user.email?.toLowerCase() === designatedEmail)) {
    await signOut(auth);
    throw new Error('This is the Business Owner account. Please switch to the "Owner Login" tab above.');
  }

  if (account.role === 'admin') {
    await signOut(auth);
    throw new Error('This is an Admin account. Please switch to the "Admin" tab above.');
  }

  if (account.role === 'mini_admin' || account.role === 'dept_admin') {
    await signOut(auth);
    throw new Error('This is a Mini Admin account. Please switch to the "Mini Admin" tab above.');
  }

  if (!account.isActive) {
    await signOut(auth);
    throw new Error('Your employee portal account has been suspended by the business owner.');
  }

  try {
    await updateDoc(userDocRef, {
      lastLoginAt: new Date().toISOString(),
    });
  } catch {
    // Non-blocking
  }

  return { user, account };
}

/**
 * Saves an owner-created user account to Firestore
 */
export async function saveEmployeeAccountToFirestore(account: UserAccount): Promise<void> {
  try {
    await setDoc(doc(db, 'users', account.uid), account);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${account.uid}`);
  }
}

/**
 * Deactivates or reactivates user account in Firestore
 */
export async function updateEmployeeAccountStatusInFirestore(
  uid: string,
  isActive: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), { isActive });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

/**
 * Updates Owner-granted read-only salary visibility permission on a UserAccount (and linked Employee if applicable)
 */
export async function updateUserSalaryPermissionInFirestore(
  uid: string,
  allowed: boolean,
  linkedEmployeeId?: string,
  isDeptAdmin: boolean = false
): Promise<void> {
  try {
    if (isDeptAdmin) {
      await updateDoc(doc(db, 'users', uid), { canViewPersonalSalary: allowed });
    } else {
      await updateDoc(doc(db, 'users', uid), { canViewSalary: allowed });
    }
    if (linkedEmployeeId) {
      const now = new Date().toISOString();
      await setDoc(doc(db, 'employees', linkedEmployeeId), { canViewSalary: allowed, updatedAt: now }, { merge: true });
      await setDoc(doc(db, 'employeeProfiles', linkedEmployeeId), { canViewSalary: allowed, updatedAt: now }, { merge: true });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateMiniAdminAddStaffPermissionInFirestore(
  uid: string,
  canAddStaff: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), { canAddStaff: !!canAddStaff });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateAdminDeactivateStaffPermissionInFirestore(
  uid: string,
  canDeactivateStaff: boolean
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), { canDeactivateStaff: !!canDeactivateStaff });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserAssignedDepartmentsInFirestore(
  uid: string,
  assignedDepartmentIds: string[]
): Promise<void> {
  const clean = Array.from(
    new Set((assignedDepartmentIds || []).map((id) => (id || '').trim()).filter(Boolean))
  );
  try {
    await updateDoc(doc(db, 'users', uid), {
      assignedDepartmentIds: clean,
      assignedDepartmentId: clean[0] || '',
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function updateUserRoleInFirestore(
  uid: string,
  role: 'admin' | 'mini_admin'
): Promise<void> {
  try {
    if (role === 'mini_admin') {
      await updateDoc(doc(db, 'users', uid), {
        role: 'mini_admin',
        canViewSalary: false,
        canViewPersonalSalary: false,
      });
    } else {
      await updateDoc(doc(db, 'users', uid), {
        role: 'admin',
        canViewSalary: true,
        canViewPersonalSalary: true,
        canAddStaff: false,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function deleteUserAccountFromFirestore(uid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

/**
 * Signs out from Firebase Authentication and clears local session persistence
 */
export async function signOutFirebase(): Promise<void> {
  clearAllAuthSessions();
  try {
    await signOut(auth);
  } catch (err) {
    console.warn('Firebase signOut error:', err);
  }
}

/**
 * Diagnostic guidance for Firebase Spark Plan Email/Password Authentication
 */
export function getFirebaseSparkAdvice(error: any): {
  isConfigIssue: boolean;
  title: string;
  message: string;
  actionSteps: string[];
  consoleUrl: string;
} {
  const code = error?.code || '';
  const message = error?.message || '';

  const projectId = firebaseConfig.projectId;
  const consoleUrl = `https://console.firebase.google.com/project/${projectId}/authentication/providers`;

  if (code === 'auth/operation-not-allowed') {
    return {
      isConfigIssue: true,
      title: 'Email/Password Provider Not Enabled in Firebase',
      message:
        'Email/Password sign-in is currently disabled in your Firebase project. To enable free owner registration and login, turn on Email/Password in the Firebase Console.',
      actionSteps: [
        `1. Open Firebase Console for project "${projectId}".`,
        '2. Navigate to Build -> Authentication -> Sign-in method tab.',
        '3. Click "Email/Password" and toggle "Enable" to ON.',
        '4. Click Save, then return to Digital Emerge Salary and register.',
      ],
      consoleUrl,
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      isConfigIssue: false,
      title: 'Email Already Registered',
      message: 'This email is already in use by an existing account. Please sign in or use Forgot Password to reset your credentials.',
      actionSteps: [
        'Switch to the Owner Login tab.',
        'Click "Forgot Password?" to receive an email password reset link.',
      ],
      consoleUrl,
    };
  }

  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return {
      isConfigIssue: false,
      title: 'Invalid Credentials',
      message: 'Incorrect email address or password. Please verify your credentials and try again.',
      actionSteps: [
        'Double-check for any spelling mistakes in your email address.',
        'Ensure Caps Lock is not enabled.',
        'Use "Forgot Password?" to reset your password if needed.',
      ],
      consoleUrl,
    };
  }

  return {
    isConfigIssue: false,
    title: 'Authentication Notice',
    message: message || 'An error occurred during authentication. Please try again.',
    actionSteps: [
      'Check your internet connection.',
      'Ensure the Firebase project credentials are valid.',
    ],
    consoleUrl,
  };
}

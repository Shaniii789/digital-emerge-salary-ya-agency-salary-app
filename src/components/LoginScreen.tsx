/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  User,
  Eye,
  EyeOff,
  AlertCircle,
  RefreshCw,
  Mail,
  CheckCircle2,
  Sparkles,
  KeyRound,
  Users,
  Shield,
  ArrowRight,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

export const LoginScreen: React.FC = () => {
  const { loginOwner, loginAdmin, loginDeptAdmin, loginEmployee, state, sendOwnerPasswordReset } = useApp();

  // Active Login Mode: 'owner', 'admin', 'mini_admin', or 'employee'
  const [loginMode, setLoginMode] = useState<'owner' | 'admin' | 'mini_admin' | 'employee'>('owner');

  // Owner Form State (clean, empty, fully editable with no pre-filled or hardcoded credentials)
  const [ownerUsername, setOwnerUsername] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);
  const [ownerLoading, setOwnerLoading] = useState(false);
  const [ownerError, setOwnerError] = useState('');

  // Admin Form State (read-only salary view, leaves & minutes ops, no Owner settings)
  const [adminUsername, setAdminUsername] = useState('');
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState('');

  // Mini Admin Form State (zero salary access — leaves & minutes only)
  const [daUsername, setDaUsername] = useState('');
  const [daPassword, setDaPassword] = useState('');
  const [showDaPassword, setShowDaPassword] = useState(false);
  const [daLoading, setDaLoading] = useState(false);
  const [daError, setDaError] = useState('');

  // Employee Form State
  const [empUsername, setEmpUsername] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [showEmpPassword, setShowEmpPassword] = useState(false);
  const [empLoading, setEmpLoading] = useState(false);
  const [empError, setEmpError] = useState('');

  // Forgot Password Modal State
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);

  // 1. Handle Owner Login
  const handleOwnerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnerError('');

    if (!ownerUsername.trim() || !ownerPassword.trim()) {
      setOwnerError('Please enter both your owner username/email and password.');
      return;
    }

    setOwnerLoading(true);
    try {
      const res = await loginOwner(ownerUsername.trim(), ownerPassword.trim());
      if (!res.success) {
        setOwnerError(res.error || 'Invalid owner credentials. Please verify your password.');
      }
    } catch (err: any) {
      setOwnerError(err?.message || 'Authentication error. Please check your connection.');
    } finally {
      setOwnerLoading(false);
    }
  };

  // 2. Handle Admin Login
  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError('');

    if (!adminUsername.trim() || !adminPassword.trim()) {
      setAdminError('Please enter both Admin username and password.');
      return;
    }

    setAdminLoading(true);
    try {
      const res = await loginAdmin(adminUsername.trim(), adminPassword.trim());
      if (!res.success) {
        setAdminError(res.error || 'Invalid Admin credentials.');
      }
    } catch (err: any) {
      setAdminError(err?.message || 'Authentication error. Please check your connection.');
    } finally {
      setAdminLoading(false);
    }
  };

  // 3. Handle Mini Admin Login (also accepts legacy dept_admin accounts fail-closed as mini_admin)
  const handleDeptAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setDaError('');

    if (!daUsername.trim() || !daPassword.trim()) {
      setDaError('Please enter both Mini Admin username and password.');
      return;
    }

    setDaLoading(true);
    try {
      const res = await loginDeptAdmin(daUsername.trim(), daPassword.trim(), 'mini_admin');
      if (!res.success) {
        setDaError(res.error || 'Invalid Mini Admin credentials.');
      }
    } catch (err: any) {
      setDaError(err?.message || 'Authentication error. Please check your connection.');
    } finally {
      setDaLoading(false);
    }
  };

  // 3. Handle Employee Login
  const handleEmployeeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError('');

    if (!empUsername.trim() || !empPassword.trim()) {
      setEmpError('Please enter both your assigned username and password.');
      return;
    }

    setEmpLoading(true);
    try {
      const res = await loginEmployee(empUsername.trim(), empPassword.trim());
      if (!res.success) {
        setEmpError(res.error || 'Invalid credentials. Please verify your username and password.');
      }
    } catch (err: any) {
      setEmpError(err?.message || 'Authentication error. Please check your connection.');
    } finally {
      setEmpLoading(false);
    }
  };

  // 3. Handle Send Password Reset Link
  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess(false);

    const target = forgotEmail.trim().toLowerCase();
    if (!target) {
      setForgotError('Please enter your registered owner email address.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await sendOwnerPasswordReset(target);
      if (res.success) {
        setForgotSuccess(true);
      } else {
        setForgotError(res.error || 'Failed to dispatch password reset email.');
      }
    } catch (err: any) {
      setForgotError(err?.message || 'Failed to dispatch password reset email.');
    } finally {
      setForgotLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-b from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      {/* Background ambient glow effects */}
      <div className="absolute top-1/4 -left-20 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* App Branding Header */}
        <div className="text-center mb-5">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-linear-to-tr from-blue-600 via-indigo-600 to-cyan-500 shadow-xl shadow-blue-500/25 mb-3 border border-blue-400/30">
            <ShieldCheck className="w-9 h-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white uppercase">
            DIGITAL EMERGE SALARY
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Employee Salary & Attendance Management System
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-[11px] font-bold mt-2">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Secure Firebase Authentication</span>
          </div>
        </div>

        {/* MAIN OPENING LOGIN CARD */}
        <div className="bg-slate-900/90 backdrop-blur-xl rounded-3xl p-5 sm:p-7 border border-slate-800 shadow-2xl">
          {/* FOUR SEPARATE LOGIN OPTIONS ON THE SAME SCREEN */}
          <div className="mb-5">
            <div className="grid grid-cols-4 p-1 bg-slate-800/80 rounded-2xl border border-slate-700/80 gap-1">
              {/* Option 1: OWNER LOGIN */}
              <button
                type="button"
                onClick={() => {
                  setLoginMode('owner');
                  setOwnerError('');
                }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2.5 px-1 rounded-xl font-bold text-[10px] leading-tight transition-all cursor-pointer ${
                  loginMode === 'owner'
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Shield className="w-3.5 h-3.5 shrink-0" />
                <span>OWNER</span>
              </button>

              {/* Option 2: ADMIN LOGIN */}
              <button
                type="button"
                onClick={() => {
                  setLoginMode('admin');
                  setAdminError('');
                }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2.5 px-1 rounded-xl font-bold text-[10px] leading-tight transition-all cursor-pointer ${
                  loginMode === 'admin'
                    ? 'bg-amber-600 text-white shadow-md shadow-amber-600/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                <span>ADMIN</span>
              </button>

              {/* Option 3: MINI ADMIN LOGIN */}
              <button
                type="button"
                onClick={() => {
                  setLoginMode('mini_admin');
                  setDaError('');
                }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2.5 px-1 rounded-xl font-bold text-[10px] leading-tight transition-all cursor-pointer ${
                  loginMode === 'mini_admin'
                    ? 'bg-emerald-600 text-white shadow-md shadow-emerald-600/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" />
                <span className="whitespace-nowrap">MINI ADMIN</span>
              </button>

              {/* Option 4: EMPLOYEE LOGIN */}
              <button
                type="button"
                onClick={() => {
                  setLoginMode('employee');
                  setEmpError('');
                }}
                className={`flex flex-col sm:flex-row items-center justify-center gap-1 py-2.5 px-1 rounded-xl font-bold text-[10px] leading-tight transition-all cursor-pointer ${
                  loginMode === 'employee'
                    ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>WORKER</span>
              </button>
            </div>
          </div>

          {/* ======================================================== */}
          {/* TAB 1: OWNER LOGIN FORM                                  */}
          {/* ======================================================== */}
          {loginMode === 'owner' && (
            <div>
              <div className="pb-3 border-b border-slate-800 mb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-blue-400" />
                    <span>Business Owner Sign In</span>
                  </h2>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-blue-500/20 text-blue-400 border border-blue-500/30">
                    Administrator
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Full administrative access with secure permanent persistent login.
                </p>
              </div>

              {ownerError && (
                <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{ownerError}</span>
                </div>
              )}

              <form onSubmit={handleOwnerSubmit} className="space-y-4 text-xs">
                {/* 1. First Input: Owner Username / Email */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-300">
                      Owner Email or Username
                    </label>
                    {ownerUsername && (
                      <button
                        type="button"
                        onClick={() => setOwnerUsername('')}
                        className="text-[11px] text-slate-400 hover:text-rose-400 cursor-pointer font-medium"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={ownerUsername}
                      onChange={(e) => setOwnerUsername(e.target.value)}
                      placeholder="Enter owner email or username"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                    />
                  </div>
                </div>

                {/* 2. Second Input: Owner Password */}
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-bold text-slate-300">
                      Owner Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotEmail(ownerUsername.includes('@') ? ownerUsername : (state.ownerConfig?.ownerEmail || ''));
                        setForgotError('');
                        setForgotSuccess(false);
                        setForgotModalOpen(true);
                      }}
                      className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold cursor-pointer hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showOwnerPassword ? 'text' : 'password'}
                      required
                      value={ownerPassword}
                      onChange={(e) => setOwnerPassword(e.target.value)}
                      placeholder="Enter owner password"
                      className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-blue-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowOwnerPassword(!showOwnerPassword)}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                      title={showOwnerPassword ? 'Hide password' : 'Show password'}
                    >
                      {showOwnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* 3. OWNER LOGIN BUTTON */}
                <button
                  type="submit"
                  disabled={ownerLoading}
                  className="w-full mt-2 py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {ownerLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Authenticating Owner...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>OWNER LOGIN</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                <p className="text-[11px] text-slate-500">
                  Protected administrative access for the designated Business Owner.
                </p>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* TAB 2: ADMIN LOGIN FORM (View Salary, No Rules/Settings) */}
          {/* ======================================================== */}
          {loginMode === 'admin' && (
            <div>
              <div className="pb-3 border-b border-slate-800 mb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <ShieldCheck className="w-4 h-4 text-amber-400" />
                    <span>Admin Sign In</span>
                  </h2>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-400 border border-amber-500/30">
                    Operations
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  View employee salary summaries and manage monthly leave days and minutes. Owner settings are protected.
                </p>
              </div>

              {adminError && (
                <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{adminError}</span>
                </div>
              )}

              <form onSubmit={handleAdminSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Admin Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={adminUsername}
                      onChange={(e) => setAdminUsername(e.target.value)}
                      placeholder="Enter admin username"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-amber-500 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      required
                      value={adminPassword}
                      onChange={(e) => setAdminPassword(e.target.value)}
                      placeholder="Enter assigned password"
                      className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-amber-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowAdminPassword(!showAdminPassword)}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showAdminPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={adminLoading}
                  className="w-full mt-2 py-3.5 px-4 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-amber-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {adminLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Authenticating Admin...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>ADMIN LOGIN</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                <p className="text-[11px] text-slate-500">
                  Admin accounts are created by the Business Owner. Salary rules remain Owner-only.
                </p>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* TAB 3: MINI ADMIN LOGIN FORM (NO SALARY ACCESS)          */}
          {/* ======================================================== */}
          {loginMode === 'mini_admin' && (
            <div>
              <div className="pb-3 border-b border-slate-800 mb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-emerald-400" />
                    <span>Mini Admin Sign In</span>
                  </h2>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                    No Salary Access
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  Manage staff monthly leave days and completed minutes only. All salary records are blocked.
                </p>
              </div>

              {daError && (
                <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{daError}</span>
                </div>
              )}

              <form onSubmit={handleDeptAdminSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Mini Admin Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={daUsername}
                      onChange={(e) => setDaUsername(e.target.value)}
                      placeholder="e.g. mini.ops or assigned username"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-emerald-500 transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showDaPassword ? 'text' : 'password'}
                      required
                      value={daPassword}
                      onChange={(e) => setDaPassword(e.target.value)}
                      placeholder="Enter assigned password"
                      className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-emerald-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowDaPassword(!showDaPassword)}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                    >
                      {showDaPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={daLoading}
                  className="w-full mt-2 py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-emerald-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {daLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Authenticating Mini Admin...</span>
                    </>
                  ) : (
                    <>
                      <KeyRound className="w-4 h-4" />
                      <span>MINI ADMIN LOGIN</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                <p className="text-[11px] text-slate-500">
                  Mini Admin accounts are provisioned by the Business Owner with strict salary isolation.
                </p>
              </div>
            </div>
          )}

          {/* ======================================================== */}
          {/* TAB 3: EMPLOYEE LOGIN FORM                               */}
          {/* ======================================================== */}
          {loginMode === 'employee' && (
            <div>
              <div className="pb-3 border-b border-slate-800 mb-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Users className="w-4 h-4 text-indigo-400" />
                    <span>Employee Portal Sign In</span>
                  </h2>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
                    Employee Only
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  View your personal attendance, salary records & payslips.
                </p>
              </div>

              {empError && (
                <div className="mb-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
                  <span>{empError}</span>
                </div>
              )}

              <form onSubmit={handleEmployeeSubmit} className="space-y-4 text-xs">
                {/* 1. First Input: Assigned Username */}
                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Assigned Username
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <User className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      autoCapitalize="none"
                      autoCorrect="off"
                      value={empUsername}
                      onChange={(e) => setEmpUsername(e.target.value)}
                      placeholder="e.g. bilal.ads or employee username"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-indigo-500 transition-colors"
                    />
                  </div>
                </div>

                {/* 2. Second Input: Password */}
                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showEmpPassword ? 'text' : 'password'}
                      required
                      value={empPassword}
                      onChange={(e) => setEmpPassword(e.target.value)}
                      placeholder="Enter assigned password"
                      className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-indigo-500 transition-colors"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEmpPassword(!showEmpPassword)}
                      className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                      title={showEmpPassword ? 'Hide password' : 'Show password'}
                    >
                      {showEmpPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* 3. EMPLOYEE LOGIN BUTTON */}
                <button
                  type="submit"
                  disabled={empLoading}
                  className="w-full mt-2 py-3.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm tracking-wide shadow-lg shadow-indigo-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
                >
                  {empLoading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>Authenticating Employee...</span>
                    </>
                  ) : (
                    <>
                      <Users className="w-4 h-4" />
                      <span>EMPLOYEE LOGIN</span>
                    </>
                  )}
                </button>
              </form>

              <div className="mt-4 pt-3 border-t border-slate-800/80 text-center">
                <p className="text-[11px] text-slate-500">
                  Employee login credentials are created and provided privately by the Business Owner.
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* FORGOT PASSWORD MODAL (Firebase Email Password Reset) */}
      {forgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
          <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-3xl p-6 shadow-2xl text-white">
            <div className="flex items-center justify-between pb-3 border-b border-slate-800">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-blue-500/20 text-blue-400 border border-blue-500/30 flex items-center justify-center">
                  <KeyRound className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">Reset Owner Password</h3>
                  <p className="text-xs text-slate-400">Firebase Email Password Reset</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setForgotModalOpen(false)}
                className="w-8 h-8 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center font-bold text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            {forgotError && (
              <div className="mt-4 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{forgotError}</span>
              </div>
            )}

            {forgotSuccess ? (
              <div className="mt-5 text-center space-y-3 py-2">
                <div className="w-12 h-12 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <h4 className="text-base font-bold text-white">Reset Link Dispatched!</h4>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Google Firebase has sent a secure password reset link to{' '}
                  <span className="font-bold text-white font-mono">{forgotEmail}</span>.
                </p>
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => setForgotModalOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-blue-600/30"
                  >
                    Back to Login
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendResetEmail} className="mt-4 space-y-4 text-xs">
                <p className="text-slate-300 leading-relaxed text-[11px]">
                  Enter your registered owner email address to receive an official password reset link.
                </p>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Owner Email Address
                  </label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-3 text-slate-500">
                      <Mail className="w-4 h-4" />
                    </span>
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      placeholder="Enter registered owner email"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer shadow-md shadow-blue-600/30 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {forgotLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Sending Link...</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-3.5 h-3.5" />
                        <span>Send Reset Link</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

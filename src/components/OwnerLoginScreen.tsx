/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  Lock,
  Mail,
  User,
  Users,
  AlertCircle,
  RefreshCw,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Sparkles,
  KeyRound,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFirebaseSparkAdvice } from '../services/firebaseAuthService';
import { firebaseConfig } from '../firebase';

export const OwnerLoginScreen: React.FC = () => {
  const { login, loginOwner, state, sendOwnerPasswordReset } = useApp();

  const [loginMode, setLoginMode] = useState<'owner' | 'employee'>('owner');

  // Owner Login State
  const [ownerEmail, setOwnerEmail] = useState(state.ownerConfig?.ownerEmail || '');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [showOwnerPassword, setShowOwnerPassword] = useState(false);

  // Employee Login State
  const [employeeUsername, setEmployeeUsername] = useState('');
  const [employeePassword, setEmployeePassword] = useState('');
  const [showEmployeePassword, setShowEmployeePassword] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [sparkAdvice, setSparkAdvice] = useState<ReturnType<typeof getFirebaseSparkAdvice> | null>(null);

  // Forgot Password Modal State
  const [forgotModalOpen, setForgotModalOpen] = useState(false);
  const [forgotEmail, setForgotEmail] = useState(state.ownerConfig?.ownerEmail || '');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState('');
  const [forgotSuccess, setForgotSuccess] = useState(false);

  // 1. Handle Owner Login
  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSparkAdvice(null);
    setIsSubmitting(true);

    const cleanEmail = (ownerEmail || state.ownerConfig?.ownerEmail || '').trim().toLowerCase();
    try {
      const res = await loginOwner(cleanEmail, ownerPassword);
      if (!res.success) {
        setErrorMsg(res.error || 'Authentication failed. Please check your email and password.');
      }
    } catch (err: any) {
      const advice = getFirebaseSparkAdvice(err);
      if (advice.isConfigIssue) {
        setSparkAdvice(advice);
      } else {
        setErrorMsg(err?.message || 'Login failed. Please verify credentials.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // 2. Handle Employee Login
  const handleEmployeeLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setIsSubmitting(true);

    try {
      const res = await login(employeeUsername, employeePassword);
      if (!res.success) {
        setErrorMsg(res.error || 'Invalid employee username or password.');
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Employee portal login failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // 3. Handle Send Password Reset Email
  const handleSendResetEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError('');
    setForgotSuccess(false);

    const targetEmail = forgotEmail.trim().toLowerCase();
    if (!targetEmail) {
      setForgotError('Please enter your owner email address.');
      return;
    }

    setForgotLoading(true);
    try {
      const res = await sendOwnerPasswordReset(targetEmail);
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
      {/* Background ambient lighting */}
      <div className="absolute top-1/4 -left-20 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        {/* App Branding Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-linear-to-tr from-blue-600 via-indigo-600 to-cyan-500 shadow-xl shadow-blue-500/25 mb-4 border border-blue-400/30">
            <ShieldCheck className="w-9 h-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            DIGITAL EMERGE SALARY
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Automated Employee Salary & Attendance Management System
          </p>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold mt-2.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>100% Free Firebase Authentication · Spark Plan</span>
          </div>
        </div>

        {/* Login Card */}
        <div className="bg-slate-900/90 backdrop-blur-xl rounded-3xl p-6 sm:p-7 border border-slate-800 shadow-2xl">
          {/* Segmented Mode Selector */}
          <div className="grid grid-cols-2 p-1 bg-slate-950/80 rounded-2xl border border-slate-800/80 mb-5">
            <button
              type="button"
              onClick={() => {
                setLoginMode('owner');
                setErrorMsg('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                loginMode === 'owner'
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Business Owner</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setLoginMode('employee');
                setErrorMsg('');
              }}
              className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                loginMode === 'employee'
                  ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/30'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Employee Portal</span>
            </button>
          </div>

          {errorMsg && (
            <div className="mb-4 p-3.5 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {sparkAdvice && (
            <div className="mb-4 p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 text-amber-200 text-xs space-y-2">
              <div className="font-bold flex items-center gap-1.5 text-amber-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{sparkAdvice.title}</span>
              </div>
              <p className="text-[11px] text-amber-200/90">{sparkAdvice.message}</p>
              <ol className="list-decimal ml-4 space-y-0.5 text-[10px] text-slate-300">
                {sparkAdvice.actionSteps.map((step, idx) => (
                  <li key={idx}>{step}</li>
                ))}
              </ol>
              <div className="pt-1">
                <a
                  href={sparkAdvice.consoleUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-400 underline hover:text-cyan-300"
                >
                  <span>Open Firebase Console</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>
          )}

          {/* MODE 1: OWNER LOGIN */}
          {loginMode === 'owner' ? (
            <form onSubmit={handleOwnerLogin} className="space-y-4 text-xs">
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
                    value={ownerEmail}
                    onChange={(e) => setOwnerEmail(e.target.value)}
                    placeholder="owner@company.com"
                    className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="font-bold text-slate-300">
                    Owner Private Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setForgotEmail(ownerEmail || state.ownerConfig?.ownerEmail || '');
                      setForgotError('');
                      setForgotSuccess(false);
                      setForgotModalOpen(true);
                    }}
                    className="text-[11px] text-blue-400 hover:text-blue-300 font-semibold cursor-pointer hover:underline"
                  >
                    Forgot Password?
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
                    placeholder="Enter your owner password"
                    className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-blue-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowOwnerPassword(!showOwnerPassword)}
                    className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showOwnerPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 py-3 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Signing in to Owner Dashboard...</span>
                  </>
                ) : (
                  <>
                    <ShieldCheck className="w-4 h-4" />
                    <span>Sign In as Owner</span>
                  </>
                )}
              </button>
            </form>
          ) : (
            /* MODE 2: EMPLOYEE PORTAL LOGIN */
            <form onSubmit={handleEmployeeLogin} className="space-y-4 text-xs">
              <div>
                <label className="font-bold text-slate-300 block mb-1">
                  Assigned Username or Email
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-slate-500 font-mono font-bold">@</span>
                  <input
                    type="text"
                    required
                    value={employeeUsername}
                    onChange={(e) => setEmployeeUsername(e.target.value.toLowerCase())}
                    placeholder="e.g. bilal.ads or bilal.ads@digitalemerge.internal"
                    className="w-full pl-8 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono font-medium focus:outline-hidden focus:border-indigo-500 transition-colors"
                  />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Provided exclusively by your business owner.
                </span>
              </div>

              <div>
                <label className="font-bold text-slate-300 block mb-1">
                  Employee Password
                </label>
                <div className="relative">
                  <span className="absolute left-3.5 top-3 text-slate-500">
                    <Lock className="w-4 h-4" />
                  </span>
                  <input
                    type={showEmployeePassword ? 'text' : 'password'}
                    required
                    value={employeePassword}
                    onChange={(e) => setEmployeePassword(e.target.value)}
                    placeholder="Enter assigned password"
                    className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-indigo-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowEmployeePassword(!showEmployeePassword)}
                    className="absolute right-3.5 top-3 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showEmployeePassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full mt-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {isSubmitting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Signing in to Portal...</span>
                  </>
                ) : (
                  <>
                    <Users className="w-4 h-4" />
                    <span>Sign In to Employee Portal</span>
                  </>
                )}
              </button>

              <p className="text-[11px] text-slate-400 text-center pt-2">
                Employees can only view their own personal salary and attendance records.
              </p>
            </form>
          )}

          <div className="mt-6 pt-4 border-t border-slate-800 text-center">
            <p className="text-[11px] text-slate-500">
              Project: <span className="font-mono text-slate-400 font-bold">{firebaseConfig.projectId}</span> · Zero Billing Required
            </p>
          </div>
        </div>
      </div>

      {/* FORGOT PASSWORD MODAL (Free Firebase Email Password Reset) */}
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
                  <p className="text-xs text-slate-400">Free Firebase Email Password Reset</p>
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
                <p className="text-[11px] text-slate-400">
                  Please click the link in your email to choose a new password, then return here to log in.
                </p>
                <div className="pt-3">
                  <button
                    type="button"
                    onClick={() => setForgotModalOpen(false)}
                    className="w-full py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-blue-600/30"
                  >
                    Back to Owner Login
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSendResetEmail} className="mt-4 space-y-4 text-xs">
                <p className="text-slate-300 leading-relaxed text-[11px]">
                  Enter your registered business owner email. A direct reset link will be sent to your inbox (free via Google Firebase).
                </p>

                <div>
                  <label className="font-bold text-slate-300 block mb-1">
                    Registered Owner Email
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
                      placeholder="owner@company.com"
                      className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                    />
                  </div>
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setForgotModalOpen(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs cursor-pointer shadow-md shadow-blue-600/30 flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {forgotLoading ? (
                      <>
                        <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                        <span>Sending Link...</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-3.5 h-3.5" />
                        <span>Send Password Reset Email</span>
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

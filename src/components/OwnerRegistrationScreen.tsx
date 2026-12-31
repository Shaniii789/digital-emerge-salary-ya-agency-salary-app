/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  Mail,
  Lock,
  Smartphone,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  ExternalLink,
  Sparkles,
  User,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { getFirebaseSparkAdvice } from '../services/firebaseAuthService';
import { firebaseConfig } from '../firebase';

export const OwnerRegistrationScreen: React.FC = () => {
  const { registerOwner } = useApp();

  const [ownerName, setOwnerName] = useState('');
  const [email, setEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('+92 ');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [sparkAdvice, setSparkAdvice] = useState<ReturnType<typeof getFirebaseSparkAdvice> | null>(null);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSparkAdvice(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setErrorMsg('Please enter a valid business owner email address.');
      return;
    }

    if (password.length < 6) {
      setErrorMsg('Private password must be at least 6 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await registerOwner(cleanEmail, password, contactPhone.trim());
      if (!res.success) {
        setErrorMsg(res.error || 'Registration failed.');
      }
    } catch (err: any) {
      const advice = getFirebaseSparkAdvice(err);
      if (advice.isConfigIssue) {
        setSparkAdvice(advice);
      } else {
        setErrorMsg(err?.message || 'Registration failed. Please check your credentials.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-b from-slate-950 via-slate-900 to-indigo-950 text-white flex flex-col justify-center items-center p-4 sm:p-6 relative overflow-hidden">
      {/* Background Glows */}
      <div className="absolute top-1/4 -left-20 w-96 h-96 bg-blue-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-1/4 -right-20 w-96 h-96 bg-indigo-600/10 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-lg relative z-10">
        {/* App Branding */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-3xl bg-linear-to-tr from-blue-600 via-indigo-600 to-cyan-500 shadow-xl shadow-blue-500/25 mb-4 border border-blue-400/30">
            <ShieldCheck className="w-9 h-9 text-white" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
            DIGITAL EMERGE SALARY
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            First-Time Business Owner Setup · 100% Free Firebase Authentication
          </p>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-bold mt-3">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Firebase Spark Plan Compatible (Zero Billing / No SMS Cost)</span>
          </div>
        </div>

        {/* Card */}
        <div className="bg-slate-900/90 backdrop-blur-xl rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-2xl">
          <div className="pb-4 border-b border-slate-800 mb-5">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <User className="w-5 h-5 text-blue-400" />
              <span>Register Permanent Owner Account</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Only one designated owner account is permitted. Public owner registration is permanently locked after this initial setup.
            </p>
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

          <form onSubmit={handleRegister} className="space-y-4 text-xs">
            {/* Owner Name */}
            <div>
              <label className="font-bold text-slate-300 block mb-1">
                Business Owner Name
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-500">
                  <User className="w-4 h-4" />
                </span>
                <input
                  type="text"
                  required
                  value={ownerName}
                  onChange={(e) => setOwnerName(e.target.value)}
                  placeholder="e.g. Business Owner / CEO"
                  className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                />
              </div>
            </div>

            {/* Owner Email */}
            <div>
              <label className="font-bold text-slate-300 block mb-1">
                Owner Email Address <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-500">
                  <Mail className="w-4 h-4" />
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="owner@company.com"
                  className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                />
              </div>
              <span className="text-[10px] text-slate-400 mt-1 block">
                Used for permanent owner login and free password reset emails.
              </span>
            </div>

            {/* Owner Mobile (Contact Only) */}
            <div>
              <label className="font-bold text-slate-300 block mb-1">
                Personal Mobile Number (Optional Contact)
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-500">
                  <Smartphone className="w-4 h-4" />
                </span>
                <input
                  type="tel"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+92 300 1234567"
                  className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono font-medium focus:outline-hidden focus:border-blue-500 transition-colors"
                />
              </div>
              <span className="text-[10px] text-slate-400 mt-1 block">
                Saved in owner profile for contact purposes only (no paid SMS OTP required).
              </span>
            </div>

            {/* Private Password */}
            <div>
              <label className="font-bold text-slate-300 block mb-1">
                Create Private Password <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-500">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full pl-10 pr-10 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-blue-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-3 text-slate-400 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label className="font-bold text-slate-300 block mb-1">
                Confirm Private Password <span className="text-rose-400">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3.5 top-3 text-slate-500">
                  <Lock className="w-4 h-4" />
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full pl-10 pr-3.5 py-3 bg-slate-800/80 border border-slate-700 rounded-xl text-white font-mono focus:outline-hidden focus:border-blue-500 transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full mt-2 py-3 px-4 rounded-xl bg-linear-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-sm shadow-lg shadow-blue-600/30 transition-all cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {isLoading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Registering Account in Firebase...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Create Permanent Owner Account</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-slate-800 text-center">
            <p className="text-[11px] text-slate-500">
              Firebase Project: <span className="font-mono text-slate-400 font-bold">{firebaseConfig.projectId}</span> · Spark Free Tier
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};

/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  ShieldCheck,
  Smartphone,
  LayoutDashboard,
  Trash2,
  FileBarChart,
  Clock,
  Lock,
  Moon,
  Sun,
  LogOut,
  Wallet,
  Settings,
} from 'lucide-react';
import { MainTab, useApp } from '../context/AppContext';
import { formatReadableDate, getTodayDateString } from '../utils/dateUtils';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const Header: React.FC = () => {
  const {
    state,
    userRole,
    assignedDepartmentId,
    clearDemoData,
    activeTab,
    setActiveTab,
    setLedgerModalOpen,
    setIsAuthenticated,
    darkMode,
    toggleDarkMode,
    currentUser,
    logout,
  } = useApp();
  const { isInstallable, install, isIOS } = usePWAInstall();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [confirmClearDemo, setConfirmClearDemo] = useState(false);

  const isOwner = userRole === 'owner';
  const isAdmin = userRole === 'admin';
  const assignedDept = assignedDepartmentId
    ? state.departments.find((d) => d.id === assignedDepartmentId)
    : undefined;
  const demoCount = isOwner ? state.employees.filter((e) => e.isDemo).length : 0;
  const todayFormatted = formatReadableDate(getTodayDateString());

  const desktopNavItems: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = isOwner
    ? [
        { id: 'dashboard', label: 'Departments', icon: LayoutDashboard },
        { id: 'payroll', label: 'Payroll & Payments', icon: Wallet },
        { id: 'reports', label: 'Reports', icon: FileBarChart },
        { id: 'settings', label: 'Settings', icon: Settings },
      ]
    : isAdmin
    ? [
        { id: 'dashboard', label: 'Departments', icon: LayoutDashboard },
        { id: 'reports', label: 'Reports', icon: FileBarChart },
      ]
    : [
        { id: 'dashboard', label: 'Departments', icon: LayoutDashboard },
      ];

  return (
    <>
      <header className="sticky top-0 z-40 bg-slate-900 border-b border-slate-800 text-white shadow-md">
        {/* Top Demo Banner if demo records exist */}
        {isOwner && demoCount > 0 && (
          <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 px-4 py-1.5 text-xs text-blue-200 border-b border-blue-800/60 flex items-center justify-between">
            <span>
              Demo Data Active: <strong className="text-white">{demoCount} Sample Employees</strong>
            </span>
            {confirmClearDemo ? (
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] text-rose-200 hidden sm:inline">Remove sample data?</span>
                <button
                  type="button"
                  onClick={() => {
                    clearDemoData();
                    setConfirmClearDemo(false);
                  }}
                  className="text-xs font-bold text-white px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 transition-colors cursor-pointer"
                >
                  Confirm
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearDemo(false)}
                  className="text-xs text-slate-300 hover:text-white px-2 py-0.5 rounded bg-slate-800 border border-slate-700 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearDemo(true)}
                className="flex items-center gap-1 text-xs text-rose-300 hover:text-white px-2 py-0.5 rounded bg-rose-950/60 hover:bg-rose-900 border border-rose-800/80 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                <span>Clear Demo</span>
              </button>
            )}
          </div>
        )}

        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          {/* Brand Identity (Clicks open Dashboard) */}
          <button
            type="button"
            onClick={() => {
              setLedgerModalOpen(false);
              setActiveTab('dashboard');
            }}
            className="flex items-center gap-3 text-left cursor-pointer touch-manipulation focus:outline-hidden group"
            title="Go to Dashboard"
          >
            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 via-blue-700 to-indigo-900 text-white shadow-lg shadow-blue-500/20 border border-blue-400/30 group-hover:brightness-110 transition-all shrink-0">
              <svg
                className="w-6 h-6 pointer-events-none"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a8 8 0 0 1-8 8H6a2 2 0 0 1-2-2V7" />
                <path d="M13 11l-2 3h3l-2 4" stroke="#38bdf8" strokeWidth="2.2" />
                <circle cx="18" cy="13" r="1" fill="#10b981" />
              </svg>
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight group-hover:text-blue-300 transition-colors">
                  Digital Emerge Salary
                </h1>
                <span className="hidden sm:inline-block text-[10px] font-semibold tracking-wider text-emerald-400 bg-emerald-950/80 border border-emerald-700/50 px-1.5 py-0.5 rounded">
                  {isOwner ? 'OWNER' : isAdmin ? 'ADMIN' : 'MINI ADMIN'}
                </span>
              </div>
              <p className="text-xs text-slate-400 hidden sm:block">
                {isOwner
                  ? state.settings.officeName || 'Digital Emerge Operations'
                  : isAdmin
                  ? `@${currentUser?.username || 'admin'} · Read-Only Salary & Operations`
                  : `@${currentUser?.username || 'mini_admin'}${assignedDept ? ` · ${assignedDept.name}` : ' · Leaves & Minutes Only'}`}
              </p>
            </div>
          </button>

          {/* Compact Utility Controls */}
          <div className="flex items-center gap-2">
            {isOwner && (
              <button
                type="button"
                onClick={() => setIsAuthenticated(false)}
                title="Lock Owner Screen"
                className="flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg bg-slate-800 text-slate-300 hover:text-white border border-slate-700 hover:bg-slate-700 transition-colors cursor-pointer touch-manipulation"
              >
                <Lock className="w-3.5 h-3.5 pointer-events-none" />
                <span className="hidden sm:inline pointer-events-none">Lock</span>
              </button>
            )}

            <button
              type="button"
              onClick={toggleDarkMode}
              title={darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              aria-label="Toggle theme mode"
              className="p-2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-800 text-slate-300 hover:text-white border border-slate-700 hover:bg-slate-700 transition-colors cursor-pointer touch-manipulation"
            >
              {darkMode ? (
                <Sun className="w-4 h-4 text-amber-400 pointer-events-none" />
              ) : (
                <Moon className="w-4 h-4 text-blue-300 pointer-events-none" />
              )}
            </button>

            <button
              type="button"
              onClick={logout}
              title="Logout"
              className="flex items-center gap-1 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg bg-rose-950/50 text-rose-300 hover:text-white hover:bg-rose-900 border border-rose-800/60 transition-colors cursor-pointer touch-manipulation"
            >
              <LogOut className="w-3.5 h-3.5 pointer-events-none" />
              <span className="hidden sm:inline pointer-events-none">Logout</span>
            </button>

            {isInstallable && (
              <button
                type="button"
                onClick={install}
                className="flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-xs font-semibold rounded-lg bg-emerald-600 text-white shadow-sm hover:bg-emerald-500 transition-colors cursor-pointer touch-manipulation"
              >
                <Smartphone className="w-3.5 h-3.5 pointer-events-none" />
                <span className="pointer-events-none">Install App</span>
              </button>
            )}

            {isIOS && (
              <button
                type="button"
                onClick={() => setShowIOSModal(true)}
                className="flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-xs font-medium rounded-lg bg-slate-800 text-slate-300 border border-slate-700 hover:bg-slate-700 transition-colors cursor-pointer touch-manipulation"
              >
                <span className="pointer-events-none">Install on iOS</span>
              </button>
            )}
          </div>
        </div>

        {/* Clean Desktop Top Navigation Bar (All 7 Owner sections / 4 Dept Admin sections) */}
        <nav
          aria-label="Primary Navigation"
          className="hidden md:block bg-slate-950/60 border-t border-slate-800/80"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto py-1.5">
            {desktopNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setLedgerModalOpen(false);
                    setActiveTab(item.id);
                  }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors shrink-0 cursor-pointer touch-manipulation ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 pointer-events-none" />
                  <span className="pointer-events-none">{item.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Live Date Strip */}
        <div className="bg-slate-950/80 px-4 py-1 text-[11px] text-slate-400 border-t border-slate-800/70 flex items-center justify-between">
          <div className="flex items-center gap-2 max-w-7xl mx-auto w-full justify-between">
            <div className="flex items-center gap-2">
              <Clock className="w-3 h-3 text-blue-400" />
              <span className="text-slate-300 font-medium">{todayFormatted}</span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span>Asia/Karachi (PKT)</span>
            </div>
            <span className="text-emerald-400 text-[10px] font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>Secure Session</span>
            </span>
          </div>
        </div>
      </header>

      {/* iOS Safari Guide Modal */}
      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4">
          <div className="w-full max-w-sm rounded-2xl bg-slate-900 border border-slate-800 p-6 text-white shadow-2xl">
            <h3 className="text-base font-bold">Install Digital Emerge Salary</h3>
            <p className="mt-2 text-xs text-slate-300 leading-relaxed">
              To install this web app on your home screen:
            </p>
            <ol className="mt-3 text-xs text-slate-300 space-y-2 list-decimal list-inside bg-slate-800/60 p-3 rounded-xl border border-slate-700/60">
              <li>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
              <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
              <li>Tap <strong>Add</strong> in the top right corner.</li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="mt-4 w-full rounded-xl bg-blue-600 py-2.5 text-xs font-bold text-white hover:bg-blue-500 transition-colors cursor-pointer touch-manipulation"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </>
  );
};

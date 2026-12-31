/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { Lock, LogOut, Moon, Sun } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { Employee } from '../types';
import { EmployeeAvatar } from '../components/EmployeeAvatar';
import { PrintablePayslip } from '../components/PrintablePayslip';
import { EmployeeDashboardView } from './EmployeeDashboardView';

interface EmployeePortalViewProps {
  employee: Employee;
}

export const EmployeePortalView: React.FC<EmployeePortalViewProps> = ({ employee }) => {
  const {
    state,
    logout,
    darkMode,
    toggleDarkMode,
    canViewSalary,
    selectedMonth,
    monthlySummaries,
    previewPayslip,
    setPreviewPayslip,
  } = useApp();

  const summary = monthlySummaries.find((s) => s.employeeId === employee.id) || null;
  const dept = state.departments.find((d) => d.id === employee.departmentId);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Compact Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Digital Emerge Salary
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              Employee Dashboard
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleDarkMode}
              aria-label="Toggle theme"
              className="w-10 h-10 rounded-xl border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="px-4 py-6">
        {!canViewSalary ? (
          <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center space-y-4">
            <EmployeeAvatar
              name={employee.name}
              photoUrl={employee.photoUrl}
              color={dept?.color}
              size="xl"
              className="mx-auto"
            />
            <div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white">{employee.name}</h1>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                {employee.id}
                {dept ? ` · ${dept.name}` : ''}
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 text-sm text-slate-600 dark:text-slate-300 pt-2">
              <Lock className="w-4 h-4 text-slate-400" />
              <span>Salary view is currently restricted by the Business Owner.</span>
            </div>
          </div>
        ) : summary ? (
          <EmployeeDashboardView
            employee={employee}
            summary={summary}
            mode="readonly"
          />
        ) : (
          <div className="max-w-lg mx-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center text-sm text-slate-500">
            Loading your salary dashboard…
          </div>
        )}
      </main>

      {previewPayslip && (
        <PrintablePayslip
          summary={previewPayslip}
          month={previewPayslip.month || selectedMonth}
          onClose={() => setPreviewPayslip(null)}
        />
      )}
    </div>
  );
};

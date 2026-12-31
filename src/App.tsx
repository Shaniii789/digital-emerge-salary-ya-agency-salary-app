/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { Header } from './components/Header';
import { BottomNav } from './components/BottomNav';
import { DashboardView } from './views/DashboardView';
import { PayrollView } from './views/PayrollView';
import { ReportsView } from './views/ReportsView';
import { SettingsView } from './views/SettingsView';
import { PrintablePayslip } from './components/PrintablePayslip';
import { APKGuideModal } from './components/APKGuideModal';
import { AdvanceBonusModal } from './components/AdvanceBonusModal';
import { LoginScreen } from './components/LoginScreen';
import { EmployeePortalView } from './views/EmployeePortalView';

const AppContent: React.FC = () => {
  const {
    activeTab,
    previewPayslip,
    setPreviewPayslip,
    selectedMonth,
    isAuthenticated,
    authInitializing,
    userRole,
    isAdmin,
    isMiniAdmin,
    canAddStaff,
    activeEmployee,
    logout,
  } = useApp();

  const [apkGuideOpen, setApkGuideOpen] = useState(false);
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);

  // Smooth loading screen while Firebase Auth restores persistent session
  if (authInitializing) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-slate-400">Restoring persistent session...</p>
        </div>
      </div>
    );
  }

  // Main Opening Login Screen (Owner & Employee sign-in)
  if (!isAuthenticated) {
    return <LoginScreen />;
  }

  // If logged in as an Employee, render the dedicated Employee Portal
  if (userRole === 'employee') {
    if (!activeEmployee) {
      return (
        <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-4">
          <div className="bg-slate-900 p-6 rounded-2xl max-w-md text-center space-y-4 border border-slate-800 shadow-xl">
            <h2 className="text-base font-bold text-rose-400">Employee Profile Not Found</h2>
            <p className="text-xs text-slate-400 leading-relaxed">
              No employee profile is currently linked to your user account. Please contact the Business Owner to verify your employee profile assignment.
            </p>
            <button
              onClick={logout}
              className="px-5 py-2.5 bg-blue-600 rounded-xl text-xs font-bold hover:bg-blue-500 cursor-pointer shadow-md shadow-blue-600/30"
            >
              Back to Login
            </button>
          </div>
        </div>
      );
    }
    return <EmployeePortalView employee={activeEmployee} />;
  }

  const effectiveTab =
    isMiniAdmin
      ? 'dashboard'
      : isAdmin && !['dashboard', 'reports'].includes(activeTab)
      ? 'dashboard'
      : !['dashboard', 'payroll', 'reports', 'settings'].includes(activeTab)
      ? 'dashboard'
      : activeTab;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Top Header */}
      <Header />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 pt-5 pb-[calc(5.5rem+env(safe-area-inset-bottom,0px))]">
        {effectiveTab === 'dashboard' && (
          <DashboardView
            onOpenAdvanceModal={() => userRole === 'owner' && setAdvanceModalOpen(true)}
          />
        )}

        {userRole === 'owner' && effectiveTab === 'payroll' && (
          <PayrollView onOpenAdvanceModal={() => setAdvanceModalOpen(true)} />
        )}

        {(userRole === 'owner' || isAdmin) && effectiveTab === 'reports' && <ReportsView />}

        {userRole === 'owner' && effectiveTab === 'settings' && (
          <SettingsView onOpenAPKGuide={() => setApkGuideOpen(true)} />
        )}
      </main>

      {/* Android Mobile-First Bottom Navigation */}
      <BottomNav />

      {/* Global Modals — Mini Admin NEVER accesses payslips or advance/bonus modals */}
      {previewPayslip && (userRole === 'owner' || isAdmin) && (
        <PrintablePayslip
          summary={previewPayslip}
          month={selectedMonth}
          onClose={() => setPreviewPayslip(null)}
        />
      )}

      <APKGuideModal
        isOpen={apkGuideOpen}
        onClose={() => setApkGuideOpen(false)}
      />

      {userRole === 'owner' && (
        <AdvanceBonusModal
          isOpen={advanceModalOpen}
          onClose={() => setAdvanceModalOpen(false)}
        />
      )}
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

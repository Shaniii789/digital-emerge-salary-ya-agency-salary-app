/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import {
  LayoutDashboard,
  Wallet,
  FileBarChart,
  Settings,
} from 'lucide-react';
import { MainTab, useApp } from '../context/AppContext';

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab, userRole, setLedgerModalOpen } = useApp();
  const isOwner = userRole === 'owner';
  const isAdmin = userRole === 'admin';

  const navItems: ReadonlyArray<{
    id: MainTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = isOwner
    ? [
        { id: 'dashboard', label: 'Departments', icon: LayoutDashboard },
        { id: 'payroll', label: 'Payroll', icon: Wallet },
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

  const handleNavigate = (e: React.MouseEvent<HTMLButtonElement>, tabId: MainTab) => {
    e.stopPropagation();
    setLedgerModalOpen(false);
    setActiveTab(tabId);
  };

  return (
    <nav
      aria-label="Bottom Navigation"
      className="fixed bottom-0 inset-x-0 z-40 pointer-events-auto isolate [transform:translateZ(0)] bg-slate-900 border-t border-slate-800 text-slate-400 shadow-[0_-4px_20px_rgba(2,6,23,0.45)] pb-[env(safe-area-inset-bottom,0px)] md:hidden"
    >
      <div
        className={`w-full max-w-2xl mx-auto grid ${
          isOwner ? 'grid-cols-4' : isAdmin ? 'grid-cols-2' : 'grid-cols-1'
        } min-h-[62px] items-stretch px-0.5`}
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;

          return (
            <button
              key={item.id}
              type="button"
              onClick={(e) => handleNavigate(e, item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`flex flex-col items-center justify-center min-h-[54px] w-full py-1.5 px-0.5 transition-colors relative touch-manipulation select-none cursor-pointer pointer-events-auto active:scale-95 ${
                isActive ? 'text-blue-400 font-semibold' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span className="pointer-events-none absolute top-0 w-7 h-1 rounded-full bg-blue-500 shadow-sm shadow-blue-500/50" />
              )}
              <Icon
                className={`pointer-events-none w-4 h-4 sm:w-5 sm:h-5 transition-transform ${
                  isActive ? 'scale-110 text-blue-400' : 'text-slate-400'
                }`}
              />
              <span className="pointer-events-none text-[10px] mt-1 tracking-tight leading-none truncate max-w-full">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};

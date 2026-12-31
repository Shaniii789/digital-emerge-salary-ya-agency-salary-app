/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { ChevronRight, Clapperboard, Lock, ShoppingBag, Video } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  employeeMatchesPrimaryDepartment,
  getVisiblePrimaryDepartments,
  PrimaryDepartmentId,
} from '../utils/primaryDepartments';
import { DepartmentWorkspaceView } from './DepartmentWorkspaceView';

interface DashboardViewProps {
  onOpenAdvanceModal?: () => void;
  onOpenAddEmployeeModal?: () => void;
}

const getDepartmentIcon = (deptId: PrimaryDepartmentId) => {
  if (deptId === 'dept-shujabad-yt') return Video;
  if (deptId === 'dept-ecommerce') return ShoppingBag;
  return Clapperboard;
};

export const DashboardView: React.FC<DashboardViewProps> = () => {
  const { state, userRole, assignedDepartmentIds } = useApp();
  const [activeDepartmentId, setActiveDepartmentId] = useState<PrimaryDepartmentId | null>(null);

  const visibleDepartments = useMemo(
    () => getVisiblePrimaryDepartments(userRole, assignedDepartmentIds),
    [userRole, assignedDepartmentIds]
  );

  const activeDepartment = useMemo(
    () => visibleDepartments.find((d) => d.id === activeDepartmentId) || null,
    [visibleDepartments, activeDepartmentId]
  );

  if (activeDepartment) {
    return (
      <DepartmentWorkspaceView
        department={activeDepartment}
        onBack={() => setActiveDepartmentId(null)}
      />
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-16">
      <div className="pt-1">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
          Departments
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Select a department to manage employees.
        </p>
      </div>

      {visibleDepartments.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">
            No Departments Assigned
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Your account does not have any departments assigned yet. Please ask the Owner to assign your department in Settings.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:gap-5">
          {visibleDepartments.map((dept) => {
            const Icon = getDepartmentIcon(dept.id);
            const count = state.employees.filter(
              (emp) =>
                emp.status !== 'inactive' &&
                employeeMatchesPrimaryDepartment(emp, dept.id)
            ).length;

            return (
              <button
                key={dept.id}
                type="button"
                onClick={() => setActiveDepartmentId(dept.id)}
                className="group w-full bg-white dark:bg-slate-900 border-2 border-slate-200 dark:border-slate-800 hover:border-slate-900 dark:hover:border-white rounded-3xl p-7 sm:p-9 text-left flex items-center justify-between gap-5 transition-colors cursor-pointer min-h-[124px] sm:min-h-[144px]"
              >
                <div className="flex items-center gap-5 min-w-0">
                  <div
                    className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl text-white flex items-center justify-center shrink-0"
                    style={{ backgroundColor: dept.accentHex }}
                  >
                    <Icon className="w-7 h-7 sm:w-8 sm:h-8" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight leading-snug">
                      {dept.name}
                    </h2>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                      {count} {count === 1 ? 'employee' : 'employees'} · {dept.location}
                    </p>
                  </div>
                </div>
                <ChevronRight className="w-7 h-7 text-slate-400 group-hover:text-slate-900 dark:group-hover:text-white shrink-0 transition-colors" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

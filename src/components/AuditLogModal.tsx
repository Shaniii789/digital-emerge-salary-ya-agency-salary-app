/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { X, History, Filter, Search, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';

interface AuditLogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AuditLogModal: React.FC<AuditLogModalProps> = ({ isOpen, onClose }) => {
  const { state } = useApp();
  const [filterCategory, setFilterCategory] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');

  if (!isOpen) return null;

  const filteredLogs = state.auditLogs.filter((log) => {
    const matchesCategory = filterCategory === 'all' || log.category === filterCategory;
    const matchesSearch =
      searchTerm === '' ||
      log.action.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.details.toLowerCase().includes(searchTerm.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-2xl rounded-2xl bg-slate-900 border border-slate-800 text-slate-100 p-6 shadow-2xl max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-950 border border-blue-700/60 flex items-center justify-center text-blue-400">
              <History className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">System Audit Trail</h2>
              <p className="text-xs text-slate-400">
                Transparent log of attendance changes, salary deductions & payroll locks
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters */}
        <div className="mt-4 flex flex-col sm:flex-row gap-2">
          <div className="relative flex-1">
            <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
            <input
              type="text"
              placeholder="Search audit events..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl bg-slate-800/80 border border-slate-700 text-white placeholder-slate-400 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
            {['all', 'attendance', 'salary', 'advance', 'payroll', 'employee'].map((cat) => (
              <button
                key={cat}
                onClick={() => setFilterCategory(cat)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium capitalize transition-colors ${
                  filterCategory === cat
                    ? 'bg-blue-600 text-white shadow-sm'
                    : 'bg-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Logs List */}
        <div className="mt-4 space-y-2.5 overflow-y-auto pr-1 flex-1">
          {filteredLogs.length === 0 ? (
            <div className="text-center py-10 text-xs text-slate-500">
              No audit logs found matching criteria.
            </div>
          ) : (
            filteredLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-xl bg-slate-800/50 border border-slate-700/60 text-xs hover:border-slate-600 transition-colors"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400 mb-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-blue-400 uppercase tracking-wider text-[10px] bg-blue-950/80 px-1.5 py-0.5 rounded border border-blue-800/60">
                      {log.category}
                    </span>
                    <span className="text-slate-300 font-medium">{log.performedBy}</span>
                  </div>
                  <span>{new Date(log.timestamp).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</span>
                </div>
                <h4 className="font-semibold text-slate-100 text-xs">{log.action}</h4>
                <p className="text-slate-300 text-xs mt-0.5 leading-relaxed">{log.details}</p>
                {(log.previousValue || log.newValue) && (
                  <div className="mt-2 pt-2 border-t border-slate-700/60 space-y-0.5 text-[11px]">
                    {log.previousValue && (
                      <div className="text-slate-400">
                        <span className="font-semibold text-rose-400">Old:</span> {log.previousValue}
                      </div>
                    )}
                    {log.newValue && (
                      <div className="text-emerald-300">
                        <span className="font-semibold text-emerald-400">New:</span> {log.newValue}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-slate-800 flex justify-between items-center text-xs text-slate-500">
          <span>{filteredLogs.length} events logged</span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-slate-200 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

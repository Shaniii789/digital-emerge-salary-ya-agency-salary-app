/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { X, PlusCircle, DollarSign, Wallet, ArrowRight, ShieldCheck } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AdjustmentType, PaymentMethod } from '../types';
import { formatPKR } from '../utils/calculations';
import { getCurrentMonthString, getTodayDateString } from '../utils/dateUtils';

interface AdvanceBonusModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const AdvanceBonusModal: React.FC<AdvanceBonusModalProps> = ({ isOpen, onClose }) => {
  const { state, addSalaryAdjustment, selectedMonth } = useApp();

  const [employeeId, setEmployeeId] = useState<string>(
    state.employees[0]?.id || ''
  );
  const [type, setType] = useState<AdjustmentType>('advance');
  const [amount, setAmount] = useState<number>(10000);
  const [date, setDate] = useState<string>(getTodayDateString());
  const [month, setMonth] = useState<string>(selectedMonth || getCurrentMonthString());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Bank Transfer');
  const [description, setDescription] = useState<string>('');

  const [errorText, setErrorText] = useState<string>('');

  useEffect(() => {
    if (isOpen) {
      const targetMonth = selectedMonth || getCurrentMonthString();
      setMonth(targetMonth);
      const today = getTodayDateString();
      setDate(today.startsWith(`${targetMonth}-`) ? today : `${targetMonth}-01`);
    }
  }, [isOpen, selectedMonth]);

  if (!isOpen) return null;

  const targetEmployee = state.employees.find((e) => e.id === employeeId);

  // Compute existing outstanding advances for this employee
  const existingAdvanceTotal = state.adjustments
    .filter((a) => a.employeeId === employeeId && a.type === 'advance' && a.status === 'active')
    .reduce((sum, a) => sum + a.amount, 0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');
    if (!employeeId) {
      setErrorText('Please select a staff member.');
      return;
    }
    const numAmount = parseFloat(String(amount));
    if (isNaN(numAmount) || numAmount < 1) {
      setErrorText('Enter a valid amount of at least PKR 1.');
      return;
    }
    if (!description.trim()) {
      setErrorText('Please enter a brief description for audit records.');
      return;
    }

    const cleanAmount = Math.round(numAmount * 100) / 100;

    addSalaryAdjustment({
      employeeId,
      date,
      month,
      type,
      amount: cleanAmount,
      description: description.trim(),
      paymentMethod,
    });

    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-2xl bg-white text-slate-900 p-6 shadow-2xl">
        <div className="flex items-center justify-between pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <Wallet className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Record Bonus, Deduction or Advance
              </h3>
              <p className="text-xs text-slate-500">
                Automatically feeds into the staff member&apos;s Live Estimated Salary
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 text-sm font-bold p-1"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4 text-xs">
          {errorText && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {errorText}
            </div>
          )}

          {/* Employee Selection */}
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Select Worker / Dept Admin <span className="text-rose-500">*</span>
            </label>
            <select
              required
              value={employeeId}
              onChange={(e) => setEmployeeId(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl font-bold text-slate-900 focus:outline-hidden focus:border-blue-500"
            >
              {state.employees.map((emp) => {
                const dept = state.departments.find((d) => d.id === emp.departmentId);
                return (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.id}) {emp.staffType === 'dept_admin' ? '[Admin]' : ''} · {dept?.name} · Basic: Rs. {emp.monthlySalary.toLocaleString()}
                  </option>
                );
              })}
            </select>

            {targetEmployee && existingAdvanceTotal > 0 && (
              <div className="mt-1.5 text-[11px] text-amber-700 font-semibold bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                Current outstanding advance balance: {formatPKR(existingAdvanceTotal)}
              </div>
            )}
          </div>

          {/* Adjustment Type Selector */}
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Adjustment Type <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[
                { id: 'performance_bonus', label: 'Performance Bonus' },
                { id: 'bonus', label: 'Other Bonus' },
                { id: 'allowance', label: 'Other Allowance' },
                { id: 'overtime_manual', label: 'Manual Overtime' },
                { id: 'manual_deduction', label: 'Other Deduction' },
                { id: 'advance', label: 'Salary Advance' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setType(item.id as AdjustmentType)}
                  className={`py-2 px-2.5 rounded-xl font-bold text-center transition-colors cursor-pointer ${
                    type === item.id
                      ? item.id === 'advance' || item.id === 'manual_deduction'
                        ? 'bg-rose-600 text-white shadow-xs'
                        : 'bg-emerald-600 text-white shadow-xs'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Amount in PKR */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="font-bold text-slate-700">
                Amount (PKR) <span className="text-rose-500">*</span>
              </label>
              <span className="text-[11px] text-slate-500">
                Min: PKR 1 · Step: 0.01 (Any positive decimal)
              </span>
            </div>
            <div className="relative">
              <span className="absolute left-3 top-2.5 font-bold text-slate-400">Rs.</span>
              <input
                type="number"
                min="1"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(Number(e.target.value))}
                placeholder="e.g. 100, 999, 1250, 10000, 100.50"
                className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-slate-900 font-mono font-bold text-base focus:outline-hidden focus:border-blue-500"
              />
            </div>
            {/* Quick test amount chips */}
            <div className="flex items-center gap-1.5 mt-2 overflow-x-auto text-[11px]">
              <span className="text-slate-400 font-medium shrink-0">Quick presets:</span>
              {[100, 999, 1250, 10000, 100.5].map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => setAmount(val)}
                  className="px-2 py-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono font-bold border border-slate-200 cursor-pointer shrink-0 transition-colors"
                >
                  Rs. {val.toLocaleString()}
                </button>
              ))}
            </div>
          </div>

          {/* Date & Month */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="font-bold text-slate-700 block mb-1">Transaction Date</label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden"
              />
            </div>

            <div>
              <label className="font-bold text-slate-700 block mb-1">Target Payroll Month</label>
              <input
                type="month"
                required
                value={month}
                onChange={(e) => setMonth(e.target.value)}
                className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden"
              />
            </div>
          </div>

          {/* Payment Method */}
          <div>
            <label className="font-bold text-slate-700 block mb-1">Disbursement Method</label>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 font-bold focus:outline-hidden"
            >
              <option value="Bank Transfer">Bank Transfer (Meezan, Alfalah, Faysal, etc.)</option>
              <option value="JazzCash">JazzCash Mobile Wallet</option>
              <option value="Easypaisa">Easypaisa Mobile Wallet</option>
              <option value="Cash">Cash in Hand</option>
            </select>
          </div>

          {/* Description */}
          <div>
            <label className="font-bold text-slate-700 block mb-1">
              Description / Reason <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Urgent family medical emergency, Eid bonus, scaling campaign reward"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full bg-slate-50 p-2.5 border border-slate-300 rounded-xl text-slate-900 focus:outline-hidden focus:border-blue-500"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100 font-semibold text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-sm"
            >
              Record Adjustment
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

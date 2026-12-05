import React, { useMemo, useState } from 'react';
import { AlertTriangle, Plus, ShoppingBasket, Wallet } from 'lucide-react';
import type { AppLanguage, DashboardPeriod, FamilyBundle } from '../types.ts';
import { getCategoryLabel, getUnitLabel, translations } from '../i18n/translations.ts';
import {
  currentMonthKey,
  endOfDay,
  formatCurrency,
  formatDate,
  formatDateInputValue,
  parseDateInputValue,
  startOfDay,
  startOfMonth,
  startOfQuarter,
  startOfWeek,
  startOfYear,
} from '../utils/dateFormat.ts';
import { CHART_COLORS, PieChart } from './Charts.tsx';

interface DashboardViewProps {
  bundle: FamilyBundle;
  language: AppLanguage;
  onQuickAddExpense: () => void;
  onQuickAddRation: () => void;
  onQuickAddIncome: () => void;
  onViewAllTransactions: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  bundle,
  language,
  onQuickAddExpense,
  onQuickAddRation,
  onQuickAddIncome,
  onViewAllTransactions,
}) => {
  const t = translations[language];
  const [period, setPeriod] = useState<DashboardPeriod>('MONTHLY');
  const [customStart, setCustomStart] = useState(startOfMonth());
  const [customEnd, setCustomEnd] = useState(endOfDay());

  const now = Date.now();
  const [rangeStart, rangeEnd] = useMemo(() => {
    switch (period) {
      case 'DAILY': return [startOfDay(now), endOfDay(now)];
      case 'WEEKLY': return [startOfWeek(now), endOfDay(now)];
      case 'MONTHLY': return [startOfMonth(now), endOfDay(now)];
      case 'QUARTERLY': return [startOfQuarter(now), endOfDay(now)];
      case 'YEARLY': return [startOfYear(now), endOfDay(now)];
      case 'CUSTOM': return [startOfDay(customStart), endOfDay(customEnd)];
    }
  }, [period, customStart, customEnd, now]);

  const catMap = useMemo(() => new Map(bundle.categories.map((c) => [c.id, c])), [bundle.categories]);

  const periodExpenses = useMemo(
    () => bundle.expenses.filter((e) => e.expenseDate >= rangeStart && e.expenseDate <= rangeEnd),
    [bundle.expenses, rangeStart, rangeEnd],
  );
  const periodRation = useMemo(
    () => bundle.rationTransactions.filter((r) => r.purchaseDate >= rangeStart && r.purchaseDate <= rangeEnd),
    [bundle.rationTransactions, rangeStart, rangeEnd],
  );
  const periodIncome = useMemo(
    () => bundle.incomes.filter((i) => i.incomeDate >= rangeStart && i.incomeDate <= rangeEnd),
    [bundle.incomes, rangeStart, rangeEnd],
  );

  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const todaysExpenses = useMemo(
    () =>
      bundle.expenses.filter((e) => e.expenseDate >= todayStart && e.expenseDate <= todayEnd).reduce((s, e) => s + e.amount, 0) +
      bundle.rationTransactions.filter((r) => r.purchaseDate >= todayStart && r.purchaseDate <= todayEnd).reduce((s, r) => s + r.totalAmount, 0),
    [bundle.expenses, bundle.rationTransactions, todayStart, todayEnd],
  );

  const monthKey = currentMonthKey(now);
  const monthlyBudget = bundle.budgets.find((b) => b.monthKey === monthKey && b.categoryId === null)?.limitAmount ?? 0;

  const mStart = startOfMonth(now);
  const monthSpent = useMemo(
    () =>
      bundle.expenses.filter((e) => e.expenseDate >= mStart && e.expenseDate <= todayEnd).reduce((s, e) => s + e.amount, 0) +
      bundle.rationTransactions.filter((r) => r.purchaseDate >= mStart && r.purchaseDate <= todayEnd).reduce((s, r) => s + r.totalAmount, 0),
    [bundle.expenses, bundle.rationTransactions, mStart, todayEnd],
  );

  const totalRation = periodRation.reduce((s, r) => s + r.totalAmount, 0);
  const totalHousehold = periodExpenses.reduce((s, e) => s + e.amount, 0);
  const totalExpenses = totalRation + totalHousehold;
  const totalIncome = periodIncome.reduce((s, i) => s + i.amount, 0);
  const remainingBalance = monthlyBudget > 0 ? monthlyBudget - monthSpent : totalIncome - totalExpenses;
  const savings = totalIncome - totalExpenses;

  const pieSlices = useMemo(() => {
    const totals = new Map<string, number>();
    for (const e of periodExpenses) {
      const cat = catMap.get(e.categoryId);
      const label = cat ? getCategoryLabel(cat, language) : e.categoryName;
      totals.set(label, (totals.get(label) ?? 0) + e.amount);
    }
    for (const r of periodRation) {
      const cat = catMap.get(r.categoryId);
      const label = cat ? getCategoryLabel(cat, language) : r.categoryName;
      totals.set(label, (totals.get(label) ?? 0) + r.totalAmount);
    }
    return [...totals.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([label, amount], idx) => ({
        label,
        amount,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }));
  }, [periodExpenses, periodRation, catMap, language]);

  const recentTransactions = useMemo(() => {
    const items: Array<{ id: string; title: string; subtitle: string; date: number; amount: number }> = [];
    for (const r of periodRation) {
      const cat = catMap.get(r.categoryId);
      const catLbl = cat ? getCategoryLabel(cat, language) : r.categoryName;
      items.push({
        id: `r_${r.id}`,
        title: r.productName,
        subtitle: `${catLbl} · ${r.quantity} ${getUnitLabel(r.unit, language)} · ${r.addedByName}`,
        date: r.purchaseDate,
        amount: r.totalAmount,
      });
    }
    for (const e of periodExpenses) {
      const cat = catMap.get(e.categoryId);
      const catLbl = cat ? getCategoryLabel(cat, language) : e.categoryName;
      items.push({
        id: `e_${e.id}`,
        title: catLbl,
        subtitle: `${e.description} · ${e.addedByName}`,
        date: e.expenseDate,
        amount: e.amount,
      });
    }
    return items.sort((a, b) => b.date - a.date).slice(0, 8);
  }, [periodExpenses, periodRation, catMap, language]);

  const periodTabs: Array<[DashboardPeriod, string]> = [
    ['DAILY', t.filterDaily],
    ['WEEKLY', t.filterWeekly],
    ['MONTHLY', t.filterMonthly],
    ['QUARTERLY', t.filterQuarterly],
    ['YEARLY', t.filterYearly],
    ['CUSTOM', t.filterCustom],
  ];

  return (
    <div className="space-y-6">
      {/* Budget Warning Banner */}
      {monthlyBudget > 0 && monthSpent > monthlyBudget && (
        <div className="rounded-2xl bg-red-50 border border-red-200 px-4 py-3.5 flex items-center gap-3 text-red-700 text-sm font-medium">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{t.budgetExceededWarning}</span>
        </div>
      )}
      {monthlyBudget > 0 && monthSpent <= monthlyBudget && monthSpent >= monthlyBudget * 0.8 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3.5 flex items-center gap-3 text-amber-800 text-sm font-medium">
          <AlertTriangle className="w-5 h-5 shrink-0" />
          <span>{t.budgetNearWarning}</span>
        </div>
      )}

      {/* Period Filters & Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 bg-white border border-slate-200 rounded-xl p-1">
          {periodTabs.map(([p, label]) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                period === p ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={onQuickAddExpense}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold hover:bg-[#1E3F6B] transition whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            {t.addExpense}
          </button>
          <button
            type="button"
            onClick={onQuickAddRation}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] transition whitespace-nowrap"
          >
            <ShoppingBasket className="w-4 h-4" />
            {t.addRation}
          </button>
          <button
            type="button"
            onClick={onQuickAddIncome}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 text-slate-800 text-sm font-semibold hover:bg-slate-50 transition whitespace-nowrap"
          >
            <Wallet className="w-4 h-4" />
            {t.addIncome}
          </button>
        </div>
      </div>

      {period === 'CUSTOM' && (
        <div className="flex flex-wrap items-center gap-3 bg-white border border-slate-200 rounded-2xl p-4">
          <label className="text-xs font-medium text-slate-600 flex items-center gap-2">
            {t.startDate}
            <input
              type="date"
              value={formatDateInputValue(customStart)}
              onChange={(e) => setCustomStart(parseDateInputValue(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>
          <label className="text-xs font-medium text-slate-600 flex items-center gap-2">
            {t.endDate}
            <input
              type="date"
              value={formatDateInputValue(customEnd)}
              onChange={(e) => setCustomEnd(parseDateInputValue(e.target.value))}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-sm text-slate-900"
            />
          </label>
        </div>
      )}

      {/* Hero Navy Balance Card + KPI Grid */}
      <div className="bg-[#0F294A] text-white rounded-2xl p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-xs text-white/75">{t.remainingBalance}</p>
            <p className="text-3xl font-bold tabular-nums mt-1">{formatCurrency(remainingBalance)}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs text-white/75">{t.monthlyBudget}</p>
            <p className="text-xl font-semibold text-emerald-300 tabular-nums mt-1">
              {monthlyBudget > 0 ? formatCurrency(monthlyBudget) : '—'}
            </p>
          </div>
        </div>
        {monthlyBudget > 0 && (
          <div className="w-full h-2.5 bg-white/15 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${monthSpent > monthlyBudget ? 'bg-red-400' : 'bg-emerald-400'}`}
              style={{ width: `${Math.min((monthSpent / monthlyBudget) * 100, 100)}%` }}
            />
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.monthlyIncome}</p>
          <p className="text-xl font-bold text-[#15803D] tabular-nums mt-1">{formatCurrency(totalIncome)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.totalExpenses}</p>
          <p className="text-xl font-bold text-red-600 tabular-nums mt-1">{formatCurrency(totalExpenses)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.rationExpenses}</p>
          <p className="text-xl font-bold text-[#0F294A] tabular-nums mt-1">{formatCurrency(totalRation)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.todaysExpenses}</p>
          <p className="text-xl font-bold text-amber-600 tabular-nums mt-1">{formatCurrency(todaysExpenses)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.monthlySavings}</p>
          <p className={`text-xl font-bold tabular-nums mt-1 ${savings >= 0 ? 'text-[#15803D]' : 'text-red-600'}`}>
            {formatCurrency(savings)}
          </p>
        </div>
      </div>

      {/* Category Chart + Recent Transactions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">{t.expenseCategoriesChart}</h3>
          <PieChart slices={pieSlices} emptyText={t.noDataAvailable} />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">{t.recentTransactions}</h3>
            <button
              type="button"
              onClick={onViewAllTransactions}
              className="text-xs font-semibold text-[#0F294A] hover:underline"
            >
              {t.viewAll}
            </button>
          </div>
          {recentTransactions.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.noDataAvailable}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {recentTransactions.map((item) => (
                <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{item.title}</p>
                    <p className="text-xs text-slate-500 truncate">
                      {formatDate(item.date)} · {item.subtitle}
                    </p>
                  </div>
                  <span className="text-sm font-bold text-red-600 tabular-nums whitespace-nowrap">
                    {formatCurrency(item.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, FileText, Plus, Trash2 } from 'lucide-react';
import type { AppLanguage, FamilyBundle } from '../types.ts';
import { getCategoryLabel, translations } from '../i18n/translations.ts';
import { apiFetch } from '../api/client.ts';
import {
  currentMonthKey,
  endOfDay,
  formatCurrency,
  formatDate,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from '../utils/dateFormat.ts';
import { exportReportToExcel, exportReportToPdf } from '../utils/exportReports.ts';
import { BarChart, CHART_COLORS, LineChart, PieChart } from './Charts.tsx';

type ReportType =
  | 'DAILY'
  | 'WEEKLY'
  | 'MONTHLY'
  | 'YEARLY'
  | 'RATION'
  | 'CATEGORY'
  | 'MEMBER'
  | 'INCOME_VS_EXPENSE'
  | 'SAVINGS';

interface ReportsBudgetViewProps {
  bundle: FamilyBundle;
  language: AppLanguage;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export const ReportsBudgetView: React.FC<ReportsBudgetViewProps> = ({ bundle, language, onRefresh, onError }) => {
  const t = translations[language];
  const [reportType, setReportType] = useState<ReportType>('MONTHLY');
  const [budgetModal, setBudgetModal] = useState<{ open: boolean; categoryId: string | null }>({ open: false, categoryId: null });
  const [budgetAmount, setBudgetAmount] = useState('');
  const [busy, setBusy] = useState(false);

  const now = Date.now();
  const monthKey = currentMonthKey(now);
  const canEditBudgets = bundle.membership.role === 'OWNER' || bundle.membership.role === 'ADMIN';
  const catMap = useMemo(() => new Map(bundle.categories.map((c) => [c.id, c])), [bundle.categories]);

  const [rangeStart, rangeEnd] = useMemo(() => {
    switch (reportType) {
      case 'DAILY': return [startOfDay(now), endOfDay(now)];
      case 'WEEKLY': return [startOfWeek(now), endOfDay(now)];
      case 'YEARLY': return [startOfYear(now), endOfDay(now)];
      default: return [startOfMonth(now), endOfDay(now)];
    }
  }, [reportType, now]);

  const filteredExpenses = useMemo(
    () => (reportType === 'RATION' ? [] : bundle.expenses.filter((e) => e.expenseDate >= rangeStart && e.expenseDate <= rangeEnd)),
    [bundle.expenses, reportType, rangeStart, rangeEnd],
  );
  const filteredRation = useMemo(
    () => bundle.rationTransactions.filter((r) => r.purchaseDate >= rangeStart && r.purchaseDate <= rangeEnd),
    [bundle.rationTransactions, rangeStart, rangeEnd],
  );
  const filteredIncome = useMemo(
    () => bundle.incomes.filter((i) => i.incomeDate >= rangeStart && i.incomeDate <= rangeEnd),
    [bundle.incomes, rangeStart, rangeEnd],
  );

  const totalRation = filteredRation.reduce((s, r) => s + r.totalAmount, 0);
  const totalHousehold = filteredExpenses.reduce((s, e) => s + e.amount, 0);
  const totalExpenses = totalRation + totalHousehold;
  const totalIncome = filteredIncome.reduce((s, i) => s + i.amount, 0);
  const savings = totalIncome - totalExpenses;

  const mStart = startOfMonth(now);
  const mEnd = endOfDay(now);
  const monthSpent =
    bundle.expenses.filter((e) => e.expenseDate >= mStart && e.expenseDate <= mEnd).reduce((s, e) => s + e.amount, 0) +
    bundle.rationTransactions.filter((r) => r.purchaseDate >= mStart && r.purchaseDate <= mEnd).reduce((s, r) => s + r.totalAmount, 0);

  const monthlyBudget = bundle.budgets.find((b) => b.monthKey === monthKey && b.categoryId === null)?.limitAmount ?? 0;
  const budgetPct = monthlyBudget > 0 ? Math.round((monthSpent / monthlyBudget) * 100) : 0;
  const budgetRemaining = monthlyBudget - monthSpent;

  const categoryTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filteredExpenses) {
      const lbl = catMap.get(e.categoryId) ? getCategoryLabel(catMap.get(e.categoryId)!, language) : e.categoryName;
      map.set(lbl, (map.get(lbl) ?? 0) + e.amount);
    }
    for (const r of filteredRation) {
      const lbl = catMap.get(r.categoryId) ? getCategoryLabel(catMap.get(r.categoryId)!, language) : r.categoryName;
      map.set(lbl, (map.get(lbl) ?? 0) + r.totalAmount);
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({ name, amount }));
  }, [filteredExpenses, filteredRation, catMap, language]);

  const memberTotals = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of filteredExpenses) map.set(e.addedByName, (map.get(e.addedByName) ?? 0) + e.amount);
    for (const r of filteredRation) map.set(r.addedByName, (map.get(r.addedByName) ?? 0) + r.totalAmount);
    return [...map.entries()].sort((a, b) => b[1] - a[1]).map(([name, amount]) => ({ name, amount }));
  }, [filteredExpenses, filteredRation]);

  const barItems = useMemo(() => {
    if (reportType === 'MEMBER' && memberTotals.length > 0) {
      return memberTotals.slice(0, 6).map((m) => ({ label: m.name, primary: m.amount }));
    }
    const items = [];
    const base = new Date(now);
    for (let offset = 3; offset >= 0; offset--) {
      const d = new Date(base.getFullYear(), base.getMonth() - offset, 1);
      const mk = currentMonthKey(d.getTime());
      const lbl = d.toLocaleDateString('en-IN', { month: 'short' });
      const inc = bundle.incomes.filter((i) => currentMonthKey(i.incomeDate) === mk).reduce((s, i) => s + i.amount, 0);
      const exp =
        bundle.expenses.filter((e) => currentMonthKey(e.expenseDate) === mk).reduce((s, e) => s + e.amount, 0) +
        bundle.rationTransactions.filter((r) => currentMonthKey(r.purchaseDate) === mk).reduce((s, r) => s + r.totalAmount, 0);
      items.push({ label: lbl, primary: inc, secondary: exp });
    }
    return items;
  }, [reportType, memberTotals, bundle, now]);

  const trendPoints = useMemo(() => {
    const buckets = new Map<string, number>();
    const combined = [
      ...filteredExpenses.map((e) => ({ dt: e.expenseDate, amt: e.amount })),
      ...filteredRation.map((r) => ({ dt: r.purchaseDate, amt: r.totalAmount })),
    ].sort((a, b) => a.dt - b.dt);

    for (const item of combined) {
      const d = new Date(item.dt);
      const lbl =
        reportType === 'YEARLY'
          ? d.toLocaleDateString('en-IN', { month: 'short' })
          : d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
      buckets.set(lbl, (buckets.get(lbl) ?? 0) + item.amt);
    }
    return [...buckets.entries()].map(([label, value]) => ({ label, value }));
  }, [filteredExpenses, filteredRation, reportType]);

  const reportTitles: Record<ReportType, string> = {
    DAILY: t.reportDaily,
    WEEKLY: t.reportWeekly,
    MONTHLY: t.reportMonthly,
    YEARLY: t.reportYearly,
    RATION: t.reportRation,
    CATEGORY: t.reportCategory,
    MEMBER: t.reportMember,
    INCOME_VS_EXPENSE: t.reportIncomeVsExpense,
    SAVINGS: t.reportSavings,
  };

  const payload = {
    familyName: bundle.family.name,
    familyCode: bundle.family.familyCode,
    reportTitle: reportTitles[reportType],
    periodLabel: `${formatDate(rangeStart)} - ${formatDate(rangeEnd)}`,
    totalIncome,
    totalExpenses,
    totalRation,
    monthlyBudget,
    savings,
    categoryTotals,
    memberTotals,
    expenses: filteredExpenses,
    rations: filteredRation,
    incomes: filteredIncome,
  };

  const handleSaveBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch(`/api/families/${bundle.family.id}/budgets`, {
        method: 'POST',
        body: JSON.stringify({
          monthKey,
          categoryId: budgetModal.categoryId,
          limitAmount: Number(budgetAmount),
        }),
      });
      setBudgetModal({ open: false, categoryId: null });
      setBudgetAmount('');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const nonIncomeCats = bundle.categories.filter((c) => c.type !== 'INCOME');
  const categoryBudgets = bundle.budgets.filter((b) => b.monthKey === monthKey && b.categoryId !== null);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h2 className="text-xl font-bold text-[#0F294A]">{t.reportsAnalytics}</h2>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => exportReportToPdf(payload)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border border-slate-200 text-[#0F294A] text-sm font-semibold hover:bg-slate-50"
          >
            <FileText className="w-4 h-4" />
            {t.exportPdf}
          </button>
          <button
            type="button"
            onClick={() => exportReportToExcel(payload)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {t.exportExcel}
          </button>
        </div>
      </div>

      {/* Budget Management Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-bold text-slate-900">{t.budgetManagement} ({monthKey})</h3>
          {canEditBudgets && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => { setBudgetAmount(monthlyBudget ? String(monthlyBudget) : ''); setBudgetModal({ open: true, categoryId: null }); }}
                className="px-3 py-1.5 rounded-lg bg-[#0F294A] text-white text-xs font-semibold"
              >
                {t.setMonthlyBudget}
              </button>
              <button
                type="button"
                onClick={() => { setBudgetAmount(''); setBudgetModal({ open: true, categoryId: nonIncomeCats[0]?.id || null }); }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                {t.setCategoryBudget}
              </button>
            </div>
          )}
        </div>

        {monthlyBudget > 0 ? (
          <div className="space-y-2">
            <div className="flex flex-wrap justify-between text-sm gap-2">
              <span className="text-slate-600">
                {t.budgetUsed}: <strong className={`tabular-nums ${budgetPct > 100 ? 'text-red-600' : 'text-slate-900'}`}>{budgetPct}% ({formatCurrency(monthSpent)} / {formatCurrency(monthlyBudget)})</strong>
              </span>
              <span className="text-slate-600">
                {t.remainingBudget}: <strong className={`tabular-nums ${budgetRemaining < 0 ? 'text-red-600' : 'text-[#15803D]'}`}>{formatCurrency(budgetRemaining)}</strong>
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full ${budgetPct > 100 ? 'bg-red-600' : 'bg-[#15803D]'}`}
                style={{ width: `${Math.min(budgetPct, 100)}%` }}
              />
            </div>
          </div>
        ) : (
          <p className="text-sm text-slate-500">{t.noDataAvailable}</p>
        )}

        {categoryBudgets.length > 0 && (
          <div className="pt-3 border-t border-slate-100 space-y-2">
            {categoryBudgets.map((cb) => {
              const cat = cb.categoryId ? catMap.get(cb.categoryId) : undefined;
              const lbl = cat ? getCategoryLabel(cat, language) : cb.categoryName;
              const spent =
                bundle.expenses.filter((e) => e.expenseDate >= mStart && e.expenseDate <= mEnd && e.categoryId === cb.categoryId).reduce((s, e) => s + e.amount, 0) +
                bundle.rationTransactions.filter((r) => r.purchaseDate >= mStart && r.purchaseDate <= mEnd && r.categoryId === cb.categoryId).reduce((s, r) => s + r.totalAmount, 0);
              return (
                <div key={cb.id} className="flex items-center justify-between text-sm">
                  <span>{lbl}</span>
                  <div className="flex items-center gap-3">
                    <span className={`tabular-nums font-medium ${spent > cb.limitAmount ? 'text-red-600' : 'text-slate-700'}`}>
                      {formatCurrency(spent)} / {formatCurrency(cb.limitAmount)}
                    </span>
                    {canEditBudgets && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/families/${bundle.family.id}/budgets/${cb.id}`, { method: 'DELETE' });
                          await onRefresh();
                        }}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 9 Report Selector Tabs */}
      <div className="flex flex-wrap gap-1.5 bg-white border border-slate-200 rounded-2xl p-2">
        {(Object.keys(reportTitles) as ReportType[]).map((rt) => (
          <button
            key={rt}
            type="button"
            onClick={() => setReportType(rt)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              reportType === rt ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            {reportTitles[rt]}
          </button>
        ))}
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.monthlyIncome}</p>
          <p className="text-xl font-bold text-[#15803D] tabular-nums mt-1">{formatCurrency(totalIncome)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.totalExpenses}</p>
          <p className="text-xl font-bold text-red-600 tabular-nums mt-1">{formatCurrency(totalExpenses)}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-2xl p-4">
          <p className="text-xs text-slate-500">{t.monthlySavings}</p>
          <p className={`text-xl font-bold tabular-nums mt-1 ${savings >= 0 ? 'text-[#15803D]' : 'text-red-600'}`}>{formatCurrency(savings)}</p>
        </div>
      </div>

      {/* Pie + Bar + Line Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">{t.pieChartTitle}</h3>
          <PieChart
            slices={categoryTotals.map((c, idx) => ({ label: c.name, amount: c.amount, color: CHART_COLORS[idx % CHART_COLORS.length] }))}
            emptyText={t.noDataAvailable}
          />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">{t.barChartTitle}</h3>
          <BarChart
            items={barItems}
            primaryLabel={reportType === 'MEMBER' ? t.totalExpenses : t.monthlyIncome}
            secondaryLabel={reportType === 'MEMBER' ? undefined : t.totalExpenses}
            emptyText={t.noDataAvailable}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900">{t.lineChartTitle}</h3>
          <LineChart points={trendPoints} emptyText={t.noDataAvailable} />
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
          <h3 className="text-base font-bold text-slate-900">{t.reportMember}</h3>
          {memberTotals.length === 0 ? (
            <p className="text-sm text-slate-500 py-8 text-center">{t.noDataAvailable}</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {memberTotals.map((m) => (
                <div key={m.name} className="py-2.5 flex items-center justify-between text-sm">
                  <span className="font-medium text-slate-800">{m.name}</span>
                  <span className="font-bold text-[#0F294A] tabular-nums">{formatCurrency(m.amount)}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Budget Modal */}
      {budgetModal.open && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">
              {budgetModal.categoryId === null ? t.setMonthlyBudget : t.setCategoryBudget}
            </h3>
            <form onSubmit={handleSaveBudget} className="space-y-3.5">
              {budgetModal.categoryId !== null && (
                <select
                  value={budgetModal.categoryId}
                  onChange={(e) => setBudgetModal({ ...budgetModal, categoryId: e.target.value })}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  {nonIncomeCats.map((c) => (
                    <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
                  ))}
                </select>
              )}
              <input
                type="number"
                step="any"
                min="1"
                required
                placeholder={t.amount}
                value={budgetAmount}
                onChange={(e) => setBudgetAmount(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setBudgetModal({ open: false, categoryId: null })} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">
                  {t.cancel}
                </button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold">
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

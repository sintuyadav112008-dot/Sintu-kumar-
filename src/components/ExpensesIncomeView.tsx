import React, { useEffect, useMemo, useState } from 'react';
import { FolderPlus, PackagePlus, Pencil, Play, Plus, Receipt, Search, Trash2, Wallet, X } from 'lucide-react';
import type { AppLanguage, CustomItem, Expense, FamilyBundle, Income, RationTransaction } from '../types.ts';
import { getCategoryLabel, getPaymentLabel, getUnitLabel, translations } from '../i18n/translations.ts';
import { apiFetch } from '../api/client.ts';
import {
  endOfDay,
  formatCurrency,
  formatDate,
  formatDateInputValue,
  parseDateInputValue,
  startOfDay,
  startOfMonth,
} from '../utils/dateFormat.ts';

export type ExpensesSubTab = 'HOUSEHOLD' | 'CUSTOM_ITEMS' | 'INCOME' | 'TRANSACTIONS';
type SortOrder = 'DATE_DESC' | 'DATE_ASC' | 'AMOUNT_DESC' | 'AMOUNT_ASC';

const PAYMENT_METHODS = ['UPI', 'Cash', 'Card', 'Bank Transfer'];
const UNIT_SUGGESTIONS = ['kg', 'gram', 'litre', 'packet', 'piece', 'month', 'bill'];

interface UnifiedTx {
  id: string;
  kind: 'EXPENSE' | 'RATION' | 'INCOME';
  date: number;
  amount: number;
  title: string;
  categoryId: string;
  categoryLabel: string;
  subtitle: string;
  addedByUserId: string;
  addedByName: string;
  details: Array<[string, string]>;
  rawExpense?: Expense;
  rawIncome?: Income;
  rawRation?: RationTransaction;
}

interface ExpensesIncomeViewProps {
  bundle: FamilyBundle;
  currentUserId: string;
  language: AppLanguage;
  initialSubTab: ExpensesSubTab;
  openAddExpenseImmediately: boolean;
  openAddIncomeImmediately: boolean;
  onConsumeQuickTriggers: () => void;
  onUseRationCustomItem: (item: CustomItem) => void;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export const ExpensesIncomeView: React.FC<ExpensesIncomeViewProps> = ({
  bundle,
  currentUserId,
  language,
  initialSubTab,
  openAddExpenseImmediately,
  openAddIncomeImmediately,
  onConsumeQuickTriggers,
  onUseRationCustomItem,
  onRefresh,
  onError,
}) => {
  const t = translations[language];
  const [subTab, setSubTab] = useState<ExpensesSubTab>(initialSubTab);
  useEffect(() => { setSubTab(initialSubTab); }, [initialSubTab]);

  const rationCategories = useMemo(() => bundle.categories.filter((c) => c.type === 'RATION'), [bundle.categories]);
  const expenseCategories = useMemo(() => bundle.categories.filter((c) => c.type === 'EXPENSE'), [bundle.categories]);
  const incomeCategories = useMemo(() => bundle.categories.filter((c) => c.type === 'INCOME'), [bundle.categories]);
  const catMap = useMemo(() => new Map(bundle.categories.map((c) => [c.id, c])), [bundle.categories]);

  const savedExpenseCustomItems = useMemo(
    () => bundle.customItems.filter((ci) => ci.itemType === 'EXPENSE'),
    [bundle.customItems],
  );

  // Modals
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [showIncomeModal, setShowIncomeModal] = useState(false);
  const [editingIncome, setEditingIncome] = useState<Income | null>(null);
  const [customCatType, setCustomCatType] = useState<'RATION' | 'EXPENSE' | 'INCOME' | null>(null);
  const [showCustomItemModal, setShowCustomItemModal] = useState(false);
  const [editingCustomItem, setEditingCustomItem] = useState<CustomItem | null>(null);
  const [detailTx, setDetailTx] = useState<UnifiedTx | null>(null);
  const [deleteAction, setDeleteAction] = useState<{ label: string; run: () => Promise<void> } | null>(null);

  // Expense/Income/Category Form fields
  const [catId, setCatId] = useState('');
  const [amount, setAmount] = useState('');
  const [txDate, setTxDate] = useState(formatDateInputValue(Date.now()));
  const [description, setDescription] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [customEn, setCustomEn] = useState('');
  const [customHi, setCustomHi] = useState('');
  const [busy, setBusy] = useState(false);

  // Custom Items form + filter fields
  const [itemSearch, setItemSearch] = useState('');
  const [itemTypeFilter, setItemTypeFilter] = useState<'ALL' | 'RATION' | 'EXPENSE'>('ALL');
  const [itemCatFilter, setItemCatFilter] = useState('ALL');
  const [ciType, setCiType] = useState<'RATION' | 'EXPENSE'>('RATION');
  const [ciCatId, setCiCatId] = useState('');
  const [ciNameEn, setCiNameEn] = useState('');
  const [ciNameHi, setCiNameHi] = useState('');
  const [ciPrice, setCiPrice] = useState('');
  const [ciUnit, setCiUnit] = useState('kg');
  const [ciNotes, setCiNotes] = useState('');

  // Transaction filters
  const [search, setSearch] = useState('');
  const [filterCat, setFilterCat] = useState('ALL');
  const [filterMember, setFilterMember] = useState('ALL');
  const [sortOrder, setSortOrder] = useState<SortOrder>('DATE_DESC');
  const [useDateRange, setUseDateRange] = useState(false);
  const [startDate, setStartDate] = useState(formatDateInputValue(startOfMonth()));
  const [endDate, setEndDate] = useState(formatDateInputValue(Date.now()));

  const openNewExpense = () => {
    setEditingExpense(null);
    setCatId(expenseCategories[0]?.id || '');
    setAmount('');
    setTxDate(formatDateInputValue(Date.now()));
    setDescription('');
    setPaymentMethod('UPI');
    setShowExpenseModal(true);
  };

  const openEditExpense = (exp: Expense) => {
    setEditingExpense(exp);
    setCatId(exp.categoryId);
    setAmount(String(exp.amount));
    setTxDate(formatDateInputValue(exp.expenseDate));
    setDescription(exp.description);
    setPaymentMethod(exp.paymentMethod);
    setShowExpenseModal(true);
  };

  const openNewIncome = () => {
    setEditingIncome(null);
    setCatId(incomeCategories[0]?.id || '');
    setAmount('');
    setTxDate(formatDateInputValue(Date.now()));
    setDescription('');
    setShowIncomeModal(true);
  };

  const openEditIncome = (inc: Income) => {
    setEditingIncome(inc);
    setCatId(inc.categoryId);
    setAmount(String(inc.amount));
    setTxDate(formatDateInputValue(inc.incomeDate));
    setDescription(inc.description);
    setShowIncomeModal(true);
  };

  const openNewCustomItem = () => {
    setEditingCustomItem(null);
    const defaultType = itemTypeFilter === 'EXPENSE' ? 'EXPENSE' : 'RATION';
    setCiType(defaultType);
    const matchingCats = defaultType === 'EXPENSE' ? expenseCategories : rationCategories;
    setCiCatId(matchingCats[0]?.id || '');
    setCiNameEn('');
    setCiNameHi('');
    setCiPrice('');
    setCiUnit(defaultType === 'RATION' ? 'kg' : 'piece');
    setCiNotes('');
    setShowCustomItemModal(true);
  };

  const openEditCustomItem = (ci: CustomItem) => {
    setEditingCustomItem(ci);
    setCiType(ci.itemType);
    setCiCatId(ci.categoryId);
    setCiNameEn(ci.nameEn);
    setCiNameHi(ci.nameHi);
    setCiPrice(String(ci.defaultPrice));
    setCiUnit(ci.unit);
    setCiNotes(ci.notes);
    setShowCustomItemModal(true);
  };

  const handleUseCustomItem = (ci: CustomItem) => {
    if (ci.itemType === 'RATION') {
      onUseRationCustomItem(ci);
      return;
    }
    setEditingExpense(null);
    setCatId(catMap.has(ci.categoryId) ? ci.categoryId : expenseCategories[0]?.id || '');
    setAmount(ci.defaultPrice > 0 ? String(ci.defaultPrice) : '');
    setTxDate(formatDateInputValue(Date.now()));
    const label = language === 'hi' && ci.nameHi ? ci.nameHi : ci.nameEn;
    setDescription(ci.notes ? `${label} (${ci.notes})` : label);
    setPaymentMethod('UPI');
    setShowExpenseModal(true);
  };

  useEffect(() => {
    if (openAddExpenseImmediately) {
      setSubTab('HOUSEHOLD');
      openNewExpense();
      onConsumeQuickTriggers();
    } else if (openAddIncomeImmediately) {
      setSubTab('INCOME');
      openNewIncome();
      onConsumeQuickTriggers();
    }
  }, [openAddExpenseImmediately, openAddIncomeImmediately]);

  const role = bundle.membership.role;

  const filteredCustomItems = useMemo(() => {
    const q = itemSearch.trim().toLowerCase();
    return bundle.customItems.filter((ci) => {
      const matchType = itemTypeFilter === 'ALL' || ci.itemType === itemTypeFilter;
      const matchCat = itemCatFilter === 'ALL' || ci.categoryId === itemCatFilter;
      const cat = catMap.get(ci.categoryId);
      const catLabel = cat ? `${cat.nameEn} ${cat.nameHi}`.toLowerCase() : '';
      const matchQ =
        !q ||
        ci.nameEn.toLowerCase().includes(q) ||
        ci.nameHi.toLowerCase().includes(q) ||
        ci.unit.toLowerCase().includes(q) ||
        ci.notes.toLowerCase().includes(q) ||
        catLabel.includes(q);
      return matchType && matchCat && matchQ;
    });
  }, [bundle.customItems, itemSearch, itemTypeFilter, itemCatFilter, catMap]);

  const unifiedList = useMemo(() => {
    const list: UnifiedTx[] = [];
    for (const e of bundle.expenses) {
      const cat = catMap.get(e.categoryId);
      const catLbl = cat ? getCategoryLabel(cat, language) : e.categoryName;
      const payLbl = getPaymentLabel(e.paymentMethod, language);
      list.push({
        id: e.id,
        kind: 'EXPENSE',
        date: e.expenseDate,
        amount: e.amount,
        title: catLbl,
        categoryId: e.categoryId,
        categoryLabel: catLbl,
        subtitle: `${e.description} · ${payLbl} · ${e.addedByName}`,
        addedByUserId: e.addedByUserId,
        addedByName: e.addedByName,
        details: [
          [t.category, catLbl],
          [t.amount, formatCurrency(e.amount)],
          [t.date, formatDate(e.expenseDate)],
          [t.paymentMethod, payLbl],
          [t.description, e.description],
          [t.addedBy, e.addedByName],
        ],
        rawExpense: e,
      });
    }
    for (const r of bundle.rationTransactions) {
      const cat = catMap.get(r.categoryId);
      const catLbl = cat ? getCategoryLabel(cat, language) : r.categoryName;
      const unitLbl = getUnitLabel(r.unit, language);
      list.push({
        id: r.id,
        kind: 'RATION',
        date: r.purchaseDate,
        amount: r.totalAmount,
        title: r.productName,
        categoryId: r.categoryId,
        categoryLabel: catLbl,
        subtitle: `${catLbl} · ${r.quantity} ${unitLbl} · ${r.shopName} · ${r.addedByName}`,
        addedByUserId: r.addedByUserId,
        addedByName: r.addedByName,
        details: [
          [t.productName, r.productName],
          [t.category, catLbl],
          [t.quantity, `${r.quantity} ${unitLbl}`],
          [t.ratePerUnit, formatCurrency(r.ratePerUnit)],
          [t.totalAmount, formatCurrency(r.totalAmount)],
          [t.purchaseDate, formatDate(r.purchaseDate)],
          [t.shopName, r.shopName],
          [t.addedBy, r.addedByName],
        ],
        rawRation: r,
      });
    }
    for (const inc of bundle.incomes) {
      const cat = catMap.get(inc.categoryId);
      const srcLbl = cat ? getCategoryLabel(cat, language) : inc.sourceName;
      list.push({
        id: inc.id,
        kind: 'INCOME',
        date: inc.incomeDate,
        amount: inc.amount,
        title: srcLbl,
        categoryId: inc.categoryId,
        categoryLabel: srcLbl,
        subtitle: `${inc.description} · ${inc.addedByName}`,
        addedByUserId: inc.addedByUserId,
        addedByName: inc.addedByName,
        details: [
          [t.incomeSource, srcLbl],
          [t.amount, formatCurrency(inc.amount)],
          [t.date, formatDate(inc.incomeDate)],
          [t.description, inc.description],
          [t.addedBy, inc.addedByName],
        ],
        rawIncome: inc,
      });
    }

    const q = search.trim().toLowerCase();
    const sMs = startOfDay(parseDateInputValue(startDate));
    const eMs = endOfDay(parseDateInputValue(endDate));

    const filtered = list.filter((tx) => {
      const matchQ =
        !q ||
        tx.title.toLowerCase().includes(q) ||
        tx.subtitle.toLowerCase().includes(q) ||
        tx.categoryLabel.toLowerCase().includes(q) ||
        tx.addedByName.toLowerCase().includes(q);
      const matchCat = filterCat === 'ALL' || tx.categoryId === filterCat;
      const matchMem = filterMember === 'ALL' || tx.addedByUserId === filterMember;
      const matchDate = !useDateRange || (tx.date >= sMs && tx.date <= eMs);
      return matchQ && matchCat && matchMem && matchDate;
    });

    switch (sortOrder) {
      case 'DATE_DESC': return filtered.sort((a, b) => b.date - a.date);
      case 'DATE_ASC': return filtered.sort((a, b) => a.date - b.date);
      case 'AMOUNT_DESC': return filtered.sort((a, b) => b.amount - a.amount);
      case 'AMOUNT_ASC': return filtered.sort((a, b) => a.amount - b.amount);
    }
  }, [bundle, catMap, language, search, filterCat, filterMember, sortOrder, useDateRange, startDate, endDate, t]);

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        categoryId: catId,
        amount: Number(amount),
        expenseDate: parseDateInputValue(txDate),
        description,
        paymentMethod,
      };
      if (editingExpense) {
        await apiFetch(`/api/families/${bundle.family.id}/expenses/${editingExpense.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/families/${bundle.family.id}/expenses`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowExpenseModal(false);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveIncome = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        categoryId: catId,
        amount: Number(amount),
        incomeDate: parseDateInputValue(txDate),
        description,
      };
      if (editingIncome) {
        await apiFetch(`/api/families/${bundle.family.id}/income/${editingIncome.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/families/${bundle.family.id}/income`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowIncomeModal(false);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleCreateCustomCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customCatType) return;
    setBusy(true);
    try {
      await apiFetch(`/api/families/${bundle.family.id}/categories`, {
        method: 'POST',
        body: JSON.stringify({ type: customCatType, nameEn: customEn, nameHi: customHi }),
      });
      setCustomCatType(null);
      setCustomEn('');
      setCustomHi('');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveCustomItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        categoryId: ciCatId,
        itemType: ciType,
        nameEn: ciNameEn,
        nameHi: ciNameHi,
        defaultPrice: Number(ciPrice),
        unit: ciUnit,
        notes: ciNotes,
      };
      if (editingCustomItem) {
        await apiFetch(`/api/families/${bundle.family.id}/custom-items/${editingCustomItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/families/${bundle.family.id}/custom-items`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowCustomItemModal(false);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const modalCategoriesForItemType = ciType === 'EXPENSE' ? expenseCategories : rationCategories;

  return (
    <div className="space-y-5">
      <div className="inline-flex flex-wrap rounded-xl bg-white border border-slate-200 p-1 gap-1">
        {([
          ['HOUSEHOLD', t.householdExpenses],
          ['CUSTOM_ITEMS', t.customItemsTab],
          ['INCOME', t.incomeManagement],
          ['TRANSACTIONS', t.allTransactions],
        ] as Array<[ExpensesSubTab, string]>).map(([tab, lbl]) => (
          <button
            key={tab}
            type="button"
            onClick={() => setSubTab(tab)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
              subTab === tab ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {lbl}
          </button>
        ))}
      </div>

      {subTab === 'HOUSEHOLD' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F294A]">{t.householdExpenses}</h2>
              <p className="text-sm font-semibold text-red-600 tabular-nums">
                {formatCurrency(bundle.expenses.reduce((s, e) => s + e.amount, 0))}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomCatType('EXPENSE')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                <FolderPlus className="w-4 h-4" />
                {t.addCustomCategory}
              </button>
              <button
                type="button"
                onClick={openNewExpense}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F294A] text-white text-sm font-semibold hover:bg-[#1E3F6B]"
              >
                <Plus className="w-4 h-4" />
                {t.addExpense}
              </button>
            </div>
          </div>

          {bundle.expenses.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <Receipt className="w-10 h-10 text-[#0F294A] mx-auto" />
              <h3 className="text-base font-bold text-slate-900">{t.emptyExpensesTitle}</h3>
              <p className="text-sm text-slate-500">{t.emptyExpensesDesc}</p>
              <button
                type="button"
                onClick={openNewExpense}
                className="px-4 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold"
              >
                {t.addExpense}
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {bundle.expenses.map((exp) => {
                const cat = catMap.get(exp.categoryId);
                const catLbl = cat ? getCategoryLabel(cat, language) : exp.categoryName;
                const payLbl = getPaymentLabel(exp.paymentMethod, language);
                const canModify = role === 'OWNER' || role === 'ADMIN' || exp.addedByUserId === currentUserId;
                return (
                  <div key={exp.id} className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm sm:text-base font-bold text-slate-900">{catLbl}</p>
                      <p className="text-xs sm:text-sm text-slate-600 truncate">{exp.description}</p>
                      <p className="text-xs text-slate-500">
                        {formatDate(exp.expenseDate)} · {payLbl} · {exp.addedByName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-base font-bold text-red-600 tabular-nums">{formatCurrency(exp.amount)}</span>
                      {canModify && (
                        <>
                          <button type="button" onClick={() => openEditExpense(exp)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteAction({
                                label: `${catLbl} (${formatCurrency(exp.amount)})`,
                                run: async () => {
                                  await apiFetch(`/api/families/${bundle.family.id}/expenses/${exp.id}`, { method: 'DELETE' });
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'CUSTOM_ITEMS' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F294A]">{t.customItemsTitle}</h2>
              <p className="text-sm text-slate-600 tabular-nums">
                {bundle.customItems.length} {t.customItemsTab} · {bundle.family.name}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomCatType(itemTypeFilter === 'EXPENSE' ? 'EXPENSE' : 'RATION')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                <FolderPlus className="w-4 h-4" />
                {t.addCustomCategory}
              </button>
              <button
                type="button"
                onClick={openNewCustomItem}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
              >
                <Plus className="w-4 h-4" />
                {t.addCustomItem}
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="relative md:col-span-2">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                value={itemSearch}
                onChange={(e) => setItemSearch(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <select
              value={itemTypeFilter}
              onChange={(e) => {
                setItemTypeFilter(e.target.value as 'ALL' | 'RATION' | 'EXPENSE');
                setItemCatFilter('ALL');
              }}
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="ALL">{t.allItemTypes}</option>
              <option value="RATION">{t.rationItemType}</option>
              <option value="EXPENSE">{t.expenseItemType}</option>
            </select>
            <select
              value={itemCatFilter}
              onChange={(e) => setItemCatFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
            >
              <option value="ALL">{t.filterByCategory}</option>
              {(itemTypeFilter === 'RATION'
                ? rationCategories
                : itemTypeFilter === 'EXPENSE'
                ? expenseCategories
                : [...rationCategories, ...expenseCategories]
              ).map((c) => (
                <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
              ))}
            </select>
          </div>

          {filteredCustomItems.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <PackagePlus className="w-10 h-10 text-[#0F294A] mx-auto" />
              <h3 className="text-base font-bold text-slate-900">{t.emptyCustomItemsTitle}</h3>
              <p className="text-sm text-slate-500 max-w-md mx-auto">{t.emptyCustomItemsDesc}</p>
              <button
                type="button"
                onClick={openNewCustomItem}
                className="px-4 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold"
              >
                {t.addCustomItem}
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {filteredCustomItems.map((ci) => {
                const cat = catMap.get(ci.categoryId);
                const catLbl = cat ? getCategoryLabel(cat, language) : '-';
                const canModify = role === 'OWNER' || role === 'ADMIN' || ci.createdByUserId === currentUserId;
                return (
                  <div key={ci.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm sm:text-base font-bold text-slate-900">
                          {ci.nameEn}
                          {ci.nameHi && ci.nameHi !== ci.nameEn ? ` · ${ci.nameHi}` : ''}
                        </p>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-slate-100 text-slate-700">
                          {ci.itemType === 'RATION' ? t.rationItemType : t.expenseItemType}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 tabular-nums">
                        {catLbl} · {formatCurrency(ci.defaultPrice)} / {getUnitLabel(ci.unit, language)}
                      </p>
                      <p className="text-xs text-slate-500">
                        {t.addedBy}: {ci.createdByName}
                        {ci.notes ? ` · ${ci.notes}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleUseCustomItem(ci)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534]"
                      >
                        <Play className="w-3.5 h-3.5" />
                        {t.useItemButton}
                      </button>
                      {canModify && (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditCustomItem(ci)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
                            title={t.edit}
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteAction({
                                label: `${ci.nameEn} (${formatCurrency(ci.defaultPrice)})`,
                                run: async () => {
                                  await apiFetch(`/api/families/${bundle.family.id}/custom-items/${ci.id}`, {
                                    method: 'DELETE',
                                  });
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                            title={t.delete}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'INCOME' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold text-[#0F294A]">{t.incomeManagement}</h2>
              <p className="text-sm font-semibold text-[#15803D] tabular-nums">
                {formatCurrency(bundle.incomes.reduce((s, i) => s + i.amount, 0))}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCustomCatType('INCOME')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-sm font-medium hover:bg-slate-50"
              >
                <FolderPlus className="w-4 h-4" />
                {t.addCustomCategory}
              </button>
              <button
                type="button"
                onClick={openNewIncome}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
              >
                <Plus className="w-4 h-4" />
                {t.addIncome}
              </button>
            </div>
          </div>

          {bundle.incomes.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
              <Wallet className="w-10 h-10 text-[#15803D] mx-auto" />
              <h3 className="text-base font-bold text-slate-900">{t.emptyIncomeTitle}</h3>
              <p className="text-sm text-slate-500">{t.emptyIncomeDesc}</p>
              <button
                type="button"
                onClick={openNewIncome}
                className="px-4 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold"
              >
                {t.addIncome}
              </button>
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {bundle.incomes.map((inc) => {
                const cat = catMap.get(inc.categoryId);
                const srcLbl = cat ? getCategoryLabel(cat, language) : inc.sourceName;
                const canModify = role === 'OWNER' || role === 'ADMIN' || inc.addedByUserId === currentUserId;
                return (
                  <div key={inc.id} className="p-4 sm:p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm sm:text-base font-bold text-slate-900">{srcLbl}</p>
                      <p className="text-xs sm:text-sm text-slate-600 truncate">{inc.description}</p>
                      <p className="text-xs text-slate-500">
                        {formatDate(inc.incomeDate)} · {inc.addedByName}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-base font-bold text-[#15803D] tabular-nums">+{formatCurrency(inc.amount)}</span>
                      {canModify && (
                        <>
                          <button type="button" onClick={() => openEditIncome(inc)} className="p-2 rounded-lg text-slate-500 hover:bg-slate-100">
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteAction({
                                label: `${srcLbl} (${formatCurrency(inc.amount)})`,
                                run: async () => {
                                  await apiFetch(`/api/families/${bundle.family.id}/income/${inc.id}`, { method: 'DELETE' });
                                  await onRefresh();
                                },
                              })
                            }
                            className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'TRANSACTIONS' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="relative md:col-span-2">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={t.searchPlaceholder}
                  className="w-full pl-10 pr-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              >
                <option value="ALL">{t.filterByCategory}</option>
                {bundle.categories.map((c) => (
                  <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
                ))}
              </select>
              <select
                value={filterMember}
                onChange={(e) => setFilterMember(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              >
                <option value="ALL">{t.filterByMember}</option>
                {bundle.members.map((m) => (
                  <option key={m.userId} value={m.userId}>{m.name}</option>
                ))}
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as SortOrder)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium"
              >
                <option value="DATE_DESC">{t.sortByDateDesc}</option>
                <option value="DATE_ASC">{t.sortByDateAsc}</option>
                <option value="AMOUNT_DESC">{t.sortByAmountDesc}</option>
                <option value="AMOUNT_ASC">{t.sortByAmountAsc}</option>
              </select>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input type="checkbox" checked={useDateRange} onChange={(e) => setUseDateRange(e.target.checked)} />
                {t.date}
              </label>
              {useDateRange && (
                <>
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs" />
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs" />
                </>
              )}
            </div>
          </div>

          {unifiedList.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              {t.noDataAvailable}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
              {unifiedList.map((tx) => (
                <button
                  key={`${tx.kind}_${tx.id}`}
                  type="button"
                  onClick={() => setDetailTx(tx)}
                  className="w-full text-left p-4 flex items-center justify-between gap-4 hover:bg-slate-50 transition"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{tx.title}</p>
                    <p className="text-xs text-slate-500 truncate">{formatDate(tx.date)} · {tx.subtitle}</p>
                  </div>
                  <span className={`text-sm font-bold tabular-nums whitespace-nowrap ${tx.kind === 'INCOME' ? 'text-[#15803D]' : 'text-red-600'}`}>
                    {tx.kind === 'INCOME' ? `+${formatCurrency(tx.amount)}` : formatCurrency(tx.amount)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expense Modal */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingExpense ? t.editExpense : t.addExpense}</h3>
              <button type="button" onClick={() => setShowExpenseModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveExpense} className="space-y-3.5">
              {!editingExpense && savedExpenseCustomItems.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.reuseCustomItemLabel}</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = savedExpenseCustomItems.find((ci) => ci.id === e.target.value);
                      if (found) {
                        if (catMap.has(found.categoryId)) setCatId(found.categoryId);
                        if (found.defaultPrice > 0) setAmount(String(found.defaultPrice));
                        const lbl = language === 'hi' && found.nameHi ? found.nameHi : found.nameEn;
                        setDescription(found.notes ? `${lbl} (${found.notes})` : lbl);
                      }
                    }}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50"
                  >
                    <option value="">{t.selectCustomItemPlaceholder}</option>
                    {savedExpenseCustomItems.map((ci) => (
                      <option key={ci.id} value={ci.id}>
                        {language === 'hi' ? ci.nameHi : ci.nameEn} ({formatCurrency(ci.defaultPrice)} / {getUnitLabel(ci.unit, language)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.category}</label>
                <select value={catId} onChange={(e) => setCatId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm">
                  {expenseCategories.map((c) => <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.amount}</label>
                  <input type="number" step="any" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.date}</label>
                  <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.paymentMethod}</label>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm">
                  {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{getPaymentLabel(m, language)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.description}</label>
                <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowExpenseModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Item Modal */}
      {showCustomItemModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingCustomItem ? t.editCustomItem : t.addCustomItem}</h3>
              <button type="button" onClick={() => setShowCustomItemModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveCustomItem} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.itemTypeLabel}</label>
                <select
                  value={ciType}
                  onChange={(e) => {
                    const nextType = e.target.value as 'RATION' | 'EXPENSE';
                    setCiType(nextType);
                    const nextCats = nextType === 'EXPENSE' ? expenseCategories : rationCategories;
                    setCiCatId(nextCats[0]?.id || '');
                    if (!editingCustomItem) setCiUnit(nextType === 'RATION' ? 'kg' : 'piece');
                  }}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="RATION">{t.rationItemType}</option>
                  <option value="EXPENSE">{t.expenseItemType}</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.category}</label>
                <select
                  value={ciCatId}
                  onChange={(e) => setCiCatId(e.target.value)}
                  required
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  {modalCategoriesForItemType.map((c) => (
                    <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.itemNameEn}</label>
                <input
                  type="text"
                  required
                  value={ciNameEn}
                  onChange={(e) => setCiNameEn(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.itemNameHi}</label>
                <input
                  type="text"
                  value={ciNameHi}
                  onChange={(e) => setCiNameHi(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.defaultPriceLabel}</label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    required
                    value={ciPrice}
                    onChange={(e) => setCiPrice(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.unit}</label>
                  <input
                    type="text"
                    required
                    list="sgk-custom-units"
                    value={ciUnit}
                    onChange={(e) => setCiUnit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                  <datalist id="sgk-custom-units">
                    {UNIT_SUGGESTIONS.map((u) => <option key={u} value={u} />)}
                  </datalist>
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.notesOptional}</label>
                <input
                  type="text"
                  value={ciNotes}
                  onChange={(e) => setCiNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowCustomItemModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Income Modal */}
      {showIncomeModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editingIncome ? t.editIncome : t.addIncome}</h3>
              <button type="button" onClick={() => setShowIncomeModal(false)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <form onSubmit={handleSaveIncome} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.incomeSource}</label>
                <select value={catId} onChange={(e) => setCatId(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm">
                  {incomeCategories.map((c) => <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.amount}</label>
                  <input type="number" step="any" min="0.01" required value={amount} onChange={(e) => setAmount(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.date}</label>
                  <input type="date" required value={txDate} onChange={(e) => setTxDate(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.description}</label>
                <input type="text" value={description} onChange={(e) => setDescription(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowIncomeModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Custom Category Modal */}
      {customCatType && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.addCustomCategory}</h3>
            <form onSubmit={handleCreateCustomCategory} className="space-y-3">
              {subTab === 'CUSTOM_ITEMS' && (
                <select
                  value={customCatType}
                  onChange={(e) => setCustomCatType(e.target.value as 'RATION' | 'EXPENSE')}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  <option value="RATION">{t.rationItemType}</option>
                  <option value="EXPENSE">{t.expenseItemType}</option>
                </select>
              )}
              <input type="text" required placeholder={t.categoryNameEn} value={customEn} onChange={(e) => setCustomEn(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <input type="text" placeholder={t.categoryNameHi} value={customHi} onChange={(e) => setCustomHi(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCustomCatType(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Transaction Detail Modal */}
      {detailTx && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{t.transactionDetails}</h3>
              <button type="button" onClick={() => setDetailTx(null)}><X className="w-5 h-5 text-slate-400" /></button>
            </div>
            <div className="space-y-2.5 divide-y divide-slate-100">
              {detailTx.details.map(([k, v]) => (
                <div key={k} className="pt-2 flex justify-between gap-4 text-sm">
                  <span className="text-slate-500">{k}</span>
                  <span className="font-medium text-slate-900 text-right">{v}</span>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              {(role === 'OWNER' || role === 'ADMIN' || detailTx.addedByUserId === currentUserId) && (
                <>
                  {detailTx.rawExpense && (
                    <button
                      type="button"
                      onClick={() => { const r = detailTx.rawExpense!; setDetailTx(null); openEditExpense(r); }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                    >
                      {t.edit}
                    </button>
                  )}
                  {detailTx.rawIncome && (
                    <button
                      type="button"
                      onClick={() => { const r = detailTx.rawIncome!; setDetailTx(null); openEditIncome(r); }}
                      className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium"
                    >
                      {t.edit}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = detailTx;
                      setDetailTx(null);
                      setDeleteAction({
                        label: `${target.title} (${formatCurrency(target.amount)})`,
                        run: async () => {
                          const path = target.kind === 'EXPENSE' ? 'expenses' : target.kind === 'INCOME' ? 'income' : 'ration';
                          await apiFetch(`/api/families/${bundle.family.id}/${path}/${target.id}`, { method: 'DELETE' });
                          await onRefresh();
                        },
                      });
                    }}
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold"
                  >
                    {t.delete}
                  </button>
                </>
              )}
              <button type="button" onClick={() => setDetailTx(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.close}</button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation */}
      {deleteAction && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.deleteConfirmTitle}</h3>
            <p className="text-sm text-slate-600">{t.deleteConfirmMessage} ({deleteAction.label})</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDeleteAction(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
              <button
                type="button"
                onClick={async () => {
                  try { await deleteAction.run(); setDeleteAction(null); } catch (err) { onError((err as Error).message); }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold"
              >
                {t.delete}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

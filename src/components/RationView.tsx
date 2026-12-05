import React, { useEffect, useMemo, useState } from 'react';
import { Pencil, Plus, Search, ShoppingBasket, Trash2, X } from 'lucide-react';
import type { AppLanguage, CustomItem, FamilyBundle, RationTransaction } from '../types.ts';
import { getCategoryLabel, getUnitLabel, translations } from '../i18n/translations.ts';
import { apiFetch } from '../api/client.ts';
import { formatCurrency, formatDate, formatDateInputValue, parseDateInputValue } from '../utils/dateFormat.ts';

const RATION_UNITS = ['kg', 'gram', 'litre', 'packet', 'piece'];

interface RationViewProps {
  bundle: FamilyBundle;
  currentUserId: string;
  language: AppLanguage;
  openAddImmediately: boolean;
  prefillCustomItem?: CustomItem | null;
  onConsumeQuickAdd: () => void;
  onRefresh: () => Promise<void>;
  onError: (msg: string) => void;
}

export const RationView: React.FC<RationViewProps> = ({
  bundle,
  currentUserId,
  language,
  openAddImmediately,
  prefillCustomItem,
  onConsumeQuickAdd,
  onRefresh,
  onError,
}) => {
  const t = translations[language];
  const rationCategories = useMemo(
    () => bundle.categories.filter((c) => c.type === 'RATION'),
    [bundle.categories],
  );
  const catMap = useMemo(() => new Map(rationCategories.map((c) => [c.id, c])), [rationCategories]);

  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState<string>('ALL');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<RationTransaction | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RationTransaction | null>(null);

  // Form states
  const [productName, setProductName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState('kg');
  const [ratePerUnit, setRatePerUnit] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(formatDateInputValue(Date.now()));
  const [shopName, setShopName] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);

  const openNewForm = () => {
    setEditing(null);
    setProductName('');
    setCategoryId(rationCategories[0]?.id || '');
    setQuantity('');
    setUnit('kg');
    setRatePerUnit('');
    setPurchaseDate(formatDateInputValue(Date.now()));
    setShopName('');
    setNotes('');
    setShowModal(true);
  };

  const openEditForm = (item: RationTransaction) => {
    setEditing(item);
    setProductName(item.productName);
    setCategoryId(item.categoryId);
    setQuantity(String(item.quantity));
    setUnit(item.unit);
    setRatePerUnit(String(item.ratePerUnit));
    setPurchaseDate(formatDateInputValue(item.purchaseDate));
    setShopName(item.shopName);
    setNotes(item.notes);
    setShowModal(true);
  };

  const applyCustomItemToForm = (ci: CustomItem) => {
    setProductName(language === 'hi' && ci.nameHi ? ci.nameHi : ci.nameEn);
    if (catMap.has(ci.categoryId)) {
      setCategoryId(ci.categoryId);
    }
    if (RATION_UNITS.includes(ci.unit)) {
      setUnit(ci.unit);
    }
    setRatePerUnit(String(ci.defaultPrice));
    if (!quantity) setQuantity('1');
    if (ci.notes) setNotes(ci.notes);
  };

  useEffect(() => {
    if (prefillCustomItem) {
      openNewForm();
      applyCustomItemToForm(prefillCustomItem);
      onConsumeQuickAdd();
    } else if (openAddImmediately) {
      openNewForm();
      onConsumeQuickAdd();
    }
  }, [openAddImmediately, prefillCustomItem]);

  const savedRationCustomItems = useMemo(
    () => bundle.customItems.filter((ci) => ci.itemType === 'RATION'),
    [bundle.customItems],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return bundle.rationTransactions.filter((r) => {
      const matchCat = selectedCat === 'ALL' || r.categoryId === selectedCat;
      const matchSearch =
        !q ||
        r.productName.toLowerCase().includes(q) ||
        r.shopName.toLowerCase().includes(q) ||
        r.notes.toLowerCase().includes(q) ||
        r.addedByName.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [bundle.rationTransactions, search, selectedCat]);

  const totalSpent = filtered.reduce((s, r) => s + r.totalAmount, 0);
  const liveTotal = Math.round((Number(quantity) || 0) * (Number(ratePerUnit) || 0) * 100) / 100;
  const role = bundle.membership.role;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = {
        productName,
        categoryId,
        quantity: Number(quantity),
        unit,
        ratePerUnit: Number(ratePerUnit),
        purchaseDate: parseDateInputValue(purchaseDate),
        shopName,
        notes,
      };
      if (editing) {
        await apiFetch(`/api/families/${bundle.family.id}/ration/${editing.id}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiFetch(`/api/families/${bundle.family.id}/ration`, {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      setShowModal(false);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      await apiFetch(`/api/families/${bundle.family.id}/ration/${deleteTarget.id}`, { method: 'DELETE' });
      setDeleteTarget(null);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-[#0F294A]">{t.rationManagement}</h2>
          <p className="text-sm font-semibold text-[#15803D] tabular-nums">
            {t.totalAmount}: {formatCurrency(totalSpent)}
          </p>
        </div>
        <button
          type="button"
          onClick={openNewForm}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534] transition whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {t.addRation}
        </button>
      </div>

      {/* Search + Category filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t.searchPlaceholder}
            className="w-full pl-10 pr-8 py-2.5 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
          />
          {search && (
            <button type="button" onClick={() => setSearch('')} className="absolute right-3 top-3 text-slate-400">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
        <select
          value={selectedCat}
          onChange={(e) => setSelectedCat(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl bg-white border border-slate-200 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
        >
          <option value="ALL">{t.filterByCategory}</option>
          {rationCategories.map((c) => (
            <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
          ))}
        </select>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-3">
          <ShoppingBasket className="w-10 h-10 text-[#0F294A] mx-auto" />
          <h3 className="text-base font-bold text-slate-900">{t.emptyRationTitle}</h3>
          <p className="text-sm text-slate-500 max-w-md mx-auto">{t.emptyRationDesc}</p>
          <button
            type="button"
            onClick={openNewForm}
            className="px-4 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
          >
            {t.addRation}
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
          {filtered.map((item) => {
            const cat = catMap.get(item.categoryId);
            const catLbl = cat ? getCategoryLabel(cat, language) : item.categoryName;
            const unitLbl = getUnitLabel(item.unit, language);
            const canModify = role === 'OWNER' || role === 'ADMIN' || item.addedByUserId === currentUserId;
            return (
              <div key={item.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-base font-bold text-slate-900">{item.productName}</p>
                  <p className="text-xs text-slate-600 tabular-nums">
                    {catLbl} · {item.quantity} {unitLbl} × {formatCurrency(item.ratePerUnit)}
                  </p>
                  <p className="text-xs text-slate-500">
                    {formatDate(item.purchaseDate)} · {item.shopName} · {item.addedByName}
                    {item.notes ? ` · ${item.notes}` : ''}
                  </p>
                </div>
                <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                  <span className="text-base font-bold text-[#0F294A] tabular-nums">
                    {formatCurrency(item.totalAmount)}
                  </span>
                  {canModify && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditForm(item)}
                        className="p-2 rounded-lg text-slate-500 hover:text-[#0F294A] hover:bg-slate-100"
                        title={t.edit}
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50"
                        title={t.delete}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-slate-900">{editing ? t.editRation : t.addRation}</h3>
              <button type="button" onClick={() => setShowModal(false)} className="text-slate-400 hover:text-slate-700">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3.5">
              {!editing && savedRationCustomItems.length > 0 && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.reuseCustomItemLabel}</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const found = savedRationCustomItems.find((ci) => ci.id === e.target.value);
                      if (found) applyCustomItemToForm(found);
                    }}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm bg-slate-50"
                  >
                    <option value="">{t.selectCustomItemPlaceholder}</option>
                    {savedRationCustomItems.map((ci) => (
                      <option key={ci.id} value={ci.id}>
                        {language === 'hi' ? ci.nameHi : ci.nameEn} ({formatCurrency(ci.defaultPrice)} / {getUnitLabel(ci.unit, language)})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.productName}</label>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.category}</label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  {rationCategories.map((c) => (
                    <option key={c.id} value={c.id}>{getCategoryLabel(c, language)}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.quantity}</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.unit}</label>
                  <select
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  >
                    {RATION_UNITS.map((u) => (
                      <option key={u} value={u}>{getUnitLabel(u, language)}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.ratePerUnit}</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    value={ratePerUnit}
                    onChange={(e) => setRatePerUnit(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">{t.purchaseDate}</label>
                  <input
                    type="date"
                    required
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 flex items-center justify-between">
                <span className="text-sm font-medium text-emerald-900">{t.totalAmount}</span>
                <span className="text-lg font-bold text-[#15803D] tabular-nums">{formatCurrency(liveTotal)}</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.shopName}</label>
                <input
                  type="text"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.notesOptional}</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold hover:bg-[#166534]"
                >
                  {t.save}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirm */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.deleteConfirmTitle}</h3>
            <p className="text-sm text-slate-600">
              {t.deleteConfirmMessage} ({deleteTarget.productName} · {formatCurrency(deleteTarget.totalAmount)})
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700"
              >
                {t.cancel}
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={busy}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700"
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

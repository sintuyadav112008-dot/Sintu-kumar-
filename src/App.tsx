import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Bell, Download, Home, Receipt, ShoppingBasket, User as UserIcon, Wallet } from 'lucide-react';
import { apiFetch, getAuthToken, setAuthToken } from './api/client.ts';
import { AuthScreen, FamilyOnboardingView } from './components/AuthViews.tsx';
import { DashboardView } from './components/DashboardView.tsx';
import { ExpensesIncomeView, type ExpensesSubTab } from './components/ExpensesIncomeView.tsx';
import { ProfileFamilyView } from './components/ProfileFamilyView.tsx';
import { RationView } from './components/RationView.tsx';
import { ReportsBudgetView } from './components/ReportsBudgetView.tsx';
import { useOnlineStatus, usePWAInstall } from './hooks/usePWAInstall.ts';
import { translations } from './i18n/translations.ts';
import type {
  AppLanguage,
  CustomItem,
  FamilyBundle,
  FamilySummary,
  MainTab,
  MyJoinRequest,
  NotificationItem,
  User,
} from './types.ts';

export default function App() {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [families, setFamilies] = useState<FamilySummary[]>([]);
  const [myJoinRequests, setMyJoinRequests] = useState<MyJoinRequest[]>([]);
  const [myNotifications, setMyNotifications] = useState<NotificationItem[]>([]);
  const [activeFamilyId, setActiveFamilyId] = useState<string | null>(null);
  const [bundle, setBundle] = useState<FamilyBundle | null>(null);
  const [language, setLanguage] = useState<AppLanguage>('en');
  const [activeTab, setActiveTab] = useState<MainTab>('HOME');
  const [expensesSubTab, setExpensesSubTab] = useState<ExpensesSubTab>('HOUSEHOLD');
  const [quickAddRation, setQuickAddRation] = useState(false);
  const [prefillRationItem, setPrefillRationItem] = useState<CustomItem | null>(null);
  const [quickAddExpense, setQuickAddExpense] = useState(false);
  const [quickAddIncome, setQuickAddIncome] = useState(false);
  const [toast, setToast] = useState<{ type: 'error' | 'info'; text: string } | null>(null);

  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  const loadBundle = useCallback(async (fid: string) => {
    const data = await apiFetch<FamilyBundle>(`/api/families/${fid}/bundle`);
    setBundle(data);
    setActiveFamilyId(fid);
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const me = await apiFetch<{
        user: User | null;
        families: FamilySummary[];
        myJoinRequests?: MyJoinRequest[];
        myNotifications?: NotificationItem[];
      }>('/api/auth/me');
      if (!me.user) {
        setUser(null);
        setFamilies([]);
        setMyJoinRequests([]);
        setMyNotifications([]);
        setBundle(null);
        setActiveFamilyId(null);
        return;
      }
      setUser(me.user);
      setLanguage(me.user.languagePref === 'hi' ? 'hi' : 'en');
      setFamilies(me.families);
      setMyJoinRequests(me.myJoinRequests || []);
      setMyNotifications(me.myNotifications || []);
      const targetFid = me.families.find((f) => f.familyId === activeFamilyId)?.familyId ?? me.families[0]?.familyId ?? null;
      if (targetFid) {
        await loadBundle(targetFid);
      } else {
        setBundle(null);
        setActiveFamilyId(null);
      }
    } catch {
      setUser(null);
      setFamilies([]);
      setMyJoinRequests([]);
      setMyNotifications([]);
      setBundle(null);
      setActiveFamilyId(null);
    } finally {
      setBooting(false);
    }
  }, [activeFamilyId, loadBundle]);

  useEffect(() => {
    loadSession();
  }, []);

  // Real-time WebSocket synchronization for active family
  useEffect(() => {
    if (!user || !activeFamilyId) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAuthToken();
    const qs = new URLSearchParams({ familyId: activeFamilyId });
    if (token) qs.set('token', token);
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws?${qs.toString()}`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'family:updated' && msg.familyId === activeFamilyId) {
          loadBundle(activeFamilyId).catch(() => {});
        }
      } catch {
        // ignore malformed message
      }
    };

    return () => {
      ws.close();
    };
  }, [user, activeFamilyId, loadBundle]);

  // Real-time user-level WebSocket for join-request approval/rejection updates
  useEffect(() => {
    if (!user) return;
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = getAuthToken();
    const qs = new URLSearchParams({ mode: 'user' });
    if (token) qs.set('token', token);
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws?${qs.toString()}`);

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === 'user:join-request-updated') {
          loadSession().catch(() => {});
        }
      } catch {
        // ignore malformed message
      }
    };

    return () => {
      ws.close();
    };
  }, [user, loadSession]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 4000);
    return () => window.clearTimeout(id);
  }, [toast]);

  const handleLanguageChange = async (lang: AppLanguage) => {
    setLanguage(lang);
    if (user) {
      await apiFetch('/api/auth/language', {
        method: 'PUT',
        body: JSON.stringify({ language: lang }),
      }).catch(() => {});
    }
  };

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => {});
    setAuthToken(null);
    setUser(null);
    setFamilies([]);
    setMyJoinRequests([]);
    setMyNotifications([]);
    setBundle(null);
    setActiveFamilyId(null);
  };

  const t = translations[language];

  if (booting) {
    return (
      <div className="min-h-screen bg-[#F4F7FB] flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-3 border-[#0F294A] border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!user) {
    return (
      <AuthScreen
        language={language}
        onLanguageChange={(l) => setLanguage(l)}
        onAuthenticated={loadSession}
      />
    );
  }

  if (!bundle || !activeFamilyId) {
    return (
      <FamilyOnboardingView
        userName={user.name}
        language={language}
        myJoinRequests={myJoinRequests}
        myNotifications={myNotifications}
        onFamilyReady={async (fid) => {
          await loadSession();
          await loadBundle(fid);
        }}
        onRefreshSession={loadSession}
        onLogout={handleLogout}
      />
    );
  }

  const unreadCount = bundle.notifications.filter((n) => !n.isRead).length;
  const navItems: Array<{ id: MainTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'HOME', label: t.navHome, icon: Home },
    { id: 'RATION', label: t.navRation, icon: ShoppingBasket },
    { id: 'EXPENSES', label: t.navExpenses, icon: Receipt },
    { id: 'REPORTS', label: t.navReports, icon: BarChart3 },
    { id: 'PROFILE', label: t.navProfile, icon: UserIcon },
  ];

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#0F294A] text-white flex items-center justify-center shrink-0">
            <Wallet className="w-5 h-5" />
          </div>
          <span className="text-sm sm:text-base lg:text-lg font-bold text-[#0F294A] truncate">{t.appName}</span>
        </div>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`py-1 whitespace-nowrap shrink-0 transition-colors border-b-2 ${
                activeTab === item.id
                  ? 'text-[#0F294A] border-[#0F294A] font-semibold'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-2.5 shrink-0">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Install App
            </button>
          )}
          {!isInstalled && !isInstallable && isIOS && (
            <button
              type="button"
              onClick={() => setShowIOSGuide(true)}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 whitespace-nowrap shrink-0"
            >
              Install iOS
            </button>
          )}
          <button
            type="button"
            onClick={() => setActiveTab('PROFILE')}
            className="relative p-2 rounded-xl text-slate-600 hover:bg-slate-100"
            title={t.notifications}
          >
            <Bell className="w-5 h-5" />
            {unreadCount > 0 && (
              <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center tabular-nums">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Toast Banner */}
      {toast && (
        <div className="fixed top-20 right-4 z-50 max-w-sm">
          <div
            className={`rounded-xl px-4 py-3 text-sm font-medium shadow-md border ${
              toast.type === 'error'
                ? 'bg-red-50 border-red-200 text-red-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            {toast.text}
          </div>
        </div>
      )}

      {!isOnline && (
        <div className="bg-amber-500 text-white text-xs font-semibold text-center py-1.5 px-4">
          Offline Mode — Reconnecting when network returns.
        </div>
      )}

      {/* Main Content Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-6 pb-24 md:pb-8">
        <div className="mb-4 text-xs text-slate-500">
          {bundle.family.name} · {bundle.family.familyCode} · {user.name}
        </div>

        {activeTab === 'HOME' && (
          <DashboardView
            bundle={bundle}
            language={language}
            onQuickAddExpense={() => {
              setExpensesSubTab('HOUSEHOLD');
              setQuickAddExpense(true);
              setActiveTab('EXPENSES');
            }}
            onQuickAddRation={() => {
              setQuickAddRation(true);
              setActiveTab('RATION');
            }}
            onQuickAddIncome={() => {
              setExpensesSubTab('INCOME');
              setQuickAddIncome(true);
              setActiveTab('EXPENSES');
            }}
            onViewAllTransactions={() => {
              setExpensesSubTab('TRANSACTIONS');
              setActiveTab('EXPENSES');
            }}
          />
        )}

        {activeTab === 'RATION' && (
          <RationView
            bundle={bundle}
            currentUserId={user.id}
            language={language}
            openAddImmediately={quickAddRation}
            prefillCustomItem={prefillRationItem}
            onConsumeQuickAdd={() => {
              setQuickAddRation(false);
              setPrefillRationItem(null);
            }}
            onRefresh={() => loadBundle(activeFamilyId)}
            onError={(msg) => setToast({ type: 'error', text: msg })}
          />
        )}

        {activeTab === 'EXPENSES' && (
          <ExpensesIncomeView
            bundle={bundle}
            currentUserId={user.id}
            language={language}
            initialSubTab={expensesSubTab}
            openAddExpenseImmediately={quickAddExpense}
            openAddIncomeImmediately={quickAddIncome}
            onConsumeQuickTriggers={() => {
              setQuickAddExpense(false);
              setQuickAddIncome(false);
            }}
            onUseRationCustomItem={(item) => {
              setPrefillRationItem(item);
              setActiveTab('RATION');
            }}
            onRefresh={() => loadBundle(activeFamilyId)}
            onError={(msg) => setToast({ type: 'error', text: msg })}
          />
        )}

        {activeTab === 'REPORTS' && (
          <ReportsBudgetView
            bundle={bundle}
            language={language}
            onRefresh={() => loadBundle(activeFamilyId)}
            onError={(msg) => setToast({ type: 'error', text: msg })}
          />
        )}

        {activeTab === 'PROFILE' && (
          <ProfileFamilyView
            user={user}
            families={families}
            bundle={bundle}
            language={language}
            onLanguageChange={handleLanguageChange}
            onSwitchFamily={async (fid) => {
              await loadBundle(fid);
              await loadSession();
            }}
            onRefresh={async () => {
              await loadSession();
              await loadBundle(activeFamilyId);
            }}
            onLogout={handleLogout}
            onNotify={(msg) => setToast({ type: 'info', text: msg })}
            onError={(msg) => setToast({ type: 'error', text: msg })}
          />
        )}
      </main>

      {/* Mobile 5-Tab Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5 h-16">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                active ? 'text-[#0F294A] font-semibold' : 'text-slate-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate max-w-[64px]">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900">Install on iPhone / iPad</h3>
            <p className="text-sm text-slate-600">
              Tap the <strong>Share</strong> button in Safari and select <strong>Add to Home Screen</strong>.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold"
            >
              {t.close}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

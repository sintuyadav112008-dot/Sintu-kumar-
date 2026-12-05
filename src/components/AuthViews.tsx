import React, { useState } from 'react';
import { Wallet, Lock, Mail, Phone, User as UserIcon, Home, UserPlus, Eye, EyeOff, RefreshCw, Image as ImageIcon } from 'lucide-react';
import type { AppLanguage, MyJoinRequest, NotificationItem } from '../types.ts';
import { getNotifMessage, getNotifTitle, translations } from '../i18n/translations.ts';
import { apiFetch, setAuthToken } from '../api/client.ts';
import { formatDateTime } from '../utils/dateFormat.ts';

interface AuthViewsProps {
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => void;
  onAuthenticated: () => Promise<void>;
}

export const AuthScreen: React.FC<AuthViewsProps> = ({ language, onLanguageChange, onAuthenticated }) => {
  const t = translations[language];
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [profilePictureUrl, setProfilePictureUrl] = useState('');
  const [inviteCodeOnSignup, setInviteCodeOnSignup] = useState('');
  const [mobileConsent, setMobileConsent] = useState(false);
  const [resetCodeInput, setResetCodeInput] = useState('');
  const [generatedCode, setGeneratedCode] = useState<string | null>(null);
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      await onAuthenticated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ token: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name,
          email,
          mobile,
          password,
          languagePref: language,
          profilePictureUrl: profilePictureUrl.trim() || undefined,
          mobileConsent,
          inviteCode: inviteCodeOnSignup.trim() || undefined,
        }),
      });
      setAuthToken(res.token);
      await onAuthenticated();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ resetCode: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier }),
      });
      setGeneratedCode(res.resetCode);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ identifier, code: resetCodeInput, newPassword: password }),
      });
      setGeneratedCode(null);
      setResetCodeInput('');
      setPassword('');
      setMode('login');
      setStatus('Password reset successful. Please log in.');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col justify-center items-center p-4 sm:p-8">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-[#0F294A] text-white flex items-center justify-center shrink-0">
              <Wallet className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#0F294A] leading-tight">{t.appName}</h1>
              <p className="text-xs text-slate-500">{t.tagline}</p>
            </div>
          </div>
          <div className="inline-flex rounded-lg bg-white border border-slate-200 p-0.5 shrink-0">
            {(['en', 'hi'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onLanguageChange(lang)}
                className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  language === lang ? 'bg-[#0F294A] text-white' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {lang === 'en' ? 'EN' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'login' ? t.loginTitle : mode === 'signup' ? t.signUpTitle : generatedCode ? t.resetPasswordTitle : t.forgotPasswordTitle}
          </h2>

          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">
              {error}
            </div>
          )}
          {status && (
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3">
              {status}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.emailOrMobileLabel}</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.passwordLabel}</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass(!showPass)}
                    className="absolute right-3 top-3 text-slate-400 hover:text-slate-700"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => { setMode('forgot'); setError(null); setStatus(null); }}
                  className="text-xs font-semibold text-[#0F294A] hover:underline"
                >
                  {t.forgotPasswordLink}
                </button>
              </div>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#0F294A] text-white font-semibold text-sm hover:bg-[#1E3F6B] transition disabled:opacity-60"
              >
                {busy ? '...' : t.loginButton}
              </button>
              <button
                type="button"
                onClick={() => { setMode('signup'); setError(null); setStatus(null); }}
                className="w-full text-center text-sm font-medium text-[#0F294A] hover:underline pt-1"
              >
                {t.createAccountPrompt}
              </button>
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignup} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.nameLabel}</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.mobileLabel}</label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="tel"
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.emailLabel}</label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.passwordLabel}</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.confirmPasswordLabel}</label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.profilePictureUrlLabel}</label>
                <div className="relative">
                  <ImageIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="url"
                    placeholder="https://..."
                    value={profilePictureUrl}
                    onChange={(e) => setProfilePictureUrl(e.target.value)}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.optionalInviteOnSignupLabel}</label>
                <input
                  type="text"
                  placeholder="INV-XXXX-XXXX"
                  value={inviteCodeOnSignup}
                  onChange={(e) => setInviteCodeOnSignup(e.target.value.toUpperCase())}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]"
                />
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer pt-0.5">
                <input
                  type="checkbox"
                  checked={mobileConsent}
                  onChange={(e) => setMobileConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>{t.mobileConsentLabel}</span>
              </label>
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#15803D] text-white font-semibold text-sm hover:bg-[#166534] transition disabled:opacity-60"
              >
                {busy ? '...' : t.signUpButton}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setError(null); }}
                className="w-full text-center text-sm font-medium text-[#0F294A] hover:underline pt-1"
              >
                {t.alreadyHaveAccountPrompt}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={generatedCode ? handleResetPassword : handleRequestReset} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1.5">{t.emailOrMobileLabel}</label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                />
              </div>
              {generatedCode && (
                <>
                  <div className="rounded-xl bg-[#E6EEF8] text-[#0F294A] p-3.5">
                    <div className="text-xs font-medium">Reset Verification Code (valid 15 min)</div>
                    <div className="text-2xl font-bold tracking-widest tabular-nums mt-1">{generatedCode}</div>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">{t.resetCodeLabel}</label>
                    <input
                      type="text"
                      required
                      value={resetCodeInput}
                      onChange={(e) => setResetCodeInput(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">{t.newPasswordLabel}</label>
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
                    />
                  </div>
                </>
              )}
              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 rounded-xl bg-[#0F294A] text-white font-semibold text-sm hover:bg-[#1E3F6B] transition"
              >
                {generatedCode ? t.resetPasswordButton : t.sendResetCode}
              </button>
              <button
                type="button"
                onClick={() => { setMode('login'); setGeneratedCode(null); setError(null); }}
                className="w-full text-center text-sm font-medium text-slate-600 hover:text-slate-900"
              >
                {t.backToLogin}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

interface OnboardingProps {
  userName: string;
  language: AppLanguage;
  myJoinRequests: MyJoinRequest[];
  myNotifications: NotificationItem[];
  onFamilyReady: (familyId: string) => Promise<void>;
  onRefreshSession: () => Promise<void>;
  onLogout: () => Promise<void>;
}

export const FamilyOnboardingView: React.FC<OnboardingProps> = ({
  userName,
  language,
  myJoinRequests,
  myNotifications,
  onFamilyReady,
  onRefreshSession,
  onLogout,
}) => {
  const t = translations[language];
  const [familyName, setFamilyName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [shareMobileConsent, setShareMobileConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ family: { id: string } }>('/api/families', {
        method: 'POST',
        body: JSON.stringify({ name: familyName }),
      });
      await onFamilyReady(res.family.id);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ status: string; alreadyMember?: boolean; family?: { id: string } }>('/api/families/join', {
        method: 'POST',
        body: JSON.stringify({ inviteCode, shareMobileConsent }),
      });
      if (res.alreadyMember && res.family) {
        await onFamilyReady(res.family.id);
      } else {
        setInviteCode('');
        setInfo(t.requestSentInfo);
        await onRefreshSession();
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const getStatusLabel = (status: string) => {
    if (status === 'APPROVED') return t.requestStatusApproved;
    if (status === 'REJECTED') return t.requestStatusRejected;
    return t.requestStatusPending;
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex flex-col items-center justify-center p-4 sm:p-8">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-[#0F294A]">{t.setupFamilyTitle}</h1>
            <p className="text-sm text-slate-600">{userName}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-xl hover:bg-slate-50"
          >
            {t.logout}
          </button>
        </div>

        {error && (
          <div className="rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-3">{error}</div>
        )}
        {info && (
          <div className="rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm px-4 py-3">{info}</div>
        )}

        {(myJoinRequests.length > 0 || myNotifications.length > 0) && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-[#0F294A]">{t.myJoinRequestsTitle}</h2>
              <button
                type="button"
                onClick={onRefreshSession}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t.checkStatusButton}
              </button>
            </div>
            {myJoinRequests.length > 0 && (
              <div className="divide-y divide-slate-100">
                {myJoinRequests.map((jr) => (
                  <div key={jr.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {jr.familyName} ({jr.familyCode})
                      </p>
                      <p className="text-xs text-slate-500">
                        {t.inviteUsedLabel}: {jr.inviteCode} · {formatDateTime(jr.createdAt)}
                      </p>
                      {jr.decisionNote && <p className="text-xs text-slate-600 mt-0.5">{jr.decisionNote}</p>}
                    </div>
                    <span
                      className={`text-xs font-bold px-2.5 py-1 rounded-lg self-start sm:self-center ${
                        jr.status === 'APPROVED'
                          ? 'bg-emerald-50 text-[#15803D]'
                          : jr.status === 'REJECTED'
                          ? 'bg-red-50 text-red-700'
                          : 'bg-amber-50 text-amber-800'
                      }`}
                    >
                      {getStatusLabel(jr.status)}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {myNotifications.length > 0 && (
              <div className="border-t border-slate-100 pt-3 space-y-2">
                {myNotifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="text-xs text-slate-700 bg-slate-50 rounded-xl p-3">
                    <p className="font-bold text-slate-900">{getNotifTitle(n, language)}</p>
                    <p>{getNotifMessage(n, language)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#0F294A]">
              <Home className="w-5 h-5" />
              <h2 className="text-lg font-bold">{t.createFamilyTitle}</h2>
            </div>
            <p className="text-sm text-slate-600">{t.createFamilySubtitle}</p>
            <input
              type="text"
              required
              placeholder={t.familyNameLabel}
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#0F294A]"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#0F294A] text-white font-semibold text-sm hover:bg-[#1E3F6B] transition"
            >
              {t.createFamilyButton}
            </button>
          </form>

          <form onSubmit={handleJoin} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center gap-2.5 text-[#15803D]">
              <UserPlus className="w-5 h-5" />
              <h2 className="text-lg font-bold">{t.joinFamilyTitle}</h2>
            </div>
            <p className="text-sm text-slate-600">{t.joinFamilySubtitle}</p>
            <input
              type="text"
              required
              placeholder={t.inviteCodeLabel}
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-[#15803D]"
            />
            <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={shareMobileConsent}
                onChange={(e) => setShareMobileConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>{t.mobileConsentLabel}</span>
            </label>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 rounded-xl bg-[#15803D] text-white font-semibold text-sm hover:bg-[#166534] transition"
            >
              {t.joinFamilyButton}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

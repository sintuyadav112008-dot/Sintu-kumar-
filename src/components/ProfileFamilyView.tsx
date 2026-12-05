import React, { useMemo, useState } from 'react';
import {
  Bell,
  Check,
  Copy,
  Download,
  Languages,
  Lock,
  LogOut,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AppLanguage, FamilyBundle, FamilyMemberRow, FamilySummary, User } from '../types.ts';
import { getNotifMessage, getNotifTitle, getRoleLabel, translations } from '../i18n/translations.ts';
import { apiFetch } from '../api/client.ts';
import { formatCurrency, formatDateTime } from '../utils/dateFormat.ts';

interface ProfileFamilyViewProps {
  user: User;
  families: FamilySummary[];
  bundle: FamilyBundle;
  language: AppLanguage;
  onLanguageChange: (lang: AppLanguage) => Promise<void>;
  onSwitchFamily: (familyId: string) => Promise<void>;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
  onNotify: (msg: string) => void;
  onError: (msg: string) => void;
}

const AvatarCircle: React.FC<{ name: string; url: string | null | undefined; sizeClass?: string }> = ({
  name,
  url,
  sizeClass = 'w-11 h-11',
}) => {
  const [broken, setBroken] = useState(false);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('') || 'U';

  if (url && !broken) {
    return (
      <img
        src={url}
        alt={name}
        onError={() => setBroken(true)}
        className={`${sizeClass} rounded-full object-cover border border-slate-200 shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} rounded-full bg-[#E6EEF8] text-[#0F294A] font-bold text-sm flex items-center justify-center shrink-0`}
    >
      {initials}
    </div>
  );
};

export const ProfileFamilyView: React.FC<ProfileFamilyViewProps> = ({
  user,
  families,
  bundle,
  language,
  onLanguageChange,
  onSwitchFamily,
  onRefresh,
  onLogout,
  onNotify,
  onError,
}) => {
  const t = translations[language];
  const role = bundle.membership.role;
  const isOwnerOrAdmin = role === 'OWNER' || role === 'ADMIN';
  const isOwner = role === 'OWNER';

  const [inviteContact, setInviteContact] = useState('');
  const [inviteRole, setInviteRole] = useState<'MEMBER' | 'ADMIN'>('MEMBER');
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showSwitchModal, setShowSwitchModal] = useState(false);
  const [newFamName, setNewFamName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinConsent, setJoinConsent] = useState(user.mobileConsent);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [oldPass, setOldPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [profileName, setProfileName] = useState(user.name);
  const [profilePhoto, setProfilePhoto] = useState(user.profilePictureUrl || '');
  const [profileConsent, setProfileConsent] = useState(user.mobileConsent);
  const [removeTarget, setRemoveTarget] = useState<FamilyMemberRow | null>(null);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  const memberSpending = useMemo(() => {
    const map = new Map<string, number>();
    for (const e of bundle.expenses) map.set(e.addedByUserId, (map.get(e.addedByUserId) ?? 0) + e.amount);
    for (const r of bundle.rationTransactions) map.set(r.addedByUserId, (map.get(r.addedByUserId) ?? 0) + r.totalAmount);
    return map;
  }, [bundle.expenses, bundle.rationTransactions]);

  const memberContrib = useMemo(() => {
    const map = new Map<string, number>();
    for (const i of bundle.incomes) map.set(i.addedByUserId, (map.get(i.addedByUserId) ?? 0) + i.amount);
    return map;
  }, [bundle.incomes]);

  const pendingJoinReqs = useMemo(() => bundle.joinRequests.filter((r) => r.status === 'PENDING'), [bundle.joinRequests]);
  const approvedJoinReqs = useMemo(() => bundle.joinRequests.filter((r) => r.status === 'APPROVED'), [bundle.joinRequests]);
  const rejectedJoinReqs = useMemo(() => bundle.joinRequests.filter((r) => r.status === 'REJECTED'), [bundle.joinRequests]);
  const recentlyJoined = useMemo(
    () => [...bundle.members].sort((a, b) => b.joinedAt - a.joinedAt).slice(0, 5),
    [bundle.members],
  );

  const copyText = (txt: string) => {
    navigator.clipboard?.writeText(txt).catch(() => {});
    onNotify(`Copied: ${txt}`);
  };

  const handleGenerateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const inv = await apiFetch<{ inviteCode: string }>(`/api/families/${bundle.family.id}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ role: inviteRole, invitedContact: inviteContact }),
      });
      setShowInviteModal(false);
      setInviteContact('');
      onNotify(`Invite code: ${inv.inviteCode}`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleApproveRequest = async (reqId: string, applicantName: string) => {
    setBusyReqId(reqId);
    try {
      await apiFetch(`/api/families/${bundle.family.id}/join-requests/${reqId}/approve`, {
        method: 'POST',
        body: '{}',
      });
      onNotify(`${t.requestStatusApproved}: ${applicantName}`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyReqId(null);
    }
  };

  const handleRejectRequest = async (reqId: string, applicantName: string) => {
    setBusyReqId(reqId);
    try {
      await apiFetch(`/api/families/${bundle.family.id}/join-requests/${reqId}/reject`, {
        method: 'POST',
        body: JSON.stringify({}),
      });
      onNotify(`${t.requestStatusRejected}: ${applicantName}`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    } finally {
      setBusyReqId(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: profileName,
          profilePictureUrl: profilePhoto.trim() || null,
          mobileConsent: profileConsent,
        }),
      });
      setShowEditProfile(false);
      onNotify('Profile updated.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleDownloadBackup = async () => {
    try {
      const data = await apiFetch<Record<string, unknown>>(`/api/families/${bundle.family.id}/backup`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `smart_ghar_kharcha_${bundle.family.familyCode}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Backup exported.');
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
  };

  const handleRestoreFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const res = await apiFetch<{ restored: number }>(`/api/families/${bundle.family.id}/restore`, {
        method: 'POST',
        body: JSON.stringify(parsed),
      });
      onNotify(`Restored ${res.restored} records.`);
      await onRefresh();
    } catch (err) {
      onError((err as Error).message);
    }
    e.target.value = '';
  };

  const pendingInvites = bundle.invitations.filter((i) => i.status === 'PENDING');

  return (
    <div className="space-y-6">
      {/* User Header + Language */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white border border-slate-200 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <AvatarCircle name={user.name} url={user.profilePictureUrl} sizeClass="w-12 h-12" />
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-[#0F294A] truncate">{user.name}</h2>
              <p className="text-sm text-slate-600 truncate">{[user.mobile, user.email].filter(Boolean).join(' · ')}</p>
              <p className="text-xs font-semibold text-[#15803D] mt-0.5">
                {getRoleLabel(role, language)} · {bundle.family.name}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setProfileName(user.name);
                setProfilePhoto(user.profilePictureUrl || '');
                setProfileConsent(user.mobileConsent);
                setShowEditProfile(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Pencil className="w-4 h-4" />
              {t.editProfileButton}
            </button>
            <button
              type="button"
              onClick={() => setShowPasswordModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              <Lock className="w-4 h-4" />
              {t.changePassword}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-sm font-medium text-red-700 hover:bg-red-50"
            >
              <LogOut className="w-4 h-4" />
              {t.logout}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-[#0F294A]">
            <Languages className="w-5 h-5" />
            <span className="text-sm font-bold">{t.languageSettings}</span>
          </div>
          <div className="inline-flex rounded-lg border border-slate-200 p-0.5">
            {(['en', 'hi'] as const).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onLanguageChange(lang)}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                  language === lang ? 'bg-[#0F294A] text-white' : 'text-slate-600'
                }`}
              >
                {lang === 'en' ? 'English' : 'हिन्दी'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Admin Notification Dashboard & New Family Join Requests (Owner/Admin only) */}
      {isOwnerOrAdmin && (
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#0F294A]" />
              <h3 className="text-lg font-bold text-[#0F294A]">{t.adminPanelTitle}</h3>
            </div>
            {pendingJoinReqs.length > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs font-bold tabular-nums">
                {pendingJoinReqs.length} {t.requestStatusPending}
              </span>
            )}
          </div>

          {/* 4 Admin Summary Metrics */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
              <p className="text-xs text-slate-500">{t.totalRegisteredMembers}</p>
              <p className="text-2xl font-bold text-[#0F294A] tabular-nums mt-1">{bundle.members.length}</p>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200 p-3.5">
              <p className="text-xs text-amber-800">{t.pendingRequestsCount}</p>
              <p className="text-2xl font-bold text-amber-900 tabular-nums mt-1">{pendingJoinReqs.length}</p>
            </div>
            <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3.5">
              <p className="text-xs text-[#15803D]">{t.approvedMembersCount}</p>
              <p className="text-2xl font-bold text-[#15803D] tabular-nums mt-1">{approvedJoinReqs.length}</p>
            </div>
            <div className="rounded-xl bg-red-50/70 border border-red-200 p-3.5">
              <p className="text-xs text-red-700">{t.rejectedRequestsCount}</p>
              <p className="text-2xl font-bold text-red-700 tabular-nums mt-1">{rejectedJoinReqs.length}</p>
            </div>
          </div>

          {/* New Family Join Requests */}
          <div className="space-y-3">
            <h4 className="text-sm font-bold text-slate-900">{t.newJoinRequestsTitle}</h4>
            {bundle.joinRequests.length === 0 ? (
              <p className="text-sm text-slate-500 bg-slate-50 rounded-xl p-4 text-center">{t.noJoinRequests}</p>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
                {bundle.joinRequests.map((jr) => {
                  const statusLabel =
                    jr.status === 'APPROVED'
                      ? t.requestStatusApproved
                      : jr.status === 'REJECTED'
                      ? t.requestStatusRejected
                      : t.requestStatusPending;
                  return (
                    <div key={jr.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex items-start gap-3 min-w-0">
                        <AvatarCircle name={jr.applicantName} url={jr.profilePictureUrl} />
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-sm font-bold text-slate-900">{jr.applicantName}</p>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-md ${
                                jr.status === 'APPROVED'
                                  ? 'bg-emerald-50 text-[#15803D]'
                                  : jr.status === 'REJECTED'
                                  ? 'bg-red-50 text-red-700'
                                  : 'bg-amber-50 text-amber-800'
                              }`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {jr.applicantEmail || '—'} ·{' '}
                            {jr.mobileConsented && jr.applicantMobile ? jr.applicantMobile : t.mobileNotShared}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {t.registeredAtLabel}: {formatDateTime(jr.createdAt)} · {t.inviteUsedLabel}:{' '}
                            <span className="font-semibold text-slate-700">{jr.inviteCode}</span>
                            {jr.assignedMemberId ? ` · ID: ${jr.assignedMemberId.slice(0, 8).toUpperCase()}` : ''}
                          </p>
                        </div>
                      </div>
                      {jr.status === 'PENDING' && (
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            disabled={busyReqId === jr.id}
                            onClick={() => handleApproveRequest(jr.id, jr.applicantName)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534] disabled:opacity-60"
                          >
                            <Check className="w-4 h-4" />
                            {t.approveRequest}
                          </button>
                          <button
                            type="button"
                            disabled={busyReqId === jr.id}
                            onClick={() => handleRejectRequest(jr.id, jr.applicantName)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60"
                          >
                            <X className="w-4 h-4" />
                            {t.rejectRequest}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Recently Joined Members */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.recentlyJoinedMembers}</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {recentlyJoined.map((m) => (
                <div key={m.userId} className="rounded-xl border border-slate-200 p-3 flex items-center gap-3">
                  <AvatarCircle name={m.name} url={m.profilePictureUrl} sizeClass="w-9 h-9" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 truncate">{m.name}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {getRoleLabel(m.role, language)} · ID {m.memberId.slice(0, 8).toUpperCase()}
                    </p>
                    <p className="text-[11px] text-slate-400">{formatDateTime(m.joinedAt)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Family Management */}
      <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Users className="w-5 h-5 text-[#0F294A]" />
            <h3 className="text-lg font-bold text-slate-900">{t.familyManagement}</h3>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowSwitchModal(true)}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              {t.switchFamily}
            </button>
            {isOwnerOrAdmin && (
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#15803D] text-white text-xs font-semibold hover:bg-[#166534]"
              >
                <UserPlus className="w-4 h-4" />
                {t.inviteMember}
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between gap-4">
          <div>
            <p className="text-xs text-slate-500">{t.familyIdLabel}</p>
            <p className="text-lg font-bold text-[#0F294A] tabular-nums">{bundle.family.familyCode}</p>
          </div>
          <button
            type="button"
            onClick={() => copyText(bundle.family.familyCode)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700"
          >
            <Copy className="w-3.5 h-3.5" />
            {t.copyCode}
          </button>
        </div>

        {isOwnerOrAdmin && pendingInvites.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.activeInvites}</h4>
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {pendingInvites.map((inv) => (
                <div key={inv.id} className="px-4 py-2.5 flex items-center justify-between gap-4 text-sm">
                  <div>
                    <span className="font-bold text-[#0F294A] tabular-nums">{inv.inviteCode}</span>
                    <span className="text-xs text-slate-500 ml-2">
                      {getRoleLabel(inv.role, language)}{inv.invitedContact ? ` · ${inv.invitedContact}` : ''}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => copyText(inv.inviteCode)} className="text-xs font-semibold text-[#0F294A] hover:underline">
                      {t.copyCode}
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/families/${bundle.family.id}/invitations/${inv.id}`, { method: 'DELETE' });
                        await onRefresh();
                      }}
                      className="text-xs font-semibold text-red-600 hover:underline"
                    >
                      {t.delete}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2">
          <h4 className="text-xs font-bold text-slate-500 uppercase tracking-wider">{t.familyMembers}</h4>
          <div className="divide-y divide-slate-100">
            {bundle.members.map((m) => {
              const spent = memberSpending.get(m.userId) ?? 0;
              const contrib = memberContrib.get(m.userId) ?? 0;
              return (
                <div key={m.userId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <AvatarCircle name={m.name} url={m.profilePictureUrl} sizeClass="w-9 h-9" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {m.name} <span className="text-xs font-medium text-[#0F294A] ml-1.5">· {getRoleLabel(m.role, language)}</span>
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {t.spentLabel}: {formatCurrency(spent)} · {t.contributedLabel}: {formatCurrency(contrib)}
                        {m.mobile ? ` · ${m.mobile}` : ''}
                      </p>
                    </div>
                  </div>
                  {isOwnerOrAdmin && m.role !== 'OWNER' && m.userId !== user.id && (
                    <div className="flex items-center gap-2">
                      {isOwner && (
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const nextRole = m.role === 'ADMIN' ? 'MEMBER' : 'ADMIN';
                              await apiFetch(`/api/families/${bundle.family.id}/members/${m.userId}/role`, {
                                method: 'PATCH',
                                body: JSON.stringify({ role: nextRole }),
                              });
                              await onRefresh();
                            } catch (err) {
                              onError((err as Error).message);
                            }
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700"
                        >
                          {m.role === 'ADMIN' ? '→ Member' : '→ Admin'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(m)}
                        className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                        title={t.removeMember}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Notifications + Backup + Activity History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#0F294A]" />
              <h3 className="text-base font-bold text-slate-900">{t.notifications}</h3>
            </div>
            {bundle.notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={async () => {
                  await apiFetch(`/api/families/${bundle.family.id}/notifications/read-all`, { method: 'POST', body: '{}' });
                  await onRefresh();
                }}
                className="text-xs font-semibold text-[#0F294A] hover:underline"
              >
                {t.markAllRead}
              </button>
            )}
          </div>
          {bundle.notifications.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">{t.noNotifications}</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {bundle.notifications.slice(0, 15).map((n) => (
                <div key={n.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div>
                    <p className={`text-sm ${n.isRead ? 'text-slate-700' : 'font-bold text-slate-900'}`}>{getNotifTitle(n, language)}</p>
                    <p className="text-xs text-slate-600">{getNotifMessage(n, language)}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{formatDateTime(n.createdAt)}</p>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiFetch(`/api/families/${bundle.family.id}/notifications/${n.id}/read`, { method: 'POST', body: '{}' });
                        await onRefresh();
                      }}
                      className="text-xs font-semibold text-[#15803D] shrink-0"
                    >
                      ✓
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="space-y-6">
          {isOwnerOrAdmin && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900">{t.backupAndRestore}</h3>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={handleDownloadBackup}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold"
                >
                  <Download className="w-4 h-4" />
                  {t.exportBackup}
                </button>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4" />
                  {t.restoreBackup}
                  <input type="file" accept="application/json" onChange={handleRestoreFile} className="hidden" />
                </label>
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
            <h3 className="text-base font-bold text-slate-900">{t.activityHistory}</h3>
            <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {bundle.auditLogs.slice(0, 15).map((log) => (
                <div key={log.id} className="py-2 text-xs">
                  <p className="font-semibold text-slate-800">{log.actorName} · {log.action} {log.entityType}</p>
                  <p className="text-slate-600">{log.details}</p>
                  <p className="text-slate-400">{formatDateTime(log.createdAt)}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Profile Modal */}
      {showEditProfile && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.editProfileButton}</h3>
            <form onSubmit={handleSaveProfile} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.nameLabel}</label>
                <input type="text" required value={profileName} onChange={(e) => setProfileName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">{t.profilePictureUrlLabel}</label>
                <input type="url" placeholder="https://..." value={profilePhoto} onChange={(e) => setProfilePhoto(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={profileConsent} onChange={(e) => setProfileConsent(e.target.checked)} className="mt-0.5" />
                <span>{t.mobileConsentLabel}</span>
              </label>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowEditProfile(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Invite Modal */}
      {showInviteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.inviteMember}</h3>
            <form onSubmit={handleGenerateInvite} className="space-y-3.5">
              <input
                type="text"
                placeholder={t.invitedContactOptional}
                value={inviteContact}
                onChange={(e) => setInviteContact(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm"
              />
              {isOwner && (
                <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value as 'MEMBER' | 'ADMIN')} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm">
                  <option value="MEMBER">Member</option>
                  <option value="ADMIN">Admin</option>
                </select>
              )}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowInviteModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold">{t.generateInvite}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Switch/Create/Join Family Modal */}
      {showSwitchModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.switchFamily}</h3>
            <div className="space-y-2">
              {families.map((f) => (
                <button
                  key={f.familyId}
                  type="button"
                  onClick={async () => { await onSwitchFamily(f.familyId); setShowSwitchModal(false); }}
                  className="w-full text-left px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium hover:bg-slate-50"
                >
                  {f.familyName} ({f.familyCode}) · {f.role}
                </button>
              ))}
            </div>
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <input type="text" placeholder={t.familyNameLabel} value={newFamName} onChange={(e) => setNewFamName(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch<{ family: { id: string } }>('/api/families', { method: 'POST', body: JSON.stringify({ name: newFamName }) });
                    setNewFamName('');
                    setShowSwitchModal(false);
                    await onSwitchFamily(res.family.id);
                  } catch (err) { onError((err as Error).message); }
                }}
                className="w-full py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold"
              >
                {t.createFamilyButton}
              </button>
            </div>
            <div className="border-t border-slate-200 pt-3 space-y-2">
              <input type="text" placeholder={t.inviteCodeLabel} value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <label className="flex items-start gap-2 text-xs text-slate-600 cursor-pointer">
                <input type="checkbox" checked={joinConsent} onChange={(e) => setJoinConsent(e.target.checked)} className="mt-0.5" />
                <span>{t.mobileConsentLabel}</span>
              </label>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await apiFetch<{ status: string; alreadyMember?: boolean; family?: { id: string } }>('/api/families/join', {
                      method: 'POST',
                      body: JSON.stringify({ inviteCode: joinCode, shareMobileConsent: joinConsent }),
                    });
                    setJoinCode('');
                    setShowSwitchModal(false);
                    if (res.alreadyMember && res.family) {
                      await onSwitchFamily(res.family.id);
                    } else {
                      onNotify(t.requestSentInfo);
                      await onRefresh();
                    }
                  } catch (err) { onError((err as Error).message); }
                }}
                className="w-full py-2 rounded-xl bg-[#15803D] text-white text-sm font-semibold"
              >
                {t.joinFamilyButton}
              </button>
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setShowSwitchModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.close}</button>
            </div>
          </div>
        </div>
      )}

      {/* Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.changePassword}</h3>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await apiFetch('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ oldPassword: oldPass, newPassword: newPass }) });
                  setShowPasswordModal(false);
                  setOldPass('');
                  setNewPass('');
                  onNotify('Password updated.');
                } catch (err) { onError((err as Error).message); }
              }}
              className="space-y-3"
            >
              <input type="password" required placeholder={t.oldPassword} value={oldPass} onChange={(e) => setOldPass(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <input type="password" required minLength={6} placeholder={t.newPasswordLabel} value={newPass} onChange={(e) => setNewPass(e.target.value)} className="w-full px-3.5 py-2 rounded-xl border border-slate-200 text-sm" />
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setShowPasswordModal(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
                <button type="submit" className="px-5 py-2 rounded-xl bg-[#0F294A] text-white text-sm font-semibold">{t.save}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Member Confirmation */}
      {removeTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl w-full max-w-sm p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">{t.removeMember}</h3>
            <p className="text-sm text-slate-600">{t.removeMemberConfirm} ({removeTarget.name})</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setRemoveTarget(null)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm">{t.cancel}</button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    await apiFetch(`/api/families/${bundle.family.id}/members/${removeTarget.userId}`, { method: 'DELETE' });
                    setRemoveTarget(null);
                    await onRefresh();
                  } catch (err) { onError((err as Error).message); }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-sm font-semibold"
              >
                {t.removeMember}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

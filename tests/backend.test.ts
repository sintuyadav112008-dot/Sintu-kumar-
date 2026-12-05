import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { WebSocket } from 'ws';
import { createAppServer } from '../server.ts';

async function startTestServer() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sgk-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const ctx = createAppServer(dbPath);
  await new Promise<void>((resolve) => {
    ctx.server.listen(0, '127.0.0.1', () => resolve());
  });
  const port = (ctx.server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}`;
  return {
    ...ctx,
    baseUrl,
    wsBase,
    cleanup: async () => {
      await new Promise<void>((resolve) => ctx.server.close(() => resolve()));
      ctx.db.close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}

async function api(
  baseUrl: string,
  route: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const headers: Record<string, string> = {
    'X-Requested-With': 'SmartGharKharcha',
  };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${route}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

test('Smart Ghar Kharcha end-to-end backend, approval workflow, custom items, RBAC, isolation, WS sync, and backup/restore', async () => {
  const srv = await startTestServer();
  try {
    // 1. Register Owner (Sintu) with email & mobile, verify hashed password (not plaintext)
    const regOwner = await api(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Sintu Kumar',
        email: 'sintu@example.com',
        mobile: '9876543210',
        password: 'password123',
        languagePref: 'en',
        mobileConsent: true,
      },
    });
    assert.equal(regOwner.status, 201);
    const ownerToken = regOwner.data.token as string;
    const ownerId = regOwner.data.user.id as string;
    assert.ok(ownerToken);

    const dbUserRow = srv.db.prepare('SELECT passwordHash, passwordSalt FROM users WHERE id = ?').get(ownerId) as {
      passwordHash: string;
      passwordSalt: string;
    };
    assert.ok(dbUserRow.passwordHash);
    assert.ok(dbUserRow.passwordSalt);
    assert.notEqual(dbUserRow.passwordHash, 'password123');

    // Wrong password rejected, valid login via mobile works
    const badLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: '9876543210', password: 'wrongpass' },
    });
    assert.equal(badLogin.status, 400);

    const mobileLogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: '9876543210', password: 'password123' },
    });
    assert.equal(mobileLogin.status, 200);

    // Forgot & reset password + language + profile update
    const forgot = await api(srv.baseUrl, '/api/auth/forgot-password', {
      method: 'POST',
      body: { identifier: 'sintu@example.com' },
    });
    assert.equal(forgot.status, 200);
    assert.equal(String(forgot.data.resetCode).length, 6);

    const reset = await api(srv.baseUrl, '/api/auth/reset-password', {
      method: 'POST',
      body: { identifier: 'sintu@example.com', code: forgot.data.resetCode, newPassword: 'newpassword123' },
    });
    assert.equal(reset.status, 200);

    const relogin = await api(srv.baseUrl, '/api/auth/login', {
      method: 'POST',
      body: { identifier: 'sintu@example.com', password: 'newpassword123' },
    });
    assert.equal(relogin.status, 200);

    const langRes = await api(srv.baseUrl, '/api/auth/language', {
      method: 'PUT',
      token: ownerToken,
      body: { language: 'hi' },
    });
    assert.equal(langRes.status, 200);
    assert.equal(langRes.data.languagePref, 'hi');

    // 2. Owner creates family -> verify 33 default categories
    const famRes = await api(srv.baseUrl, '/api/families', {
      method: 'POST',
      token: ownerToken,
      body: { name: 'Sintu & Prashant Home' },
    });
    assert.equal(famRes.status, 201);
    const familyId = famRes.data.family.id as string;

    const bundleOwner = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: ownerToken });
    assert.equal(bundleOwner.status, 200);
    assert.equal(bundleOwner.data.categories.length, 33);

    // Connect WebSocket for owner to observe real-time family updates
    const wsEvents: Array<{ type: string; entity?: string }> = [];
    const ws = new WebSocket(`${srv.wsBase}/ws?familyId=${familyId}&token=${encodeURIComponent(ownerToken)}`);
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    ws.on('message', (raw) => {
      wsEvents.push(JSON.parse(raw.toString()));
    });

    // 3. Invite Prashant, register with inviteCode + mobileConsent, verify PENDING join request & approval workflow
    const inviteRes = await api(srv.baseUrl, `/api/families/${familyId}/invitations`, {
      method: 'POST',
      token: ownerToken,
      body: { invitedContact: 'prashant@example.com', role: 'MEMBER' },
    });
    assert.equal(inviteRes.status, 201);
    const inviteCode = inviteRes.data.inviteCode as string;

    const regMember = await api(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Prashant',
        email: 'prashant@example.com',
        mobile: '9123456780',
        password: 'memberpass1',
        profilePictureUrl: 'https://example.com/prashant.png',
        mobileConsent: true,
        inviteCode,
      },
    });
    assert.equal(regMember.status, 201);
    const memberToken = regMember.data.token as string;
    const memberId = regMember.data.user.id as string;
    assert.equal(regMember.data.joinResult.joinRequest.status, 'PENDING');

    // User WebSocket to receive real-time approval notification
    const userWsEvents: Array<{ type: string; status?: string }> = [];
    const userWs = new WebSocket(`${srv.wsBase}/ws?mode=user&token=${encodeURIComponent(memberToken)}`);
    await new Promise<void>((resolve, reject) => {
      userWs.once('open', () => resolve());
      userWs.once('error', reject);
    });
    userWs.on('message', (raw) => {
      userWsEvents.push(JSON.parse(raw.toString()));
    });

    // Before approval: Prashant MUST NOT have access to family bundle (403)
    const prematureBundle = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: memberToken });
    assert.equal(prematureBundle.status, 403);

    // Owner sees pending join request with consented mobile & photo + NEW_JOIN_REQUEST notification
    const jrListRes = await api(srv.baseUrl, `/api/families/${familyId}/join-requests`, { token: ownerToken });
    assert.equal(jrListRes.status, 200);
    assert.equal(jrListRes.data.joinRequests.length, 1);
    const prashantReq = jrListRes.data.joinRequests[0];
    assert.equal(prashantReq.status, 'PENDING');
    assert.equal(prashantReq.applicantMobile, '9123456780');
    assert.equal(prashantReq.profilePictureUrl, 'https://example.com/prashant.png');

    await new Promise((r) => setTimeout(r, 80));
    assert.ok(wsEvents.some((e) => e.type === 'family:updated' && e.entity === 'joinRequest'));

    // Owner approves Prashant -> now Prashant gets 200 on family bundle as MEMBER
    const approveRes = await api(srv.baseUrl, `/api/families/${familyId}/join-requests/${prashantReq.id}/approve`, {
      method: 'POST',
      token: ownerToken,
      body: {},
    });
    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.data.joinRequest.status, 'APPROVED');
    assert.ok(approveRes.data.memberId);

    await new Promise((r) => setTimeout(r, 100));
    assert.ok(wsEvents.some((e) => e.type === 'family:updated' && e.entity === 'member'));
    assert.ok(userWsEvents.some((e) => e.type === 'user:join-request-updated' && e.status === 'APPROVED'));
    userWs.close();

    // Verify Prashant (MEMBER) has access to bundle, but CANNOT see joinRequests or NEW_JOIN_REQUEST notifications
    const bundleMember = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: memberToken });
    assert.equal(bundleMember.status, 200);
    assert.equal(bundleMember.data.membership.role, 'MEMBER');
    assert.equal(bundleMember.data.joinRequests.length, 0);
    assert.ok(
      !(bundleMember.data.notifications as Array<{ type: string }>).some((n) => n.type === 'NEW_JOIN_REQUEST'),
    );

    // Member cannot access admin join-requests endpoint (403)
    const memberJrTry = await api(srv.baseUrl, `/api/families/${familyId}/join-requests`, { token: memberToken });
    assert.equal(memberJrTry.status, 403);

    // Reject workflow + Mobile Consent privacy (applicant has mobileConsent: false -> applicantMobile is null)
    const invite2 = await api(srv.baseUrl, `/api/families/${familyId}/invitations`, {
      method: 'POST',
      token: ownerToken,
      body: { invitedContact: 'guest@example.com', role: 'MEMBER' },
    });
    const regGuest = await api(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Guest User', mobile: '9988776655', password: 'guestpass1', mobileConsent: false },
    });
    assert.equal(regGuest.status, 201);
    const guestToken = regGuest.data.token as string;
    const guestJoin = await api(srv.baseUrl, '/api/families/join', {
      method: 'POST',
      token: guestToken,
      body: { inviteCode: invite2.data.inviteCode, shareMobileConsent: false },
    });
    assert.equal(guestJoin.status, 201);
    assert.equal(guestJoin.data.joinRequest.applicantMobile, null);

    // Member cannot approve/reject (403)
    const memberRejectTry = await api(
      srv.baseUrl,
      `/api/families/${familyId}/join-requests/${guestJoin.data.joinRequest.id}/reject`,
      { method: 'POST', token: memberToken, body: {} },
    );
    assert.equal(memberRejectTry.status, 403);

    // Owner rejects guest -> still denied access (403) & applicant gets JOIN_REJECTED notification
    const ownerReject = await api(
      srv.baseUrl,
      `/api/families/${familyId}/join-requests/${guestJoin.data.joinRequest.id}/reject`,
      { method: 'POST', token: ownerToken, body: { reason: 'Not verified' } },
    );
    assert.equal(ownerReject.status, 200);
    assert.equal(ownerReject.data.joinRequest.status, 'REJECTED');
    const guestBundleTry = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: guestToken });
    assert.equal(guestBundleTry.status, 403);
    const guestMe = await api(srv.baseUrl, '/api/auth/me', { token: guestToken });
    assert.ok((guestMe.data.myNotifications as Array<{ type: string }>).some((n) => n.type === 'JOIN_REJECTED'));

    // 4. Family Isolation check with Outsider in another family
    const regOutsider = await api(srv.baseUrl, '/api/auth/register', {
      method: 'POST',
      body: { name: 'Outsider', email: 'outsider@example.com', password: 'outsiderpass1' },
    });
    const outsiderToken = regOutsider.data.token as string;
    await api(srv.baseUrl, '/api/families', {
      method: 'POST',
      token: outsiderToken,
      body: { name: 'Other Household' },
    });

    const outsiderRead = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: outsiderToken });
    assert.equal(outsiderRead.status, 403);
    const outsiderBackup = await api(srv.baseUrl, `/api/families/${familyId}/backup`, { token: outsiderToken });
    assert.equal(outsiderBackup.status, 403);

    // 5. Unlimited Custom Items CRUD, RBAC & Isolation
    const categories = bundleOwner.data.categories as Array<{ id: string; type: string; key: string }>;
    const wheatCat = categories.find((c) => c.type === 'RATION' && c.key === 'wheat_atta')!;
    const elecCat = categories.find((c) => c.type === 'EXPENSE' && c.key === 'electricity_bill')!;
    const salaryCat = categories.find((c) => c.type === 'INCOME' && c.key === 'salary')!;

    const ownerCustomItem = await api(srv.baseUrl, `/api/families/${familyId}/custom-items`, {
      method: 'POST',
      token: ownerToken,
      body: {
        categoryId: wheatCat.id,
        itemType: 'RATION',
        nameEn: 'MP Sharbati Wheat',
        nameHi: 'एमपी शरबती गेहूं',
        defaultPrice: 48,
        unit: 'kg',
        notes: 'A-grade grain',
      },
    });
    assert.equal(ownerCustomItem.status, 201);
    assert.equal(ownerCustomItem.data.nameHi, 'एमपी शरबती गेहूं');

    // Member cannot edit Owner's custom item (403)
    const memberEditOwnerCi = await api(srv.baseUrl, `/api/families/${familyId}/custom-items/${ownerCustomItem.data.id}`, {
      method: 'PUT',
      token: memberToken,
      body: { categoryId: wheatCat.id, itemType: 'RATION', nameEn: 'Tampered', defaultPrice: 10, unit: 'kg' },
    });
    assert.equal(memberEditOwnerCi.status, 403);

    // Member can create & edit their own custom item, Outsider gets 403
    const memberCustomItem = await api(srv.baseUrl, `/api/families/${familyId}/custom-items`, {
      method: 'POST',
      token: memberToken,
      body: { categoryId: elecCat.id, itemType: 'EXPENSE', nameEn: 'RO Service', nameHi: 'आरओ सर्विस', defaultPrice: 450, unit: 'piece' },
    });
    assert.equal(memberCustomItem.status, 201);
    const memberEditOwnCi = await api(srv.baseUrl, `/api/families/${familyId}/custom-items/${memberCustomItem.data.id}`, {
      method: 'PUT',
      token: memberToken,
      body: { categoryId: elecCat.id, itemType: 'EXPENSE', nameEn: 'RO Filter Service', nameHi: 'आरओ फ़िल्टर सर्विस', defaultPrice: 500, unit: 'piece' },
    });
    assert.equal(memberEditOwnCi.status, 200);
    assert.equal(memberEditOwnCi.data.defaultPrice, 500);

    const outsiderCiTry = await api(srv.baseUrl, `/api/families/${familyId}/custom-items`, {
      method: 'POST',
      token: outsiderToken,
      body: { categoryId: elecCat.id, itemType: 'EXPENSE', nameEn: 'Hack', defaultPrice: 1, unit: 'piece' },
    });
    assert.equal(outsiderCiTry.status, 403);

    // 6. Ration auto calculation, Custom category, Expenses, Income, Budgets & Exceeded Alerts
    const now = Date.now();
    const d = new Date(now);
    const monthKey = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

    const memberBudgetTry = await api(srv.baseUrl, `/api/families/${familyId}/budgets`, {
      method: 'POST',
      token: memberToken,
      body: { monthKey, limitAmount: 1000 },
    });
    assert.equal(memberBudgetTry.status, 403);

    const ownerBudget = await api(srv.baseUrl, `/api/families/${familyId}/budgets`, {
      method: 'POST',
      token: ownerToken,
      body: { monthKey, limitAmount: 1000 },
    });
    assert.equal(ownerBudget.status, 200);

    const catBudget = await api(srv.baseUrl, `/api/families/${familyId}/budgets`, {
      method: 'POST',
      token: ownerToken,
      body: { monthKey, categoryId: elecCat.id, limitAmount: 500 },
    });
    assert.equal(catBudget.status, 200);

    // Add ration (5 * 58.5 = 292.5)
    const rationAdd = await api(srv.baseUrl, `/api/families/${familyId}/ration`, {
      method: 'POST',
      token: ownerToken,
      body: {
        productName: 'Sharbati Atta',
        categoryId: wheatCat.id,
        quantity: 5,
        unit: 'kg',
        ratePerUnit: 58.5,
        purchaseDate: now,
        shopName: 'Gupta Kirana',
      },
    });
    assert.equal(rationAdd.status, 201);
    assert.equal(rationAdd.data.totalAmount, 292.5);

    const memberEditOwnerRation = await api(srv.baseUrl, `/api/families/${familyId}/ration/${rationAdd.data.id}`, {
      method: 'PUT',
      token: memberToken,
      body: {
        productName: 'Tampered',
        categoryId: wheatCat.id,
        quantity: 1,
        unit: 'kg',
        ratePerUnit: 10,
      },
    });
    assert.equal(memberEditOwnerRation.status, 403);

    const customCat = await api(srv.baseUrl, `/api/families/${familyId}/categories`, {
      method: 'POST',
      token: memberToken,
      body: { type: 'EXPENSE', nameEn: 'Festival Pooja', nameHi: 'त्योहार पूजा' },
    });
    assert.equal(customCat.status, 201);

    const memberExp = await api(srv.baseUrl, `/api/families/${familyId}/expenses`, {
      method: 'POST',
      token: memberToken,
      body: {
        categoryId: elecCat.id,
        amount: 900,
        expenseDate: now,
        description: 'Monthly Electricity Bill',
        paymentMethod: 'UPI',
      },
    });
    assert.equal(memberExp.status, 201);

    const memberExpEdit = await api(srv.baseUrl, `/api/families/${familyId}/expenses/${memberExp.data.id}`, {
      method: 'PUT',
      token: memberToken,
      body: {
        categoryId: elecCat.id,
        amount: 950,
        expenseDate: now,
        description: 'Monthly Electricity Bill Revised',
        paymentMethod: 'UPI',
      },
    });
    assert.equal(memberExpEdit.status, 200);
    assert.equal(memberExpEdit.data.amount, 950);

    const incAdd = await api(srv.baseUrl, `/api/families/${familyId}/income`, {
      method: 'POST',
      token: ownerToken,
      body: {
        categoryId: salaryCat.id,
        amount: 45000,
        incomeDate: now,
        description: 'Monthly Salary',
      },
    });
    assert.equal(incAdd.status, 201);

    // Verify notifications contain NEW_JOIN_REQUEST, MEMBER_APPROVED, EXPENSE_ADDED, BUDGET_EXCEEDED
    const afterOpsBundle = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: ownerToken });
    const notifTypes = new Set((afterOpsBundle.data.notifications as Array<{ type: string }>).map((n) => n.type));
    assert.ok(notifTypes.has('NEW_JOIN_REQUEST'));
    assert.ok(notifTypes.has('MEMBER_APPROVED'));
    assert.ok(notifTypes.has('EXPENSE_ADDED'));
    assert.ok(notifTypes.has('BUDGET_EXCEEDED'));

    // 7. Backup & Restore (includes customItems)
    const backup = await api(srv.baseUrl, `/api/families/${familyId}/backup`, { token: ownerToken });
    assert.equal(backup.status, 200);
    assert.equal(backup.data.rationTransactions.length, 1);
    assert.equal(backup.data.expenses.length, 1);
    assert.equal(backup.data.incomes.length, 1);
    assert.equal(backup.data.customItems.length, 2);

    await api(srv.baseUrl, `/api/families/${familyId}/ration/${rationAdd.data.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });
    await api(srv.baseUrl, `/api/families/${familyId}/custom-items/${ownerCustomItem.data.id}`, {
      method: 'DELETE',
      token: ownerToken,
    });

    const restore = await api(srv.baseUrl, `/api/families/${familyId}/restore`, {
      method: 'POST',
      token: ownerToken,
      body: backup.data,
    });
    assert.equal(restore.status, 200);
    assert.ok(restore.data.restored >= 6);

    const finalBundle = await api(srv.baseUrl, `/api/families/${familyId}/bundle`, { token: ownerToken });
    assert.equal(finalBundle.data.rationTransactions.length, 1);
    assert.equal(finalBundle.data.customItems.length, 2);
    assert.ok(finalBundle.data.auditLogs.length > 0);
    assert.ok((finalBundle.data.auditLogs as Array<{ action: string }>).some((l) => l.action === 'APPROVE'));
    assert.ok((finalBundle.data.auditLogs as Array<{ action: string }>).some((l) => l.action === 'REJECT'));

    const promoteRes = await api(srv.baseUrl, `/api/families/${familyId}/members/${memberId}/role`, {
      method: 'PATCH',
      token: ownerToken,
      body: { role: 'ADMIN' },
    });
    assert.equal(promoteRes.status, 200);

    ws.close();
  } finally {
    await srv.cleanup();
  }
});

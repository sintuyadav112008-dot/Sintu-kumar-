import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import type { DatabaseSync } from 'node:sqlite';
import {
  generateFamilyCode,
  generateInviteCode,
  generateResetCode,
  generateSalt,
  hashPassword,
  hashResetCode,
  isValidEmail,
  isValidMobile,
  newId,
  normalizeMobile,
  parseCookieToken,
  requireAuth,
  sanitizeSafeImageUrl,
  signSessionToken,
  verifyPassword,
  verifySessionToken,
  type AuthedRequest,
} from './server/auth.ts';
import { initDatabase, seedDefaultCategoriesForFamily } from './server/db.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface AppServerContext {
  app: express.Express;
  server: http.Server;
  db: DatabaseSync;
  broadcastFamilyUpdate: (familyId: string, entity: string) => void;
}

export function createAppServer(dbPath?: string): AppServerContext {
  const db = initDatabase(dbPath);
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '5mb' }));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });
  const familyRooms = new Map<string, Set<WebSocket>>();
  const userRooms = new Map<string, Set<WebSocket>>();

  function broadcastFamilyUpdate(familyId: string, entity: string) {
    const clients = familyRooms.get(familyId);
    if (!clients) return;
    const payload = JSON.stringify({ type: 'family:updated', familyId, entity, ts: Date.now() });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  function broadcastUserUpdate(userId: string, payloadObj: Record<string, unknown>) {
    const clients = userRooms.get(userId);
    if (!clients) return;
    const payload = JSON.stringify({ ...payloadObj, ts: Date.now() });
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(payload);
      }
    }
  }

  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const token = url.searchParams.get('token') || parseCookieToken(req.headers.cookie);
    const familyId = url.searchParams.get('familyId') || '';
    const mode = url.searchParams.get('mode') || 'family';
    const session = token ? verifySessionToken(token) : null;

    if (!session) {
      ws.close(1008, 'Unauthorized');
      return;
    }

    if (mode === 'user') {
      if (!userRooms.has(session.userId)) {
        userRooms.set(session.userId, new Set());
      }
      userRooms.get(session.userId)!.add(ws);
      ws.send(JSON.stringify({ type: 'ws:connected', userId: session.userId }));
      ws.on('close', () => {
        userRooms.get(session.userId)?.delete(ws);
      });
      return;
    }

    if (!familyId) {
      ws.close(1008, 'Unauthorized');
      return;
    }

    const membership = db
      .prepare("SELECT * FROM family_members WHERE familyId = ? AND userId = ? AND status = 'ACTIVE' LIMIT 1")
      .get(familyId, session.userId) as Record<string, unknown> | undefined;

    if (!membership) {
      ws.close(1008, 'Forbidden');
      return;
    }

    if (!familyRooms.has(familyId)) {
      familyRooms.set(familyId, new Set());
    }
    familyRooms.get(familyId)!.add(ws);
    ws.send(JSON.stringify({ type: 'ws:connected', familyId }));

    ws.on('close', () => {
      familyRooms.get(familyId)?.delete(ws);
    });
  });

  // Helper functions
  function sanitizeUser(row: Record<string, unknown>) {
    return {
      id: row.id,
      name: row.name,
      email: row.email ?? null,
      mobile: row.mobile ?? null,
      languagePref: row.languagePref,
      profilePictureUrl: row.profilePictureUrl ?? null,
      mobileConsent: Boolean(row.mobileConsent),
      createdAt: row.createdAt,
    };
  }

  function requireActiveMember(userId: string, familyId: string) {
    const m = db
      .prepare("SELECT * FROM family_members WHERE familyId = ? AND userId = ? AND status = 'ACTIVE' LIMIT 1")
      .get(familyId, userId) as Record<string, unknown> | undefined;
    if (!m) {
      const err = new Error('Access denied: You are not an active member of this family.') as Error & { status?: number };
      err.status = 403;
      throw err;
    }
    return m;
  }

  function requireAdminOrOwner(userId: string, familyId: string) {
    const m = requireActiveMember(userId, familyId);
    if (m.role !== 'OWNER' && m.role !== 'ADMIN') {
      const err = new Error('Permission denied: Owner or Admin role required.') as Error & { status?: number };
      err.status = 403;
      throw err;
    }
    return m;
  }

  function setSessionCookie(req: express.Request, res: express.Response, token: string) {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.cookie('sgk_session', token, {
      httpOnly: true,
      secure: isHttps,
      sameSite: isHttps ? 'none' : 'lax',
      partitioned: isHttps ? true : undefined,
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  }

  function getMonthKey(ms: number): string {
    const d = new Date(ms);
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${d.getUTCFullYear()}-${m}`;
  }

  function emitExpenseNotificationsAndBudgetCheck(
    familyId: string,
    actorName: string,
    titleLabel: string,
    amount: number,
    categoryId: string,
    txDate: number,
  ) {
    const now = Date.now();
    const insertNotif = db.prepare(`
      INSERT INTO notifications (id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
    `);
    insertNotif.run(
      newId(),
      familyId,
      null,
      'EXPENSE_ADDED',
      'New Expense Added',
      'नया खर्च जोड़ा गया',
      `${actorName} recorded ₹${amount.toFixed(2)} for ${titleLabel}.`,
      `${actorName} ने ${titleLabel} के लिए ₹${amount.toFixed(2)} दर्ज किए।`,
      now,
    );

    const monthKey = getMonthKey(txDate);
    const expenses = db
      .prepare('SELECT amount, expenseDate, categoryId FROM expenses WHERE familyId = ?')
      .all(familyId) as Array<{ amount: number; expenseDate: number; categoryId: string }>;
    const rations = db
      .prepare('SELECT totalAmount, purchaseDate, categoryId FROM ration_transactions WHERE familyId = ?')
      .all(familyId) as Array<{ totalAmount: number; purchaseDate: number; categoryId: string }>;

    const monthExpenses = expenses.filter((e) => getMonthKey(e.expenseDate) === monthKey);
    const monthRations = rations.filter((r) => getMonthKey(r.purchaseDate) === monthKey);
    const monthSpent =
      monthExpenses.reduce((s, e) => s + e.amount, 0) +
      monthRations.reduce((s, r) => s + r.totalAmount, 0);

    const monthlyBudget = db
      .prepare('SELECT * FROM budgets WHERE familyId = ? AND monthKey = ? AND categoryId IS NULL LIMIT 1')
      .get(familyId, monthKey) as { limitAmount: number } | undefined;

    if (monthlyBudget && monthlyBudget.limitAmount > 0) {
      const pct = (monthSpent / monthlyBudget.limitAmount) * 100;
      if (pct > 100) {
        insertNotif.run(
          newId(),
          familyId,
          null,
          'BUDGET_EXCEEDED',
          'Monthly Budget Exceeded',
          'मासिक बजट सीमा पार',
          `Spent ₹${monthSpent.toFixed(2)} of ₹${monthlyBudget.limitAmount.toFixed(2)} (${Math.round(pct)}%) for ${monthKey}.`,
          `${monthKey} में ₹${monthlyBudget.limitAmount.toFixed(2)} में से ₹${monthSpent.toFixed(2)} (${Math.round(pct)}%) खर्च हो चुके हैं।`,
          now + 1,
        );
      } else if (pct >= 80) {
        insertNotif.run(
          newId(),
          familyId,
          null,
          'BUDGET_ALERT',
          'Monthly Budget Alert',
          'मासिक बजट चेतावनी',
          `Used ${Math.round(pct)}% (₹${monthSpent.toFixed(2)} / ₹${monthlyBudget.limitAmount.toFixed(2)}) for ${monthKey}.`,
          `${monthKey} का ${Math.round(pct)}% बजट उपयोग हो चुका है।`,
          now + 1,
        );
      }
    }

    const catBudget = db
      .prepare('SELECT * FROM budgets WHERE familyId = ? AND monthKey = ? AND categoryId = ? LIMIT 1')
      .get(familyId, monthKey, categoryId) as { categoryName: string; limitAmount: number } | undefined;

    if (catBudget && catBudget.limitAmount > 0) {
      const catSpent =
        monthExpenses.filter((e) => e.categoryId === categoryId).reduce((s, e) => s + e.amount, 0) +
        monthRations.filter((r) => r.categoryId === categoryId).reduce((s, r) => s + r.totalAmount, 0);
      if (catSpent > catBudget.limitAmount) {
        insertNotif.run(
          newId(),
          familyId,
          null,
          'BUDGET_EXCEEDED',
          'Category Budget Exceeded',
          'श्रेणी बजट सीमा पार',
          `${catBudget.categoryName} reached ₹${catSpent.toFixed(2)} (limit ₹${catBudget.limitAmount.toFixed(2)}).`,
          `${catBudget.categoryName} खर्च सीमा ₹${catBudget.limitAmount.toFixed(2)} से अधिक हो गया।`,
          now + 2,
        );
      }
    }
  }

  function handleError(res: express.Response, err: unknown) {
    const e = err as Error & { status?: number };
    const status = e.status || 400;
    res.status(status).json({ error: e.message || 'Request failed.' });
  }

  // ---------- Auth Routes ----------

  function createJoinRequestForUser(
    userRow: Record<string, unknown>,
    rawCode: string,
    shareMobileConsentOverride?: boolean,
  ) {
    const cleanCode = rawCode.trim().toUpperCase();
    if (!cleanCode) throw new Error('Enter invitation code.');
    const invite = db
      .prepare('SELECT * FROM family_invitations WHERE UPPER(inviteCode) = ? LIMIT 1')
      .get(cleanCode) as Record<string, unknown> | undefined;
    if (!invite) throw new Error('Invitation code not found.');
    if (invite.status !== 'PENDING') throw new Error('Invitation code is no longer active.');
    if (Date.now() > Number(invite.expiresAt)) throw new Error('Invitation code expired.');

    const familyId = String(invite.familyId);
    const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId) as Record<string, unknown>;
    const userId = String(userRow.id);

    const activeMember = db
      .prepare("SELECT * FROM family_members WHERE familyId = ? AND userId = ? AND status = 'ACTIVE' LIMIT 1")
      .get(familyId, userId) as Record<string, unknown> | undefined;
    if (activeMember) {
      return { alreadyMember: true, family, joinRequest: null };
    }

    const existingPending = db
      .prepare("SELECT * FROM join_requests WHERE familyId = ? AND applicantUserId = ? AND status = 'PENDING' LIMIT 1")
      .get(familyId, userId) as Record<string, unknown> | undefined;
    if (existingPending) {
      return { alreadyMember: false, family, joinRequest: existingPending };
    }

    const now = Date.now();
    const consented =
      shareMobileConsentOverride !== undefined
        ? Boolean(shareMobileConsentOverride)
        : Boolean(userRow.mobileConsent);
    const visibleMobile = consented && userRow.mobile ? String(userRow.mobile) : null;
    const reqId = newId();

    db.exec('BEGIN');
    try {
      db.prepare(`
        INSERT INTO join_requests (
          id, familyId, invitationId, inviteCode, applicantUserId, applicantName,
          applicantEmail, applicantMobile, mobileConsented, profilePictureUrl,
          requestedRole, status, createdAt, updatedAt
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
      `).run(
        reqId,
        familyId,
        String(invite.id),
        cleanCode,
        userId,
        String(userRow.name),
        userRow.email ? String(userRow.email) : null,
        visibleMobile,
        consented ? 1 : 0,
        userRow.profilePictureUrl ? String(userRow.profilePictureUrl) : null,
        String(invite.role || 'MEMBER'),
        now,
        now,
      );

      db.prepare(`
        INSERT INTO notifications (id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt)
        VALUES (?, ?, NULL, 'NEW_JOIN_REQUEST', 'New Family Join Request', 'नया परिवार जुड़ने का अनुरोध', ?, ?, 0, ?)
      `).run(
        newId(),
        familyId,
        `${userRow.name} requested to join ${family.name} using code ${cleanCode}.`,
        `${userRow.name} ने कोड ${cleanCode} से परिवार ${family.name} में जुड़ने का अनुरोध किया है।`,
        now,
      );

      db.prepare(
        'INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ).run(
        newId(),
        familyId,
        userId,
        String(userRow.name),
        'CREATE',
        'JOIN_REQUEST',
        reqId,
        `${userRow.name} requested to join using invitation ${cleanCode}`,
        now,
      );

      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }

    const createdReq = db.prepare('SELECT * FROM join_requests WHERE id = ?').get(reqId);
    broadcastFamilyUpdate(familyId, 'joinRequest');
    return { alreadyMember: false, family, joinRequest: createdReq };
  }

  app.post('/api/auth/register', (req, res) => {
    try {
      const { name, email, mobile, password, languagePref, profilePictureUrl, mobileConsent, inviteCode } =
        req.body as Record<string, unknown>;
      const cleanName = String(name || '').trim();
      if (cleanName.length < 2) throw new Error('Name must be at least 2 characters.');
      const cleanEmail = typeof email === 'string' && email.trim() ? email.trim().toLowerCase() : null;
      const cleanMobile = typeof mobile === 'string' && mobile.trim() ? normalizeMobile(mobile) : null;
      if (!cleanEmail && !cleanMobile) throw new Error('Provide an email address or mobile number.');
      if (cleanEmail && !isValidEmail(cleanEmail)) throw new Error('Invalid email format.');
      if (cleanMobile && !isValidMobile(cleanMobile)) throw new Error('Mobile number must be 10-13 digits.');
      if (typeof password !== 'string' || password.length < 6) throw new Error('Password must be at least 6 characters.');

      const safePhoto = sanitizeSafeImageUrl(profilePictureUrl);
      const consentFlag = Boolean(mobileConsent) ? 1 : 0;

      // Validate invitation code upfront if provided at registration
      const cleanInviteCode = typeof inviteCode === 'string' ? inviteCode.trim().toUpperCase() : '';
      if (cleanInviteCode) {
        const inv = db
          .prepare('SELECT * FROM family_invitations WHERE UPPER(inviteCode) = ? LIMIT 1')
          .get(cleanInviteCode) as Record<string, unknown> | undefined;
        if (!inv) throw new Error('Invitation code not found.');
        if (inv.status !== 'PENDING') throw new Error('Invitation code is no longer active.');
        if (Date.now() > Number(inv.expiresAt)) throw new Error('Invitation code expired.');
      }

      if (cleanEmail && db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }
      if (cleanMobile && db.prepare('SELECT id FROM users WHERE mobile = ?').get(cleanMobile)) {
        throw new Error('An account with this mobile number already exists.');
      }

      const id = newId();
      const salt = generateSalt();
      const hash = hashPassword(password, salt);
      const now = Date.now();
      const lang = languagePref === 'hi' ? 'hi' : 'en';

      db.prepare(`
        INSERT INTO users (id, name, email, mobile, passwordHash, passwordSalt, languagePref, profilePictureUrl, mobileConsent, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, cleanName, cleanEmail, cleanMobile, hash, salt, lang, safePhoto, consentFlag, now, now);

      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
      let joinResult: unknown = null;
      if (cleanInviteCode) {
        joinResult = createJoinRequestForUser(userRow, cleanInviteCode, Boolean(mobileConsent));
      }

      const token = signSessionToken(id);
      setSessionCookie(req, res, token);
      res.status(201).json({ user: sanitizeUser(userRow), token, joinResult });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/login', (req, res) => {
    try {
      const { identifier, password } = req.body as Record<string, string>;
      const raw = String(identifier || '').trim();
      if (!raw || !password) throw new Error('Enter mobile/email and password.');
      const normalized = raw.includes('@') ? raw.toLowerCase() : normalizeMobile(raw);
      const user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR mobile = ? LIMIT 1')
        .get(normalized, normalized) as Record<string, unknown> | undefined;
      if (!user) throw new Error('Account not found.');
      if (!verifyPassword(password, String(user.passwordSalt), String(user.passwordHash))) {
        throw new Error('Incorrect password.');
      }
      const token = signSessionToken(String(user.id));
      setSessionCookie(req, res, token);
      res.json({ user: sanitizeUser(user), token });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    res.clearCookie('sgk_session', { path: '/', sameSite: isHttps ? 'none' : 'lax', secure: isHttps });
    res.json({ ok: true });
  });

  app.get('/api/auth/me', (req, res) => {
    const authHeader = req.headers.authorization;
    const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : parseCookieToken(req.headers.cookie);
    const verified = token ? verifySessionToken(token) : null;
    if (!verified) {
      res.json({ user: null, families: [], myJoinRequests: [], myNotifications: [] });
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(verified.userId) as Record<string, unknown> | undefined;
    if (!user) {
      res.json({ user: null, families: [], myJoinRequests: [], myNotifications: [] });
      return;
    }
    const families = db.prepare(`
      SELECT fm.id AS memberId, f.id AS familyId, f.familyCode, f.name AS familyName, f.ownerUserId,
             fm.userId, fm.role, fm.status, fm.joinedAt
      FROM family_members fm
      INNER JOIN families f ON f.id = fm.familyId
      WHERE fm.userId = ? AND fm.status = 'ACTIVE'
      ORDER BY fm.joinedAt ASC
    `).all(verified.userId);
    const myJoinRequests = db.prepare(`
      SELECT jr.id, jr.familyId, f.name AS familyName, f.familyCode, jr.inviteCode, jr.status,
             jr.assignedMemberId, jr.decisionNote, jr.createdAt, jr.reviewedAt
      FROM join_requests jr
      INNER JOIN families f ON f.id = jr.familyId
      WHERE jr.applicantUserId = ?
      ORDER BY jr.createdAt DESC
      LIMIT 25
    `).all(verified.userId);
    const myNotifications = db.prepare(`
      SELECT id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt
      FROM notifications
      WHERE userId = ?
      ORDER BY createdAt DESC
      LIMIT 30
    `).all(verified.userId);
    res.json({ user: sanitizeUser(user), families, myJoinRequests, myNotifications });
  });

  app.put('/api/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    try {
      const { name, profilePictureUrl, mobileConsent } = req.body as Record<string, unknown>;
      const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const cleanName = typeof name === 'string' && name.trim().length >= 2 ? name.trim() : String(existing.name);
      const safePhoto =
        profilePictureUrl !== undefined
          ? sanitizeSafeImageUrl(profilePictureUrl)
          : (existing.profilePictureUrl as string | null);
      const consent = mobileConsent !== undefined ? (Boolean(mobileConsent) ? 1 : 0) : Number(existing.mobileConsent || 0);
      db.prepare('UPDATE users SET name = ?, profilePictureUrl = ?, mobileConsent = ?, updatedAt = ? WHERE id = ?')
        .run(cleanName, safePhoto, consent, Date.now(), req.authUserId!);
      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      res.json({ user: sanitizeUser(updated) });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/forgot-password', (req, res) => {
    try {
      const { identifier } = req.body as Record<string, string>;
      const raw = String(identifier || '').trim();
      if (!raw) throw new Error('Enter registered email or mobile.');
      const normalized = raw.includes('@') ? raw.toLowerCase() : normalizeMobile(raw);
      const user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR mobile = ? LIMIT 1')
        .get(normalized, normalized) as Record<string, unknown> | undefined;
      if (!user) throw new Error('No account found with that email or mobile.');

      const code = generateResetCode();
      const codeHash = hashResetCode(code);
      const expiresAt = Date.now() + 15 * 60 * 1000;
      db.prepare('UPDATE users SET resetCodeHash = ?, resetCodeExpiresAt = ?, updatedAt = ? WHERE id = ?')
        .run(codeHash, expiresAt, Date.now(), String(user.id));

      res.json({ resetCode: code, expiresInMinutes: 15 });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/reset-password', (req, res) => {
    try {
      const { identifier, code, newPassword } = req.body as Record<string, string>;
      const raw = String(identifier || '').trim();
      if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
      const normalized = raw.includes('@') ? raw.toLowerCase() : normalizeMobile(raw);
      const user = db
        .prepare('SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR mobile = ? LIMIT 1')
        .get(normalized, normalized) as Record<string, unknown> | undefined;
      if (!user) throw new Error('Account not found.');
      if (!user.resetCodeHash || !user.resetCodeExpiresAt) throw new Error('No active reset code.');
      if (Date.now() > Number(user.resetCodeExpiresAt)) throw new Error('Reset code expired.');
      if (hashResetCode(String(code || '')) !== String(user.resetCodeHash)) throw new Error('Invalid reset code.');

      const salt = generateSalt();
      const hash = hashPassword(newPassword, salt);
      const now = Date.now();
      db.prepare('UPDATE users SET passwordHash = ?, passwordSalt = ?, resetCodeHash = NULL, resetCodeExpiresAt = NULL, updatedAt = ? WHERE id = ?')
        .run(hash, salt, now, String(user.id));

      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
    try {
      const { oldPassword, newPassword } = req.body as Record<string, string>;
      if (!newPassword || newPassword.length < 6) throw new Error('New password must be at least 6 characters.');
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      if (!verifyPassword(String(oldPassword || ''), String(user.passwordSalt), String(user.passwordHash))) {
        throw new Error('Current password is incorrect.');
      }
      const salt = generateSalt();
      const hash = hashPassword(newPassword, salt);
      db.prepare('UPDATE users SET passwordHash = ?, passwordSalt = ?, updatedAt = ? WHERE id = ?')
        .run(hash, salt, Date.now(), req.authUserId!);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/auth/language', requireAuth, (req: AuthedRequest, res) => {
    const lang = req.body?.language === 'hi' ? 'hi' : 'en';
    db.prepare('UPDATE users SET languagePref = ?, updatedAt = ? WHERE id = ?').run(lang, Date.now(), req.authUserId!);
    res.json({ languagePref: lang });
  });

  // ---------- Family Routes ----------

  app.post('/api/families', requireAuth, (req: AuthedRequest, res) => {
    try {
      const name = String(req.body?.name || '').trim();
      if (name.length < 2) throw new Error('Family name must be at least 2 characters.');
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;

      let code = generateFamilyCode();
      while (db.prepare('SELECT id FROM families WHERE familyCode = ?').get(code)) {
        code = generateFamilyCode();
      }
      const familyId = newId();
      const now = Date.now();

      db.exec('BEGIN');
      try {
        db.prepare('INSERT INTO families (id, familyCode, name, ownerUserId, currency, createdAt) VALUES (?, ?, ?, ?, ?, ?)')
          .run(familyId, code, name, req.authUserId!, 'INR', now);
        db.prepare('INSERT INTO family_members (id, familyId, userId, role, status, joinedAt) VALUES (?, ?, ?, ?, ?, ?)')
          .run(newId(), familyId, req.authUserId!, 'OWNER', 'ACTIVE', now);
        seedDefaultCategoriesForFamily(db, familyId, req.authUserId!);
        db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(newId(), familyId, req.authUserId!, String(user.name), 'CREATE', 'FAMILY', familyId, `Created family ${name} (${code})`, now);
        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }

      const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId);
      res.status(201).json({ family });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/families/join', requireAuth, (req: AuthedRequest, res) => {
    try {
      const rawCode = String(req.body?.inviteCode || '');
      const shareConsent =
        req.body?.shareMobileConsent !== undefined ? Boolean(req.body.shareMobileConsent) : undefined;
      const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const result = createJoinRequestForUser(user, rawCode, shareConsent);
      if (result.alreadyMember) {
        res.json({ status: 'ACTIVE', alreadyMember: true, family: result.family });
        return;
      }
      res.status(201).json({
        status: 'PENDING',
        joinRequest: result.joinRequest,
        familyId: String((result.family as Record<string, unknown>).id),
        familyName: String((result.family as Record<string, unknown>).name),
        familyCode: String((result.family as Record<string, unknown>).familyCode),
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.get('/api/families/:familyId/bundle', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const isPrivileged = membership.role === 'OWNER' || membership.role === 'ADMIN';
      const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId);
      const members = db.prepare(`
        SELECT fm.id AS memberId, fm.familyId, fm.userId, u.name, u.email,
               CASE WHEN u.mobileConsent = 1 OR u.id = ? THEN u.mobile ELSE NULL END AS mobile,
               u.profilePictureUrl, fm.role, fm.status, fm.joinedAt
        FROM family_members fm
        INNER JOIN users u ON u.id = fm.userId
        WHERE fm.familyId = ? AND fm.status = 'ACTIVE'
        ORDER BY CASE fm.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, fm.joinedAt ASC
      `).all(req.authUserId!, familyId);
      const categories = db.prepare('SELECT * FROM categories WHERE familyId = ? ORDER BY isDefault DESC, nameEn ASC').all(familyId);
      const customItems = db.prepare('SELECT * FROM custom_items WHERE familyId = ? ORDER BY updatedAt DESC, nameEn ASC').all(familyId);
      const rationItems = db.prepare('SELECT * FROM ration_items WHERE familyId = ? ORDER BY productName ASC').all(familyId);
      const rationTransactions = db.prepare('SELECT * FROM ration_transactions WHERE familyId = ? ORDER BY purchaseDate DESC, createdAt DESC').all(familyId);
      const expenses = db.prepare('SELECT * FROM expenses WHERE familyId = ? ORDER BY expenseDate DESC, createdAt DESC').all(familyId);
      const incomes = db.prepare('SELECT * FROM income WHERE familyId = ? ORDER BY incomeDate DESC, createdAt DESC').all(familyId);
      const budgets = db.prepare('SELECT * FROM budgets WHERE familyId = ? ORDER BY monthKey DESC, categoryName ASC').all(familyId);
      const invitations = isPrivileged
        ? db.prepare('SELECT * FROM family_invitations WHERE familyId = ? ORDER BY createdAt DESC').all(familyId)
        : [];
      const joinRequests = isPrivileged
        ? db
            .prepare(
              `SELECT * FROM join_requests
               WHERE familyId = ?
               ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, createdAt DESC`,
            )
            .all(familyId)
        : [];
      const allNotifs = db
        .prepare('SELECT * FROM notifications WHERE familyId = ? AND (userId IS NULL OR userId = ?) ORDER BY createdAt DESC LIMIT 100')
        .all(familyId, req.authUserId!) as Array<Record<string, unknown>>;
      const notifications = isPrivileged
        ? allNotifs
        : allNotifs.filter((n) => n.type !== 'NEW_JOIN_REQUEST');
      const auditLogs = db.prepare('SELECT * FROM audit_logs WHERE familyId = ? ORDER BY createdAt DESC LIMIT 150').all(familyId);

      res.json({
        family,
        membership,
        members,
        categories,
        customItems,
        rationItems,
        rationTransactions,
        expenses,
        incomes,
        budgets,
        invitations,
        joinRequests,
        notifications,
        auditLogs,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Join Requests & Owner/Admin Approval System
  app.get('/api/families/:familyId/join-requests', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      const rows = db
        .prepare(
          `SELECT * FROM join_requests
           WHERE familyId = ?
           ORDER BY CASE status WHEN 'PENDING' THEN 0 WHEN 'APPROVED' THEN 1 ELSE 2 END, createdAt DESC`,
        )
        .all(familyId);
      res.json({ joinRequests: rows });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/families/:familyId/join-requests/:requestId/approve', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const requestId = String(req.params.requestId);
      requireAdminOrOwner(req.authUserId!, familyId);

      const reqRow = db
        .prepare('SELECT * FROM join_requests WHERE id = ? AND familyId = ? LIMIT 1')
        .get(requestId, familyId) as Record<string, unknown> | undefined;
      if (!reqRow) throw new Error('Join request not found.');
      if (reqRow.status !== 'PENDING') throw new Error('Only pending join requests can be approved.');

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId) as Record<string, unknown>;
      const applicantUserId = String(reqRow.applicantUserId);
      const now = Date.now();
      let assignedMemberId = newId();

      db.exec('BEGIN');
      try {
        const existingMember = db
          .prepare('SELECT * FROM family_members WHERE familyId = ? AND userId = ?')
          .get(familyId, applicantUserId) as Record<string, unknown> | undefined;
        if (existingMember) {
          assignedMemberId = String(existingMember.id);
          db.prepare("UPDATE family_members SET status = 'ACTIVE', role = 'MEMBER', joinedAt = ? WHERE id = ?")
            .run(now, assignedMemberId);
        } else {
          db.prepare("INSERT INTO family_members (id, familyId, userId, role, status, joinedAt) VALUES (?, ?, ?, 'MEMBER', 'ACTIVE', ?)")
            .run(assignedMemberId, familyId, applicantUserId, now);
        }

        db.prepare(`
          UPDATE join_requests
          SET status = 'APPROVED', assignedMemberId = ?, reviewedByUserId = ?, reviewedByName = ?, reviewedAt = ?, updatedAt = ?
          WHERE id = ? AND familyId = ?
        `).run(assignedMemberId, req.authUserId!, String(actor.name), now, now, requestId, familyId);

        if (reqRow.invitationId) {
          db.prepare("UPDATE family_invitations SET status = 'ACCEPTED' WHERE id = ? AND familyId = ?")
            .run(String(reqRow.invitationId), familyId);
        }

        // Family notification
        db.prepare(`
          INSERT INTO notifications (id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt)
          VALUES (?, ?, NULL, 'MEMBER_APPROVED', 'Member Approved & Joined', 'सदस्य स्वीकृत और शामिल', ?, ?, 0, ?)
        `).run(
          newId(),
          familyId,
          `${reqRow.applicantName} was approved by ${actor.name} and joined ${family.name} as Member.`,
          `${reqRow.applicantName} को ${actor.name} द्वारा स्वीकृति दी गई और वे ${family.name} में सदस्य के रूप में शामिल हुए।`,
          now,
        );

        // Applicant-targeted notification
        db.prepare(`
          INSERT INTO notifications (id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt)
          VALUES (?, ?, ?, 'JOIN_APPROVED', 'Join Request Approved', 'परिवार अनुरोध स्वीकृत', ?, ?, 0, ?)
        `).run(
          newId(),
          familyId,
          applicantUserId,
          `Your request to join ${family.name} was approved by ${actor.name}. Your Member ID is ${assignedMemberId.slice(0, 8).toUpperCase()}.`,
          `${family.name} में जुड़ने का आपका अनुरोध ${actor.name} द्वारा स्वीकार कर लिया गया है।`,
          now + 1,
        );

        db.prepare(
          'INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          newId(),
          familyId,
          req.authUserId!,
          String(actor.name),
          'APPROVE',
          'JOIN_REQUEST',
          requestId,
          `Approved ${reqRow.applicantName} (${reqRow.inviteCode}) as MEMBER (${assignedMemberId})`,
          now,
        );

        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }

      broadcastFamilyUpdate(familyId, 'member');
      broadcastUserUpdate(applicantUserId, { type: 'user:join-request-updated', status: 'APPROVED', familyId });
      res.json({
        joinRequest: db.prepare('SELECT * FROM join_requests WHERE id = ?').get(requestId),
        memberId: assignedMemberId,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/families/:familyId/join-requests/:requestId/reject', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const requestId = String(req.params.requestId);
      requireAdminOrOwner(req.authUserId!, familyId);

      const reqRow = db
        .prepare('SELECT * FROM join_requests WHERE id = ? AND familyId = ? LIMIT 1')
        .get(requestId, familyId) as Record<string, unknown> | undefined;
      if (!reqRow) throw new Error('Join request not found.');
      if (reqRow.status !== 'PENDING') throw new Error('Only pending join requests can be rejected.');

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId) as Record<string, unknown>;
      const applicantUserId = String(reqRow.applicantUserId);
      const decisionNote = String(req.body?.reason || '').trim().slice(0, 240);
      const now = Date.now();

      db.exec('BEGIN');
      try {
        db.prepare(`
          UPDATE join_requests
          SET status = 'REJECTED', reviewedByUserId = ?, reviewedByName = ?, reviewedAt = ?, decisionNote = ?, updatedAt = ?
          WHERE id = ? AND familyId = ?
        `).run(req.authUserId!, String(actor.name), now, decisionNote, now, requestId, familyId);

        db.prepare(`
          INSERT INTO notifications (id, familyId, userId, type, titleEn, titleHi, messageEn, messageHi, isRead, createdAt)
          VALUES (?, ?, ?, 'JOIN_REJECTED', 'Join Request Rejected', 'परिवार अनुरोध अस्वीकृत', ?, ?, 0, ?)
        `).run(
          newId(),
          familyId,
          applicantUserId,
          `Your request to join ${family.name} was rejected by ${actor.name}.${decisionNote ? ` Note: ${decisionNote}` : ''}`,
          `${family.name} में जुड़ने का आपका अनुरोध ${actor.name} द्वारा अस्वीकार कर दिया गया है।`,
          now,
        );

        db.prepare(
          'INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        ).run(
          newId(),
          familyId,
          req.authUserId!,
          String(actor.name),
          'REJECT',
          'JOIN_REQUEST',
          requestId,
          `Rejected ${reqRow.applicantName} (${reqRow.inviteCode})${decisionNote ? `: ${decisionNote}` : ''}`,
          now,
        );

        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }

      broadcastFamilyUpdate(familyId, 'joinRequest');
      broadcastUserUpdate(applicantUserId, { type: 'user:join-request-updated', status: 'REJECTED', familyId });
      res.json({ joinRequest: db.prepare('SELECT * FROM join_requests WHERE id = ?').get(requestId) });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Unlimited Custom Items CRUD (Family-isolated)
  app.post('/api/families/:familyId/custom-items', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, itemType, nameEn, nameHi, defaultPrice, unit, notes } = req.body as Record<string, unknown>;

      const cleanEn = String(nameEn || '').trim();
      const cleanHi = String(nameHi || '').trim() || cleanEn;
      if (!cleanEn) throw new Error('Item name (English) is required.');
      const type = itemType === 'EXPENSE' ? 'EXPENSE' : 'RATION';
      const price = Number(defaultPrice);
      if (!Number.isFinite(price) || price < 0) throw new Error('Price must be 0 or greater.');
      const category = db
        .prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?')
        .get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category for this family.');

      const id = newId();
      const now = Date.now();
      const roundedPrice = Math.round(price * 100) / 100;
      const cleanUnit = String(unit || (type === 'RATION' ? 'kg' : 'piece')).trim() || 'piece';
      const cleanNotes = String(notes || '').trim().slice(0, 300);

      db.prepare(`
        INSERT INTO custom_items (id, familyId, categoryId, itemType, nameEn, nameHi, defaultPrice, unit, notes, createdByUserId, createdByName, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, familyId, String(category.id), type, cleanEn, cleanHi, roundedPrice, cleanUnit, cleanNotes, req.authUserId!, String(actor.name), now, now);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'CREATE', 'CUSTOM_ITEM', id, `Added custom item ${cleanEn} (${cleanHi}) - ₹${roundedPrice}/${cleanUnit}`, now);

      broadcastFamilyUpdate(familyId, 'customItem');
      res.status(201).json(db.prepare('SELECT * FROM custom_items WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/families/:familyId/custom-items/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM custom_items WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Custom item not found.');
      if (membership.role === 'MEMBER' && existing.createdByUserId !== req.authUserId) {
        const err = new Error('Members can only edit custom items they created.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, itemType, nameEn, nameHi, defaultPrice, unit, notes } = req.body as Record<string, unknown>;
      const cleanEn = String(nameEn || '').trim();
      const cleanHi = String(nameHi || '').trim() || cleanEn;
      if (!cleanEn) throw new Error('Item name (English) is required.');
      const type = itemType === 'EXPENSE' ? 'EXPENSE' : 'RATION';
      const price = Number(defaultPrice);
      if (!Number.isFinite(price) || price < 0) throw new Error('Price must be 0 or greater.');
      const category = db
        .prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?')
        .get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category.');

      const now = Date.now();
      const roundedPrice = Math.round(price * 100) / 100;
      const cleanUnit = String(unit || 'piece').trim() || 'piece';
      const cleanNotes = String(notes || '').trim().slice(0, 300);

      db.prepare(`
        UPDATE custom_items
        SET categoryId = ?, itemType = ?, nameEn = ?, nameHi = ?, defaultPrice = ?, unit = ?, notes = ?, updatedAt = ?
        WHERE id = ? AND familyId = ?
      `).run(String(category.id), type, cleanEn, cleanHi, roundedPrice, cleanUnit, cleanNotes, now, id, familyId);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'UPDATE', 'CUSTOM_ITEM', id, `Updated custom item ${cleanEn} - ₹${roundedPrice}/${cleanUnit}`, now);

      broadcastFamilyUpdate(familyId, 'customItem');
      res.json(db.prepare('SELECT * FROM custom_items WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/custom-items/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM custom_items WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Custom item not found.');
      if (membership.role === 'MEMBER' && existing.createdByUserId !== req.authUserId) {
        const err = new Error('Members can only delete custom items they created.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      db.prepare('DELETE FROM custom_items WHERE id = ? AND familyId = ?').run(id, familyId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'DELETE', 'CUSTOM_ITEM', id, `Deleted custom item ${existing.nameEn}`, Date.now());

      broadcastFamilyUpdate(familyId, 'customItem');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Invitations & Members RBAC
  app.post('/api/families/:familyId/invitations', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const actorMembership = requireAdminOrOwner(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const targetRole = req.body?.role === 'ADMIN' && actorMembership.role === 'OWNER' ? 'ADMIN' : 'MEMBER';
      const contact = String(req.body?.invitedContact || '').trim();

      let inviteCode = generateInviteCode();
      while (db.prepare('SELECT id FROM family_invitations WHERE inviteCode = ?').get(inviteCode)) {
        inviteCode = generateInviteCode();
      }
      const id = newId();
      const now = Date.now();
      const expiresAt = now + 7 * 24 * 60 * 60 * 1000;
      db.prepare(`
        INSERT INTO family_invitations (id, familyId, inviteCode, invitedContact, role, createdByUserId, status, expiresAt, createdAt)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?)
      `).run(id, familyId, inviteCode, contact, targetRole, req.authUserId!, expiresAt, now);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'CREATE', 'INVITATION', id, `Generated invite ${inviteCode} (${targetRole})`, now);

      broadcastFamilyUpdate(familyId, 'invitation');
      res.status(201).json(db.prepare('SELECT * FROM family_invitations WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/invitations/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      db.prepare("UPDATE family_invitations SET status = 'REVOKED' WHERE id = ? AND familyId = ?").run(String(req.params.id), familyId);
      broadcastFamilyUpdate(familyId, 'invitation');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.patch('/api/families/:familyId/members/:targetUserId/role', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const targetUserId = String(req.params.targetUserId);
      const actorM = requireAdminOrOwner(req.authUserId!, familyId);
      if (actorM.role !== 'OWNER') throw new Error('Only Family Owner can change member roles.');
      if (targetUserId === req.authUserId) throw new Error('Owner cannot change their own role.');
      const newRole = req.body?.role === 'ADMIN' ? 'ADMIN' : 'MEMBER';
      const target = db.prepare("SELECT * FROM family_members WHERE familyId = ? AND userId = ? AND status = 'ACTIVE'").get(familyId, targetUserId) as Record<string, unknown> | undefined;
      if (!target) throw new Error('Member not found.');
      if (target.role === 'OWNER') throw new Error('Cannot modify Owner role.');

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const targetUser = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as Record<string, unknown>;
      db.prepare('UPDATE family_members SET role = ? WHERE familyId = ? AND userId = ?').run(newRole, familyId, targetUserId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'ROLE_CHANGE', 'FAMILY_MEMBER', targetUserId, `Changed ${targetUser.name} role to ${newRole}`, Date.now());
      broadcastFamilyUpdate(familyId, 'member');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/members/:targetUserId', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const targetUserId = String(req.params.targetUserId);
      const actorM = requireAdminOrOwner(req.authUserId!, familyId);
      const target = db.prepare("SELECT * FROM family_members WHERE familyId = ? AND userId = ? AND status = 'ACTIVE'").get(familyId, targetUserId) as Record<string, unknown> | undefined;
      if (!target) throw new Error('Member not found.');
      if (target.role === 'OWNER') throw new Error('Cannot remove Family Owner.');
      if (actorM.role === 'ADMIN' && target.role === 'ADMIN') throw new Error('Admins cannot remove other Admins.');

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const targetUser = db.prepare('SELECT * FROM users WHERE id = ?').get(targetUserId) as Record<string, unknown>;
      db.prepare("UPDATE family_members SET status = 'REMOVED' WHERE familyId = ? AND userId = ?").run(familyId, targetUserId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'DELETE', 'FAMILY_MEMBER', targetUserId, `Removed ${targetUser.name} from family`, Date.now());
      broadcastFamilyUpdate(familyId, 'member');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Categories
  app.post('/api/families/:familyId/categories', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      const type = String(req.body?.type || 'EXPENSE');
      const nameEn = String(req.body?.nameEn || '').trim();
      const nameHi = String(req.body?.nameHi || '').trim() || nameEn;
      if (!nameEn) throw new Error('Category name is required.');
      if (!['RATION', 'EXPENSE', 'INCOME'].includes(type)) throw new Error('Invalid category type.');

      const key = `custom_${nameEn.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${Date.now() % 10000}`;
      const id = newId();
      db.prepare(`
        INSERT INTO categories (id, familyId, type, key, nameEn, nameHi, isDefault, createdByUserId)
        VALUES (?, ?, ?, ?, ?, ?, 0, ?)
      `).run(id, familyId, type, key, nameEn, nameHi, req.authUserId!);
      broadcastFamilyUpdate(familyId, 'category');
      res.status(201).json(db.prepare('SELECT * FROM categories WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  // Ration CRUD
  app.post('/api/families/:familyId/ration', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { productName, categoryId, quantity, unit, ratePerUnit, purchaseDate, shopName, notes } = req.body as Record<string, unknown>;
      const cleanProduct = String(productName || '').trim();
      const qty = Number(quantity);
      const rate = Number(ratePerUnit);
      if (!cleanProduct) throw new Error('Product name is required.');
      if (!Number.isFinite(qty) || qty <= 0) throw new Error('Quantity must be greater than 0.');
      if (!Number.isFinite(rate) || rate <= 0) throw new Error('Rate must be greater than 0.');

      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category for this family.');

      const totalAmount = Math.round(qty * rate * 100) / 100;
      const now = Date.now();
      const txDate = Number(purchaseDate) || now;
      const unitStr = String(unit || 'kg');
      const shop = String(shopName || '').trim() || 'Local Store';
      const noteStr = String(notes || '').trim();

      const existingItem = db.prepare('SELECT * FROM ration_items WHERE familyId = ? AND LOWER(productName) = LOWER(?)').get(familyId, cleanProduct) as Record<string, unknown> | undefined;
      const itemId = existingItem ? String(existingItem.id) : newId();
      if (existingItem) {
        db.prepare('UPDATE ration_items SET categoryId = ?, defaultUnit = ?, lastRate = ?, updatedAt = ? WHERE id = ?')
          .run(String(category.id), unitStr, rate, now, itemId);
      } else {
        db.prepare('INSERT INTO ration_items (id, familyId, categoryId, productName, defaultUnit, lastRate, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run(itemId, familyId, String(category.id), cleanProduct, unitStr, rate, now);
      }

      const id = newId();
      db.prepare(`
        INSERT INTO ration_transactions (id, familyId, rationItemId, categoryId, productName, categoryName, quantity, unit, ratePerUnit, totalAmount, purchaseDate, shopName, notes, addedByUserId, addedByName, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, familyId, itemId, String(category.id), cleanProduct, String(category.nameEn), qty, unitStr, rate, totalAmount, txDate, shop, noteStr, req.authUserId!, String(actor.name), now, now);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'CREATE', 'RATION', id, `${cleanProduct} (${qty} ${unitStr}) - ₹${totalAmount}`, now);

      emitExpenseNotificationsAndBudgetCheck(familyId, String(actor.name), `Ration: ${cleanProduct}`, totalAmount, String(category.id), txDate);
      broadcastFamilyUpdate(familyId, 'ration');
      res.status(201).json(db.prepare('SELECT * FROM ration_transactions WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/families/:familyId/ration/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM ration_transactions WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Ration record not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only edit their own entries.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }

      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { productName, categoryId, quantity, unit, ratePerUnit, purchaseDate, shopName, notes } = req.body as Record<string, unknown>;
      const cleanProduct = String(productName || '').trim();
      const qty = Number(quantity);
      const rate = Number(ratePerUnit);
      if (!cleanProduct || !Number.isFinite(qty) || qty <= 0 || !Number.isFinite(rate) || rate <= 0) {
        throw new Error('Invalid ration fields.');
      }
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category.');

      const totalAmount = Math.round(qty * rate * 100) / 100;
      const now = Date.now();
      db.prepare(`
        UPDATE ration_transactions
        SET categoryId = ?, productName = ?, categoryName = ?, quantity = ?, unit = ?, ratePerUnit = ?, totalAmount = ?, purchaseDate = ?, shopName = ?, notes = ?, updatedAt = ?
        WHERE id = ? AND familyId = ?
      `).run(String(category.id), cleanProduct, String(category.nameEn), qty, String(unit || 'kg'), rate, totalAmount, Number(purchaseDate) || now, String(shopName || 'Local Store').trim(), String(notes || '').trim(), now, id, familyId);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'UPDATE', 'RATION', id, `Updated ${cleanProduct} - ₹${totalAmount}`, now);
      broadcastFamilyUpdate(familyId, 'ration');
      res.json(db.prepare('SELECT * FROM ration_transactions WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/ration/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM ration_transactions WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Ration record not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only delete their own entries.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      db.prepare('DELETE FROM ration_transactions WHERE id = ? AND familyId = ?').run(id, familyId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'DELETE', 'RATION', id, `Deleted ${existing.productName}`, Date.now());
      broadcastFamilyUpdate(familyId, 'ration');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Expense CRUD
  app.post('/api/families/:familyId/expenses', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, amount, expenseDate, description, paymentMethod } = req.body as Record<string, unknown>;
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be greater than 0.');
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category.');

      const rounded = Math.round(amt * 100) / 100;
      const now = Date.now();
      const txDate = Number(expenseDate) || now;
      const desc = String(description || '').trim() || String(category.nameEn);
      const pay = String(paymentMethod || 'UPI').trim();
      const id = newId();

      db.prepare(`
        INSERT INTO expenses (id, familyId, categoryId, categoryName, amount, expenseDate, description, paymentMethod, addedByUserId, addedByName, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, familyId, String(category.id), String(category.nameEn), rounded, txDate, desc, pay, req.authUserId!, String(actor.name), now, now);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'CREATE', 'EXPENSE', id, `${category.nameEn}: ₹${rounded}`, now);
      emitExpenseNotificationsAndBudgetCheck(familyId, String(actor.name), String(category.nameEn), rounded, String(category.id), txDate);
      broadcastFamilyUpdate(familyId, 'expense');
      res.status(201).json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/families/:familyId/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM expenses WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Expense not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only edit their own expenses.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, amount, expenseDate, description, paymentMethod } = req.body as Record<string, unknown>;
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be greater than 0.');
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid category.');

      const rounded = Math.round(amt * 100) / 100;
      const now = Date.now();
      db.prepare(`
        UPDATE expenses
        SET categoryId = ?, categoryName = ?, amount = ?, expenseDate = ?, description = ?, paymentMethod = ?, updatedAt = ?
        WHERE id = ? AND familyId = ?
      `).run(String(category.id), String(category.nameEn), rounded, Number(expenseDate) || now, String(description || category.nameEn).trim(), String(paymentMethod || 'UPI'), now, id, familyId);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'UPDATE', 'EXPENSE', id, `Updated ${category.nameEn}: ₹${rounded}`, now);
      broadcastFamilyUpdate(familyId, 'expense');
      res.json(db.prepare('SELECT * FROM expenses WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/expenses/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM expenses WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Expense not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only delete their own expenses.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      db.prepare('DELETE FROM expenses WHERE id = ? AND familyId = ?').run(id, familyId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'DELETE', 'EXPENSE', id, `Deleted ${existing.categoryName}`, Date.now());
      broadcastFamilyUpdate(familyId, 'expense');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Income CRUD
  app.post('/api/families/:familyId/income', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, amount, incomeDate, description } = req.body as Record<string, unknown>;
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be greater than 0.');
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid income category.');

      const rounded = Math.round(amt * 100) / 100;
      const now = Date.now();
      const id = newId();
      db.prepare(`
        INSERT INTO income (id, familyId, categoryId, sourceName, amount, incomeDate, description, addedByUserId, addedByName, createdAt, updatedAt)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, familyId, String(category.id), String(category.nameEn), rounded, Number(incomeDate) || now, String(description || category.nameEn).trim(), req.authUserId!, String(actor.name), now, now);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'CREATE', 'INCOME', id, `${category.nameEn}: ₹${rounded}`, now);
      broadcastFamilyUpdate(familyId, 'income');
      res.status(201).json(db.prepare('SELECT * FROM income WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.put('/api/families/:familyId/income/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM income WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Income record not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only edit their own income entries.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const { categoryId, amount, incomeDate, description } = req.body as Record<string, unknown>;
      const amt = Number(amount);
      if (!Number.isFinite(amt) || amt <= 0) throw new Error('Amount must be greater than 0.');
      const category = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(String(categoryId || ''), familyId) as Record<string, unknown> | undefined;
      if (!category) throw new Error('Invalid income category.');

      const rounded = Math.round(amt * 100) / 100;
      const now = Date.now();
      db.prepare(`
        UPDATE income SET categoryId = ?, sourceName = ?, amount = ?, incomeDate = ?, description = ?, updatedAt = ?
        WHERE id = ? AND familyId = ?
      `).run(String(category.id), String(category.nameEn), rounded, Number(incomeDate) || now, String(description || category.nameEn).trim(), now, id, familyId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'UPDATE', 'INCOME', id, `Updated ${category.nameEn}: ₹${rounded}`, now);
      broadcastFamilyUpdate(familyId, 'income');
      res.json(db.prepare('SELECT * FROM income WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/income/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      const id = String(req.params.id);
      const membership = requireActiveMember(req.authUserId!, familyId);
      const existing = db.prepare('SELECT * FROM income WHERE id = ? AND familyId = ?').get(id, familyId) as Record<string, unknown> | undefined;
      if (!existing) throw new Error('Income record not found.');
      if (membership.role === 'MEMBER' && existing.addedByUserId !== req.authUserId) {
        const err = new Error('Members can only delete their own income entries.') as Error & { status?: number };
        err.status = 403;
        throw err;
      }
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      db.prepare('DELETE FROM income WHERE id = ? AND familyId = ?').run(id, familyId);
      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'DELETE', 'INCOME', id, `Deleted ${existing.sourceName}`, Date.now());
      broadcastFamilyUpdate(familyId, 'income');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Budgets
  app.post('/api/families/:familyId/budgets', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const monthKey = String(req.body?.monthKey || getMonthKey(Date.now()));
      const categoryId = req.body?.categoryId ? String(req.body.categoryId) : null;
      const limitAmount = Number(req.body?.limitAmount);
      if (!Number.isFinite(limitAmount) || limitAmount <= 0) throw new Error('Budget limit must be greater than 0.');

      let catName = 'Monthly Household Budget';
      if (categoryId) {
        const cat = db.prepare('SELECT * FROM categories WHERE id = ? AND familyId = ?').get(categoryId, familyId) as Record<string, unknown> | undefined;
        if (!cat) throw new Error('Invalid category.');
        catName = String(cat.nameEn);
      }

      const existing = categoryId
        ? (db.prepare('SELECT * FROM budgets WHERE familyId = ? AND monthKey = ? AND categoryId = ? LIMIT 1').get(familyId, monthKey, categoryId) as Record<string, unknown> | undefined)
        : (db.prepare('SELECT * FROM budgets WHERE familyId = ? AND monthKey = ? AND categoryId IS NULL LIMIT 1').get(familyId, monthKey) as Record<string, unknown> | undefined);

      const id = existing ? String(existing.id) : newId();
      const now = Date.now();
      const rounded = Math.round(limitAmount * 100) / 100;
      if (existing) {
        db.prepare('UPDATE budgets SET limitAmount = ?, updatedByUserId = ?, updatedAt = ? WHERE id = ?').run(rounded, req.authUserId!, now, id);
      } else {
        db.prepare('INSERT INTO budgets (id, familyId, monthKey, categoryId, categoryName, limitAmount, updatedByUserId, updatedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .run(id, familyId, monthKey, categoryId, catName, rounded, req.authUserId!, now);
      }

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'UPDATE', 'BUDGET', id, `Set ${catName} (${monthKey}) to ₹${rounded}`, now);
      broadcastFamilyUpdate(familyId, 'budget');
      res.json(db.prepare('SELECT * FROM budgets WHERE id = ?').get(id));
    } catch (err) {
      handleError(res, err);
    }
  });

  app.delete('/api/families/:familyId/budgets/:id', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      db.prepare('DELETE FROM budgets WHERE id = ? AND familyId = ?').run(String(req.params.id), familyId);
      broadcastFamilyUpdate(familyId, 'budget');
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Notifications
  app.post('/api/families/:familyId/notifications/read-all', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      db.prepare('UPDATE notifications SET isRead = 1 WHERE familyId = ? AND (userId IS NULL OR userId = ?)').run(familyId, req.authUserId!);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/families/:familyId/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireActiveMember(req.authUserId!, familyId);
      db.prepare('UPDATE notifications SET isRead = 1 WHERE id = ? AND familyId = ?').run(String(req.params.id), familyId);
      res.json({ ok: true });
    } catch (err) {
      handleError(res, err);
    }
  });

  // Backup & Restore
  app.get('/api/families/:familyId/backup', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const family = db.prepare('SELECT * FROM families WHERE id = ?').get(familyId) as Record<string, unknown>;
      const categories = db.prepare('SELECT * FROM categories WHERE familyId = ?').all(familyId);
      const customItems = db.prepare('SELECT * FROM custom_items WHERE familyId = ?').all(familyId);
      const rationTransactions = db.prepare('SELECT * FROM ration_transactions WHERE familyId = ?').all(familyId);
      const expenses = db.prepare('SELECT * FROM expenses WHERE familyId = ?').all(familyId);
      const incomes = db.prepare('SELECT * FROM income WHERE familyId = ?').all(familyId);
      const budgets = db.prepare('SELECT * FROM budgets WHERE familyId = ?').all(familyId);

      db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .run(newId(), familyId, req.authUserId!, String(actor.name), 'BACKUP', 'DATABASE', familyId, 'Exported family database backup', Date.now());

      res.json({
        version: 2,
        exportedAt: Date.now(),
        familyId: family.id,
        familyCode: family.familyCode,
        familyName: family.name,
        categories,
        customItems,
        rationTransactions,
        expenses,
        incomes,
        budgets,
      });
    } catch (err) {
      handleError(res, err);
    }
  });

  app.post('/api/families/:familyId/restore', requireAuth, (req: AuthedRequest, res) => {
    try {
      const familyId = String(req.params.familyId);
      requireAdminOrOwner(req.authUserId!, familyId);
      const actor = db.prepare('SELECT * FROM users WHERE id = ?').get(req.authUserId!) as Record<string, unknown>;
      const payload = req.body as Record<string, unknown>;
      const existingCats = db.prepare('SELECT * FROM categories WHERE familyId = ?').all(familyId) as Array<Record<string, unknown>>;
      const catByKey = new Map(existingCats.map((c) => [`${c.type}:${c.key}`, String(c.id)]));
      const idMap = new Map<string, string>();
      const fallbackRation = String(existingCats.find((c) => c.type === 'RATION')!.id);
      const fallbackExpense = String(existingCats.find((c) => c.type === 'EXPENSE')!.id);
      const fallbackIncome = String(existingCats.find((c) => c.type === 'INCOME')!.id);

      let restored = 0;
      db.exec('BEGIN');
      try {
        const cats = (payload.categories as Array<Record<string, unknown>>) || [];
        for (const c of cats) {
          const k = `${c.type}:${c.key}`;
          if (catByKey.has(k)) {
            idMap.set(String(c.id), catByKey.get(k)!);
          } else {
            const nid = newId();
            db.prepare('INSERT INTO categories (id, familyId, type, key, nameEn, nameHi, isDefault, createdByUserId) VALUES (?, ?, ?, ?, ?, ?, 0, ?)')
              .run(nid, familyId, String(c.type), String(c.key), String(c.nameEn), String(c.nameHi || c.nameEn), req.authUserId!);
            idMap.set(String(c.id), nid);
            catByKey.set(k, nid);
          }
        }

        const customItemsList = (payload.customItems as Array<Record<string, unknown>>) || [];
        for (const ci of customItemsList) {
          const itemType = ci.itemType === 'EXPENSE' ? 'EXPENSE' : 'RATION';
          const catId = idMap.get(String(ci.categoryId)) || (itemType === 'EXPENSE' ? fallbackExpense : fallbackRation);
          const cid = String(ci.id || newId());
          db.prepare(`
            INSERT OR REPLACE INTO custom_items (id, familyId, categoryId, itemType, nameEn, nameHi, defaultPrice, unit, notes, createdByUserId, createdByName, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(cid, familyId, catId, itemType, String(ci.nameEn || 'Item'), String(ci.nameHi || ci.nameEn || 'Item'), Number(ci.defaultPrice || 0), String(ci.unit || 'piece'), String(ci.notes || ''), req.authUserId!, String(ci.createdByName || actor.name), Date.now(), Date.now());
          restored++;
        }

        const rations = (payload.rationTransactions as Array<Record<string, unknown>>) || [];
        for (const r of rations) {
          const catId = idMap.get(String(r.categoryId)) || fallbackRation;
          const rid = String(r.id || newId());
          db.prepare(`
            INSERT OR REPLACE INTO ration_transactions (id, familyId, rationItemId, categoryId, productName, categoryName, quantity, unit, ratePerUnit, totalAmount, purchaseDate, shopName, notes, addedByUserId, addedByName, createdAt, updatedAt)
            VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(rid, familyId, catId, String(r.productName), String(r.categoryName || 'Other Grocery Items'), Number(r.quantity), String(r.unit || 'kg'), Number(r.ratePerUnit), Number(r.totalAmount), Number(r.purchaseDate), String(r.shopName || 'Local Store'), String(r.notes || ''), req.authUserId!, String(r.addedByName || actor.name), Date.now(), Date.now());
          restored++;
        }

        const exps = (payload.expenses as Array<Record<string, unknown>>) || [];
        for (const e of exps) {
          const catId = idMap.get(String(e.categoryId)) || fallbackExpense;
          const eid = String(e.id || newId());
          db.prepare(`
            INSERT OR REPLACE INTO expenses (id, familyId, categoryId, categoryName, amount, expenseDate, description, paymentMethod, addedByUserId, addedByName, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(eid, familyId, catId, String(e.categoryName || 'Other Expenses'), Number(e.amount), Number(e.expenseDate), String(e.description || ''), String(e.paymentMethod || 'Cash'), req.authUserId!, String(e.addedByName || actor.name), Date.now(), Date.now());
          restored++;
        }

        const incs = (payload.incomes as Array<Record<string, unknown>>) || [];
        for (const inc of incs) {
          const catId = idMap.get(String(inc.categoryId)) || fallbackIncome;
          const iid = String(inc.id || newId());
          db.prepare(`
            INSERT OR REPLACE INTO income (id, familyId, categoryId, sourceName, amount, incomeDate, description, addedByUserId, addedByName, createdAt, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `).run(iid, familyId, catId, String(inc.sourceName || 'Other Income'), Number(inc.amount), Number(inc.incomeDate), String(inc.description || ''), req.authUserId!, String(inc.addedByName || actor.name), Date.now(), Date.now());
          restored++;
        }

        const buds = (payload.budgets as Array<Record<string, unknown>>) || [];
        for (const b of buds) {
          const catId = b.categoryId ? idMap.get(String(b.categoryId)) || null : null;
          const bid = String(b.id || newId());
          db.prepare(`
            INSERT OR REPLACE INTO budgets (id, familyId, monthKey, categoryId, categoryName, limitAmount, updatedByUserId, updatedAt)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          `).run(bid, familyId, String(b.monthKey), catId, String(b.categoryName || 'Monthly Household Budget'), Number(b.limitAmount), req.authUserId!, Date.now());
          restored++;
        }

        db.prepare('INSERT INTO audit_logs (id, familyId, actorUserId, actorName, action, entityType, entityId, details, createdAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(newId(), familyId, req.authUserId!, String(actor.name), 'BACKUP', 'DATABASE', familyId, `Restored ${restored} records`, Date.now());

        db.exec('COMMIT');
      } catch (e) {
        db.exec('ROLLBACK');
        throw e;
      }

      broadcastFamilyUpdate(familyId, 'restore');
      res.json({ restored });
    } catch (err) {
      handleError(res, err);
    }
  });

  return { app, server, db, broadcastFamilyUpdate };
}

async function startServer() {
  const { app, server } = createAppServer();
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const port = 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Smart Ghar Kharcha server listening on http://0.0.0.0:${port}`);
  });
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}

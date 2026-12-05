import { DatabaseSync } from 'node:sqlite';
import path from 'path';
import { newId } from './auth.ts';

export const DEFAULT_CATEGORIES = [
  // 14 Ration Categories
  { type: 'RATION', key: 'wheat_atta', nameEn: 'Wheat / Atta', nameHi: 'गेहूं / आटा' },
  { type: 'RATION', key: 'rice', nameEn: 'Rice', nameHi: 'चावल' },
  { type: 'RATION', key: 'dal', nameEn: 'Dal', nameHi: 'दाल' },
  { type: 'RATION', key: 'cooking_oil', nameEn: 'Cooking Oil', nameHi: 'खाना पकाने का तेल' },
  { type: 'RATION', key: 'sugar', nameEn: 'Sugar', nameHi: 'चीनी' },
  { type: 'RATION', key: 'salt', nameEn: 'Salt', nameHi: 'नमक' },
  { type: 'RATION', key: 'tea', nameEn: 'Tea', nameHi: 'चाय' },
  { type: 'RATION', key: 'milk', nameEn: 'Milk', nameHi: 'दूध' },
  { type: 'RATION', key: 'curd', nameEn: 'Curd', nameHi: 'दही' },
  { type: 'RATION', key: 'spices', nameEn: 'Spices', nameHi: 'मसाले' },
  { type: 'RATION', key: 'vegetables', nameEn: 'Vegetables', nameHi: 'सब्जियां' },
  { type: 'RATION', key: 'fruits', nameEn: 'Fruits', nameHi: 'फल' },
  { type: 'RATION', key: 'biscuits_snacks', nameEn: 'Biscuits and Snacks', nameHi: 'बिस्कुट और नमकीन' },
  { type: 'RATION', key: 'other_grocery', nameEn: 'Other Grocery Items', nameHi: 'अन्य किराना सामान' },

  // 15 Household Expense Categories
  { type: 'EXPENSE', key: 'electricity_bill', nameEn: 'Electricity Bill', nameHi: 'बिजली का बिल' },
  { type: 'EXPENSE', key: 'water_bill', nameEn: 'Water Bill', nameHi: 'पानी का बिल' },
  { type: 'EXPENSE', key: 'gas_cylinder', nameEn: 'Gas Cylinder', nameHi: 'गैस सिलेंडर' },
  { type: 'EXPENSE', key: 'mobile_recharge', nameEn: 'Mobile Recharge', nameHi: 'मोबाइल रिचार्ज' },
  { type: 'EXPENSE', key: 'internet_bill', nameEn: 'Internet Bill', nameHi: 'इंटरनेट बिल' },
  { type: 'EXPENSE', key: 'house_rent', nameEn: 'House Rent', nameHi: 'मकान किराया' },
  { type: 'EXPENSE', key: 'medical_expenses', nameEn: 'Medical Expenses', nameHi: 'चिकित्सा खर्च' },
  { type: 'EXPENSE', key: 'education_expenses', nameEn: 'Education Expenses', nameHi: 'शिक्षा खर्च' },
  { type: 'EXPENSE', key: 'transportation', nameEn: 'Transportation', nameHi: 'यातायात' },
  { type: 'EXPENSE', key: 'petrol_diesel', nameEn: 'Petrol and Diesel', nameHi: 'पेट्रोल और डीज़ल' },
  { type: 'EXPENSE', key: 'cleaning_products', nameEn: 'Cleaning Products', nameHi: 'सफाई सामग्री' },
  { type: 'EXPENSE', key: 'personal_care', nameEn: 'Personal Care', nameHi: 'व्यक्तिगत देखभाल' },
  { type: 'EXPENSE', key: 'clothing', nameEn: 'Clothing', nameHi: 'कपड़े' },
  { type: 'EXPENSE', key: 'household_repairs', nameEn: 'Household Repairs', nameHi: 'घर की मरम्मत' },
  { type: 'EXPENSE', key: 'other_expenses', nameEn: 'Other Expenses', nameHi: 'अन्य खर्च' },

  // 4 Income Sources
  { type: 'INCOME', key: 'salary', nameEn: 'Salary', nameHi: 'वेतन' },
  { type: 'INCOME', key: 'business_income', nameEn: 'Business Income', nameHi: 'व्यापार आय' },
  { type: 'INCOME', key: 'family_contribution', nameEn: 'Family Contribution', nameHi: 'पारिवारिक योगदान' },
  { type: 'INCOME', key: 'other_income', nameEn: 'Other Income', nameHi: 'अन्य आय' },
];

export function initDatabase(dbFilePath?: string): DatabaseSync {
  const target = dbFilePath ?? path.resolve(process.cwd(), 'smart_ghar_kharcha.db');
  const db = new DatabaseSync(target);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    -- 1. Users
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE,
      mobile TEXT UNIQUE,
      passwordHash TEXT NOT NULL,
      passwordSalt TEXT NOT NULL,
      languagePref TEXT NOT NULL DEFAULT 'en',
      profilePictureUrl TEXT,
      mobileConsent INTEGER NOT NULL DEFAULT 0,
      resetCodeHash TEXT,
      resetCodeExpiresAt INTEGER,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL
    );

    -- 2. Families
    CREATE TABLE IF NOT EXISTS families (
      id TEXT PRIMARY KEY,
      familyCode TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      ownerUserId TEXT NOT NULL,
      currency TEXT NOT NULL DEFAULT 'INR',
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (ownerUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 3. Family_Members
    CREATE TABLE IF NOT EXISTS family_members (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      userId TEXT NOT NULL,
      role TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'ACTIVE',
      joinedAt INTEGER NOT NULL,
      UNIQUE(familyId, userId),
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 4. Family_Invitations
    CREATE TABLE IF NOT EXISTS family_invitations (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      inviteCode TEXT NOT NULL UNIQUE,
      invitedContact TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL DEFAULT 'MEMBER',
      createdByUserId TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING',
      expiresAt INTEGER NOT NULL,
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (createdByUserId) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 5. Categories
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      type TEXT NOT NULL,
      key TEXT NOT NULL,
      nameEn TEXT NOT NULL,
      nameHi TEXT NOT NULL,
      isDefault INTEGER NOT NULL DEFAULT 1,
      createdByUserId TEXT,
      UNIQUE(familyId, type, key),
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (createdByUserId) REFERENCES users(id) ON DELETE SET NULL
    );

    -- 6. Ration_Items
    CREATE TABLE IF NOT EXISTS ration_items (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      productName TEXT NOT NULL,
      defaultUnit TEXT NOT NULL,
      lastRate REAL NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE CASCADE
    );

    -- 7. Ration_Transactions
    CREATE TABLE IF NOT EXISTS ration_transactions (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      rationItemId TEXT,
      categoryId TEXT NOT NULL,
      productName TEXT NOT NULL,
      categoryName TEXT NOT NULL,
      quantity REAL NOT NULL,
      unit TEXT NOT NULL,
      ratePerUnit REAL NOT NULL,
      totalAmount REAL NOT NULL,
      purchaseDate INTEGER NOT NULL,
      shopName TEXT NOT NULL,
      notes TEXT NOT NULL DEFAULT '',
      addedByUserId TEXT NOT NULL,
      addedByName TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (rationItemId) REFERENCES ration_items(id) ON DELETE SET NULL,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (addedByUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 8. Expenses
    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      categoryName TEXT NOT NULL,
      amount REAL NOT NULL,
      expenseDate INTEGER NOT NULL,
      description TEXT NOT NULL,
      paymentMethod TEXT NOT NULL,
      addedByUserId TEXT NOT NULL,
      addedByName TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (addedByUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 9. Income
    CREATE TABLE IF NOT EXISTS income (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      sourceName TEXT NOT NULL,
      amount REAL NOT NULL,
      incomeDate INTEGER NOT NULL,
      description TEXT NOT NULL,
      addedByUserId TEXT NOT NULL,
      addedByName TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (addedByUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 10. Budgets
    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      monthKey TEXT NOT NULL,
      categoryId TEXT,
      categoryName TEXT NOT NULL,
      limitAmount REAL NOT NULL,
      updatedByUserId TEXT NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE CASCADE,
      FOREIGN KEY (updatedByUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 11. Notifications
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      userId TEXT,
      type TEXT NOT NULL,
      titleEn TEXT NOT NULL,
      titleHi TEXT NOT NULL,
      messageEn TEXT NOT NULL,
      messageHi TEXT NOT NULL,
      isRead INTEGER NOT NULL DEFAULT 0,
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 12. Audit_Logs
    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      actorUserId TEXT NOT NULL,
      actorName TEXT NOT NULL,
      action TEXT NOT NULL,
      entityType TEXT NOT NULL,
      entityId TEXT NOT NULL,
      details TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (actorUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- 13. Join_Requests
    CREATE TABLE IF NOT EXISTS join_requests (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      invitationId TEXT,
      inviteCode TEXT NOT NULL,
      applicantUserId TEXT NOT NULL,
      applicantName TEXT NOT NULL,
      applicantEmail TEXT,
      applicantMobile TEXT,
      mobileConsented INTEGER NOT NULL DEFAULT 0,
      profilePictureUrl TEXT,
      requestedRole TEXT NOT NULL DEFAULT 'MEMBER',
      status TEXT NOT NULL DEFAULT 'PENDING',
      assignedMemberId TEXT,
      reviewedByUserId TEXT,
      reviewedByName TEXT,
      reviewedAt INTEGER,
      decisionNote TEXT NOT NULL DEFAULT '',
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (invitationId) REFERENCES family_invitations(id) ON DELETE SET NULL,
      FOREIGN KEY (applicantUserId) REFERENCES users(id) ON DELETE CASCADE
    );

    -- 14. Custom_Items
    CREATE TABLE IF NOT EXISTS custom_items (
      id TEXT PRIMARY KEY,
      familyId TEXT NOT NULL,
      categoryId TEXT NOT NULL,
      itemType TEXT NOT NULL DEFAULT 'RATION',
      nameEn TEXT NOT NULL,
      nameHi TEXT NOT NULL,
      defaultPrice REAL NOT NULL,
      unit TEXT NOT NULL DEFAULT 'piece',
      notes TEXT NOT NULL DEFAULT '',
      createdByUserId TEXT NOT NULL,
      createdByName TEXT NOT NULL,
      createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL,
      FOREIGN KEY (familyId) REFERENCES families(id) ON DELETE CASCADE,
      FOREIGN KEY (categoryId) REFERENCES categories(id) ON DELETE RESTRICT,
      FOREIGN KEY (createdByUserId) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_ration_family_date ON ration_transactions(familyId, purchaseDate);
    CREATE INDEX IF NOT EXISTS idx_expenses_family_date ON expenses(familyId, expenseDate);
    CREATE INDEX IF NOT EXISTS idx_income_family_date ON income(familyId, incomeDate);
    CREATE INDEX IF NOT EXISTS idx_budgets_family_month ON budgets(familyId, monthKey);
    CREATE INDEX IF NOT EXISTS idx_notifications_family ON notifications(familyId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_audit_family ON audit_logs(familyId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_join_requests_family_status ON join_requests(familyId, status, createdAt);
    CREATE INDEX IF NOT EXISTS idx_join_requests_applicant ON join_requests(applicantUserId, createdAt);
    CREATE INDEX IF NOT EXISTS idx_custom_items_family ON custom_items(familyId, itemType, nameEn);
  `);

  // Non-destructive column migration for existing DB files
  const userCols = (db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>).map((c) => c.name);
  if (!userCols.includes('profilePictureUrl')) {
    db.exec('ALTER TABLE users ADD COLUMN profilePictureUrl TEXT;');
  }
  if (!userCols.includes('mobileConsent')) {
    db.exec('ALTER TABLE users ADD COLUMN mobileConsent INTEGER NOT NULL DEFAULT 0;');
  }

  return db;
}

export function seedDefaultCategoriesForFamily(db: DatabaseSync, familyId: string, createdByUserId: string) {
  const stmt = db.prepare(`
    INSERT INTO categories (id, familyId, type, key, nameEn, nameHi, isDefault, createdByUserId)
    VALUES (?, ?, ?, ?, ?, ?, 1, ?)
  `);
  for (const cat of DEFAULT_CATEGORIES) {
    stmt.run(newId(), familyId, cat.type, cat.key, cat.nameEn, cat.nameHi, createdByUserId);
  }
}

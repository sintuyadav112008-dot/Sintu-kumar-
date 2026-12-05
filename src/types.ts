export type AppLanguage = 'en' | 'hi';
export type FamilyRole = 'OWNER' | 'ADMIN' | 'MEMBER';
export type DashboardPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY' | 'CUSTOM';
export type MainTab = 'HOME' | 'RATION' | 'EXPENSES' | 'REPORTS' | 'PROFILE';

export interface User {
  id: string;
  name: string;
  email: string | null;
  mobile: string | null;
  languagePref: AppLanguage;
  profilePictureUrl: string | null;
  mobileConsent: boolean;
  createdAt: number;
}

export interface FamilySummary {
  memberId: string;
  familyId: string;
  familyCode: string;
  familyName: string;
  ownerUserId: string;
  userId: string;
  role: FamilyRole;
  status: string;
  joinedAt: number;
}

export interface Family {
  id: string;
  familyCode: string;
  name: string;
  ownerUserId: string;
  currency: string;
  createdAt: number;
}

export interface FamilyMemberRow {
  memberId: string;
  familyId: string;
  userId: string;
  name: string;
  email: string | null;
  mobile: string | null;
  profilePictureUrl: string | null;
  role: FamilyRole;
  status: string;
  joinedAt: number;
}

export interface JoinRequest {
  id: string;
  familyId: string;
  invitationId: string | null;
  inviteCode: string;
  applicantUserId: string;
  applicantName: string;
  applicantEmail: string | null;
  applicantMobile: string | null;
  mobileConsented: number;
  profilePictureUrl: string | null;
  requestedRole: FamilyRole;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  assignedMemberId: string | null;
  reviewedByUserId: string | null;
  reviewedByName: string | null;
  reviewedAt: number | null;
  decisionNote: string;
  createdAt: number;
  updatedAt: number;
}

export interface MyJoinRequest {
  id: string;
  familyId: string;
  familyName: string;
  familyCode: string;
  inviteCode: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  assignedMemberId: string | null;
  decisionNote: string;
  createdAt: number;
  reviewedAt: number | null;
}

export interface CustomItem {
  id: string;
  familyId: string;
  categoryId: string;
  itemType: 'RATION' | 'EXPENSE';
  nameEn: string;
  nameHi: string;
  defaultPrice: number;
  unit: string;
  notes: string;
  createdByUserId: string;
  createdByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface FamilyInvitation {
  id: string;
  familyId: string;
  inviteCode: string;
  invitedContact: string;
  role: FamilyRole;
  createdByUserId: string;
  status: 'PENDING' | 'ACCEPTED' | 'REVOKED';
  expiresAt: number;
  createdAt: number;
}

export interface Category {
  id: string;
  familyId: string;
  type: 'RATION' | 'EXPENSE' | 'INCOME';
  key: string;
  nameEn: string;
  nameHi: string;
  isDefault: number;
  createdByUserId: string | null;
}

export interface RationItem {
  id: string;
  familyId: string;
  categoryId: string;
  productName: string;
  defaultUnit: string;
  lastRate: number;
  updatedAt: number;
}

export interface RationTransaction {
  id: string;
  familyId: string;
  rationItemId: string | null;
  categoryId: string;
  productName: string;
  categoryName: string;
  quantity: number;
  unit: string;
  ratePerUnit: number;
  totalAmount: number;
  purchaseDate: number;
  shopName: string;
  notes: string;
  addedByUserId: string;
  addedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface Expense {
  id: string;
  familyId: string;
  categoryId: string;
  categoryName: string;
  amount: number;
  expenseDate: number;
  description: string;
  paymentMethod: string;
  addedByUserId: string;
  addedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface Income {
  id: string;
  familyId: string;
  categoryId: string;
  sourceName: string;
  amount: number;
  incomeDate: number;
  description: string;
  addedByUserId: string;
  addedByName: string;
  createdAt: number;
  updatedAt: number;
}

export interface Budget {
  id: string;
  familyId: string;
  monthKey: string;
  categoryId: string | null;
  categoryName: string;
  limitAmount: number;
  updatedByUserId: string;
  updatedAt: number;
}

export interface NotificationItem {
  id: string;
  familyId: string;
  userId: string | null;
  type: string;
  titleEn: string;
  titleHi: string;
  messageEn: string;
  messageHi: string;
  isRead: number;
  createdAt: number;
}

export interface AuditLog {
  id: string;
  familyId: string;
  actorUserId: string;
  actorName: string;
  action: string;
  entityType: string;
  entityId: string;
  details: string;
  createdAt: number;
}

export interface FamilyBundle {
  family: Family;
  membership: { role: FamilyRole; status: string };
  members: FamilyMemberRow[];
  categories: Category[];
  customItems: CustomItem[];
  rationItems: RationItem[];
  rationTransactions: RationTransaction[];
  expenses: Expense[];
  incomes: Income[];
  budgets: Budget[];
  invitations: FamilyInvitation[];
  joinRequests: JoinRequest[];
  notifications: NotificationItem[];
  auditLogs: AuditLog[];
}

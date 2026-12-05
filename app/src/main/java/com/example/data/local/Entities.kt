package com.example.data.local

import androidx.room.Entity
import androidx.room.ForeignKey
import androidx.room.Index
import androidx.room.PrimaryKey

object FamilyRole {
    const val OWNER = "OWNER"
    const val ADMIN = "ADMIN"
    const val MEMBER = "MEMBER"
}

object MemberStatus {
    const val ACTIVE = "ACTIVE"
    const val REMOVED = "REMOVED"
}

object InvitationStatus {
    const val PENDING = "PENDING"
    const val ACCEPTED = "ACCEPTED"
    const val REVOKED = "REVOKED"
}

object CategoryType {
    const val RATION = "RATION"
    const val EXPENSE = "EXPENSE"
    const val INCOME = "INCOME"
}

object NotificationType {
    const val BUDGET_ALERT = "BUDGET_ALERT"
    const val BUDGET_EXCEEDED = "BUDGET_EXCEEDED"
    const val MEMBER_JOINED = "MEMBER_JOINED"
    const val EXPENSE_ADDED = "EXPENSE_ADDED"
    const val ACCOUNT = "ACCOUNT"
}

// 1. Users
@Entity(
    tableName = "users",
    indices = [
        Index(value = ["email"], unique = true),
        Index(value = ["mobile"], unique = true),
    ],
)
data class UserEntity(
    @PrimaryKey val id: String,
    val name: String,
    val email: String? = null,
    val mobile: String? = null,
    val passwordHash: String,
    val passwordSalt: String,
    val languagePref: String = "en", // "en" or "hi"
    val resetCodeHash: String? = null,
    val resetCodeExpiresAt: Long? = null,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

// 2. Families
@Entity(
    tableName = "families",
    foreignKeys = [
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["ownerUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyCode"], unique = true),
        Index(value = ["ownerUserId"]),
    ],
)
data class FamilyEntity(
    @PrimaryKey val id: String,
    val familyCode: String,
    val name: String,
    val ownerUserId: String,
    val currency: String = "INR",
    val createdAt: Long = System.currentTimeMillis(),
)

// 3. Family_Members
@Entity(
    tableName = "family_members",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["userId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["familyId", "userId"], unique = true),
        Index(value = ["userId"]),
    ],
)
data class FamilyMemberEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val userId: String,
    val role: String, // OWNER, ADMIN, MEMBER
    val status: String = MemberStatus.ACTIVE,
    val joinedAt: Long = System.currentTimeMillis(),
)

// 4. Family_Invitations
@Entity(
    tableName = "family_invitations",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["createdByUserId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["inviteCode"], unique = true),
        Index(value = ["familyId"]),
        Index(value = ["createdByUserId"]),
    ],
)
data class FamilyInvitationEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val inviteCode: String,
    val invitedContact: String = "",
    val role: String = FamilyRole.MEMBER,
    val createdByUserId: String,
    val status: String = InvitationStatus.PENDING,
    val expiresAt: Long,
    val createdAt: Long = System.currentTimeMillis(),
)

// 5. Categories
@Entity(
    tableName = "categories",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["createdByUserId"],
            onDelete = ForeignKey.SET_NULL,
        ),
    ],
    indices = [
        Index(value = ["familyId", "type", "key"], unique = true),
        Index(value = ["createdByUserId"]),
    ],
)
data class CategoryEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val type: String, // RATION, EXPENSE, INCOME
    val key: String,
    val nameEn: String,
    val nameHi: String,
    val isDefault: Boolean = true,
    val createdByUserId: String? = null,
)

// 6. Ration_Items
@Entity(
    tableName = "ration_items",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = CategoryEntity::class,
            parentColumns = ["id"],
            childColumns = ["categoryId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["familyId"]),
        Index(value = ["categoryId"]),
    ],
)
data class RationItemEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val categoryId: String,
    val productName: String,
    val defaultUnit: String,
    val lastRate: Double,
    val updatedAt: Long = System.currentTimeMillis(),
)

// 7. Ration_Transactions
@Entity(
    tableName = "ration_transactions",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = RationItemEntity::class,
            parentColumns = ["id"],
            childColumns = ["rationItemId"],
            onDelete = ForeignKey.SET_NULL,
        ),
        ForeignKey(
            entity = CategoryEntity::class,
            parentColumns = ["id"],
            childColumns = ["categoryId"],
            onDelete = ForeignKey.RESTRICT,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["addedByUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyId", "purchaseDate"]),
        Index(value = ["categoryId"]),
        Index(value = ["addedByUserId"]),
        Index(value = ["rationItemId"]),
    ],
)
data class RationTransactionEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val rationItemId: String? = null,
    val categoryId: String,
    val productName: String,
    val categoryName: String,
    val quantity: Double,
    val unit: String, // kg, gram, litre, packet, piece
    val ratePerUnit: Double,
    val totalAmount: Double,
    val purchaseDate: Long,
    val shopName: String,
    val notes: String = "",
    val addedByUserId: String,
    val addedByName: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

// 8. Expenses
@Entity(
    tableName = "expenses",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = CategoryEntity::class,
            parentColumns = ["id"],
            childColumns = ["categoryId"],
            onDelete = ForeignKey.RESTRICT,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["addedByUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyId", "expenseDate"]),
        Index(value = ["categoryId"]),
        Index(value = ["addedByUserId"]),
    ],
)
data class ExpenseEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val categoryId: String,
    val categoryName: String,
    val amount: Double,
    val expenseDate: Long,
    val description: String,
    val paymentMethod: String, // Cash, UPI, Card, Bank Transfer
    val addedByUserId: String,
    val addedByName: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

// 9. Income
@Entity(
    tableName = "income",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = CategoryEntity::class,
            parentColumns = ["id"],
            childColumns = ["categoryId"],
            onDelete = ForeignKey.RESTRICT,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["addedByUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyId", "incomeDate"]),
        Index(value = ["categoryId"]),
        Index(value = ["addedByUserId"]),
    ],
)
data class IncomeEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val categoryId: String,
    val sourceName: String,
    val amount: Double,
    val incomeDate: Long,
    val description: String,
    val addedByUserId: String,
    val addedByName: String,
    val createdAt: Long = System.currentTimeMillis(),
    val updatedAt: Long = System.currentTimeMillis(),
)

// 10. Budgets
@Entity(
    tableName = "budgets",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = CategoryEntity::class,
            parentColumns = ["id"],
            childColumns = ["categoryId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["updatedByUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyId", "monthKey"]),
        Index(value = ["categoryId"]),
        Index(value = ["updatedByUserId"]),
    ],
)
data class BudgetEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val monthKey: String, // e.g., "2026-12"
    val categoryId: String? = null, // null = Total Monthly Household Budget
    val categoryName: String,
    val limitAmount: Double,
    val updatedByUserId: String,
    val updatedAt: Long = System.currentTimeMillis(),
)

// 11. Notifications
@Entity(
    tableName = "notifications",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["userId"],
            onDelete = ForeignKey.CASCADE,
        ),
    ],
    indices = [
        Index(value = ["familyId", "createdAt"]),
        Index(value = ["userId"]),
    ],
)
data class NotificationEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val userId: String? = null, // null = broadcast to all active family members
    val type: String,
    val titleEn: String,
    val titleHi: String,
    val messageEn: String,
    val messageHi: String,
    val isRead: Boolean = false,
    val createdAt: Long = System.currentTimeMillis(),
)

// 12. Audit_Logs
@Entity(
    tableName = "audit_logs",
    foreignKeys = [
        ForeignKey(
            entity = FamilyEntity::class,
            parentColumns = ["id"],
            childColumns = ["familyId"],
            onDelete = ForeignKey.CASCADE,
        ),
        ForeignKey(
            entity = UserEntity::class,
            parentColumns = ["id"],
            childColumns = ["actorUserId"],
            onDelete = ForeignKey.RESTRICT,
        ),
    ],
    indices = [
        Index(value = ["familyId", "createdAt"]),
        Index(value = ["actorUserId"]),
    ],
)
data class AuditLogEntity(
    @PrimaryKey val id: String,
    val familyId: String,
    val actorUserId: String,
    val actorName: String,
    val action: String, // CREATE, UPDATE, DELETE, JOIN, ROLE_CHANGE, BACKUP, PASSWORD_RESET
    val entityType: String,
    val entityId: String,
    val details: String,
    val createdAt: Long = System.currentTimeMillis(),
)

package com.example.data.local

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

data class FamilyMembershipWithFamily(
    val memberId: String,
    val familyId: String,
    val familyCode: String,
    val familyName: String,
    val ownerUserId: String,
    val userId: String,
    val role: String,
    val status: String,
    val joinedAt: Long,
)

data class MemberProfileRow(
    val memberId: String,
    val familyId: String,
    val userId: String,
    val name: String,
    val email: String?,
    val mobile: String?,
    val role: String,
    val status: String,
    val joinedAt: Long,
)

@Dao
interface UserDao {
    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(user: UserEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(user: UserEntity)

    @Update
    suspend fun update(user: UserEntity)

    @Query("SELECT * FROM users WHERE id = :id LIMIT 1")
    suspend fun getById(id: String): UserEntity?

    @Query("SELECT * FROM users WHERE id = :id LIMIT 1")
    fun observeById(id: String): Flow<UserEntity?>

    @Query("SELECT * FROM users WHERE LOWER(email) = LOWER(:identifier) OR mobile = :identifier LIMIT 1")
    suspend fun getByEmailOrMobile(identifier: String): UserEntity?

    @Query("SELECT * FROM users WHERE LOWER(email) = LOWER(:email) LIMIT 1")
    suspend fun getByEmail(email: String): UserEntity?

    @Query("SELECT * FROM users WHERE mobile = :mobile LIMIT 1")
    suspend fun getByMobile(mobile: String): UserEntity?

    @Query("UPDATE users SET languagePref = :lang, updatedAt = :updatedAt WHERE id = :userId")
    suspend fun updateLanguage(userId: String, lang: String, updatedAt: Long)

    @Query("UPDATE users SET resetCodeHash = :codeHash, resetCodeExpiresAt = :expiresAt, updatedAt = :updatedAt WHERE id = :userId")
    suspend fun setResetCode(userId: String, codeHash: String?, expiresAt: Long?, updatedAt: Long)

    @Query("UPDATE users SET passwordHash = :hash, passwordSalt = :salt, resetCodeHash = NULL, resetCodeExpiresAt = NULL, updatedAt = :updatedAt WHERE id = :userId")
    suspend fun updatePassword(userId: String, hash: String, salt: String, updatedAt: Long)
}

@Dao
interface FamilyDao {
    @Insert(onConflict = OnConflictStrategy.ABORT)
    suspend fun insert(family: FamilyEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(family: FamilyEntity)

    @Query("SELECT * FROM families WHERE id = :familyId LIMIT 1")
    suspend fun getById(familyId: String): FamilyEntity?

    @Query("SELECT * FROM families WHERE id = :familyId LIMIT 1")
    fun observeById(familyId: String): Flow<FamilyEntity?>

    @Query("SELECT * FROM families WHERE UPPER(familyCode) = UPPER(:code) LIMIT 1")
    suspend fun getByFamilyCode(code: String): FamilyEntity?

    @Query("UPDATE families SET name = :name WHERE id = :familyId")
    suspend fun updateName(familyId: String, name: String)
}

@Dao
interface FamilyMemberDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(member: FamilyMemberEntity)

    @Query("SELECT * FROM family_members WHERE familyId = :familyId AND userId = :userId AND status = 'ACTIVE' LIMIT 1")
    suspend fun getActiveMembership(familyId: String, userId: String): FamilyMemberEntity?

    @Query("SELECT * FROM family_members WHERE familyId = :familyId AND userId = :userId LIMIT 1")
    suspend fun getMembershipAnyStatus(familyId: String, userId: String): FamilyMemberEntity?

    @Query(
        """
        SELECT fm.id AS memberId, f.id AS familyId, f.familyCode, f.name AS familyName, f.ownerUserId,
               fm.userId, fm.role, fm.status, fm.joinedAt
        FROM family_members fm
        INNER JOIN families f ON f.id = fm.familyId
        WHERE fm.userId = :userId AND fm.status = 'ACTIVE'
        ORDER BY fm.joinedAt ASC
        """
    )
    fun observeUserFamilies(userId: String): Flow<List<FamilyMembershipWithFamily>>

    @Query(
        """
        SELECT fm.id AS memberId, f.id AS familyId, f.familyCode, f.name AS familyName, f.ownerUserId,
               fm.userId, fm.role, fm.status, fm.joinedAt
        FROM family_members fm
        INNER JOIN families f ON f.id = fm.familyId
        WHERE fm.userId = :userId AND fm.status = 'ACTIVE'
        ORDER BY fm.joinedAt ASC
        """
    )
    suspend fun getUserFamilies(userId: String): List<FamilyMembershipWithFamily>

    @Query(
        """
        SELECT fm.id AS memberId, fm.familyId, fm.userId, u.name, u.email, u.mobile,
               fm.role, fm.status, fm.joinedAt
        FROM family_members fm
        INNER JOIN users u ON u.id = fm.userId
        WHERE fm.familyId = :familyId AND fm.status = 'ACTIVE'
        ORDER BY CASE fm.role WHEN 'OWNER' THEN 0 WHEN 'ADMIN' THEN 1 ELSE 2 END, fm.joinedAt ASC
        """
    )
    fun observeFamilyMembers(familyId: String): Flow<List<MemberProfileRow>>

    @Query("SELECT * FROM family_members WHERE familyId = :familyId")
    suspend fun getAllRawForFamily(familyId: String): List<FamilyMemberEntity>

    @Query("UPDATE family_members SET role = :role WHERE familyId = :familyId AND userId = :userId")
    suspend fun updateRole(familyId: String, userId: String, role: String)

    @Query("UPDATE family_members SET status = 'REMOVED' WHERE familyId = :familyId AND userId = :userId")
    suspend fun removeMember(familyId: String, userId: String)
}

@Dao
interface FamilyInvitationDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(invitation: FamilyInvitationEntity)

    @Query("SELECT * FROM family_invitations WHERE UPPER(inviteCode) = UPPER(:code) LIMIT 1")
    suspend fun getByCode(code: String): FamilyInvitationEntity?

    @Query("SELECT * FROM family_invitations WHERE familyId = :familyId ORDER BY createdAt DESC")
    fun observeForFamily(familyId: String): Flow<List<FamilyInvitationEntity>>

    @Query("SELECT * FROM family_invitations WHERE familyId = :familyId")
    suspend fun getAllForFamily(familyId: String): List<FamilyInvitationEntity>

    @Query("UPDATE family_invitations SET status = :status WHERE id = :id AND familyId = :familyId")
    suspend fun updateStatus(id: String, familyId: String, status: String)
}

@Dao
interface CategoryDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertAll(categories: List<CategoryEntity>)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(category: CategoryEntity)

    @Query("SELECT * FROM categories WHERE familyId = :familyId ORDER BY isDefault DESC, nameEn ASC")
    fun observeForFamily(familyId: String): Flow<List<CategoryEntity>>

    @Query("SELECT * FROM categories WHERE familyId = :familyId")
    suspend fun getAllForFamily(familyId: String): List<CategoryEntity>

    @Query("SELECT * FROM categories WHERE id = :id AND familyId = :familyId LIMIT 1")
    suspend fun getByIdForFamily(id: String, familyId: String): CategoryEntity?

    @Query("DELETE FROM categories WHERE id = :id AND familyId = :familyId AND isDefault = 0")
    suspend fun deleteCustomCategory(id: String, familyId: String)
}

@Dao
interface RationItemDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(item: RationItemEntity)

    @Query("SELECT * FROM ration_items WHERE familyId = :familyId ORDER BY productName ASC")
    fun observeForFamily(familyId: String): Flow<List<RationItemEntity>>

    @Query("SELECT * FROM ration_items WHERE familyId = :familyId")
    suspend fun getAllForFamily(familyId: String): List<RationItemEntity>

    @Query("SELECT * FROM ration_items WHERE familyId = :familyId AND LOWER(productName) = LOWER(:name) LIMIT 1")
    suspend fun findByName(familyId: String, name: String): RationItemEntity?
}

@Dao
interface RationTransactionDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(tx: RationTransactionEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<RationTransactionEntity>)

    @Query("SELECT * FROM ration_transactions WHERE familyId = :familyId ORDER BY purchaseDate DESC, createdAt DESC")
    fun observeForFamily(familyId: String): Flow<List<RationTransactionEntity>>

    @Query("SELECT * FROM ration_transactions WHERE familyId = :familyId ORDER BY purchaseDate DESC")
    suspend fun getAllForFamily(familyId: String): List<RationTransactionEntity>

    @Query("SELECT * FROM ration_transactions WHERE id = :id AND familyId = :familyId LIMIT 1")
    suspend fun getByIdForFamily(id: String, familyId: String): RationTransactionEntity?

    @Query("DELETE FROM ration_transactions WHERE id = :id AND familyId = :familyId")
    suspend fun deleteByIdForFamily(id: String, familyId: String)
}

@Dao
interface ExpenseDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(expense: ExpenseEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<ExpenseEntity>)

    @Query("SELECT * FROM expenses WHERE familyId = :familyId ORDER BY expenseDate DESC, createdAt DESC")
    fun observeForFamily(familyId: String): Flow<List<ExpenseEntity>>

    @Query("SELECT * FROM expenses WHERE familyId = :familyId ORDER BY expenseDate DESC")
    suspend fun getAllForFamily(familyId: String): List<ExpenseEntity>

    @Query("SELECT * FROM expenses WHERE id = :id AND familyId = :familyId LIMIT 1")
    suspend fun getByIdForFamily(id: String, familyId: String): ExpenseEntity?

    @Query("DELETE FROM expenses WHERE id = :id AND familyId = :familyId")
    suspend fun deleteByIdForFamily(id: String, familyId: String)
}

@Dao
interface IncomeDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(income: IncomeEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<IncomeEntity>)

    @Query("SELECT * FROM income WHERE familyId = :familyId ORDER BY incomeDate DESC, createdAt DESC")
    fun observeForFamily(familyId: String): Flow<List<IncomeEntity>>

    @Query("SELECT * FROM income WHERE familyId = :familyId ORDER BY incomeDate DESC")
    suspend fun getAllForFamily(familyId: String): List<IncomeEntity>

    @Query("SELECT * FROM income WHERE id = :id AND familyId = :familyId LIMIT 1")
    suspend fun getByIdForFamily(id: String, familyId: String): IncomeEntity?

    @Query("DELETE FROM income WHERE id = :id AND familyId = :familyId")
    suspend fun deleteByIdForFamily(id: String, familyId: String)
}

@Dao
interface BudgetDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(budget: BudgetEntity)

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(items: List<BudgetEntity>)

    @Query("SELECT * FROM budgets WHERE familyId = :familyId ORDER BY monthKey DESC, categoryName ASC")
    fun observeForFamily(familyId: String): Flow<List<BudgetEntity>>

    @Query("SELECT * FROM budgets WHERE familyId = :familyId")
    suspend fun getAllForFamily(familyId: String): List<BudgetEntity>

    @Query("SELECT * FROM budgets WHERE familyId = :familyId AND monthKey = :monthKey AND categoryId IS NULL LIMIT 1")
    suspend fun getMonthlyTotalBudget(familyId: String, monthKey: String): BudgetEntity?

    @Query("SELECT * FROM budgets WHERE familyId = :familyId AND monthKey = :monthKey AND categoryId = :categoryId LIMIT 1")
    suspend fun getCategoryBudget(familyId: String, monthKey: String, categoryId: String): BudgetEntity?

    @Query("DELETE FROM budgets WHERE id = :id AND familyId = :familyId")
    suspend fun deleteByIdForFamily(id: String, familyId: String)
}

@Dao
interface NotificationDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(notification: NotificationEntity)

    @Query(
        """
        SELECT * FROM notifications
        WHERE familyId = :familyId AND (userId IS NULL OR userId = :userId)
        ORDER BY createdAt DESC
        LIMIT 100
        """
    )
    fun observeForUserInFamily(familyId: String, userId: String): Flow<List<NotificationEntity>>

    @Query("UPDATE notifications SET isRead = 1 WHERE id = :id AND familyId = :familyId")
    suspend fun markRead(id: String, familyId: String)

    @Query("UPDATE notifications SET isRead = 1 WHERE familyId = :familyId AND (userId IS NULL OR userId = :userId)")
    suspend fun markAllRead(familyId: String, userId: String)
}

@Dao
interface AuditLogDao {
    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(log: AuditLogEntity)

    @Query("SELECT * FROM audit_logs WHERE familyId = :familyId ORDER BY createdAt DESC LIMIT 150")
    fun observeForFamily(familyId: String): Flow<List<AuditLogEntity>>

    @Query("SELECT * FROM audit_logs WHERE familyId = :familyId ORDER BY createdAt DESC")
    suspend fun getAllForFamily(familyId: String): List<AuditLogEntity>
}

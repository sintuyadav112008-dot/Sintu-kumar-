package com.example.data.repository

import androidx.room.withTransaction
import com.example.data.local.*
import com.example.data.security.SecurityUtils
import kotlinx.coroutines.flow.Flow
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class FamilyDashboardBundle(
    val family: FamilyEntity,
    val membership: FamilyMemberEntity,
    val members: List<MemberProfileRow>,
    val categories: List<CategoryEntity>,
    val rationItems: List<RationItemEntity>,
    val rationTransactions: List<RationTransactionEntity>,
    val expenses: List<ExpenseEntity>,
    val incomes: List<IncomeEntity>,
    val budgets: List<BudgetEntity>,
    val invitations: List<FamilyInvitationEntity>,
    val notifications: List<NotificationEntity>,
    val auditLogs: List<AuditLogEntity>,
)

object DefaultCategories {
    data class SeedCat(val type: String, val key: String, val nameEn: String, val nameHi: String)

    val all: List<SeedCat> = listOf(
        // 14 Ration Categories
        SeedCat(CategoryType.RATION, "wheat_atta", "Wheat / Atta", "गेहूं / आटा"),
        SeedCat(CategoryType.RATION, "rice", "Rice", "चावल"),
        SeedCat(CategoryType.RATION, "dal", "Dal", "दाल"),
        SeedCat(CategoryType.RATION, "cooking_oil", "Cooking Oil", "खाना पकाने का तेल"),
        SeedCat(CategoryType.RATION, "sugar", "Sugar", "चीनी"),
        SeedCat(CategoryType.RATION, "salt", "Salt", "नमक"),
        SeedCat(CategoryType.RATION, "tea", "Tea", "चाय"),
        SeedCat(CategoryType.RATION, "milk", "Milk", "दूध"),
        SeedCat(CategoryType.RATION, "curd", "Curd", "दही"),
        SeedCat(CategoryType.RATION, "spices", "Spices", "मसाले"),
        SeedCat(CategoryType.RATION, "vegetables", "Vegetables", "सब्जियां"),
        SeedCat(CategoryType.RATION, "fruits", "Fruits", "फल"),
        SeedCat(CategoryType.RATION, "biscuits_snacks", "Biscuits and Snacks", "बिस्कुट और नमकीन"),
        SeedCat(CategoryType.RATION, "other_grocery", "Other Grocery Items", "अन्य किराना सामान"),

        // 15 Household Expense Categories
        SeedCat(CategoryType.EXPENSE, "electricity_bill", "Electricity Bill", "बिजली का बिल"),
        SeedCat(CategoryType.EXPENSE, "water_bill", "Water Bill", "पानी का बिल"),
        SeedCat(CategoryType.EXPENSE, "gas_cylinder", "Gas Cylinder", "गैस सिलेंडर"),
        SeedCat(CategoryType.EXPENSE, "mobile_recharge", "Mobile Recharge", "मोबाइल रिचार्ज"),
        SeedCat(CategoryType.EXPENSE, "internet_bill", "Internet Bill", "इंटरनेट बिल"),
        SeedCat(CategoryType.EXPENSE, "house_rent", "House Rent", "मकान किराया"),
        SeedCat(CategoryType.EXPENSE, "medical_expenses", "Medical Expenses", "चिकित्सा खर्च"),
        SeedCat(CategoryType.EXPENSE, "education_expenses", "Education Expenses", "शिक्षा खर्च"),
        SeedCat(CategoryType.EXPENSE, "transportation", "Transportation", "यातायात"),
        SeedCat(CategoryType.EXPENSE, "petrol_diesel", "Petrol and Diesel", "पेट्रोल और डीज़ल"),
        SeedCat(CategoryType.EXPENSE, "cleaning_products", "Cleaning Products", "सफाई सामग्री"),
        SeedCat(CategoryType.EXPENSE, "personal_care", "Personal Care", "व्यक्तिगत देखभाल"),
        SeedCat(CategoryType.EXPENSE, "clothing", "Clothing", "कपड़े"),
        SeedCat(CategoryType.EXPENSE, "household_repairs", "Household Repairs", "घर की मरम्मत"),
        SeedCat(CategoryType.EXPENSE, "other_expenses", "Other Expenses", "अन्य खर्च"),

        // 4 Income Sources
        SeedCat(CategoryType.INCOME, "salary", "Salary", "वेतन"),
        SeedCat(CategoryType.INCOME, "business_income", "Business Income", "व्यापार आय"),
        SeedCat(CategoryType.INCOME, "family_contribution", "Family Contribution", "पारिवारिक योगदान"),
        SeedCat(CategoryType.INCOME, "other_income", "Other Income", "अन्य आय"),
    )
}

class SmartGharKharchaRepository(private val db: SmartGharKharchaDatabase) {
    private val userDao = db.userDao()
    private val familyDao = db.familyDao()
    private val memberDao = db.familyMemberDao()
    private val invitationDao = db.familyInvitationDao()
    private val categoryDao = db.categoryDao()
    private val rationItemDao = db.rationItemDao()
    private val rationTxDao = db.rationTransactionDao()
    private val expenseDao = db.expenseDao()
    private val incomeDao = db.incomeDao()
    private val budgetDao = db.budgetDao()
    private val notificationDao = db.notificationDao()
    private val auditLogDao = db.auditLogDao()

    // ---------- Auth ----------

    suspend fun registerUser(
        name: String,
        email: String?,
        mobile: String?,
        password: String,
        languagePref: String = "en",
    ): UserEntity {
        val cleanName = name.trim()
        require(cleanName.length >= 2) { "Name must be at least 2 characters." }
        val cleanEmail = email?.trim()?.takeIf { it.isNotEmpty() }?.lowercase(Locale.ROOT)
        val cleanMobile = mobile?.let { SecurityUtils.normalizeMobile(it) }?.takeIf { it.isNotEmpty() }

        require(cleanEmail != null || cleanMobile != null) {
            "Provide either an email address or mobile number."
        }
        if (cleanEmail != null) {
            require(SecurityUtils.isValidEmail(cleanEmail)) { "Invalid email format." }
            if (userDao.getByEmail(cleanEmail) != null) {
                throw IllegalArgumentException("An account with this email already exists.")
            }
        }
        if (cleanMobile != null) {
            require(SecurityUtils.isValidMobile(cleanMobile)) { "Mobile number must be 10-13 digits." }
            if (userDao.getByMobile(cleanMobile) != null) {
                throw IllegalArgumentException("An account with this mobile number already exists.")
            }
        }
        require(password.length >= 6) { "Password must be at least 6 characters." }

        val salt = SecurityUtils.generateSalt()
        val hash = SecurityUtils.hashSecret(password, salt)
        val now = System.currentTimeMillis()
        val user = UserEntity(
            id = SecurityUtils.newId(),
            name = cleanName,
            email = cleanEmail,
            mobile = cleanMobile,
            passwordHash = hash,
            passwordSalt = salt,
            languagePref = languagePref,
            createdAt = now,
            updatedAt = now,
        )
        userDao.insert(user)
        return user
    }

    suspend fun loginUser(identifier: String, password: String): UserEntity {
        val raw = identifier.trim()
        require(raw.isNotEmpty()) { "Enter mobile number or email." }
        require(password.isNotEmpty()) { "Enter password." }

        val normalized = if (raw.contains("@")) raw.lowercase(Locale.ROOT) else SecurityUtils.normalizeMobile(raw)
        val user = userDao.getByEmailOrMobile(normalized)
            ?: throw IllegalArgumentException("Account not found.")
        if (!SecurityUtils.verifySecret(password, user.passwordSalt, user.passwordHash)) {
            throw IllegalArgumentException("Incorrect password.")
        }
        return user
    }

    suspend fun requestPasswordReset(identifier: String): String {
        val raw = identifier.trim()
        require(raw.isNotEmpty()) { "Enter registered mobile number or email." }
        val normalized = if (raw.contains("@")) raw.lowercase(Locale.ROOT) else SecurityUtils.normalizeMobile(raw)
        val user = userDao.getByEmailOrMobile(normalized)
            ?: throw IllegalArgumentException("No account found with that email or mobile number.")

        val code = SecurityUtils.generateResetCode()
        val codeHash = SecurityUtils.hashResetCode(code)
        val expiresAt = System.currentTimeMillis() + 15 * 60 * 1000L
        userDao.setResetCode(user.id, codeHash, expiresAt, System.currentTimeMillis())
        return code
    }

    suspend fun resetPasswordWithCode(identifier: String, code: String, newPassword: String) {
        val raw = identifier.trim()
        require(newPassword.length >= 6) { "New password must be at least 6 characters." }
        val normalized = if (raw.contains("@")) raw.lowercase(Locale.ROOT) else SecurityUtils.normalizeMobile(raw)
        val user = userDao.getByEmailOrMobile(normalized)
            ?: throw IllegalArgumentException("Account not found.")

        val expectedHash = user.resetCodeHash ?: throw IllegalArgumentException("No active reset code. Request a new code.")
        val expiresAt = user.resetCodeExpiresAt ?: 0L
        if (System.currentTimeMillis() > expiresAt) {
            throw IllegalArgumentException("Reset code has expired. Request a new one.")
        }
        if (SecurityUtils.hashResetCode(code) != expectedHash) {
            throw IllegalArgumentException("Invalid reset code.")
        }
        val newSalt = SecurityUtils.generateSalt()
        val newHash = SecurityUtils.hashSecret(newPassword, newSalt)
        val now = System.currentTimeMillis()
        userDao.updatePassword(user.id, newHash, newSalt, now)

        val memberships = memberDao.getUserFamilies(user.id)
        for (m in memberships) {
            notificationDao.insert(
                NotificationEntity(
                    id = SecurityUtils.newId(),
                    familyId = m.familyId,
                    userId = user.id,
                    type = NotificationType.ACCOUNT,
                    titleEn = "Password Reset",
                    titleHi = "पासवर्ड रीसेट",
                    messageEn = "Your account password was successfully reset.",
                    messageHi = "आपके खाते का पासवर्ड सफलतापूर्वक बदल दिया गया है।",
                    createdAt = now,
                )
            )
            auditLogDao.insert(
                AuditLogEntity(
                    id = SecurityUtils.newId(),
                    familyId = m.familyId,
                    actorUserId = user.id,
                    actorName = user.name,
                    action = "PASSWORD_RESET",
                    entityType = "USER",
                    entityId = user.id,
                    details = "Password reset completed",
                    createdAt = now,
                )
            )
        }
    }

    suspend fun changePassword(userId: String, oldPassword: String, newPassword: String) {
        require(newPassword.length >= 6) { "New password must be at least 6 characters." }
        val user = userDao.getById(userId) ?: throw IllegalArgumentException("User not found.")
        if (!SecurityUtils.verifySecret(oldPassword, user.passwordSalt, user.passwordHash)) {
            throw IllegalArgumentException("Current password is incorrect.")
        }
        val salt = SecurityUtils.generateSalt()
        val hash = SecurityUtils.hashSecret(newPassword, salt)
        userDao.updatePassword(user.id, hash, salt, System.currentTimeMillis())
    }

    suspend fun updateLanguagePreference(userId: String, langCode: String) {
        val normalized = if (langCode == "hi") "hi" else "en"
        userDao.updateLanguage(userId, normalized, System.currentTimeMillis())
    }

    fun observeUser(userId: String): Flow<UserEntity?> = userDao.observeById(userId)

    // ---------- Family & RBAC ----------

    fun observeUserFamilies(userId: String): Flow<List<FamilyMembershipWithFamily>> =
        memberDao.observeUserFamilies(userId)

    suspend fun getUserFamilies(userId: String): List<FamilyMembershipWithFamily> =
        memberDao.getUserFamilies(userId)

    suspend fun createFamily(ownerUserId: String, familyName: String): FamilyEntity {
        val cleanName = familyName.trim()
        require(cleanName.length >= 2) { "Family name must be at least 2 characters." }
        val owner = userDao.getById(ownerUserId) ?: throw IllegalArgumentException("User not found.")

        var code = SecurityUtils.generateFamilyCode()
        while (familyDao.getByFamilyCode(code) != null) {
            code = SecurityUtils.generateFamilyCode()
        }

        val now = System.currentTimeMillis()
        val family = FamilyEntity(
            id = SecurityUtils.newId(),
            familyCode = code,
            name = cleanName,
            ownerUserId = ownerUserId,
            createdAt = now,
        )

        db.withTransaction {
            familyDao.insert(family)
            memberDao.upsert(
                FamilyMemberEntity(
                    id = SecurityUtils.newId(),
                    familyId = family.id,
                    userId = ownerUserId,
                    role = FamilyRole.OWNER,
                    status = MemberStatus.ACTIVE,
                    joinedAt = now,
                )
            )
            val seededCategories = DefaultCategories.all.map { seed ->
                CategoryEntity(
                    id = SecurityUtils.newId(),
                    familyId = family.id,
                    type = seed.type,
                    key = seed.key,
                    nameEn = seed.nameEn,
                    nameHi = seed.nameHi,
                    isDefault = true,
                    createdByUserId = ownerUserId,
                )
            }
            categoryDao.insertAll(seededCategories)
            auditLogDao.insert(
                AuditLogEntity(
                    id = SecurityUtils.newId(),
                    familyId = family.id,
                    actorUserId = ownerUserId,
                    actorName = owner.name,
                    action = "CREATE",
                    entityType = "FAMILY",
                    entityId = family.id,
                    details = "Created family ${family.name} (${family.familyCode})",
                    createdAt = now,
                )
            )
        }
        return family
    }

    suspend fun createInvitation(
        actorUserId: String,
        familyId: String,
        role: String,
        invitedContact: String = "",
    ): FamilyInvitationEntity {
        val actorMembership = requireAdminOrOwner(actorUserId, familyId)
        val actor = userDao.getById(actorUserId) ?: throw IllegalArgumentException("User not found.")
        val targetRole = if (role == FamilyRole.ADMIN && actorMembership.role == FamilyRole.OWNER) {
            FamilyRole.ADMIN
        } else {
            FamilyRole.MEMBER
        }
        var inviteCode = SecurityUtils.generateInviteCode()
        while (invitationDao.getByCode(inviteCode) != null) {
            inviteCode = SecurityUtils.generateInviteCode()
        }
        val now = System.currentTimeMillis()
        val invitation = FamilyInvitationEntity(
            id = SecurityUtils.newId(),
            familyId = familyId,
            inviteCode = inviteCode,
            invitedContact = invitedContact.trim(),
            role = targetRole,
            createdByUserId = actorUserId,
            status = InvitationStatus.PENDING,
            expiresAt = now + 7 * 24 * 60 * 60 * 1000L,
            createdAt = now,
        )
        invitationDao.upsert(invitation)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "CREATE",
                entityType = "INVITATION",
                entityId = invitation.id,
                details = "Generated invite ${invitation.inviteCode} ($targetRole)",
                createdAt = now,
            )
        )
        return invitation
    }

    suspend fun revokeInvitation(actorUserId: String, familyId: String, invitationId: String) {
        requireAdminOrOwner(actorUserId, familyId)
        invitationDao.updateStatus(invitationId, familyId, InvitationStatus.REVOKED)
    }

    suspend fun joinFamilyByInviteCode(userId: String, rawInviteCode: String): FamilyEntity {
        val code = rawInviteCode.trim().uppercase(Locale.ROOT)
        require(code.isNotEmpty()) { "Enter invitation code." }
        val user = userDao.getById(userId) ?: throw IllegalArgumentException("User not found.")
        val invite = invitationDao.getByCode(code)
            ?: throw IllegalArgumentException("Invitation code not found.")
        if (invite.status != InvitationStatus.PENDING) {
            throw IllegalArgumentException("This invitation code is no longer active.")
        }
        if (System.currentTimeMillis() > invite.expiresAt) {
            throw IllegalArgumentException("This invitation code has expired.")
        }
        val family = familyDao.getById(invite.familyId)
            ?: throw IllegalArgumentException("Target family does not exist.")

        val existing = memberDao.getMembershipAnyStatus(family.id, userId)
        val now = System.currentTimeMillis()
        db.withTransaction {
            memberDao.upsert(
                FamilyMemberEntity(
                    id = existing?.id ?: SecurityUtils.newId(),
                    familyId = family.id,
                    userId = userId,
                    role = invite.role,
                    status = MemberStatus.ACTIVE,
                    joinedAt = now,
                )
            )
            invitationDao.updateStatus(invite.id, family.id, InvitationStatus.ACCEPTED)
            notificationDao.insert(
                NotificationEntity(
                    id = SecurityUtils.newId(),
                    familyId = family.id,
                    userId = null,
                    type = NotificationType.MEMBER_JOINED,
                    titleEn = "New Family Member Joined",
                    titleHi = "नया सदस्य जुड़ा",
                    messageEn = "${user.name} joined ${family.name} as ${invite.role}.",
                    messageHi = "${user.name} परिवार ${family.name} में शामिल हुए।",
                    createdAt = now,
                )
            )
            auditLogDao.insert(
                AuditLogEntity(
                    id = SecurityUtils.newId(),
                    familyId = family.id,
                    actorUserId = userId,
                    actorName = user.name,
                    action = "JOIN",
                    entityType = "FAMILY_MEMBER",
                    entityId = userId,
                    details = "${user.name} joined via invite $code",
                    createdAt = now,
                )
            )
        }
        return family
    }

    suspend fun updateMemberRole(
        actorUserId: String,
        familyId: String,
        targetUserId: String,
        newRole: String,
    ) {
        val actorMembership = requireAdminOrOwner(actorUserId, familyId)
        if (actorMembership.role != FamilyRole.OWNER) {
            throw SecurityException("Only the Family Owner can change member roles.")
        }
        if (targetUserId == actorUserId) {
            throw IllegalArgumentException("Owner cannot demote themselves.")
        }
        require(newRole == FamilyRole.ADMIN || newRole == FamilyRole.MEMBER) { "Invalid role." }
        val target = memberDao.getActiveMembership(familyId, targetUserId)
            ?: throw IllegalArgumentException("Target member not found.")
        if (target.role == FamilyRole.OWNER) {
            throw SecurityException("Cannot modify Owner role.")
        }
        val actor = userDao.getById(actorUserId)!!
        val targetUser = userDao.getById(targetUserId)!!
        memberDao.updateRole(familyId, targetUserId, newRole)
        val now = System.currentTimeMillis()
        notificationDao.insert(
            NotificationEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                userId = targetUserId,
                type = NotificationType.ACCOUNT,
                titleEn = "Role Updated",
                titleHi = "भूमिका अपडेट हुई",
                messageEn = "Your role in the family was updated to $newRole.",
                messageHi = "परिवार में आपकी भूमिका बदलकर $newRole कर दी गई है।",
                createdAt = now,
            )
        )
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "ROLE_CHANGE",
                entityType = "FAMILY_MEMBER",
                entityId = targetUserId,
                details = "Changed ${targetUser.name} role to $newRole",
                createdAt = now,
            )
        )
    }

    suspend fun removeMember(actorUserId: String, familyId: String, targetUserId: String) {
        val actorMembership = requireAdminOrOwner(actorUserId, familyId)
        val target = memberDao.getActiveMembership(familyId, targetUserId)
            ?: throw IllegalArgumentException("Member not found.")
        if (target.role == FamilyRole.OWNER) {
            throw SecurityException("Cannot remove the Family Owner.")
        }
        if (actorMembership.role == FamilyRole.ADMIN && target.role == FamilyRole.ADMIN) {
            throw SecurityException("Admins cannot remove other Admins.")
        }
        val actor = userDao.getById(actorUserId)!!
        val targetUser = userDao.getById(targetUserId)!!
        memberDao.removeMember(familyId, targetUserId)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "DELETE",
                entityType = "FAMILY_MEMBER",
                entityId = targetUserId,
                details = "Removed ${targetUser.name} from family",
                createdAt = System.currentTimeMillis(),
            )
        )
    }

    // ---------- Reactive Streams (Strict Family-Scoped) ----------

    fun observeFamily(familyId: String): Flow<FamilyEntity?> = familyDao.observeById(familyId)
    fun observeMembers(familyId: String): Flow<List<MemberProfileRow>> = memberDao.observeFamilyMembers(familyId)
    fun observeInvitations(familyId: String): Flow<List<FamilyInvitationEntity>> = invitationDao.observeForFamily(familyId)
    fun observeCategories(familyId: String): Flow<List<CategoryEntity>> = categoryDao.observeForFamily(familyId)
    fun observeRationItems(familyId: String): Flow<List<RationItemEntity>> = rationItemDao.observeForFamily(familyId)
    fun observeRationTransactions(familyId: String): Flow<List<RationTransactionEntity>> = rationTxDao.observeForFamily(familyId)
    fun observeExpenses(familyId: String): Flow<List<ExpenseEntity>> = expenseDao.observeForFamily(familyId)
    fun observeIncome(familyId: String): Flow<List<IncomeEntity>> = incomeDao.observeForFamily(familyId)
    fun observeBudgets(familyId: String): Flow<List<BudgetEntity>> = budgetDao.observeForFamily(familyId)
    fun observeNotifications(familyId: String, userId: String): Flow<List<NotificationEntity>> =
        notificationDao.observeForUserInFamily(familyId, userId)
    fun observeAuditLogs(familyId: String): Flow<List<AuditLogEntity>> = auditLogDao.observeForFamily(familyId)

    // ---------- Categories ----------

    suspend fun addCustomCategory(
        actorUserId: String,
        familyId: String,
        type: String,
        nameEn: String,
        nameHi: String,
    ): CategoryEntity {
        requireActiveMember(actorUserId, familyId)
        val cleanEn = nameEn.trim()
        require(cleanEn.isNotEmpty()) { "Category name cannot be empty." }
        val cleanHi = nameHi.trim().ifEmpty { cleanEn }
        val key = "custom_" + cleanEn.lowercase(Locale.ROOT).replace(Regex("[^a-z0-9]+"), "_") + "_" + (System.currentTimeMillis() % 10000)
        val cat = CategoryEntity(
            id = SecurityUtils.newId(),
            familyId = familyId,
            type = type,
            key = key,
            nameEn = cleanEn,
            nameHi = cleanHi,
            isDefault = false,
            createdByUserId = actorUserId,
        )
        categoryDao.upsert(cat)
        return cat
    }

    // ---------- Ration CRUD ----------

    suspend fun upsertRationTransaction(
        actorUserId: String,
        familyId: String,
        existingId: String? = null,
        productName: String,
        categoryId: String,
        quantity: Double,
        unit: String,
        ratePerUnit: Double,
        purchaseDate: Long,
        shopName: String,
        notes: String,
    ): RationTransactionEntity {
        val membership = requireActiveMember(actorUserId, familyId)
        val actor = userDao.getById(actorUserId) ?: throw IllegalArgumentException("User not found.")
        val cleanProduct = productName.trim()
        require(cleanProduct.isNotEmpty()) { "Product name is required." }
        require(quantity > 0.0) { "Quantity must be greater than 0." }
        require(ratePerUnit > 0.0) { "Rate per unit must be greater than 0." }
        val category = categoryDao.getByIdForFamily(categoryId, familyId)
            ?: throw SecurityException("Invalid category for this family.")

        val existing = if (existingId != null) {
            val found = rationTxDao.getByIdForFamily(existingId, familyId)
                ?: throw SecurityException("Ration record not found in this family.")
            if (membership.role == FamilyRole.MEMBER && found.addedByUserId != actorUserId) {
                throw SecurityException("Members can only edit their own entries.")
            }
            found
        } else null

        val totalAmount = kotlin.math.round(quantity * ratePerUnit * 100.0) / 100.0
        val now = System.currentTimeMillis()

        val existingItem = rationItemDao.findByName(familyId, cleanProduct)
        val itemId = existingItem?.id ?: SecurityUtils.newId()
        rationItemDao.upsert(
            RationItemEntity(
                id = itemId,
                familyId = familyId,
                categoryId = category.id,
                productName = cleanProduct,
                defaultUnit = unit,
                lastRate = ratePerUnit,
                updatedAt = now,
            )
        )

        val record = RationTransactionEntity(
            id = existing?.id ?: SecurityUtils.newId(),
            familyId = familyId,
            rationItemId = itemId,
            categoryId = category.id,
            productName = cleanProduct,
            categoryName = category.nameEn,
            quantity = quantity,
            unit = unit,
            ratePerUnit = ratePerUnit,
            totalAmount = totalAmount,
            purchaseDate = purchaseDate,
            shopName = shopName.trim().ifEmpty { "Local Store" },
            notes = notes.trim(),
            addedByUserId = existing?.addedByUserId ?: actorUserId,
            addedByName = existing?.addedByName ?: actor.name,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now,
        )
        rationTxDao.upsert(record)

        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = if (existing == null) "CREATE" else "UPDATE",
                entityType = "RATION",
                entityId = record.id,
                details = "${record.productName} (${record.quantity} ${record.unit}) - ₹${record.totalAmount}",
                createdAt = now,
            )
        )

        if (existing == null) {
            emitExpenseNotificationsAndBudgetCheck(familyId, actor.name, "Ration: ${record.productName}", record.totalAmount, category.id, purchaseDate)
        }
        return record
    }

    suspend fun deleteRationTransaction(actorUserId: String, familyId: String, id: String) {
        val membership = requireActiveMember(actorUserId, familyId)
        val existing = rationTxDao.getByIdForFamily(id, familyId)
            ?: throw SecurityException("Ration record not found in this family.")
        if (membership.role == FamilyRole.MEMBER && existing.addedByUserId != actorUserId) {
            throw SecurityException("Members can only delete their own entries.")
        }
        val actor = userDao.getById(actorUserId)!!
        rationTxDao.deleteByIdForFamily(id, familyId)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "DELETE",
                entityType = "RATION",
                entityId = id,
                details = "Deleted ${existing.productName} (₹${existing.totalAmount})",
                createdAt = System.currentTimeMillis(),
            )
        )
    }

    // ---------- Expense CRUD ----------

    suspend fun upsertExpense(
        actorUserId: String,
        familyId: String,
        existingId: String? = null,
        categoryId: String,
        amount: Double,
        expenseDate: Long,
        description: String,
        paymentMethod: String,
    ): ExpenseEntity {
        val membership = requireActiveMember(actorUserId, familyId)
        val actor = userDao.getById(actorUserId) ?: throw IllegalArgumentException("User not found.")
        require(amount > 0.0) { "Amount must be greater than 0." }
        val category = categoryDao.getByIdForFamily(categoryId, familyId)
            ?: throw SecurityException("Invalid category for this family.")

        val existing = if (existingId != null) {
            val found = expenseDao.getByIdForFamily(existingId, familyId)
                ?: throw SecurityException("Expense record not found in this family.")
            if (membership.role == FamilyRole.MEMBER && found.addedByUserId != actorUserId) {
                throw SecurityException("Members can only edit their own expenses.")
            }
            found
        } else null

        val now = System.currentTimeMillis()
        val expense = ExpenseEntity(
            id = existing?.id ?: SecurityUtils.newId(),
            familyId = familyId,
            categoryId = category.id,
            categoryName = category.nameEn,
            amount = kotlin.math.round(amount * 100.0) / 100.0,
            expenseDate = expenseDate,
            description = description.trim().ifEmpty { category.nameEn },
            paymentMethod = paymentMethod.trim().ifEmpty { "UPI" },
            addedByUserId = existing?.addedByUserId ?: actorUserId,
            addedByName = existing?.addedByName ?: actor.name,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now,
        )
        expenseDao.upsert(expense)

        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = if (existing == null) "CREATE" else "UPDATE",
                entityType = "EXPENSE",
                entityId = expense.id,
                details = "${expense.categoryName}: ₹${expense.amount} (${expense.description})",
                createdAt = now,
            )
        )

        if (existing == null) {
            emitExpenseNotificationsAndBudgetCheck(familyId, actor.name, expense.categoryName, expense.amount, category.id, expenseDate)
        }
        return expense
    }

    suspend fun deleteExpense(actorUserId: String, familyId: String, id: String) {
        val membership = requireActiveMember(actorUserId, familyId)
        val existing = expenseDao.getByIdForFamily(id, familyId)
            ?: throw SecurityException("Expense record not found in this family.")
        if (membership.role == FamilyRole.MEMBER && existing.addedByUserId != actorUserId) {
            throw SecurityException("Members can only delete their own expenses.")
        }
        val actor = userDao.getById(actorUserId)!!
        expenseDao.deleteByIdForFamily(id, familyId)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "DELETE",
                entityType = "EXPENSE",
                entityId = id,
                details = "Deleted ${existing.categoryName} (₹${existing.amount})",
                createdAt = System.currentTimeMillis(),
            )
        )
    }

    // ---------- Income CRUD ----------

    suspend fun upsertIncome(
        actorUserId: String,
        familyId: String,
        existingId: String? = null,
        categoryId: String,
        amount: Double,
        incomeDate: Long,
        description: String,
    ): IncomeEntity {
        val membership = requireActiveMember(actorUserId, familyId)
        val actor = userDao.getById(actorUserId) ?: throw IllegalArgumentException("User not found.")
        require(amount > 0.0) { "Amount must be greater than 0." }
        val category = categoryDao.getByIdForFamily(categoryId, familyId)
            ?: throw SecurityException("Invalid income source category for this family.")

        val existing = if (existingId != null) {
            val found = incomeDao.getByIdForFamily(existingId, familyId)
                ?: throw SecurityException("Income record not found in this family.")
            if (membership.role == FamilyRole.MEMBER && found.addedByUserId != actorUserId) {
                throw SecurityException("Members can only edit their own income entries.")
            }
            found
        } else null

        val now = System.currentTimeMillis()
        val income = IncomeEntity(
            id = existing?.id ?: SecurityUtils.newId(),
            familyId = familyId,
            categoryId = category.id,
            sourceName = category.nameEn,
            amount = kotlin.math.round(amount * 100.0) / 100.0,
            incomeDate = incomeDate,
            description = description.trim().ifEmpty { category.nameEn },
            addedByUserId = existing?.addedByUserId ?: actorUserId,
            addedByName = existing?.addedByName ?: actor.name,
            createdAt = existing?.createdAt ?: now,
            updatedAt = now,
        )
        incomeDao.upsert(income)

        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = if (existing == null) "CREATE" else "UPDATE",
                entityType = "INCOME",
                entityId = income.id,
                details = "${income.sourceName}: ₹${income.amount}",
                createdAt = now,
            )
        )
        return income
    }

    suspend fun deleteIncome(actorUserId: String, familyId: String, id: String) {
        val membership = requireActiveMember(actorUserId, familyId)
        val existing = incomeDao.getByIdForFamily(id, familyId)
            ?: throw SecurityException("Income record not found in this family.")
        if (membership.role == FamilyRole.MEMBER && existing.addedByUserId != actorUserId) {
            throw SecurityException("Members can only delete their own income entries.")
        }
        val actor = userDao.getById(actorUserId)!!
        incomeDao.deleteByIdForFamily(id, familyId)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "DELETE",
                entityType = "INCOME",
                entityId = id,
                details = "Deleted income ${existing.sourceName} (₹${existing.amount})",
                createdAt = System.currentTimeMillis(),
            )
        )
    }

    // ---------- Budgets ----------

    suspend fun setBudget(
        actorUserId: String,
        familyId: String,
        monthKey: String,
        categoryId: String?,
        limitAmount: Double,
    ): BudgetEntity {
        requireAdminOrOwner(actorUserId, familyId)
        require(limitAmount > 0.0) { "Budget limit must be greater than 0." }
        val actor = userDao.getById(actorUserId)!!
        val catName = if (categoryId == null) {
            "Monthly Household Budget"
        } else {
            val cat = categoryDao.getByIdForFamily(categoryId, familyId)
                ?: throw SecurityException("Invalid category for this family.")
            cat.nameEn
        }
        val existing = if (categoryId == null) {
            budgetDao.getMonthlyTotalBudget(familyId, monthKey)
        } else {
            budgetDao.getCategoryBudget(familyId, monthKey, categoryId)
        }
        val now = System.currentTimeMillis()
        val budget = BudgetEntity(
            id = existing?.id ?: SecurityUtils.newId(),
            familyId = familyId,
            monthKey = monthKey,
            categoryId = categoryId,
            categoryName = catName,
            limitAmount = kotlin.math.round(limitAmount * 100.0) / 100.0,
            updatedByUserId = actorUserId,
            updatedAt = now,
        )
        budgetDao.upsert(budget)
        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "UPDATE",
                entityType = "BUDGET",
                entityId = budget.id,
                details = "Set $catName ($monthKey) to ₹${budget.limitAmount}",
                createdAt = now,
            )
        )
        return budget
    }

    suspend fun deleteBudget(actorUserId: String, familyId: String, budgetId: String) {
        requireAdminOrOwner(actorUserId, familyId)
        budgetDao.deleteByIdForFamily(budgetId, familyId)
    }

    // ---------- Notifications ----------

    suspend fun markNotificationRead(actorUserId: String, familyId: String, notificationId: String) {
        requireActiveMember(actorUserId, familyId)
        notificationDao.markRead(notificationId, familyId)
    }

    suspend fun markAllNotificationsRead(actorUserId: String, familyId: String) {
        requireActiveMember(actorUserId, familyId)
        notificationDao.markAllRead(familyId, actorUserId)
    }

    // ---------- Backup & Recovery ----------

    suspend fun exportFamilyBackupJson(actorUserId: String, familyId: String): String {
        requireAdminOrOwner(actorUserId, familyId)
        val actor = userDao.getById(actorUserId)!!
        val family = familyDao.getById(familyId) ?: throw IllegalArgumentException("Family not found.")
        val categories = categoryDao.getAllForFamily(familyId)
        val rations = rationTxDao.getAllForFamily(familyId)
        val expenses = expenseDao.getAllForFamily(familyId)
        val incomes = incomeDao.getAllForFamily(familyId)
        val budgets = budgetDao.getAllForFamily(familyId)

        val root = JSONObject()
        root.put("version", 1)
        root.put("exportedAt", System.currentTimeMillis())
        root.put("familyId", family.id)
        root.put("familyCode", family.familyCode)
        root.put("familyName", family.name)

        root.put(
            "categories",
            JSONArray().apply {
                categories.forEach { c ->
                    put(
                        JSONObject().apply {
                            put("id", c.id)
                            put("type", c.type)
                            put("key", c.key)
                            put("nameEn", c.nameEn)
                            put("nameHi", c.nameHi)
                            put("isDefault", c.isDefault)
                        }
                    )
                }
            }
        )
        root.put(
            "rationTransactions",
            JSONArray().apply {
                rations.forEach { r ->
                    put(
                        JSONObject().apply {
                            put("id", r.id)
                            put("categoryId", r.categoryId)
                            put("productName", r.productName)
                            put("categoryName", r.categoryName)
                            put("quantity", r.quantity)
                            put("unit", r.unit)
                            put("ratePerUnit", r.ratePerUnit)
                            put("totalAmount", r.totalAmount)
                            put("purchaseDate", r.purchaseDate)
                            put("shopName", r.shopName)
                            put("notes", r.notes)
                            put("addedByName", r.addedByName)
                        }
                    )
                }
            }
        )
        root.put(
            "expenses",
            JSONArray().apply {
                expenses.forEach { e ->
                    put(
                        JSONObject().apply {
                            put("id", e.id)
                            put("categoryId", e.categoryId)
                            put("categoryName", e.categoryName)
                            put("amount", e.amount)
                            put("expenseDate", e.expenseDate)
                            put("description", e.description)
                            put("paymentMethod", e.paymentMethod)
                            put("addedByName", e.addedByName)
                        }
                    )
                }
            }
        )
        root.put(
            "incomes",
            JSONArray().apply {
                incomes.forEach { inc ->
                    put(
                        JSONObject().apply {
                            put("id", inc.id)
                            put("categoryId", inc.categoryId)
                            put("sourceName", inc.sourceName)
                            put("amount", inc.amount)
                            put("incomeDate", inc.incomeDate)
                            put("description", inc.description)
                            put("addedByName", inc.addedByName)
                        }
                    )
                }
            }
        )
        root.put(
            "budgets",
            JSONArray().apply {
                budgets.forEach { b ->
                    put(
                        JSONObject().apply {
                            put("id", b.id)
                            put("monthKey", b.monthKey)
                            put("categoryId", b.categoryId ?: JSONObject.NULL)
                            put("categoryName", b.categoryName)
                            put("limitAmount", b.limitAmount)
                        }
                    )
                }
            }
        )

        auditLogDao.insert(
            AuditLogEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                actorUserId = actorUserId,
                actorName = actor.name,
                action = "BACKUP",
                entityType = "DATABASE",
                entityId = familyId,
                details = "Exported family database backup (${rations.size} ration, ${expenses.size} expenses, ${incomes.size} income)",
                createdAt = System.currentTimeMillis(),
            )
        )
        return root.toString(2)
    }

    suspend fun restoreFamilyBackupJson(actorUserId: String, familyId: String, jsonText: String): Int {
        requireAdminOrOwner(actorUserId, familyId)
        val actor = userDao.getById(actorUserId)!!
        val root = JSONObject(jsonText)
        val existingCats = categoryDao.getAllForFamily(familyId)
        val catByKey = existingCats.associateBy { "${it.type}:${it.key}" }.toMutableMap()
        val catById = existingCats.associateBy { it.id }.toMutableMap()

        var restoredCount = 0
        db.withTransaction {
            val catsArr = root.optJSONArray("categories") ?: JSONArray()
            val idMap = mutableMapOf<String, String>()
            for (i in 0 until catsArr.length()) {
                val obj = catsArr.getJSONObject(i)
                val oldId = obj.getString("id")
                val type = obj.getString("type")
                val key = obj.getString("key")
                val match = catByKey["$type:$key"]
                if (match != null) {
                    idMap[oldId] = match.id
                } else {
                    val newCat = CategoryEntity(
                        id = SecurityUtils.newId(),
                        familyId = familyId,
                        type = type,
                        key = key,
                        nameEn = obj.getString("nameEn"),
                        nameHi = obj.optString("nameHi", obj.getString("nameEn")),
                        isDefault = obj.optBoolean("isDefault", false),
                        createdByUserId = actorUserId,
                    )
                    categoryDao.upsert(newCat)
                    idMap[oldId] = newCat.id
                    catByKey["$type:$key"] = newCat
                    catById[newCat.id] = newCat
                }
            }

            val fallbackRationCatId = existingCats.first { it.type == CategoryType.RATION }.id
            val fallbackExpenseCatId = existingCats.first { it.type == CategoryType.EXPENSE }.id
            val fallbackIncomeCatId = existingCats.first { it.type == CategoryType.INCOME }.id

            val rationsArr = root.optJSONArray("rationTransactions") ?: JSONArray()
            for (i in 0 until rationsArr.length()) {
                val obj = rationsArr.getJSONObject(i)
                val mappedCatId = idMap[obj.optString("categoryId")] ?: fallbackRationCatId
                rationTxDao.upsert(
                    RationTransactionEntity(
                        id = obj.optString("id").ifEmpty { SecurityUtils.newId() },
                        familyId = familyId,
                        rationItemId = null,
                        categoryId = mappedCatId,
                        productName = obj.getString("productName"),
                        categoryName = obj.optString("categoryName", "Other Grocery Items"),
                        quantity = obj.getDouble("quantity"),
                        unit = obj.optString("unit", "kg"),
                        ratePerUnit = obj.getDouble("ratePerUnit"),
                        totalAmount = obj.getDouble("totalAmount"),
                        purchaseDate = obj.getLong("purchaseDate"),
                        shopName = obj.optString("shopName", "Local Store"),
                        notes = obj.optString("notes", ""),
                        addedByUserId = actorUserId,
                        addedByName = obj.optString("addedByName", actor.name),
                    )
                )
                restoredCount++
            }

            val expArr = root.optJSONArray("expenses") ?: JSONArray()
            for (i in 0 until expArr.length()) {
                val obj = expArr.getJSONObject(i)
                val mappedCatId = idMap[obj.optString("categoryId")] ?: fallbackExpenseCatId
                expenseDao.upsert(
                    ExpenseEntity(
                        id = obj.optString("id").ifEmpty { SecurityUtils.newId() },
                        familyId = familyId,
                        categoryId = mappedCatId,
                        categoryName = obj.optString("categoryName", "Other Expenses"),
                        amount = obj.getDouble("amount"),
                        expenseDate = obj.getLong("expenseDate"),
                        description = obj.optString("description", ""),
                        paymentMethod = obj.optString("paymentMethod", "Cash"),
                        addedByUserId = actorUserId,
                        addedByName = obj.optString("addedByName", actor.name),
                    )
                )
                restoredCount++
            }

            val incArr = root.optJSONArray("incomes") ?: JSONArray()
            for (i in 0 until incArr.length()) {
                val obj = incArr.getJSONObject(i)
                val mappedCatId = idMap[obj.optString("categoryId")] ?: fallbackIncomeCatId
                incomeDao.upsert(
                    IncomeEntity(
                        id = obj.optString("id").ifEmpty { SecurityUtils.newId() },
                        familyId = familyId,
                        categoryId = mappedCatId,
                        sourceName = obj.optString("sourceName", "Other Income"),
                        amount = obj.getDouble("amount"),
                        incomeDate = obj.getLong("incomeDate"),
                        description = obj.optString("description", ""),
                        addedByUserId = actorUserId,
                        addedByName = obj.optString("addedByName", actor.name),
                    )
                )
                restoredCount++
            }

            val budArr = root.optJSONArray("budgets") ?: JSONArray()
            for (i in 0 until budArr.length()) {
                val obj = budArr.getJSONObject(i)
                val rawCatId = if (obj.isNull("categoryId")) null else obj.optString("categoryId")
                val mappedCatId = rawCatId?.let { idMap[it] }
                budgetDao.upsert(
                    BudgetEntity(
                        id = obj.optString("id").ifEmpty { SecurityUtils.newId() },
                        familyId = familyId,
                        monthKey = obj.getString("monthKey"),
                        categoryId = mappedCatId,
                        categoryName = obj.optString("categoryName", "Monthly Household Budget"),
                        limitAmount = obj.getDouble("limitAmount"),
                        updatedByUserId = actorUserId,
                    )
                )
                restoredCount++
            }

            auditLogDao.insert(
                AuditLogEntity(
                    id = SecurityUtils.newId(),
                    familyId = familyId,
                    actorUserId = actorUserId,
                    actorName = actor.name,
                    action = "BACKUP",
                    entityType = "DATABASE",
                    entityId = familyId,
                    details = "Restored $restoredCount records from backup",
                    createdAt = System.currentTimeMillis(),
                )
            )
        }
        return restoredCount
    }

    // ---------- Helpers ----------

    suspend fun requireActiveMember(userId: String, familyId: String): FamilyMemberEntity {
        return memberDao.getActiveMembership(familyId, userId)
            ?: throw SecurityException("Access denied: User is not an active member of this family.")
    }

    suspend fun requireAdminOrOwner(userId: String, familyId: String): FamilyMemberEntity {
        val m = requireActiveMember(userId, familyId)
        if (m.role != FamilyRole.OWNER && m.role != FamilyRole.ADMIN) {
            throw SecurityException("Permission denied: Owner or Admin role required.")
        }
        return m
    }

    private suspend fun emitExpenseNotificationsAndBudgetCheck(
        familyId: String,
        actorName: String,
        titleLabel: String,
        amount: Double,
        categoryId: String,
        txDate: Long,
    ) {
        val now = System.currentTimeMillis()
        notificationDao.insert(
            NotificationEntity(
                id = SecurityUtils.newId(),
                familyId = familyId,
                userId = null,
                type = NotificationType.EXPENSE_ADDED,
                titleEn = "New Expense Added",
                titleHi = "नया खर्च जोड़ा गया",
                messageEn = "$actorName recorded ₹${formatMoney(amount)} for $titleLabel.",
                messageHi = "$actorName ने $titleLabel के लिए ₹${formatMoney(amount)} दर्ज किए।",
                createdAt = now,
            )
        )

        val monthFormat = SimpleDateFormat("yyyy-MM", Locale.US)
        val monthKey = monthFormat.format(Date(txDate))
        val allExpenses = expenseDao.getAllForFamily(familyId)
            .filter { monthFormat.format(Date(it.expenseDate)) == monthKey }
        val allRation = rationTxDao.getAllForFamily(familyId)
            .filter { monthFormat.format(Date(it.purchaseDate)) == monthKey }

        val monthlySpent = allExpenses.sumOf { it.amount } + allRation.sumOf { it.totalAmount }
        val monthlyBudget = budgetDao.getMonthlyTotalBudget(familyId, monthKey)
        if (monthlyBudget != null && monthlyBudget.limitAmount > 0) {
            val pct = (monthlySpent / monthlyBudget.limitAmount) * 100.0
            if (pct > 100.0) {
                notificationDao.insert(
                    NotificationEntity(
                        id = SecurityUtils.newId(),
                        familyId = familyId,
                        userId = null,
                        type = NotificationType.BUDGET_EXCEEDED,
                        titleEn = "Monthly Budget Exceeded",
                        titleHi = "मासिक बजट सीमा पार",
                        messageEn = "Spent ₹${formatMoney(monthlySpent)} of ₹${formatMoney(monthlyBudget.limitAmount)} (${pct.toInt()}%) for $monthKey.",
                        messageHi = "$monthKey में ₹${formatMoney(monthlyBudget.limitAmount)} में से ₹${formatMoney(monthlySpent)} (${pct.toInt()}%) खर्च हो चुके हैं।",
                        createdAt = now + 1,
                    )
                )
            } else if (pct >= 80.0) {
                notificationDao.insert(
                    NotificationEntity(
                        id = SecurityUtils.newId(),
                        familyId = familyId,
                        userId = null,
                        type = NotificationType.BUDGET_ALERT,
                        titleEn = "Monthly Budget Alert",
                        titleHi = "मासिक बजट चेतावनी",
                        messageEn = "Used ${pct.toInt()}% (₹${formatMoney(monthlySpent)} / ₹${formatMoney(monthlyBudget.limitAmount)}) for $monthKey.",
                        messageHi = "$monthKey का ${pct.toInt()}% बजट (₹${formatMoney(monthlySpent)} / ₹${formatMoney(monthlyBudget.limitAmount)}) उपयोग हो चुका है।",
                        createdAt = now + 1,
                    )
                )
            }
        }

        val catBudget = budgetDao.getCategoryBudget(familyId, monthKey, categoryId)
        if (catBudget != null && catBudget.limitAmount > 0) {
            val catSpent = allExpenses.filter { it.categoryId == categoryId }.sumOf { it.amount } +
                allRation.filter { it.categoryId == categoryId }.sumOf { it.totalAmount }
            if (catSpent > catBudget.limitAmount) {
                notificationDao.insert(
                    NotificationEntity(
                        id = SecurityUtils.newId(),
                        familyId = familyId,
                        userId = null,
                        type = NotificationType.BUDGET_EXCEEDED,
                        titleEn = "Category Budget Exceeded",
                        titleHi = "श्रेणी बजट सीमा पार",
                        messageEn = "${catBudget.categoryName} reached ₹${formatMoney(catSpent)} (limit ₹${formatMoney(catBudget.limitAmount)}).",
                        messageHi = "${catBudget.categoryName} खर्च ₹${formatMoney(catSpent)} (सीमा ₹${formatMoney(catBudget.limitAmount)}) से अधिक हो गया।",
                        createdAt = now + 2,
                    )
                )
            }
        }
    }

    private fun formatMoney(amount: Double): String = String.format(Locale.US, "%.2f", amount)
}

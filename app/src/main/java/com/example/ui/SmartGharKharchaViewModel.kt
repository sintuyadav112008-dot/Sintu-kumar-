package com.example.ui

import android.app.Application
import android.content.Context
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.export.ReportExporter
import com.example.data.export.ReportPayload
import com.example.data.local.*
import com.example.data.repository.SmartGharKharchaRepository
import com.example.ui.i18n.AppLanguage
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch

enum class DashboardPeriod {
    DAILY, WEEKLY, MONTHLY, QUARTERLY, YEARLY, CUSTOM
}

enum class MainTab {
    HOME, RATION, EXPENSES, REPORTS, PROFILE
}

data class SessionIds(
    val userId: String? = null,
    val familyId: String? = null,
)

data class AppUiState(
    val isLoading: Boolean = false,
    val currentUser: UserEntity? = null,
    val language: AppLanguage = AppLanguage.EN,
    val families: List<FamilyMembershipWithFamily> = emptyList(),
    val activeFamily: FamilyEntity? = null,
    val activeMembership: FamilyMemberEntity? = null,
    val members: List<MemberProfileRow> = emptyList(),
    val categories: List<CategoryEntity> = emptyList(),
    val rationItems: List<RationItemEntity> = emptyList(),
    val rationTransactions: List<RationTransactionEntity> = emptyList(),
    val expenses: List<ExpenseEntity> = emptyList(),
    val incomes: List<IncomeEntity> = emptyList(),
    val budgets: List<BudgetEntity> = emptyList(),
    val invitations: List<FamilyInvitationEntity> = emptyList(),
    val notifications: List<NotificationEntity> = emptyList(),
    val auditLogs: List<AuditLogEntity> = emptyList(),
    val errorMessage: String? = null,
    val statusMessage: String? = null,
    val generatedResetCode: String? = null,
)

@OptIn(ExperimentalCoroutinesApi::class)
class SmartGharKharchaViewModel(application: Application) : AndroidViewModel(application) {
    private val prefs = application.getSharedPreferences("sgk_session", Context.MODE_PRIVATE)
    private val db = SmartGharKharchaDatabase.getInstance(application)
    val repository = SmartGharKharchaRepository(db)

    private val sessionIds = MutableStateFlow(
        SessionIds(
            userId = prefs.getString("user_id", null),
            familyId = prefs.getString("family_id", null),
        )
    )

    private val guestLanguage = MutableStateFlow(
        if (prefs.getString("guest_lang", "en") == "hi") AppLanguage.HI else AppLanguage.EN
    )
    private val busyState = MutableStateFlow(false)
    private val errorState = MutableStateFlow<String?>(null)
    private val statusState = MutableStateFlow<String?>(null)
    private val resetCodeState = MutableStateFlow<String?>(null)

    private val currentUserFlow = sessionIds.flatMapLatest { s ->
        if (s.userId == null) flowOf(null) else repository.observeUser(s.userId)
    }

    private val userFamiliesFlow = sessionIds.flatMapLatest { s ->
        if (s.userId == null) flowOf(emptyList()) else repository.observeUserFamilies(s.userId)
    }

    private val activeFamilyFlow = combine(sessionIds, userFamiliesFlow) { s, list ->
        val valid = list.firstOrNull { it.familyId == s.familyId } ?: list.firstOrNull()
        valid?.familyId
    }.distinctUntilChanged()

    private val familyDataFlow = combine(sessionIds, activeFamilyFlow) { s, fid ->
        s.userId to fid
    }.flatMapLatest { (uid, fid) ->
        if (uid == null || fid == null) {
            flowOf(null)
        } else {
            val partA = combine(
                repository.observeFamily(fid),
                repository.observeMembers(fid),
                repository.observeCategories(fid),
                repository.observeRationItems(fid),
                repository.observeRationTransactions(fid),
            ) { family, members, categories, items, rations ->
                listOf(family, members, categories, items, rations)
            }
            val partB = combine(
                repository.observeExpenses(fid),
                repository.observeIncome(fid),
                repository.observeBudgets(fid),
                repository.observeInvitations(fid),
                repository.observeNotifications(fid, uid),
                repository.observeAuditLogs(fid),
            ) { arr ->
                arr.toList()
            }
            combine(partA, partB) { a, b ->
                @Suppress("UNCHECKED_CAST")
                FamilySnapshot(
                    family = a[0] as FamilyEntity?,
                    members = a[1] as List<MemberProfileRow>,
                    categories = a[2] as List<CategoryEntity>,
                    rationItems = a[3] as List<RationItemEntity>,
                    rationTransactions = a[4] as List<RationTransactionEntity>,
                    expenses = b[0] as List<ExpenseEntity>,
                    incomes = b[1] as List<IncomeEntity>,
                    budgets = b[2] as List<BudgetEntity>,
                    invitations = b[3] as List<FamilyInvitationEntity>,
                    notifications = b[4] as List<NotificationEntity>,
                    auditLogs = b[5] as List<AuditLogEntity>,
                )
            }
        }
    }

    val uiState: StateFlow<AppUiState> = combine(
        combine(currentUserFlow, userFamiliesFlow, familyDataFlow, guestLanguage) { user, families, snap, gLang ->
            Quad(user, families, snap, gLang)
        },
        combine(busyState, errorState, statusState, resetCodeState) { busy, err, status, code ->
            Quad(busy, err, status, code)
        },
    ) { left, right ->
        val user = left.first
        val families = left.second
        val snap = left.third
        val gLang = left.fourth
        val lang = when (user?.languagePref) {
            "hi" -> AppLanguage.HI
            "en" -> AppLanguage.EN
            else -> gLang
        }
        val activeMembershipRow = snap?.family?.let { fam ->
            families.firstOrNull { it.familyId == fam.id }
        }
        val activeMemberEntity = if (activeMembershipRow != null && user != null) {
            FamilyMemberEntity(
                id = activeMembershipRow.memberId,
                familyId = activeMembershipRow.familyId,
                userId = user.id,
                role = activeMembershipRow.role,
                status = activeMembershipRow.status,
                joinedAt = activeMembershipRow.joinedAt,
            )
        } else null

        AppUiState(
            isLoading = right.first,
            currentUser = user,
            language = lang,
            families = families,
            activeFamily = snap?.family,
            activeMembership = activeMemberEntity,
            members = snap?.members ?: emptyList(),
            categories = snap?.categories ?: emptyList(),
            rationItems = snap?.rationItems ?: emptyList(),
            rationTransactions = snap?.rationTransactions ?: emptyList(),
            expenses = snap?.expenses ?: emptyList(),
            incomes = snap?.incomes ?: emptyList(),
            budgets = snap?.budgets ?: emptyList(),
            invitations = snap?.invitations ?: emptyList(),
            notifications = snap?.notifications ?: emptyList(),
            auditLogs = snap?.auditLogs ?: emptyList(),
            errorMessage = right.second,
            statusMessage = right.third,
            generatedResetCode = right.fourth,
        )
    }.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), AppUiState())

    private data class FamilySnapshot(
        val family: FamilyEntity?,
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

    private data class Quad<A, B, C, D>(val first: A, val second: B, val third: C, val fourth: D)

    fun clearMessages() {
        errorState.value = null
        statusState.value = null
    }

    fun clearResetCode() {
        resetCodeState.value = null
    }

    fun setGuestLanguage(lang: AppLanguage) {
        guestLanguage.value = lang
        prefs.edit().putString("guest_lang", lang.code).apply()
        val uid = sessionIds.value.userId
        if (uid != null) {
            runAction {
                repository.updateLanguagePreference(uid, lang.code)
            }
        }
    }

    // ---------- Auth Actions ----------

    fun login(identifier: String, password: String) {
        runAction {
            val user = repository.loginUser(identifier, password)
            val families = repository.getUserFamilies(user.id)
            val fid = families.firstOrNull()?.familyId
            saveSession(user.id, fid)
        }
    }

    fun register(name: String, email: String?, mobile: String?, password: String) {
        runAction {
            val user = repository.registerUser(
                name = name,
                email = email,
                mobile = mobile,
                password = password,
                languagePref = guestLanguage.value.code,
            )
            saveSession(user.id, null)
        }
    }

    fun requestResetCode(identifier: String) {
        runAction {
            val code = repository.requestPasswordReset(identifier)
            resetCodeState.value = code
        }
    }

    fun resetPassword(identifier: String, code: String, newPassword: String, onSuccess: () -> Unit) {
        runAction {
            repository.resetPasswordWithCode(identifier, code, newPassword)
            resetCodeState.value = null
            statusState.value = "Password reset successful. Please log in."
            onSuccess()
        }
    }

    fun changePassword(oldPassword: String, newPassword: String, onSuccess: () -> Unit) {
        val uid = sessionIds.value.userId ?: return
        runAction {
            repository.changePassword(uid, oldPassword, newPassword)
            statusState.value = "Password updated."
            onSuccess()
        }
    }

    fun logout() {
        saveSession(null, null)
        clearMessages()
    }

    // ---------- Family Actions ----------

    fun createFamily(name: String) {
        val uid = sessionIds.value.userId ?: return
        runAction {
            val family = repository.createFamily(uid, name)
            saveSession(uid, family.id)
            statusState.value = "Family created: ${family.familyCode}"
        }
    }

    fun joinFamily(inviteCode: String) {
        val uid = sessionIds.value.userId ?: return
        runAction {
            val family = repository.joinFamilyByInviteCode(uid, inviteCode)
            saveSession(uid, family.id)
            statusState.value = "Joined ${family.name}"
        }
    }

    fun switchFamily(familyId: String) {
        val uid = sessionIds.value.userId ?: return
        saveSession(uid, familyId)
    }

    fun generateInvitation(role: String, contact: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            val invite = repository.createInvitation(uid, fid, role, contact)
            statusState.value = "Invite generated: ${invite.inviteCode}"
        }
    }

    fun revokeInvitation(invitationId: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.revokeInvitation(uid, fid, invitationId)
        }
    }

    fun updateMemberRole(targetUserId: String, newRole: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.updateMemberRole(uid, fid, targetUserId, newRole)
            statusState.value = "Member role updated."
        }
    }

    fun removeMember(targetUserId: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.removeMember(uid, fid, targetUserId)
            statusState.value = "Member removed."
        }
    }

    // ---------- Ration Actions ----------

    fun saveRation(
        existingId: String?,
        productName: String,
        categoryId: String,
        quantity: Double,
        unit: String,
        ratePerUnit: Double,
        purchaseDate: Long,
        shopName: String,
        notes: String,
        onDone: () -> Unit,
    ) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.upsertRationTransaction(
                actorUserId = uid,
                familyId = fid,
                existingId = existingId,
                productName = productName,
                categoryId = categoryId,
                quantity = quantity,
                unit = unit,
                ratePerUnit = ratePerUnit,
                purchaseDate = purchaseDate,
                shopName = shopName,
                notes = notes,
            )
            onDone()
        }
    }

    fun deleteRation(id: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.deleteRationTransaction(uid, fid, id)
        }
    }

    // ---------- Expense & Income Actions ----------

    fun saveExpense(
        existingId: String?,
        categoryId: String,
        amount: Double,
        expenseDate: Long,
        description: String,
        paymentMethod: String,
        onDone: () -> Unit,
    ) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.upsertExpense(
                actorUserId = uid,
                familyId = fid,
                existingId = existingId,
                categoryId = categoryId,
                amount = amount,
                expenseDate = expenseDate,
                description = description,
                paymentMethod = paymentMethod,
            )
            onDone()
        }
    }

    fun deleteExpense(id: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.deleteExpense(uid, fid, id)
        }
    }

    fun saveIncome(
        existingId: String?,
        categoryId: String,
        amount: Double,
        incomeDate: Long,
        description: String,
        onDone: () -> Unit,
    ) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.upsertIncome(
                actorUserId = uid,
                familyId = fid,
                existingId = existingId,
                categoryId = categoryId,
                amount = amount,
                incomeDate = incomeDate,
                description = description,
            )
            onDone()
        }
    }

    fun deleteIncome(id: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.deleteIncome(uid, fid, id)
        }
    }

    fun addCustomCategory(type: String, nameEn: String, nameHi: String, onDone: (CategoryEntity) -> Unit) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            val cat = repository.addCustomCategory(uid, fid, type, nameEn, nameHi)
            onDone(cat)
        }
    }

    // ---------- Budgets ----------

    fun setBudget(monthKey: String, categoryId: String?, limitAmount: Double, onDone: () -> Unit) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.setBudget(uid, fid, monthKey, categoryId, limitAmount)
            statusState.value = "Budget saved."
            onDone()
        }
    }

    fun deleteBudget(budgetId: String) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            repository.deleteBudget(uid, fid, budgetId)
        }
    }

    // ---------- Notifications ----------

    fun markNotificationRead(id: String) {
        val (uid, fid) = requireSession() ?: return
        runAction { repository.markNotificationRead(uid, fid, id) }
    }

    fun markAllNotificationsRead() {
        val (uid, fid) = requireSession() ?: return
        runAction { repository.markAllNotificationsRead(uid, fid) }
    }

    // ---------- Export & Backup ----------

    fun exportPdf(context: Context, payload: ReportPayload) {
        runAction {
            val file = ReportExporter.exportPdfReport(context, payload)
            ReportExporter.shareFile(context, file, "application/pdf", "Share PDF Report")
            statusState.value = "PDF ready: ${file.name}"
        }
    }

    fun exportExcel(context: Context, payload: ReportPayload) {
        runAction {
            val file = ReportExporter.exportExcelReport(context, payload)
            ReportExporter.shareFile(context, file, "application/vnd.ms-excel", "Share Excel Report")
            statusState.value = "Excel ready: ${file.name}"
        }
    }

    fun exportBackup(context: Context, onJsonReady: (String) -> Unit) {
        val (uid, fid) = requireSession() ?: return
        val famCode = uiState.value.activeFamily?.familyCode ?: "FAMILY"
        runAction {
            val json = repository.exportFamilyBackupJson(uid, fid)
            val file = ReportExporter.saveBackupFile(context, famCode, json)
            ReportExporter.shareFile(context, file, "application/json", "Share Family Backup")
            statusState.value = "Backup saved: ${file.name}"
            onJsonReady(json)
        }
    }

    fun restoreBackup(jsonText: String, onDone: () -> Unit) {
        val (uid, fid) = requireSession() ?: return
        runAction {
            val count = repository.restoreFamilyBackupJson(uid, fid, jsonText)
            statusState.value = "Restored $count records."
            onDone()
        }
    }

    // ---------- Helpers ----------

    private fun saveSession(userId: String?, familyId: String?) {
        sessionIds.value = SessionIds(userId, familyId)
        prefs.edit().apply {
            if (userId == null) remove("user_id") else putString("user_id", userId)
            if (familyId == null) remove("family_id") else putString("family_id", familyId)
        }.apply()
    }

    private fun requireSession(): Pair<String, String>? {
        val uid = sessionIds.value.userId ?: return null
        val fid = uiState.value.activeFamily?.id ?: sessionIds.value.familyId ?: return null
        return uid to fid
    }

    private fun runAction(block: suspend () -> Unit) {
        viewModelScope.launch {
            busyState.value = true
            errorState.value = null
            try {
                block()
            } catch (e: Exception) {
                errorState.value = e.message ?: "Operation failed."
            } finally {
                busyState.value = false
            }
        }
    }
}

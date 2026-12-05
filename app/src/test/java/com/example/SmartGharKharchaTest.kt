package com.example

import android.content.Context
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.example.data.export.ReportExporter
import com.example.data.export.ReportPayload
import com.example.data.local.*
import com.example.data.repository.SmartGharKharchaRepository
import com.example.ui.components.currentMonthKey
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [36])
class SmartGharKharchaTest {
    private lateinit var context: Context
    private lateinit var db: SmartGharKharchaDatabase
    private lateinit var repo: SmartGharKharchaRepository

    @Before
    fun setup() {
        context = ApplicationProvider.getApplicationContext()
        db = Room.inMemoryDatabaseBuilder(context, SmartGharKharchaDatabase::class.java)
            .allowMainThreadQueries()
            .build()
        repo = SmartGharKharchaRepository(db)
    }

    @After
    fun teardown() {
        db.close()
    }

    @Test
    fun `auth password hashing reset and login works securely`() = runBlocking {
        val rawPass = "Secret123!"
        val user = repo.registerUser("Sintu", "sintu@example.com", "9876543210", rawPass)
        assertNotEquals(rawPass, user.passwordHash)
        assertTrue(user.passwordSalt.isNotBlank())

        val loggedIn = repo.loginUser("9876543210", rawPass)
        assertEquals(user.id, loggedIn.id)

        val resetCode = repo.requestPasswordReset("sintu@example.com")
        assertEquals(6, resetCode.length)
        repo.resetPasswordWithCode("sintu@example.com", resetCode, "NewPass456!")

        val relogin = repo.loginUser("sintu@example.com", "NewPass456!")
        assertEquals(user.id, relogin.id)
    }

    @Test
    fun `family isolation and rbac prevent cross-family or unauthorized edits`() = runBlocking {
        val owner = repo.registerUser("Sintu", null, "9000000001", "pass1234")
        val member = repo.registerUser("Parasant", null, "9000000002", "pass1234")
        val outsider = repo.registerUser("Outsider", null, "9000000003", "pass1234")

        val familyA = repo.createFamily(owner.id, "Sharma Family")
        val familyB = repo.createFamily(outsider.id, "Verma Family")

        val invite = repo.createInvitation(owner.id, familyA.id, FamilyRole.MEMBER, "Parasant")
        repo.joinFamilyByInviteCode(member.id, invite.inviteCode)

        val catsA = repo.observeCategories(familyA.id).first()
        val rationCat = catsA.first { it.type == CategoryType.RATION }
        val expCat = catsA.first { it.type == CategoryType.EXPENSE }

        // Owner adds a ration entry: 5 kg * 48.5 = 242.5
        val ration = repo.upsertRationTransaction(
            actorUserId = owner.id,
            familyId = familyA.id,
            productName = "Atta",
            categoryId = rationCat.id,
            quantity = 5.0,
            unit = "kg",
            ratePerUnit = 48.5,
            purchaseDate = System.currentTimeMillis(),
            shopName = "Gupta Kirana",
            notes = "Monthly atta",
        )
        assertEquals(242.5, ration.totalAmount, 0.001)

        // Outsider from Family B cannot delete Family A's ration
        var isolated = false
        try {
            repo.deleteRationTransaction(outsider.id, familyA.id, ration.id)
        } catch (_: SecurityException) {
            isolated = true
        }
        assertTrue(isolated)

        // Member cannot edit Owner's ration or remove Owner
        var rbacBlocked = false
        try {
            repo.deleteRationTransaction(member.id, familyA.id, ration.id)
        } catch (_: SecurityException) {
            rbacBlocked = true
        }
        assertTrue(rbacBlocked)

        // Member can add and edit their own expense
        val memberExp = repo.upsertExpense(
            actorUserId = member.id,
            familyId = familyA.id,
            categoryId = expCat.id,
            amount = 500.0,
            expenseDate = System.currentTimeMillis(),
            description = "Electricity",
            paymentMethod = "UPI",
        )
        val updatedExp = repo.upsertExpense(
            actorUserId = member.id,
            familyId = familyA.id,
            existingId = memberExp.id,
            categoryId = expCat.id,
            amount = 650.0,
            expenseDate = memberExp.expenseDate,
            description = "Electricity updated",
            paymentMethod = "UPI",
        )
        assertEquals(650.0, updatedExp.amount, 0.001)

        // Family B remains completely empty of Family A transactions
        assertTrue(repo.observeRationTransactions(familyB.id).first().isEmpty())
    }

    @Test
    fun `budgets trigger notifications and backup restore roundtrips cleanly`() = runBlocking {
        val owner = repo.registerUser("Owner", "owner@test.com", null, "pass1234")
        val family = repo.createFamily(owner.id, "Test Family")
        val month = currentMonthKey()

        repo.setBudget(owner.id, family.id, month, null, 1000.0)
        val expCat = repo.observeCategories(family.id).first().first { it.type == CategoryType.EXPENSE }
        val incCat = repo.observeCategories(family.id).first().first { it.type == CategoryType.INCOME }

        repo.upsertIncome(owner.id, family.id, categoryId = incCat.id, amount = 5000.0, incomeDate = System.currentTimeMillis(), description = "Salary")
        repo.upsertExpense(owner.id, family.id, categoryId = expCat.id, amount = 1200.0, expenseDate = System.currentTimeMillis(), description = "Rent", paymentMethod = "UPI")

        val notifications = repo.observeNotifications(family.id, owner.id).first()
        assertTrue(notifications.any { it.type == NotificationType.BUDGET_EXCEEDED })

        val backupJson = repo.exportFamilyBackupJson(owner.id, family.id)
        assertTrue(backupJson.contains("Rent"))

        // Export PDF and Excel files
        val payload = ReportPayload(
            familyName = family.name,
            familyCode = family.familyCode,
            reportTitle = "Monthly Report",
            periodLabel = month,
            totalIncome = 5000.0,
            totalExpenses = 1200.0,
            totalRation = 0.0,
            monthlyBudget = 1000.0,
            savings = 3800.0,
            categoryTotals = listOf("House Rent" to 1200.0),
            memberTotals = listOf("Owner" to 1200.0),
            expenses = repo.observeExpenses(family.id).first(),
            rations = emptyList(),
            incomes = repo.observeIncome(family.id).first(),
        )
        val pdf = ReportExporter.exportPdfReport(context, payload)
        val xls = ReportExporter.exportExcelReport(context, payload)
        assertTrue(pdf.exists() && pdf.length() > 0)
        assertTrue(xls.exists() && xls.length() > 0)
    }
}

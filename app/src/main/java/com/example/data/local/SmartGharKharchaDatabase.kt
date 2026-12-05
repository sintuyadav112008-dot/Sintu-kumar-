package com.example.data.local

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        UserEntity::class,
        FamilyEntity::class,
        FamilyMemberEntity::class,
        FamilyInvitationEntity::class,
        CategoryEntity::class,
        RationItemEntity::class,
        RationTransactionEntity::class,
        ExpenseEntity::class,
        IncomeEntity::class,
        BudgetEntity::class,
        NotificationEntity::class,
        AuditLogEntity::class,
    ],
    version = 1,
    exportSchema = false,
)
abstract class SmartGharKharchaDatabase : RoomDatabase() {
    abstract fun userDao(): UserDao
    abstract fun familyDao(): FamilyDao
    abstract fun familyMemberDao(): FamilyMemberDao
    abstract fun familyInvitationDao(): FamilyInvitationDao
    abstract fun categoryDao(): CategoryDao
    abstract fun rationItemDao(): RationItemDao
    abstract fun rationTransactionDao(): RationTransactionDao
    abstract fun expenseDao(): ExpenseDao
    abstract fun incomeDao(): IncomeDao
    abstract fun budgetDao(): BudgetDao
    abstract fun notificationDao(): NotificationDao
    abstract fun auditLogDao(): AuditLogDao

    companion object {
        @Volatile
        private var INSTANCE: SmartGharKharchaDatabase? = null

        fun getInstance(context: Context): SmartGharKharchaDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    SmartGharKharchaDatabase::class.java,
                    "smart_ghar_kharcha.db",
                )
                    .fallbackToDestructiveMigration(false)
                    .build()
                    .also { INSTANCE = it }
            }
        }
    }
}

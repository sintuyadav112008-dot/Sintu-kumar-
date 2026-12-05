package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.example.ui.DashboardPeriod
import com.example.ui.MainTab
import com.example.ui.SmartGharKharchaViewModel
import com.example.ui.components.endOfDay
import com.example.ui.components.startOfMonth
import com.example.ui.i18n.BilingualStrings
import com.example.ui.screens.*
import com.example.ui.theme.MyApplicationTheme

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            MyApplicationTheme {
                SmartGharKharchaApp()
            }
        }
    }
}

@Composable
fun SmartGharKharchaApp(vm: SmartGharKharchaViewModel = viewModel()) {
    val state by vm.uiState.collectAsStateWithLifecycle()
    val strings = remember(state.language) { BilingualStrings.forLanguage(state.language) }
    val snackbarHostState = remember { SnackbarHostState() }

    LaunchedEffect(state.errorMessage, state.statusMessage) {
        val msg = state.errorMessage ?: state.statusMessage
        if (msg != null) {
            snackbarHostState.showSnackbar(msg)
            vm.clearMessages()
        }
    }

    // 1. Unauthenticated -> Auth Screen
    val user = state.currentUser
    if (user == null) {
        AuthScreen(
            strings = strings,
            language = state.language,
            isLoading = state.isLoading,
            errorMessage = state.errorMessage,
            statusMessage = state.statusMessage,
            generatedResetCode = state.generatedResetCode,
            onLanguageChange = vm::setGuestLanguage,
            onLogin = vm::login,
            onSignUp = vm::register,
            onRequestResetCode = vm::requestResetCode,
            onResetPassword = vm::resetPassword,
            onClearMessages = vm::clearMessages,
        )
        return
    }

    // 2. Authenticated but no active family yet -> Create or Join Family
    if (state.activeFamily == null) {
        FamilyOnboardingScreen(
            userName = user.name,
            strings = strings,
            isLoading = state.isLoading,
            errorMessage = state.errorMessage,
            onCreateFamily = vm::createFamily,
            onJoinFamily = vm::joinFamily,
            onLogout = vm::logout,
        )
        return
    }

    // 3. Main Authenticated Family Workspace
    var selectedTab by remember { mutableStateOf(MainTab.HOME) }
    var period by remember { mutableStateOf(DashboardPeriod.MONTHLY) }
    var customStart by remember { mutableStateOf(startOfMonth()) }
    var customEnd by remember { mutableStateOf(endOfDay()) }

    var expensesSubTab by remember { mutableStateOf(ExpensesSubTab.HOUSEHOLD) }
    var quickAddRation by remember { mutableStateOf(false) }
    var quickAddExpense by remember { mutableStateOf(false) }
    var quickAddIncome by remember { mutableStateOf(false) }

    val navItems = listOf(
        Triple(MainTab.HOME, strings.navHome, Icons.Outlined.Home),
        Triple(MainTab.RATION, strings.navRation, Icons.Outlined.ShoppingBasket),
        Triple(MainTab.EXPENSES, strings.navExpenses, Icons.Outlined.ReceiptLong),
        Triple(MainTab.REPORTS, strings.navReports, Icons.Outlined.Assessment),
        Triple(MainTab.PROFILE, strings.navProfile, Icons.Outlined.Person),
    )

    BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
        val isWide = maxWidth >= 720.dp

        Scaffold(
            snackbarHost = { SnackbarHost(snackbarHostState) },
            bottomBar = {
                if (!isWide) {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        navItems.forEach { (tab, label, icon) ->
                            NavigationBarItem(
                                selected = selectedTab == tab,
                                onClick = { selectedTab = tab },
                                icon = { Icon(icon, contentDescription = label) },
                                label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            )
                        }
                    }
                }
            },
        ) { innerPadding ->
            Row(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                if (isWide) {
                    NavigationRail(containerColor = MaterialTheme.colorScheme.surface) {
                        Spacer(Modifier.height(12.dp))
                        navItems.forEach { (tab, label, icon) ->
                            NavigationRailItem(
                                selected = selectedTab == tab,
                                onClick = { selectedTab = tab },
                                icon = { Icon(icon, contentDescription = label) },
                                label = { Text(label, maxLines = 1) },
                            )
                        }
                    }
                }

                Box(modifier = Modifier.weight(1f).fillMaxHeight()) {
                    when (selectedTab) {
                        MainTab.HOME -> DashboardScreen(
                            state = state,
                            strings = strings,
                            period = period,
                            customStartMillis = customStart,
                            customEndMillis = customEnd,
                            onPeriodChange = { period = it },
                            onCustomRangeChange = { s, e -> customStart = s; customEnd = e },
                            onQuickAddExpense = {
                                expensesSubTab = ExpensesSubTab.HOUSEHOLD
                                quickAddExpense = true
                                selectedTab = MainTab.EXPENSES
                            },
                            onQuickAddRation = {
                                quickAddRation = true
                                selectedTab = MainTab.RATION
                            },
                            onQuickAddIncome = {
                                expensesSubTab = ExpensesSubTab.INCOME
                                quickAddIncome = true
                                selectedTab = MainTab.EXPENSES
                            },
                            onViewAllTransactions = {
                                expensesSubTab = ExpensesSubTab.ALL_TRANSACTIONS
                                selectedTab = MainTab.EXPENSES
                            },
                            onOpenNotifications = {
                                selectedTab = MainTab.PROFILE
                            },
                        )

                        MainTab.RATION -> RationScreen(
                            state = state,
                            strings = strings,
                            openAddImmediately = quickAddRation,
                            onConsumeQuickAdd = { quickAddRation = false },
                            onSaveRation = vm::saveRation,
                            onDeleteRation = vm::deleteRation,
                        )

                        MainTab.EXPENSES -> ExpensesAndIncomeScreen(
                            state = state,
                            strings = strings,
                            initialSubTab = expensesSubTab,
                            openAddExpenseImmediately = quickAddExpense,
                            openAddIncomeImmediately = quickAddIncome,
                            onConsumeQuickTriggers = {
                                quickAddExpense = false
                                quickAddIncome = false
                            },
                            onSaveExpense = vm::saveExpense,
                            onDeleteExpense = vm::deleteExpense,
                            onSaveIncome = vm::saveIncome,
                            onDeleteIncome = vm::deleteIncome,
                            onDeleteRation = vm::deleteRation,
                            onAddCustomCategory = vm::addCustomCategory,
                        )

                        MainTab.REPORTS -> ReportsAndBudgetScreen(
                            state = state,
                            strings = strings,
                            onSetBudget = vm::setBudget,
                            onDeleteBudget = vm::deleteBudget,
                            onExportPdf = vm::exportPdf,
                            onExportExcel = vm::exportExcel,
                        )

                        MainTab.PROFILE -> ProfileAndFamilyScreen(
                            state = state,
                            strings = strings,
                            onLanguageChange = vm::setGuestLanguage,
                            onGenerateInvite = vm::generateInvitation,
                            onRevokeInvite = vm::revokeInvitation,
                            onUpdateMemberRole = vm::updateMemberRole,
                            onRemoveMember = vm::removeMember,
                            onMarkNotificationRead = vm::markNotificationRead,
                            onMarkAllNotificationsRead = vm::markAllNotificationsRead,
                            onSwitchFamily = vm::switchFamily,
                            onCreateFamily = vm::createFamily,
                            onJoinFamily = vm::joinFamily,
                            onExportBackup = vm::exportBackup,
                            onRestoreBackup = vm::restoreBackup,
                            onChangePassword = vm::changePassword,
                            onLogout = vm::logout,
                        )
                    }
                }
            }
        }
    }
}

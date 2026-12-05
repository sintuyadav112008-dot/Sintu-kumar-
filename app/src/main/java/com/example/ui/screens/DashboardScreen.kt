package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.local.ExpenseEntity
import com.example.data.local.RationTransactionEntity
import com.example.ui.AppUiState
import com.example.ui.DashboardPeriod
import com.example.ui.components.*
import com.example.ui.i18n.AppStrings
import com.example.ui.i18n.BilingualStrings
import com.example.ui.theme.*

sealed class RecentTxItem(val dateMillis: Long, val amount: Double, val title: String, val subtitle: String, val isIncome: Boolean) {
    class Ration(val entity: RationTransactionEntity, title: String, subtitle: String) :
        RecentTxItem(entity.purchaseDate, entity.totalAmount, title, subtitle, false)
    class Expense(val entity: ExpenseEntity, title: String, subtitle: String) :
        RecentTxItem(entity.expenseDate, entity.amount, title, subtitle, false)
}

@Composable
fun DashboardScreen(
    state: AppUiState,
    strings: AppStrings,
    period: DashboardPeriod,
    customStartMillis: Long,
    customEndMillis: Long,
    onPeriodChange: (DashboardPeriod) -> Unit,
    onCustomRangeChange: (Long, Long) -> Unit,
    onQuickAddExpense: () -> Unit,
    onQuickAddRation: () -> Unit,
    onQuickAddIncome: () -> Unit,
    onViewAllTransactions: () -> Unit,
    onOpenNotifications: () -> Unit,
) {
    val now = System.currentTimeMillis()
    val (rangeStart, rangeEnd) = when (period) {
        DashboardPeriod.DAILY -> startOfDay(now) to endOfDay(now)
        DashboardPeriod.WEEKLY -> startOfWeek(now) to endOfDay(now)
        DashboardPeriod.MONTHLY -> startOfMonth(now) to endOfDay(now)
        DashboardPeriod.QUARTERLY -> startOfQuarter(now) to endOfDay(now)
        DashboardPeriod.YEARLY -> startOfYear(now) to endOfDay(now)
        DashboardPeriod.CUSTOM -> startOfDay(customStartMillis) to endOfDay(customEndMillis)
    }

    val periodExpenses = remember(state.expenses, rangeStart, rangeEnd) {
        state.expenses.filter { it.expenseDate in rangeStart..rangeEnd }
    }
    val periodRation = remember(state.rationTransactions, rangeStart, rangeEnd) {
        state.rationTransactions.filter { it.purchaseDate in rangeStart..rangeEnd }
    }
    val periodIncome = remember(state.incomes, rangeStart, rangeEnd) {
        state.incomes.filter { it.incomeDate in rangeStart..rangeEnd }
    }

    val todayStart = startOfDay(now)
    val todayEnd = endOfDay(now)
    val todaysTotal = remember(state.expenses, state.rationTransactions, todayStart, todayEnd) {
        state.expenses.filter { it.expenseDate in todayStart..todayEnd }.sumOf { it.amount } +
            state.rationTransactions.filter { it.purchaseDate in todayStart..todayEnd }.sumOf { it.totalAmount }
    }

    val monthKey = currentMonthKey(now)
    val monthlyBudget = remember(state.budgets, monthKey) {
        state.budgets.firstOrNull { it.monthKey == monthKey && it.categoryId == null }?.limitAmount ?: 0.0
    }

    // Current month totals for budget alert & monthly KPIs
    val mStart = startOfMonth(now)
    val mExpenses = remember(state.expenses, mStart, todayEnd) {
        state.expenses.filter { it.expenseDate in mStart..todayEnd }.sumOf { it.amount }
    }
    val mRation = remember(state.rationTransactions, mStart, todayEnd) {
        state.rationTransactions.filter { it.purchaseDate in mStart..todayEnd }.sumOf { it.totalAmount }
    }
    val monthlySpentTotal = mExpenses + mRation

    val totalRationInPeriod = periodRation.sumOf { it.totalAmount }
    val totalHouseholdInPeriod = periodExpenses.sumOf { it.amount }
    val totalExpensesInPeriod = totalRationInPeriod + totalHouseholdInPeriod
    val totalIncomeInPeriod = periodIncome.sumOf { it.amount }
    val remainingBudget = if (monthlyBudget > 0) monthlyBudget - monthlySpentTotal else totalIncomeInPeriod - totalExpensesInPeriod
    val savings = totalIncomeInPeriod - totalExpensesInPeriod

    val categoryMap = remember(state.categories) { state.categories.associateBy { it.id } }
    val categoryTotals = remember(periodExpenses, periodRation, categoryMap, state.language) {
        val map = mutableMapOf<String, Double>()
        periodExpenses.forEach { e ->
            val label = categoryMap[e.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: e.categoryName
            map[label] = (map[label] ?: 0.0) + e.amount
        }
        periodRation.forEach { r ->
            val label = categoryMap[r.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: r.categoryName
            map[label] = (map[label] ?: 0.0) + r.totalAmount
        }
        map
    }

    val recentItems = remember(periodExpenses, periodRation, categoryMap, state.language) {
        val list = mutableListOf<RecentTxItem>()
        periodRation.forEach { r ->
            val cat = categoryMap[r.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: r.categoryName
            val unitLbl = BilingualStrings.unitLabel(r.unit, state.language)
            list.add(RecentTxItem.Ration(r, r.productName, "$cat · ${r.quantity} $unitLbl · ${r.addedByName}"))
        }
        periodExpenses.forEach { e ->
            val cat = categoryMap[e.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: e.categoryName
            list.add(RecentTxItem.Expense(e, cat, "${e.description} · ${e.addedByName}"))
        }
        list.sortedByDescending { it.dateMillis }.take(8)
    }

    val unreadCount = state.notifications.count { !it.isRead }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Header greeting & notification trigger
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = state.activeFamily?.name ?: strings.appName,
                        style = MaterialTheme.typography.titleLarge,
                        color = NavyPrimary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        text = "${state.currentUser?.name ?: ""} · ${state.activeFamily?.familyCode ?: ""}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                BadgedBox(
                    badge = {
                        if (unreadCount > 0) {
                            Badge { Text(unreadCount.toString()) }
                        }
                    },
                ) {
                    IconButton(onClick = onOpenNotifications) {
                        Icon(Icons.Outlined.Notifications, contentDescription = strings.notifications, tint = NavyPrimary)
                    }
                }
            }
        }

        // Budget exceeded / warning alert
        if (monthlyBudget > 0 && monthlySpentTotal > monthlyBudget) {
            item {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = ErrorCrimsonLight,
                    border = BorderStroke(1.dp, ErrorCrimson.copy(alpha = 0.4f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Outlined.WarningAmber, contentDescription = null, tint = ErrorCrimson)
                        Text(
                            text = strings.budgetExceededWarning,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = ErrorCrimson,
                        )
                    }
                }
            }
        } else if (monthlyBudget > 0 && monthlySpentTotal >= monthlyBudget * 0.8) {
            item {
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = WarningAmberLight,
                    border = BorderStroke(1.dp, WarningAmber.copy(alpha = 0.4f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Icon(Icons.Outlined.Info, contentDescription = null, tint = WarningAmber)
                        Text(
                            text = strings.budgetNearWarning,
                            style = MaterialTheme.typography.bodySmall,
                            fontWeight = FontWeight.SemiBold,
                            color = Color(0xFF92400E),
                        )
                    }
                }
            }
        }

        // Dashboard Filter Chips
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val items = listOf(
                        DashboardPeriod.DAILY to strings.filterDaily,
                        DashboardPeriod.WEEKLY to strings.filterWeekly,
                        DashboardPeriod.MONTHLY to strings.filterMonthly,
                        DashboardPeriod.QUARTERLY to strings.filterQuarterly,
                        DashboardPeriod.YEARLY to strings.filterYearly,
                        DashboardPeriod.CUSTOM to strings.filterCustom,
                    )
                    items.forEach { (p, label) ->
                        FilterChip(
                            selected = period == p,
                            onClick = { onPeriodChange(p) },
                            label = { Text(label, maxLines = 1) },
                        )
                    }
                }

                if (period == DashboardPeriod.CUSTOM) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        DatePickerField(
                            label = strings.startDate,
                            dateMillis = customStartMillis,
                            onDateSelected = { onCustomRangeChange(it, customEndMillis) },
                            okLabel = strings.ok,
                            cancelLabel = strings.cancel,
                            modifier = Modifier.weight(1f),
                        )
                        DatePickerField(
                            label = strings.endDate,
                            dateMillis = customEndMillis,
                            onDateSelected = { onCustomRangeChange(customStartMillis, it) },
                            okLabel = strings.ok,
                            cancelLabel = strings.cancel,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        // Primary Hero Summary Card + KPI Grid
        item {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = NavyPrimary,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(
                                text = strings.remainingBalance,
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.8f),
                            )
                            Text(
                                text = formatCurrency(remainingBudget),
                                style = MaterialTheme.typography.headlineMedium.merge(TabularNumberStyle),
                                fontWeight = FontWeight.Bold,
                                color = Color.White,
                            )
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(
                                text = strings.monthlyBudget,
                                style = MaterialTheme.typography.bodySmall,
                                color = Color.White.copy(alpha = 0.8f),
                            )
                            Text(
                                text = if (monthlyBudget > 0) formatCurrency(monthlyBudget) else "—",
                                style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                                fontWeight = FontWeight.SemiBold,
                                color = Color(0xFF86EFAC),
                            )
                        }
                    }

                    if (monthlyBudget > 0) {
                        val progress = (monthlySpentTotal / monthlyBudget).toFloat().coerceIn(0f, 1f)
                        LinearProgressIndicator(
                            progress = { progress },
                            modifier = Modifier.fillMaxWidth().height(8.dp),
                            color = if (monthlySpentTotal > monthlyBudget) Color(0xFFF87171) else Color(0xFF4ADE80),
                            trackColor = Color.White.copy(alpha = 0.2f),
                        )
                    }
                }
            }
        }

        // 2x3 KPI cards
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiMetricCard(
                        title = strings.monthlyIncome,
                        value = formatCurrency(totalIncomeInPeriod),
                        valueColor = GreenAccent,
                        modifier = Modifier.weight(1f),
                    )
                    KpiMetricCard(
                        title = strings.totalExpenses,
                        value = formatCurrency(totalExpensesInPeriod),
                        valueColor = ErrorCrimson,
                        modifier = Modifier.weight(1f),
                    )
                }
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    KpiMetricCard(
                        title = strings.rationExpenses,
                        value = formatCurrency(totalRationInPeriod),
                        valueColor = NavyPrimary,
                        modifier = Modifier.weight(1f),
                    )
                    KpiMetricCard(
                        title = strings.todaysExpenses,
                        value = formatCurrency(todaysTotal),
                        valueColor = WarningAmber,
                        modifier = Modifier.weight(1f),
                    )
                }
                KpiMetricCard(
                    title = strings.monthlySavings,
                    value = formatCurrency(savings),
                    valueColor = if (savings >= 0) GreenAccent else ErrorCrimson,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }

        // Quick Actions
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                Button(
                    onClick = onQuickAddExpense,
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Outlined.ReceiptLong, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.addExpense, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                Button(
                    onClick = onQuickAddRation,
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                ) {
                    Icon(Icons.Outlined.ShoppingBasket, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(strings.addRation, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
                OutlinedButton(
                    onClick = onQuickAddIncome,
                    modifier = Modifier.weight(1f).height(46.dp),
                    shape = RoundedCornerShape(12.dp),
                ) {
                    Icon(Icons.Outlined.AddCard, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(strings.addIncome, maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }

        // Expense Category Chart
        item {
            SectionCard {
                Text(strings.expenseCategoriesChart, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                ExpensePieChart(
                    slices = buildCategorySlices(categoryTotals),
                    emptyText = strings.noDataAvailable,
                )
            }
        }

        // Recent Transactions
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.recentTransactions, style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = onViewAllTransactions) {
                        Text(strings.viewAll)
                    }
                }
                Spacer(Modifier.height(8.dp))
                if (recentItems.isEmpty()) {
                    Text(
                        text = strings.noDataAvailable,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    recentItems.forEachIndexed { idx, item ->
                        if (idx > 0) {
                            HorizontalDivider(modifier = Modifier.padding(vertical = 8.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(item.title, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(
                                    text = "${formatDate(item.dateMillis)} · ${item.subtitle}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Spacer(Modifier.width(12.dp))
                            Text(
                                text = formatCurrency(item.amount),
                                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                fontWeight = FontWeight.Bold,
                                color = ErrorCrimson,
                            )
                        }
                    }
                }
            }
        }
    }
}

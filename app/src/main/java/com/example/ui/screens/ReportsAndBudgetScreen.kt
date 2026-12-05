package com.example.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.export.ReportPayload
import com.example.data.local.CategoryEntity
import com.example.data.local.CategoryType
import com.example.data.local.FamilyRole
import com.example.ui.AppUiState
import com.example.ui.components.*
import com.example.ui.i18n.AppStrings
import com.example.ui.i18n.BilingualStrings
import com.example.ui.theme.*
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

enum class ReportType {
    DAILY, WEEKLY, MONTHLY, YEARLY, RATION, CATEGORY, MEMBER, INCOME_VS_EXPENSE, SAVINGS
}

@Composable
fun ReportsAndBudgetScreen(
    state: AppUiState,
    strings: AppStrings,
    onSetBudget: (String, String?, Double, () -> Unit) -> Unit,
    onDeleteBudget: (String) -> Unit,
    onExportPdf: (android.content.Context, ReportPayload) -> Unit,
    onExportExcel: (android.content.Context, ReportPayload) -> Unit,
) {
    val context = LocalContext.current
    val now = System.currentTimeMillis()
    val monthKey = currentMonthKey(now)
    var selectedReport by remember { mutableStateOf(ReportType.MONTHLY) }
    var showBudgetDialog by remember { mutableStateOf(false) }
    var budgetTargetCatId by remember { mutableStateOf<String?>(null) }

    val canEditBudgets = state.activeMembership?.role == FamilyRole.OWNER || state.activeMembership?.role == FamilyRole.ADMIN
    val categoryMap = remember(state.categories) { state.categories.associateBy { it.id } }

    // Date bounds per selected report
    val (rangeStart, rangeEnd) = when (selectedReport) {
        ReportType.DAILY -> startOfDay(now) to endOfDay(now)
        ReportType.WEEKLY -> startOfWeek(now) to endOfDay(now)
        ReportType.YEARLY -> startOfYear(now) to endOfDay(now)
        else -> startOfMonth(now) to endOfDay(now)
    }

    val filteredExpenses = remember(state.expenses, selectedReport, rangeStart, rangeEnd) {
        if (selectedReport == ReportType.RATION) emptyList()
        else state.expenses.filter { it.expenseDate in rangeStart..rangeEnd }
    }
    val filteredRation = remember(state.rationTransactions, selectedReport, rangeStart, rangeEnd) {
        state.rationTransactions.filter { it.purchaseDate in rangeStart..rangeEnd }
    }
    val filteredIncome = remember(state.incomes, rangeStart, rangeEnd) {
        state.incomes.filter { it.incomeDate in rangeStart..rangeEnd }
    }

    val totalRation = filteredRation.sumOf { it.totalAmount }
    val totalHousehold = filteredExpenses.sumOf { it.amount }
    val totalExpenses = totalRation + totalHousehold
    val totalIncome = filteredIncome.sumOf { it.amount }
    val savings = totalIncome - totalExpenses

    // Monthly budget calculation
    val mStart = startOfMonth(now)
    val mEnd = endOfDay(now)
    val monthSpent = remember(state.expenses, state.rationTransactions, mStart, mEnd) {
        state.expenses.filter { it.expenseDate in mStart..mEnd }.sumOf { it.amount } +
            state.rationTransactions.filter { it.purchaseDate in mStart..mEnd }.sumOf { it.totalAmount }
    }
    val monthlyBudgetRow = state.budgets.firstOrNull { it.monthKey == monthKey && it.categoryId == null }
    val monthlyBudgetLimit = monthlyBudgetRow?.limitAmount ?: 0.0
    val budgetUsedPct = if (monthlyBudgetLimit > 0) ((monthSpent / monthlyBudgetLimit) * 100.0) else 0.0
    val budgetRemaining = monthlyBudgetLimit - monthSpent

    // Category aggregation
    val categoryTotals = remember(filteredExpenses, filteredRation, categoryMap, state.language) {
        val map = mutableMapOf<String, Double>()
        filteredExpenses.forEach { e ->
            val lbl = categoryMap[e.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: e.categoryName
            map[lbl] = (map[lbl] ?: 0.0) + e.amount
        }
        filteredRation.forEach { r ->
            val lbl = categoryMap[r.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: r.categoryName
            map[lbl] = (map[lbl] ?: 0.0) + r.totalAmount
        }
        map.entries.sortedByDescending { it.value }.map { it.key to it.value }
    }

    // Member aggregation
    val memberTotals = remember(filteredExpenses, filteredRation) {
        val map = mutableMapOf<String, Double>()
        filteredExpenses.forEach { e -> map[e.addedByName] = (map[e.addedByName] ?: 0.0) + e.amount }
        filteredRation.forEach { r -> map[r.addedByName] = (map[r.addedByName] ?: 0.0) + r.totalAmount }
        map.entries.sortedByDescending { it.value }.map { it.key to it.value }
    }

    // Trend points (grouped by day or month)
    val trendPoints = remember(filteredExpenses, filteredRation, selectedReport) {
        val fmt = SimpleDateFormat(if (selectedReport == ReportType.YEARLY) "MMM" else "dd MMM", Locale.US)
        val bucket = linkedMapOf<String, Double>()
        val combined = (filteredExpenses.map { it.expenseDate to it.amount } + filteredRation.map { it.purchaseDate to it.totalAmount })
            .sortedBy { it.first }
        combined.forEach { (dt, amt) ->
            val key = fmt.format(Date(dt))
            bucket[key] = (bucket[key] ?: 0.0) + amt
        }
        bucket.entries.map { LinePoint(it.key, it.value) }
    }

    // Monthly Income vs Expense Bar Chart (last 4 months or current breakdown)
    val barGroups = remember(state.incomes, state.expenses, state.rationTransactions, selectedReport, totalIncome, totalExpenses, memberTotals) {
        if (selectedReport == ReportType.MEMBER && memberTotals.isNotEmpty()) {
            memberTotals.take(5).map { (name, amt) -> BarGroup(name.take(8), primaryValue = amt) }
        } else {
            val monthFmt = SimpleDateFormat("yyyy-MM", Locale.US)
            val labelFmt = SimpleDateFormat("MMM", Locale.US)
            val cal = java.util.Calendar.getInstance()
            val groups = mutableListOf<BarGroup>()
            for (offset in 3 downTo 0) {
                val c = cal.clone() as java.util.Calendar
                c.add(java.util.Calendar.MONTH, -offset)
                val mk = monthFmt.format(c.time)
                val lbl = labelFmt.format(c.time)
                val inc = state.incomes.filter { monthFmt.format(Date(it.incomeDate)) == mk }.sumOf { it.amount }
                val exp = state.expenses.filter { monthFmt.format(Date(it.expenseDate)) == mk }.sumOf { it.amount } +
                    state.rationTransactions.filter { monthFmt.format(Date(it.purchaseDate)) == mk }.sumOf { it.totalAmount }
                groups.add(BarGroup(lbl, primaryValue = inc, secondaryValue = exp))
            }
            groups
        }
    }

    val reportTitle = when (selectedReport) {
        ReportType.DAILY -> strings.reportDaily
        ReportType.WEEKLY -> strings.reportWeekly
        ReportType.MONTHLY -> strings.reportMonthly
        ReportType.YEARLY -> strings.reportYearly
        ReportType.RATION -> strings.reportRation
        ReportType.CATEGORY -> strings.reportCategory
        ReportType.MEMBER -> strings.reportMember
        ReportType.INCOME_VS_EXPENSE -> strings.reportIncomeVsExpense
        ReportType.SAVINGS -> strings.reportSavings
    }

    val payload = ReportPayload(
        familyName = state.activeFamily?.name ?: "Sintu and Parasant Smart Kharcha Home",
        familyCode = state.activeFamily?.familyCode ?: "",
        reportTitle = reportTitle,
        periodLabel = "${formatDate(rangeStart)} - ${formatDate(rangeEnd)}",
        totalIncome = totalIncome,
        totalExpenses = totalExpenses,
        totalRation = totalRation,
        monthlyBudget = monthlyBudgetLimit,
        savings = savings,
        categoryTotals = categoryTotals,
        memberTotals = memberTotals,
        expenses = filteredExpenses,
        rations = filteredRation,
        incomes = filteredIncome,
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // Header + Export Buttons
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(strings.reportsAnalytics, style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        onClick = { onExportPdf(context, payload) },
                        shape = RoundedCornerShape(10.dp),
                    ) {
                        Icon(Icons.Outlined.PictureAsPdf, null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(strings.exportPdf, maxLines = 1)
                    }
                    Button(
                        onClick = { onExportExcel(context, payload) },
                        shape = RoundedCornerShape(10.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                    ) {
                        Icon(Icons.Outlined.TableView, null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(strings.exportExcel, maxLines = 1)
                    }
                }
            }
        }

        // Budget Management Section
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.budgetManagement, style = MaterialTheme.typography.titleMedium)
                    if (canEditBudgets) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            TextButton(onClick = { budgetTargetCatId = null; showBudgetDialog = true }) {
                                Text(strings.setMonthlyBudget)
                            }
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))

                if (monthlyBudgetLimit > 0) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Column {
                            Text(strings.budgetUsed, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                text = "${budgetUsedPct.toInt()}% (${formatCurrency(monthSpent)} / ${formatCurrency(monthlyBudgetLimit)})",
                                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                fontWeight = FontWeight.Bold,
                                color = if (budgetUsedPct > 100) ErrorCrimson else NavyPrimary,
                            )
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text(strings.remainingBudget, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(
                                text = formatCurrency(budgetRemaining),
                                style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                fontWeight = FontWeight.Bold,
                                color = if (budgetRemaining < 0) ErrorCrimson else GreenAccent,
                            )
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    LinearProgressIndicator(
                        progress = { (monthSpent / monthlyBudgetLimit).toFloat().coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth().height(8.dp),
                        color = if (monthSpent > monthlyBudgetLimit) ErrorCrimson else GreenAccent,
                    )
                } else {
                    Text(
                        text = strings.noDataAvailable,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                // Category Budgets
                val catBudgets = state.budgets.filter { it.monthKey == monthKey && it.categoryId != null }
                if (catBudgets.isNotEmpty() || canEditBudgets) {
                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                    Spacer(Modifier.height(8.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(strings.setCategoryBudget, style = MaterialTheme.typography.labelLarge)
                        if (canEditBudgets && state.categories.isNotEmpty()) {
                            TextButton(onClick = {
                                budgetTargetCatId = state.categories.first { it.type != CategoryType.INCOME }.id
                                showBudgetDialog = true
                            }) {
                                Icon(Icons.Outlined.Add, null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(strings.setCategoryBudget)
                            }
                        }
                    }
                    catBudgets.forEach { cb ->
                        val spentForCat = state.expenses.filter { it.expenseDate in mStart..mEnd && it.categoryId == cb.categoryId }.sumOf { it.amount } +
                            state.rationTransactions.filter { it.purchaseDate in mStart..mEnd && it.categoryId == cb.categoryId }.sumOf { it.totalAmount }
                        val catLbl = categoryMap[cb.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: cb.categoryName
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(catLbl, style = MaterialTheme.typography.bodyMedium)
                                Text(
                                    text = "${formatCurrency(spentForCat)} / ${formatCurrency(cb.limitAmount)}",
                                    style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                                    color = if (spentForCat > cb.limitAmount) ErrorCrimson else MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (canEditBudgets) {
                                IconButton(onClick = { onDeleteBudget(cb.id) }) {
                                    Icon(Icons.Outlined.DeleteOutline, contentDescription = strings.delete, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }
                }
            }
        }

        // Report Selector Chips (All 9 reports)
        item {
            Row(
                modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val reports = listOf(
                    ReportType.DAILY to strings.reportDaily,
                    ReportType.WEEKLY to strings.reportWeekly,
                    ReportType.MONTHLY to strings.reportMonthly,
                    ReportType.YEARLY to strings.reportYearly,
                    ReportType.RATION to strings.reportRation,
                    ReportType.CATEGORY to strings.reportCategory,
                    ReportType.MEMBER to strings.reportMember,
                    ReportType.INCOME_VS_EXPENSE to strings.reportIncomeVsExpense,
                    ReportType.SAVINGS to strings.reportSavings,
                )
                reports.forEach { (type, lbl) ->
                    FilterChip(
                        selected = selectedReport == type,
                        onClick = { selectedReport = type },
                        label = { Text(lbl, maxLines = 1) },
                    )
                }
            }
        }

        // Active Report Summary KPIs
        item {
            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                KpiMetricCard(
                    title = strings.monthlyIncome,
                    value = formatCurrency(totalIncome),
                    valueColor = GreenAccent,
                    modifier = Modifier.weight(1f),
                )
                KpiMetricCard(
                    title = strings.totalExpenses,
                    value = formatCurrency(totalExpenses),
                    valueColor = ErrorCrimson,
                    modifier = Modifier.weight(1f),
                )
                KpiMetricCard(
                    title = strings.monthlySavings,
                    value = formatCurrency(savings),
                    valueColor = if (savings >= 0) GreenAccent else ErrorCrimson,
                    modifier = Modifier.weight(1f),
                )
            }
        }

        // Pie Chart
        item {
            SectionCard {
                Text(strings.pieChartTitle, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                ExpensePieChart(
                    slices = categoryTotals.mapIndexed { idx, (lbl, amt) ->
                        PieSlice(lbl, amt, ChartPalette[idx % ChartPalette.size])
                    },
                    emptyText = strings.noDataAvailable,
                )
            }
        }

        // Bar Chart
        item {
            SectionCard {
                Text(strings.barChartTitle, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                ComparisonBarChart(
                    groups = barGroups,
                    primaryLabel = if (selectedReport == ReportType.MEMBER) strings.totalExpenses else strings.monthlyIncome,
                    secondaryLabel = if (selectedReport == ReportType.MEMBER) null else strings.totalExpenses,
                    emptyText = strings.noDataAvailable,
                )
            }
        }

        // Line Chart
        item {
            SectionCard {
                Text(strings.lineChartTitle, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(12.dp))
                TrendLineChart(
                    points = trendPoints,
                    emptyText = strings.noDataAvailable,
                )
            }
        }

        // Member-wise Breakdown Table
        item {
            SectionCard {
                Text(strings.reportMember, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                if (memberTotals.isEmpty()) {
                    Text(strings.noDataAvailable, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    memberTotals.forEachIndexed { idx, (name, amt) ->
                        if (idx > 0) HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f))
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(name, style = MaterialTheme.typography.bodyMedium)
                            Text(
                                text = formatCurrency(amt),
                                style = MaterialTheme.typography.bodyMedium.merge(TabularNumberStyle),
                                fontWeight = FontWeight.Bold,
                                color = NavyPrimary,
                            )
                        }
                    }
                }
            }
        }
    }

    if (showBudgetDialog) {
        BudgetDialog(
            categories = state.categories.filter { it.type != CategoryType.INCOME },
            initialCategoryId = budgetTargetCatId,
            language = state.language,
            strings = strings,
            onDismiss = { showBudgetDialog = false },
            onSave = { catId, limit ->
                onSetBudget(monthKey, catId, limit) { showBudgetDialog = false }
            },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun BudgetDialog(
    categories: List<CategoryEntity>,
    initialCategoryId: String?,
    language: com.example.ui.i18n.AppLanguage,
    strings: AppStrings,
    onDismiss: () -> Unit,
    onSave: (String?, Double) -> Unit,
) {
    var selectedCatId by remember { mutableStateOf(initialCategoryId) }
    var amountText by remember { mutableStateOf("") }
    var expanded by remember { mutableStateOf(false) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (selectedCatId == null) strings.setMonthlyBudget else strings.setCategoryBudget) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (initialCategoryId != null && categories.isNotEmpty()) {
                    ExposedDropdownMenuBox(expanded = expanded, onExpandedChange = { expanded = !expanded }) {
                        val selected = categories.firstOrNull { it.id == selectedCatId } ?: categories.first()
                        OutlinedTextField(
                            value = BilingualStrings.categoryLabel(selected, language),
                            onValueChange = {},
                            readOnly = true,
                            label = { Text(strings.category) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = expanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                        )
                        ExposedDropdownMenu(expanded = expanded, onDismissRequest = { expanded = false }) {
                            categories.forEach { c ->
                                DropdownMenuItem(
                                    text = { Text(BilingualStrings.categoryLabel(c, language)) },
                                    onClick = { selectedCatId = c.id; expanded = false },
                                )
                            }
                        }
                    }
                }
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it },
                    label = { Text(strings.amount) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amt = amountText.toDoubleOrNull()
                    if (amt != null && amt > 0) onSave(selectedCatId, amt)
                },
            ) { Text(strings.save) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}

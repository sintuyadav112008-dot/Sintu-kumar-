package com.example.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.data.local.*
import com.example.ui.AppUiState
import com.example.ui.components.*
import com.example.ui.i18n.AppLanguage
import com.example.ui.i18n.AppStrings
import com.example.ui.i18n.BilingualStrings
import com.example.ui.theme.ErrorCrimson
import com.example.ui.theme.GreenAccent
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.TabularNumberStyle

enum class ExpensesSubTab {
    HOUSEHOLD, INCOME, ALL_TRANSACTIONS
}

private enum class TxSortOrder {
    DATE_DESC, DATE_ASC, AMOUNT_DESC, AMOUNT_ASC
}

sealed class UnifiedTransaction(
    val id: String,
    val type: String, // RATION, EXPENSE, INCOME
    val dateMillis: Long,
    val amount: Double,
    val title: String,
    val categoryId: String,
    val categoryLabel: String,
    val subtitle: String,
    val addedByUserId: String,
    val addedByName: String,
    val detailsMap: List<Pair<String, String>>,
) {
    class Expense(val raw: ExpenseEntity, catLabel: String, paymentLabel: String) : UnifiedTransaction(
        id = raw.id,
        type = "EXPENSE",
        dateMillis = raw.expenseDate,
        amount = raw.amount,
        title = catLabel,
        categoryId = raw.categoryId,
        categoryLabel = catLabel,
        subtitle = "${raw.description} · $paymentLabel · ${raw.addedByName}",
        addedByUserId = raw.addedByUserId,
        addedByName = raw.addedByName,
        detailsMap = listOf(
            "Category" to catLabel,
            "Amount" to formatCurrency(raw.amount),
            "Date" to formatDate(raw.expenseDate),
            "Payment" to paymentLabel,
            "Description" to raw.description,
            "Added By" to raw.addedByName,
        ),
    )

    class Ration(val raw: RationTransactionEntity, catLabel: String, unitLabel: String) : UnifiedTransaction(
        id = raw.id,
        type = "RATION",
        dateMillis = raw.purchaseDate,
        amount = raw.totalAmount,
        title = raw.productName,
        categoryId = raw.categoryId,
        categoryLabel = catLabel,
        subtitle = "$catLabel · ${raw.quantity} $unitLabel · ${raw.shopName} · ${raw.addedByName}",
        addedByUserId = raw.addedByUserId,
        addedByName = raw.addedByName,
        detailsMap = listOf(
            "Product" to raw.productName,
            "Category" to catLabel,
            "Quantity" to "${raw.quantity} $unitLabel",
            "Rate" to formatCurrency(raw.ratePerUnit),
            "Total" to formatCurrency(raw.totalAmount),
            "Date" to formatDate(raw.purchaseDate),
            "Shop" to raw.shopName,
            "Notes" to raw.notes.ifEmpty { "—" },
            "Added By" to raw.addedByName,
        ),
    )

    class Income(val raw: IncomeEntity, srcLabel: String) : UnifiedTransaction(
        id = raw.id,
        type = "INCOME",
        dateMillis = raw.incomeDate,
        amount = raw.amount,
        title = srcLabel,
        categoryId = raw.categoryId,
        categoryLabel = srcLabel,
        subtitle = "${raw.description} · ${raw.addedByName}",
        addedByUserId = raw.addedByUserId,
        addedByName = raw.addedByName,
        detailsMap = listOf(
            "Source" to srcLabel,
            "Amount" to formatCurrency(raw.amount),
            "Date" to formatDate(raw.incomeDate),
            "Description" to raw.description,
            "Added By" to raw.addedByName,
        ),
    )
}

private val paymentMethods = listOf("UPI", "Cash", "Card", "Bank Transfer")

@Composable
fun ExpensesAndIncomeScreen(
    state: AppUiState,
    strings: AppStrings,
    initialSubTab: ExpensesSubTab = ExpensesSubTab.HOUSEHOLD,
    openAddExpenseImmediately: Boolean = false,
    openAddIncomeImmediately: Boolean = false,
    onConsumeQuickTriggers: () -> Unit = {},
    onSaveExpense: (String?, String, Double, Long, String, String, () -> Unit) -> Unit,
    onDeleteExpense: (String) -> Unit,
    onSaveIncome: (String?, String, Double, Long, String, () -> Unit) -> Unit,
    onDeleteIncome: (String) -> Unit,
    onDeleteRation: (String) -> Unit,
    onAddCustomCategory: (String, String, String, (CategoryEntity) -> Unit) -> Unit,
) {
    var activeSubTab by remember { mutableStateOf(initialSubTab) }
    LaunchedEffect(initialSubTab) { activeSubTab = initialSubTab }

    val expenseCategories = remember(state.categories) {
        state.categories.filter { it.type == CategoryType.EXPENSE }
    }
    val incomeCategories = remember(state.categories) {
        state.categories.filter { it.type == CategoryType.INCOME }
    }
    val categoryMap = remember(state.categories) { state.categories.associateBy { it.id } }

    var showExpenseDialog by remember { mutableStateOf(false) }
    var editingExpense by remember { mutableStateOf<ExpenseEntity?>(null) }

    var showIncomeDialog by remember { mutableStateOf(false) }
    var editingIncome by remember { mutableStateOf<IncomeEntity?>(null) }

    var showCustomCatDialog by remember { mutableStateOf<String?>(null) } // CategoryType

    var deleteConfirmAction by remember { mutableStateOf<Pair<String, () -> Unit>?>(null) }
    var detailTx by remember { mutableStateOf<UnifiedTransaction?>(null) }

    LaunchedEffect(openAddExpenseImmediately, openAddIncomeImmediately) {
        if (openAddExpenseImmediately) {
            activeSubTab = ExpensesSubTab.HOUSEHOLD
            editingExpense = null
            showExpenseDialog = true
            onConsumeQuickTriggers()
        } else if (openAddIncomeImmediately) {
            activeSubTab = ExpensesSubTab.INCOME
            editingIncome = null
            showIncomeDialog = true
            onConsumeQuickTriggers()
        }
    }

    // Filters for All Transactions & lists
    var searchQuery by remember { mutableStateOf("") }
    var filterCategoryId by remember { mutableStateOf<String?>(null) }
    var filterMemberUserId by remember { mutableStateOf<String?>(null) }
    var sortOrder by remember { mutableStateOf(TxSortOrder.DATE_DESC) }
    var useDateFilter by remember { mutableStateOf(false) }
    var filterStartDate by remember { mutableStateOf(startOfMonth()) }
    var filterEndDate by remember { mutableStateOf(endOfDay()) }

    val currentUserId = state.currentUser?.id
    val currentRole = state.activeMembership?.role

    val unifiedList = remember(
        state.expenses, state.rationTransactions, state.incomes, categoryMap, state.language,
        searchQuery, filterCategoryId, filterMemberUserId, sortOrder, useDateFilter, filterStartDate, filterEndDate,
    ) {
        val all = mutableListOf<UnifiedTransaction>()
        state.expenses.forEach { e ->
            val catLbl = categoryMap[e.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: e.categoryName
            val payLbl = BilingualStrings.paymentMethodLabel(e.paymentMethod, state.language)
            all.add(UnifiedTransaction.Expense(e, catLbl, payLbl))
        }
        state.rationTransactions.forEach { r ->
            val catLbl = categoryMap[r.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: r.categoryName
            val unitLbl = BilingualStrings.unitLabel(r.unit, state.language)
            all.add(UnifiedTransaction.Ration(r, catLbl, unitLbl))
        }
        state.incomes.forEach { inc ->
            val srcLbl = categoryMap[inc.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: inc.sourceName
            all.add(UnifiedTransaction.Income(inc, srcLbl))
        }

        val q = searchQuery.trim().lowercase()
        val filtered = all.filter { tx ->
            val matchesSearch = q.isEmpty() ||
                tx.title.lowercase().contains(q) ||
                tx.subtitle.lowercase().contains(q) ||
                tx.categoryLabel.lowercase().contains(q) ||
                tx.addedByName.lowercase().contains(q)
            val matchesCat = filterCategoryId == null || tx.categoryId == filterCategoryId
            val matchesMember = filterMemberUserId == null || tx.addedByUserId == filterMemberUserId
            val matchesDate = !useDateFilter || tx.dateMillis in startOfDay(filterStartDate)..endOfDay(filterEndDate)
            matchesSearch && matchesCat && matchesMember && matchesDate
        }

        when (sortOrder) {
            TxSortOrder.DATE_DESC -> filtered.sortedByDescending { it.dateMillis }
            TxSortOrder.DATE_ASC -> filtered.sortedBy { it.dateMillis }
            TxSortOrder.AMOUNT_DESC -> filtered.sortedByDescending { it.amount }
            TxSortOrder.AMOUNT_ASC -> filtered.sortedBy { it.amount }
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 88.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Segmented sub-tabs
        item {
            SingleChoiceSegmentedButtonRow(modifier = Modifier.fillMaxWidth()) {
                val tabs = listOf(
                    ExpensesSubTab.HOUSEHOLD to strings.householdExpenses,
                    ExpensesSubTab.INCOME to strings.incomeManagement,
                    ExpensesSubTab.ALL_TRANSACTIONS to strings.allTransactions,
                )
                tabs.forEachIndexed { index, (tab, label) ->
                    SegmentedButton(
                        selected = activeSubTab == tab,
                        onClick = { activeSubTab = tab },
                        shape = SegmentedButtonDefaults.itemShape(index = index, count = tabs.size),
                        label = { Text(label, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    )
                }
            }
        }

        when (activeSubTab) {
            ExpensesSubTab.HOUSEHOLD -> {
                item {
                    val total = state.expenses.sumOf { it.amount }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(strings.householdExpenses, style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                            Text(
                                text = formatCurrency(total),
                                style = MaterialTheme.typography.bodyMedium.merge(TabularNumberStyle),
                                fontWeight = FontWeight.SemiBold,
                                color = ErrorCrimson,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { showCustomCatDialog = CategoryType.EXPENSE },
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Icon(Icons.Outlined.CreateNewFolder, null, modifier = Modifier.size(18.dp))
                            }
                            Button(
                                onClick = { editingExpense = null; showExpenseDialog = true },
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Icon(Icons.Outlined.Add, null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(strings.addExpense)
                            }
                        }
                    }
                }

                if (state.expenses.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Outlined.ReceiptLong,
                            title = strings.emptyExpensesTitle,
                            description = strings.emptyExpensesDesc,
                            actionLabel = strings.addExpense,
                            onAction = { editingExpense = null; showExpenseDialog = true },
                        )
                    }
                } else {
                    items(state.expenses, key = { it.id }) { exp ->
                        val catLbl = categoryMap[exp.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: exp.categoryName
                        val payLbl = BilingualStrings.paymentMethodLabel(exp.paymentMethod, state.language)
                        val canModify = currentRole == FamilyRole.OWNER || currentRole == FamilyRole.ADMIN || exp.addedByUserId == currentUserId

                        SectionCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(catLbl, style = MaterialTheme.typography.titleMedium)
                                    Text(exp.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(
                                        text = "${formatDate(exp.expenseDate)} · $payLbl · ${exp.addedByName}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(
                                        text = formatCurrency(exp.amount),
                                        style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                                        fontWeight = FontWeight.Bold,
                                        color = ErrorCrimson,
                                    )
                                    if (canModify) {
                                        Row {
                                            IconButton(onClick = { editingExpense = exp; showExpenseDialog = true }) {
                                                Icon(Icons.Outlined.Edit, contentDescription = strings.edit, modifier = Modifier.size(18.dp))
                                            }
                                            IconButton(
                                                onClick = {
                                                    deleteConfirmAction = "$catLbl (${formatCurrency(exp.amount)})" to { onDeleteExpense(exp.id) }
                                                },
                                            ) {
                                                Icon(Icons.Outlined.Delete, contentDescription = strings.delete, tint = ErrorCrimson, modifier = Modifier.size(18.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            ExpensesSubTab.INCOME -> {
                item {
                    val total = state.incomes.sumOf { it.amount }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column {
                            Text(strings.incomeManagement, style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                            Text(
                                text = formatCurrency(total),
                                style = MaterialTheme.typography.bodyMedium.merge(TabularNumberStyle),
                                fontWeight = FontWeight.SemiBold,
                                color = GreenAccent,
                            )
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { showCustomCatDialog = CategoryType.INCOME },
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Icon(Icons.Outlined.CreateNewFolder, null, modifier = Modifier.size(18.dp))
                            }
                            Button(
                                onClick = { editingIncome = null; showIncomeDialog = true },
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                            ) {
                                Icon(Icons.Outlined.Add, null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(strings.addIncome)
                            }
                        }
                    }
                }

                if (state.incomes.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Outlined.Savings,
                            title = strings.emptyIncomeTitle,
                            description = strings.emptyIncomeDesc,
                            actionLabel = strings.addIncome,
                            onAction = { editingIncome = null; showIncomeDialog = true },
                        )
                    }
                } else {
                    items(state.incomes, key = { it.id }) { inc ->
                        val srcLbl = categoryMap[inc.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) } ?: inc.sourceName
                        val canModify = currentRole == FamilyRole.OWNER || currentRole == FamilyRole.ADMIN || inc.addedByUserId == currentUserId

                        SectionCard {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.Top,
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(srcLbl, style = MaterialTheme.typography.titleMedium)
                                    Text(inc.description, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(
                                        text = "${formatDate(inc.incomeDate)} · ${inc.addedByName}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(
                                        text = "+${formatCurrency(inc.amount)}",
                                        style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                                        fontWeight = FontWeight.Bold,
                                        color = GreenAccent,
                                    )
                                    if (canModify) {
                                        Row {
                                            IconButton(onClick = { editingIncome = inc; showIncomeDialog = true }) {
                                                Icon(Icons.Outlined.Edit, contentDescription = strings.edit, modifier = Modifier.size(18.dp))
                                            }
                                            IconButton(
                                                onClick = {
                                                    deleteConfirmAction = "$srcLbl (${formatCurrency(inc.amount)})" to { onDeleteIncome(inc.id) }
                                                },
                                            ) {
                                                Icon(Icons.Outlined.Delete, contentDescription = strings.delete, tint = ErrorCrimson, modifier = Modifier.size(18.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            ExpensesSubTab.ALL_TRANSACTIONS -> {
                item {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        placeholder = { Text(strings.searchPlaceholder) },
                        leadingIcon = { Icon(Icons.Outlined.Search, null) },
                        trailingIcon = {
                            if (searchQuery.isNotEmpty()) {
                                IconButton(onClick = { searchQuery = "" }) { Icon(Icons.Outlined.Close, null) }
                            }
                        },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(12.dp),
                    )
                }

                // Filter & Sort row
                item {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = useDateFilter,
                                onClick = { useDateFilter = !useDateFilter },
                                label = { Text(strings.date) },
                                leadingIcon = { Icon(Icons.Outlined.DateRange, null, modifier = Modifier.size(16.dp)) },
                            )
                            val sorts = listOf(
                                TxSortOrder.DATE_DESC to strings.sortByDateDesc,
                                TxSortOrder.DATE_ASC to strings.sortByDateAsc,
                                TxSortOrder.AMOUNT_DESC to strings.sortByAmountDesc,
                                TxSortOrder.AMOUNT_ASC to strings.sortByAmountAsc,
                            )
                            sorts.forEach { (s, lbl) ->
                                FilterChip(
                                    selected = sortOrder == s,
                                    onClick = { sortOrder = s },
                                    label = { Text(lbl, maxLines = 1) },
                                )
                            }
                        }

                        if (useDateFilter) {
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                DatePickerField(
                                    label = strings.startDate,
                                    dateMillis = filterStartDate,
                                    onDateSelected = { filterStartDate = it },
                                    okLabel = strings.ok,
                                    cancelLabel = strings.cancel,
                                    modifier = Modifier.weight(1f),
                                )
                                DatePickerField(
                                    label = strings.endDate,
                                    dateMillis = filterEndDate,
                                    onDateSelected = { filterEndDate = it },
                                    okLabel = strings.ok,
                                    cancelLabel = strings.cancel,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }

                        // Filter by Member
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = filterMemberUserId == null,
                                onClick = { filterMemberUserId = null },
                                label = { Text("${strings.filterByMember}: ${strings.all}") },
                            )
                            state.members.forEach { m ->
                                FilterChip(
                                    selected = filterMemberUserId == m.userId,
                                    onClick = { filterMemberUserId = if (filterMemberUserId == m.userId) null else m.userId },
                                    label = { Text(m.name, maxLines = 1) },
                                )
                            }
                        }

                        // Filter by Category
                        Row(
                            modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = filterCategoryId == null,
                                onClick = { filterCategoryId = null },
                                label = { Text("${strings.filterByCategory}: ${strings.all}") },
                            )
                            state.categories.forEach { c ->
                                FilterChip(
                                    selected = filterCategoryId == c.id,
                                    onClick = { filterCategoryId = if (filterCategoryId == c.id) null else c.id },
                                    label = { Text(BilingualStrings.categoryLabel(c, state.language), maxLines = 1) },
                                )
                            }
                        }
                    }
                }

                if (unifiedList.isEmpty()) {
                    item {
                        EmptyStateCard(
                            icon = Icons.Outlined.SearchOff,
                            title = strings.allTransactions,
                            description = strings.noDataAvailable,
                        )
                    }
                } else {
                    items(unifiedList, key = { "${it.type}_${it.id}" }) { tx ->
                        val isInc = tx is UnifiedTransaction.Income
                        SectionCard(
                            modifier = Modifier.clickable { detailTx = tx },
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(tx.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    Text(
                                        text = "${formatDate(tx.dateMillis)} · ${tx.subtitle}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Spacer(Modifier.width(10.dp))
                                Text(
                                    text = (if (isInc) "+" else "") + formatCurrency(tx.amount),
                                    style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                                    fontWeight = FontWeight.Bold,
                                    color = if (isInc) GreenAccent else ErrorCrimson,
                                )
                            }
                        }
                    }
                }
            }
        }
    }

    if (showExpenseDialog && expenseCategories.isNotEmpty()) {
        ExpenseFormDialog(
            initial = editingExpense,
            categories = expenseCategories,
            language = state.language,
            strings = strings,
            onDismiss = { showExpenseDialog = false },
            onSave = { catId, amt, date, desc, method ->
                onSaveExpense(editingExpense?.id, catId, amt, date, desc, method) {
                    showExpenseDialog = false
                }
            },
        )
    }

    if (showIncomeDialog && incomeCategories.isNotEmpty()) {
        IncomeFormDialog(
            initial = editingIncome,
            categories = incomeCategories,
            language = state.language,
            strings = strings,
            onDismiss = { showIncomeDialog = false },
            onSave = { catId, amt, date, desc ->
                onSaveIncome(editingIncome?.id, catId, amt, date, desc) {
                    showIncomeDialog = false
                }
            },
        )
    }

    showCustomCatDialog?.let { catType ->
        CustomCategoryDialog(
            strings = strings,
            onDismiss = { showCustomCatDialog = null },
            onSave = { enName, hiName ->
                onAddCustomCategory(catType, enName, hiName) { showCustomCatDialog = null }
            },
        )
    }

    detailTx?.let { tx ->
        val canModify = currentRole == FamilyRole.OWNER || currentRole == FamilyRole.ADMIN || tx.addedByUserId == currentUserId
        AlertDialog(
            onDismissRequest = { detailTx = null },
            title = { Text(strings.transactionDetails) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    tx.detailsMap.forEach { (k, v) ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text(k, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Spacer(Modifier.width(12.dp))
                            Text(v, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Medium)
                        }
                    }
                }
            },
            confirmButton = {
                if (canModify) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (tx is UnifiedTransaction.Expense) {
                            TextButton(onClick = { editingExpense = tx.raw; detailTx = null; showExpenseDialog = true }) {
                                Text(strings.edit)
                            }
                        } else if (tx is UnifiedTransaction.Income) {
                            TextButton(onClick = { editingIncome = tx.raw; detailTx = null; showIncomeDialog = true }) {
                                Text(strings.edit)
                            }
                        }
                        TextButton(
                            onClick = {
                                val target = tx
                                detailTx = null
                                deleteConfirmAction = "${target.title} (${formatCurrency(target.amount)})" to {
                                    when (target) {
                                        is UnifiedTransaction.Expense -> onDeleteExpense(target.id)
                                        is UnifiedTransaction.Income -> onDeleteIncome(target.id)
                                        is UnifiedTransaction.Ration -> onDeleteRation(target.id)
                                    }
                                }
                            },
                        ) {
                            Text(strings.delete, color = ErrorCrimson)
                        }
                    }
                }
            },
            dismissButton = {
                TextButton(onClick = { detailTx = null }) { Text(strings.close) }
            },
        )
    }

    deleteConfirmAction?.let { (label, action) ->
        ConfirmDeleteDialog(
            title = strings.deleteConfirmTitle,
            message = "${strings.deleteConfirmMessage}\n\n$label",
            confirmLabel = strings.delete,
            cancelLabel = strings.cancel,
            onConfirm = {
                action()
                deleteConfirmAction = null
            },
            onDismiss = { deleteConfirmAction = null },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ExpenseFormDialog(
    initial: ExpenseEntity?,
    categories: List<CategoryEntity>,
    language: AppLanguage,
    strings: AppStrings,
    onDismiss: () -> Unit,
    onSave: (String, Double, Long, String, String) -> Unit,
) {
    var categoryId by remember { mutableStateOf(initial?.categoryId ?: categories.first().id) }
    var amountText by remember { mutableStateOf(initial?.amount?.toString() ?: "") }
    var dateMillis by remember { mutableStateOf(initial?.expenseDate ?: System.currentTimeMillis()) }
    var description by remember { mutableStateOf(initial?.description ?: "") }
    var paymentMethod by remember { mutableStateOf(initial?.paymentMethod ?: "UPI") }
    var catExpanded by remember { mutableStateOf(false) }
    var payExpanded by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) strings.addExpense else strings.editExpense) },
        text = {
            Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (err != null) Text(err!!, color = ErrorCrimson, style = MaterialTheme.typography.bodySmall)
                ExposedDropdownMenuBox(expanded = catExpanded, onExpandedChange = { catExpanded = !catExpanded }) {
                    val selected = categories.firstOrNull { it.id == categoryId } ?: categories.first()
                    OutlinedTextField(
                        value = BilingualStrings.categoryLabel(selected, language),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(strings.category) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = catExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(expanded = catExpanded, onDismissRequest = { catExpanded = false }) {
                        categories.forEach { c ->
                            DropdownMenuItem(
                                text = { Text(BilingualStrings.categoryLabel(c, language)) },
                                onClick = { categoryId = c.id; catExpanded = false },
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it; err = null },
                    label = { Text(strings.amount) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                DatePickerField(
                    label = strings.date,
                    dateMillis = dateMillis,
                    onDateSelected = { dateMillis = it },
                    okLabel = strings.ok,
                    cancelLabel = strings.cancel,
                    modifier = Modifier.fillMaxWidth(),
                )
                ExposedDropdownMenuBox(expanded = payExpanded, onExpandedChange = { payExpanded = !payExpanded }) {
                    OutlinedTextField(
                        value = BilingualStrings.paymentMethodLabel(paymentMethod, language),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(strings.paymentMethod) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = payExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(expanded = payExpanded, onDismissRequest = { payExpanded = false }) {
                        paymentMethods.forEach { method ->
                            DropdownMenuItem(
                                text = { Text(BilingualStrings.paymentMethodLabel(method, language)) },
                                onClick = { paymentMethod = method; payExpanded = false },
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text(strings.description) },
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amt = amountText.toDoubleOrNull()
                    if (amt == null || amt <= 0) err = "Enter valid amount > 0."
                    else onSave(categoryId, amt, dateMillis, description, paymentMethod)
                },
            ) { Text(strings.save) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun IncomeFormDialog(
    initial: IncomeEntity?,
    categories: List<CategoryEntity>,
    language: AppLanguage,
    strings: AppStrings,
    onDismiss: () -> Unit,
    onSave: (String, Double, Long, String) -> Unit,
) {
    var categoryId by remember { mutableStateOf(initial?.categoryId ?: categories.first().id) }
    var amountText by remember { mutableStateOf(initial?.amount?.toString() ?: "") }
    var dateMillis by remember { mutableStateOf(initial?.incomeDate ?: System.currentTimeMillis()) }
    var description by remember { mutableStateOf(initial?.description ?: "") }
    var catExpanded by remember { mutableStateOf(false) }
    var err by remember { mutableStateOf<String?>(null) }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) strings.addIncome else strings.editIncome) },
        text = {
            Column(modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (err != null) Text(err!!, color = ErrorCrimson, style = MaterialTheme.typography.bodySmall)
                ExposedDropdownMenuBox(expanded = catExpanded, onExpandedChange = { catExpanded = !catExpanded }) {
                    val selected = categories.firstOrNull { it.id == categoryId } ?: categories.first()
                    OutlinedTextField(
                        value = BilingualStrings.categoryLabel(selected, language),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(strings.incomeSource) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = catExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(expanded = catExpanded, onDismissRequest = { catExpanded = false }) {
                        categories.forEach { c ->
                            DropdownMenuItem(
                                text = { Text(BilingualStrings.categoryLabel(c, language)) },
                                onClick = { categoryId = c.id; catExpanded = false },
                            )
                        }
                    }
                }
                OutlinedTextField(
                    value = amountText,
                    onValueChange = { amountText = it; err = null },
                    label = { Text(strings.amount) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                DatePickerField(
                    label = strings.date,
                    dateMillis = dateMillis,
                    onDateSelected = { dateMillis = it },
                    okLabel = strings.ok,
                    cancelLabel = strings.cancel,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = description,
                    onValueChange = { description = it },
                    label = { Text(strings.description) },
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val amt = amountText.toDoubleOrNull()
                    if (amt == null || amt <= 0) err = "Enter valid amount > 0."
                    else onSave(categoryId, amt, dateMillis, description)
                },
            ) { Text(strings.save) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}

@Composable
private fun CustomCategoryDialog(
    strings: AppStrings,
    onDismiss: () -> Unit,
    onSave: (String, String) -> Unit,
) {
    var nameEn by remember { mutableStateOf("") }
    var nameHi by remember { mutableStateOf("") }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(strings.addCustomCategory) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedTextField(
                    value = nameEn,
                    onValueChange = { nameEn = it },
                    label = { Text(strings.categoryNameEn) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedTextField(
                    value = nameHi,
                    onValueChange = { nameHi = it },
                    label = { Text(strings.categoryNameHi) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = { if (nameEn.isNotBlank()) onSave(nameEn, nameHi) },
                enabled = nameEn.isNotBlank(),
            ) { Text(strings.save) }
        },
        dismissButton = { TextButton(onClick = onDismiss) { Text(strings.cancel) } },
    )
}

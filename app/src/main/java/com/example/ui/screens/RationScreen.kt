package com.example.ui.screens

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
import com.example.data.local.CategoryEntity
import com.example.data.local.CategoryType
import com.example.data.local.FamilyRole
import com.example.data.local.RationTransactionEntity
import com.example.ui.AppUiState
import com.example.ui.components.*
import com.example.ui.i18n.AppStrings
import com.example.ui.i18n.BilingualStrings
import com.example.ui.theme.GreenAccent
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.TabularNumberStyle

private val rationUnits = listOf("kg", "gram", "litre", "packet", "piece")

@Composable
fun RationScreen(
    state: AppUiState,
    strings: AppStrings,
    openAddImmediately: Boolean = false,
    onConsumeQuickAdd: () -> Unit = {},
    onSaveRation: (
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
    ) -> Unit,
    onDeleteRation: (String) -> Unit,
) {
    val rationCategories = remember(state.categories) {
        state.categories.filter { it.type == CategoryType.RATION }
    }
    val categoryMap = remember(rationCategories) { rationCategories.associateBy { it.id } }

    var searchQuery by remember { mutableStateOf("") }
    var selectedCategoryId by remember { mutableStateOf<String?>(null) }
    var editingItem by remember { mutableStateOf<RationTransactionEntity?>(null) }
    var showFormDialog by remember { mutableStateOf(false) }
    var deleteTarget by remember { mutableStateOf<RationTransactionEntity?>(null) }

    LaunchedEffect(openAddImmediately) {
        if (openAddImmediately) {
            editingItem = null
            showFormDialog = true
            onConsumeQuickAdd()
        }
    }

    val filtered = remember(state.rationTransactions, searchQuery, selectedCategoryId) {
        state.rationTransactions.filter { item ->
            val matchesCat = selectedCategoryId == null || item.categoryId == selectedCategoryId
            val q = searchQuery.trim().lowercase()
            val matchesSearch = q.isEmpty() ||
                item.productName.lowercase().contains(q) ||
                item.shopName.lowercase().contains(q) ||
                item.notes.lowercase().contains(q) ||
                item.addedByName.lowercase().contains(q)
            matchesCat && matchesSearch
        }
    }

    val totalRationSpent = filtered.sumOf { it.totalAmount }
    val currentUserId = state.currentUser?.id
    val currentRole = state.activeMembership?.role

    Box(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 88.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(strings.rationManagement, style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                        Text(
                            text = "${strings.totalAmount}: ${formatCurrency(totalRationSpent)}",
                            style = MaterialTheme.typography.bodyMedium.merge(TabularNumberStyle),
                            fontWeight = FontWeight.SemiBold,
                            color = GreenAccent,
                        )
                    }
                    Button(
                        onClick = { editingItem = null; showFormDialog = true },
                        shape = RoundedCornerShape(12.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                    ) {
                        Icon(Icons.Outlined.Add, null, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(strings.addRation)
                    }
                }
            }

            item {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = { searchQuery = it },
                    placeholder = { Text(strings.searchPlaceholder) },
                    leadingIcon = { Icon(Icons.Outlined.Search, null) },
                    trailingIcon = {
                        if (searchQuery.isNotEmpty()) {
                            IconButton(onClick = { searchQuery = "" }) {
                                Icon(Icons.Outlined.Close, null)
                            }
                        }
                    },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(12.dp),
                )
            }

            item {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FilterChip(
                        selected = selectedCategoryId == null,
                        onClick = { selectedCategoryId = null },
                        label = { Text(strings.all) },
                    )
                    rationCategories.forEach { cat ->
                        FilterChip(
                            selected = selectedCategoryId == cat.id,
                            onClick = { selectedCategoryId = if (selectedCategoryId == cat.id) null else cat.id },
                            label = { Text(BilingualStrings.categoryLabel(cat, state.language), maxLines = 1) },
                        )
                    }
                }
            }

            if (filtered.isEmpty()) {
                item {
                    EmptyStateCard(
                        icon = Icons.Outlined.ShoppingBasket,
                        title = strings.emptyRationTitle,
                        description = strings.emptyRationDesc,
                        actionLabel = strings.addRation,
                        onAction = { editingItem = null; showFormDialog = true },
                    )
                }
            } else {
                items(filtered, key = { it.id }) { item ->
                    val catLabel = categoryMap[item.categoryId]?.let { BilingualStrings.categoryLabel(it, state.language) }
                        ?: item.categoryName
                    val unitLbl = BilingualStrings.unitLabel(item.unit, state.language)
                    val canModify = currentRole == FamilyRole.OWNER || currentRole == FamilyRole.ADMIN || item.addedByUserId == currentUserId

                    SectionCard {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.Top,
                        ) {
                            Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    text = item.productName,
                                    style = MaterialTheme.typography.titleMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                )
                                Text(
                                    text = "$catLabel · ${item.quantity} $unitLbl × ${formatCurrency(item.ratePerUnit)}",
                                    style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Text(
                                    text = "${formatDate(item.purchaseDate)} · ${item.shopName} · ${item.addedByName}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                if (item.notes.isNotBlank()) {
                                    Text(
                                        text = item.notes,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            Column(horizontalAlignment = Alignment.End) {
                                Text(
                                    text = formatCurrency(item.totalAmount),
                                    style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                                    fontWeight = FontWeight.Bold,
                                    color = NavyPrimary,
                                )
                                if (canModify) {
                                    Row {
                                        IconButton(onClick = { editingItem = item; showFormDialog = true }) {
                                            Icon(Icons.Outlined.Edit, contentDescription = strings.edit, modifier = Modifier.size(18.dp))
                                        }
                                        IconButton(onClick = { deleteTarget = item }) {
                                            Icon(
                                                Icons.Outlined.Delete,
                                                contentDescription = strings.delete,
                                                tint = MaterialTheme.colorScheme.error,
                                                modifier = Modifier.size(18.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (showFormDialog && rationCategories.isNotEmpty()) {
        RationFormDialog(
            initial = editingItem,
            categories = rationCategories,
            language = state.language,
            strings = strings,
            onDismiss = { showFormDialog = false },
            onSave = { prod, catId, qty, unit, rate, date, shop, notes ->
                onSaveRation(editingItem?.id, prod, catId, qty, unit, rate, date, shop, notes) {
                    showFormDialog = false
                }
            },
        )
    }

    deleteTarget?.let { target ->
        ConfirmDeleteDialog(
            title = strings.deleteConfirmTitle,
            message = "${strings.deleteConfirmMessage}\n\n${target.productName} (${formatCurrency(target.totalAmount)})",
            confirmLabel = strings.delete,
            cancelLabel = strings.cancel,
            onConfirm = {
                onDeleteRation(target.id)
                deleteTarget = null
            },
            onDismiss = { deleteTarget = null },
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun RationFormDialog(
    initial: RationTransactionEntity?,
    categories: List<CategoryEntity>,
    language: com.example.ui.i18n.AppLanguage,
    strings: AppStrings,
    onDismiss: () -> Unit,
    onSave: (String, String, Double, String, Double, Long, String, String) -> Unit,
) {
    var productName by remember { mutableStateOf(initial?.productName ?: "") }
    var selectedCategoryId by remember { mutableStateOf(initial?.categoryId ?: categories.first().id) }
    var quantityText by remember { mutableStateOf(initial?.quantity?.toString() ?: "") }
    var unit by remember { mutableStateOf(initial?.unit ?: "kg") }
    var rateText by remember { mutableStateOf(initial?.ratePerUnit?.toString() ?: "") }
    var purchaseDate by remember { mutableStateOf(initial?.purchaseDate ?: System.currentTimeMillis()) }
    var shopName by remember { mutableStateOf(initial?.shopName ?: "") }
    var notes by remember { mutableStateOf(initial?.notes ?: "") }
    var catExpanded by remember { mutableStateOf(false) }
    var unitExpanded by remember { mutableStateOf(false) }
    var validationError by remember { mutableStateOf<String?>(null) }

    val qty = quantityText.toDoubleOrNull() ?: 0.0
    val rate = rateText.toDoubleOrNull() ?: 0.0
    val calculatedTotal = kotlin.math.round(qty * rate * 100.0) / 100.0

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(if (initial == null) strings.addRation else strings.editRation) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (validationError != null) {
                    Text(validationError!!, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                }

                OutlinedTextField(
                    value = productName,
                    onValueChange = { productName = it; validationError = null },
                    label = { Text(strings.productName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                ExposedDropdownMenuBox(
                    expanded = catExpanded,
                    onExpandedChange = { catExpanded = !catExpanded },
                ) {
                    val selectedCat = categories.firstOrNull { it.id == selectedCategoryId } ?: categories.first()
                    OutlinedTextField(
                        value = BilingualStrings.categoryLabel(selectedCat, language),
                        onValueChange = {},
                        readOnly = true,
                        label = { Text(strings.category) },
                        trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = catExpanded) },
                        modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                    )
                    ExposedDropdownMenu(expanded = catExpanded, onDismissRequest = { catExpanded = false }) {
                        categories.forEach { cat ->
                            DropdownMenuItem(
                                text = { Text(BilingualStrings.categoryLabel(cat, language)) },
                                onClick = { selectedCategoryId = cat.id; catExpanded = false },
                            )
                        }
                    }
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = quantityText,
                        onValueChange = { quantityText = it; validationError = null },
                        label = { Text(strings.quantity) },
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                        singleLine = true,
                        modifier = Modifier.weight(1f),
                    )
                    ExposedDropdownMenuBox(
                        expanded = unitExpanded,
                        onExpandedChange = { unitExpanded = !unitExpanded },
                        modifier = Modifier.weight(1f),
                    ) {
                        OutlinedTextField(
                            value = BilingualStrings.unitLabel(unit, language),
                            onValueChange = {},
                            readOnly = true,
                            label = { Text(strings.unit) },
                            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = unitExpanded) },
                            modifier = Modifier.menuAnchor(MenuAnchorType.PrimaryNotEditable).fillMaxWidth(),
                        )
                        ExposedDropdownMenu(expanded = unitExpanded, onDismissRequest = { unitExpanded = false }) {
                            rationUnits.forEach { u ->
                                DropdownMenuItem(
                                    text = { Text(BilingualStrings.unitLabel(u, language)) },
                                    onClick = { unit = u; unitExpanded = false },
                                )
                            }
                        }
                    }
                }

                OutlinedTextField(
                    value = rateText,
                    onValueChange = { rateText = it; validationError = null },
                    label = { Text(strings.ratePerUnit) },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(strings.totalAmount, style = MaterialTheme.typography.bodyMedium)
                        Text(
                            text = formatCurrency(calculatedTotal),
                            style = MaterialTheme.typography.titleMedium.merge(TabularNumberStyle),
                            fontWeight = FontWeight.Bold,
                            color = GreenAccent,
                        )
                    }
                }

                DatePickerField(
                    label = strings.purchaseDate,
                    dateMillis = purchaseDate,
                    onDateSelected = { purchaseDate = it },
                    okLabel = strings.ok,
                    cancelLabel = strings.cancel,
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = shopName,
                    onValueChange = { shopName = it },
                    label = { Text(strings.shopName) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                OutlinedTextField(
                    value = notes,
                    onValueChange = { notes = it },
                    label = { Text(strings.notesOptional) },
                    maxLines = 2,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        },
        confirmButton = {
            Button(
                onClick = {
                    val q = quantityText.toDoubleOrNull()
                    val r = rateText.toDoubleOrNull()
                    when {
                        productName.isBlank() -> validationError = "Enter product name."
                        q == null || q <= 0 -> validationError = "Enter valid quantity > 0."
                        r == null || r <= 0 -> validationError = "Enter valid rate > 0."
                        else -> onSave(productName, selectedCategoryId, q, unit, r, purchaseDate, shopName, notes)
                    }
                },
            ) {
                Text(strings.save)
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text(strings.cancel) }
        },
    )
}

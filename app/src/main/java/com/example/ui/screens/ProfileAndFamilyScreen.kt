package com.example.ui.screens

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import com.example.data.local.FamilyRole
import com.example.data.local.InvitationStatus
import com.example.data.local.MemberProfileRow
import com.example.ui.AppUiState
import com.example.ui.components.*
import com.example.ui.i18n.AppLanguage
import com.example.ui.i18n.AppStrings
import com.example.ui.i18n.BilingualStrings
import com.example.ui.theme.ErrorCrimson
import com.example.ui.theme.GreenAccent
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.TabularNumberStyle

@Composable
fun ProfileAndFamilyScreen(
    state: AppUiState,
    strings: AppStrings,
    onLanguageChange: (AppLanguage) -> Unit,
    onGenerateInvite: (String, String) -> Unit,
    onRevokeInvite: (String) -> Unit,
    onUpdateMemberRole: (String, String) -> Unit,
    onRemoveMember: (String) -> Unit,
    onMarkNotificationRead: (String) -> Unit,
    onMarkAllNotificationsRead: () -> Unit,
    onSwitchFamily: (String) -> Unit,
    onCreateFamily: (String) -> Unit,
    onJoinFamily: (String) -> Unit,
    onExportBackup: (android.content.Context, (String) -> Unit) -> Unit,
    onRestoreBackup: (String, () -> Unit) -> Unit,
    onChangePassword: (String, String, () -> Unit) -> Unit,
    onLogout: () -> Unit,
) {
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current

    var showInviteDialog by remember { mutableStateOf(false) }
    var showSwitchFamilyDialog by remember { mutableStateOf(false) }
    var showRestoreDialog by remember { mutableStateOf(false) }
    var showPasswordDialog by remember { mutableStateOf(false) }
    var memberToRemove by remember { mutableStateOf<MemberProfileRow?>(null) }
    var lastBackupJson by remember { mutableStateOf("") }

    val currentRole = state.activeMembership?.role ?: FamilyRole.MEMBER
    val isOwnerOrAdmin = currentRole == FamilyRole.OWNER || currentRole == FamilyRole.ADMIN
    val isOwner = currentRole == FamilyRole.OWNER

    // Member-wise spending & contribution map
    val memberSpending = remember(state.expenses, state.rationTransactions) {
        val map = mutableMapOf<String, Double>()
        state.expenses.forEach { map[it.addedByUserId] = (map[it.addedByUserId] ?: 0.0) + it.amount }
        state.rationTransactions.forEach { map[it.addedByUserId] = (map[it.addedByUserId] ?: 0.0) + it.totalAmount }
        map
    }
    val memberContributions = remember(state.incomes) {
        val map = mutableMapOf<String, Double>()
        state.incomes.forEach { map[it.addedByUserId] = (map[it.addedByUserId] ?: 0.0) + it.amount }
        map
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        // User Profile Header
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(state.currentUser?.name ?: "", style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                        val contact = listOfNotNull(state.currentUser?.mobile, state.currentUser?.email).joinToString(" · ")
                        Text(contact, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = "${BilingualStrings.roleLabel(currentRole, state.language)} · ${state.activeFamily?.name ?: ""}",
                            style = MaterialTheme.typography.labelMedium,
                            color = GreenAccent,
                        )
                    }
                    OutlinedButton(onClick = onLogout, shape = RoundedCornerShape(10.dp)) {
                        Icon(Icons.Outlined.Logout, null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(strings.logout)
                    }
                }
            }
        }

        // Language Settings
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        Icon(Icons.Outlined.Translate, null, tint = NavyPrimary)
                        Text(strings.languageSettings, style = MaterialTheme.typography.titleMedium)
                    }
                    SegmentedLanguageButton(language = state.language, onLanguageChange = onLanguageChange)
                }
            }
        }

        // Family Management & Family ID
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.familyManagement, style = MaterialTheme.typography.titleMedium)
                    TextButton(onClick = { showSwitchFamilyDialog = true }) {
                        Text(strings.switchFamily)
                    }
                }
                Spacer(Modifier.height(6.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column {
                        Text(strings.familyIdLabel, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(
                            text = state.activeFamily?.familyCode ?: "—",
                            style = MaterialTheme.typography.titleMedium,
                            fontWeight = FontWeight.Bold,
                            color = NavyPrimary,
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(
                            onClick = {
                                state.activeFamily?.familyCode?.let {
                                    clipboard.setText(AnnotatedString(it))
                                }
                            },
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Text(strings.copyCode)
                        }
                        if (isOwnerOrAdmin) {
                            Button(
                                onClick = { showInviteDialog = true },
                                shape = RoundedCornerShape(10.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                            ) {
                                Text(strings.inviteMember)
                            }
                        }
                    }
                }

                // Active Invites
                val pendingInvites = state.invitations.filter { it.status == InvitationStatus.PENDING }
                if (isOwnerOrAdmin && pendingInvites.isNotEmpty()) {
                    Spacer(Modifier.height(12.dp))
                    HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                    Spacer(Modifier.height(8.dp))
                    Text(strings.activeInvites, style = MaterialTheme.typography.labelLarge)
                    pendingInvites.forEach { inv ->
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(inv.inviteCode, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.Bold)
                                Text(
                                    text = "${BilingualStrings.roleLabel(inv.role, state.language)}${if (inv.invitedContact.isNotBlank()) " · ${inv.invitedContact}" else ""}",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Row {
                                TextButton(onClick = { clipboard.setText(AnnotatedString(inv.inviteCode)) }) {
                                    Text(strings.copyCode)
                                }
                                TextButton(onClick = { onRevokeInvite(inv.id) }) {
                                    Text(strings.delete, color = ErrorCrimson)
                                }
                            }
                        }
                    }
                }

                // Members List with spending & contributions
                Spacer(Modifier.height(12.dp))
                HorizontalDivider(color = MaterialTheme.colorScheme.outline.copy(alpha = 0.6f))
                Spacer(Modifier.height(8.dp))
                Text(strings.familyMembers, style = MaterialTheme.typography.labelLarge)
                Spacer(Modifier.height(6.dp))

                state.members.forEachIndexed { idx, member ->
                    if (idx > 0) HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                    val spent = memberSpending[member.userId] ?: 0.0
                    val contributed = memberContributions[member.userId] ?: 0.0
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(member.name, style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold)
                            Text(
                                text = BilingualStrings.roleLabel(member.role, state.language),
                                style = MaterialTheme.typography.bodySmall,
                                color = NavyPrimary,
                            )
                            Text(
                                text = "${strings.spentLabel}: ${formatCurrency(spent)} · ${strings.contributedLabel}: ${formatCurrency(contributed)}",
                                style = MaterialTheme.typography.bodySmall.merge(TabularNumberStyle),
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (isOwnerOrAdmin && member.role != FamilyRole.OWNER && member.userId != state.currentUser?.id) {
                            Row {
                                if (isOwner) {
                                    TextButton(
                                        onClick = {
                                            val next = if (member.role == FamilyRole.ADMIN) FamilyRole.MEMBER else FamilyRole.ADMIN
                                            onUpdateMemberRole(member.userId, next)
                                        },
                                    ) {
                                        Text(if (member.role == FamilyRole.ADMIN) "→ Member" else "→ Admin")
                                    }
                                }
                                IconButton(onClick = { memberToRemove = member }) {
                                    Icon(Icons.Outlined.PersonRemove, contentDescription = strings.removeMember, tint = ErrorCrimson)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Notifications Center
        item {
            SectionCard {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(strings.notifications, style = MaterialTheme.typography.titleMedium)
                    if (state.notifications.any { !it.isRead }) {
                        TextButton(onClick = onMarkAllNotificationsRead) {
                            Text(strings.markAllRead)
                        }
                    }
                }
                Spacer(Modifier.height(6.dp))
                if (state.notifications.isEmpty()) {
                    Text(strings.noNotifications, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    state.notifications.take(10).forEachIndexed { idx, notif ->
                        if (idx > 0) HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = BilingualStrings.notificationTitle(notif, state.language),
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontWeight = if (notif.isRead) FontWeight.Normal else FontWeight.Bold,
                                )
                                Text(
                                    text = BilingualStrings.notificationMessage(notif, state.language),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Text(
                                    text = formatDateTime(notif.createdAt),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (!notif.isRead) {
                                TextButton(onClick = { onMarkNotificationRead(notif.id) }) {
                                    Text(strings.ok)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Security & Database Backup/Restore
        item {
            SectionCard {
                Text(strings.backupAndRestore, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(10.dp))
                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (isOwnerOrAdmin) {
                        Button(
                            onClick = { onExportBackup(context) { lastBackupJson = it } },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Text(strings.exportBackup, maxLines = 1)
                        }
                        OutlinedButton(
                            onClick = { showRestoreDialog = true },
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(10.dp),
                        ) {
                            Text(strings.restoreBackup, maxLines = 1)
                        }
                    }
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { showPasswordDialog = true },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(10.dp),
                ) {
                    Icon(Icons.Outlined.LockReset, null, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(strings.changePassword)
                }
            }
        }

        // Activity History (Audit Logs)
        item {
            SectionCard {
                Text(strings.activityHistory, style = MaterialTheme.typography.titleMedium)
                Spacer(Modifier.height(8.dp))
                if (state.auditLogs.isEmpty()) {
                    Text(strings.noDataAvailable, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                } else {
                    state.auditLogs.take(15).forEachIndexed { idx, log ->
                        if (idx > 0) HorizontalDivider(modifier = Modifier.padding(vertical = 6.dp), color = MaterialTheme.colorScheme.outline.copy(alpha = 0.4f))
                        Column {
                            Text(
                                text = "${log.actorName} · ${log.action} ${log.entityType}",
                                style = MaterialTheme.typography.bodySmall,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(log.details, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Text(formatDateTime(log.createdAt), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }

    // Invite Member Dialog
    if (showInviteDialog) {
        var role by remember { mutableStateOf(FamilyRole.MEMBER) }
        var contact by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showInviteDialog = false },
            title = { Text(strings.inviteMember) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = contact,
                        onValueChange = { contact = it },
                        label = { Text(strings.invitedContactOptional) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    if (isOwner) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = role == FamilyRole.MEMBER,
                                onClick = { role = FamilyRole.MEMBER },
                                label = { Text("Member") },
                            )
                            FilterChip(
                                selected = role == FamilyRole.ADMIN,
                                onClick = { role = FamilyRole.ADMIN },
                                label = { Text("Admin") },
                            )
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        onGenerateInvite(role, contact)
                        showInviteDialog = false
                    },
                ) { Text(strings.generateInvite) }
            },
            dismissButton = { TextButton(onClick = { showInviteDialog = false }) { Text(strings.cancel) } },
        )
    }

    // Switch / Create / Join Family Dialog
    if (showSwitchFamilyDialog) {
        var newFamilyName by remember { mutableStateOf("") }
        var joinCode by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showSwitchFamilyDialog = false },
            title = { Text(strings.switchFamily) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    state.families.forEach { fam ->
                        OutlinedButton(
                            onClick = {
                                onSwitchFamily(fam.familyId)
                                showSwitchFamilyDialog = false
                            },
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text("${fam.familyName} (${fam.familyCode}) · ${fam.role}")
                        }
                    }
                    HorizontalDivider()
                    OutlinedTextField(
                        value = newFamilyName,
                        onValueChange = { newFamilyName = it },
                        label = { Text(strings.familyNameLabel) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    Button(
                        onClick = {
                            if (newFamilyName.isNotBlank()) {
                                onCreateFamily(newFamilyName)
                                showSwitchFamilyDialog = false
                            }
                        },
                        enabled = newFamilyName.isNotBlank(),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(strings.createFamilyButton) }

                    OutlinedTextField(
                        value = joinCode,
                        onValueChange = { joinCode = it.uppercase() },
                        label = { Text(strings.inviteCodeLabel) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedButton(
                        onClick = {
                            if (joinCode.isNotBlank()) {
                                onJoinFamily(joinCode)
                                showSwitchFamilyDialog = false
                            }
                        },
                        enabled = joinCode.isNotBlank(),
                        modifier = Modifier.fillMaxWidth(),
                    ) { Text(strings.joinFamilyButton) }
                }
            },
            confirmButton = { TextButton(onClick = { showSwitchFamilyDialog = false }) { Text(strings.close) } },
        )
    }

    // Restore Backup Dialog
    if (showRestoreDialog) {
        var jsonInput by remember { mutableStateOf(lastBackupJson) }
        AlertDialog(
            onDismissRequest = { showRestoreDialog = false },
            title = { Text(strings.restoreBackup) },
            text = {
                OutlinedTextField(
                    value = jsonInput,
                    onValueChange = { jsonInput = it },
                    label = { Text("Paste Family Backup JSON") },
                    maxLines = 8,
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        if (jsonInput.isNotBlank()) {
                            onRestoreBackup(jsonInput) { showRestoreDialog = false }
                        }
                    },
                    enabled = jsonInput.isNotBlank(),
                ) { Text(strings.confirm) }
            },
            dismissButton = { TextButton(onClick = { showRestoreDialog = false }) { Text(strings.cancel) } },
        )
    }

    // Change Password Dialog
    if (showPasswordDialog) {
        var oldPass by remember { mutableStateOf("") }
        var newPass by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showPasswordDialog = false },
            title = { Text(strings.changePassword) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = oldPass,
                        onValueChange = { oldPass = it },
                        label = { Text(strings.oldPassword) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    OutlinedTextField(
                        value = newPass,
                        onValueChange = { newPass = it },
                        label = { Text(strings.newPasswordLabel) },
                        visualTransformation = PasswordVisualTransformation(),
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = { onChangePassword(oldPass, newPass) { showPasswordDialog = false } },
                    enabled = oldPass.isNotEmpty() && newPass.length >= 6,
                ) { Text(strings.save) }
            },
            dismissButton = { TextButton(onClick = { showPasswordDialog = false }) { Text(strings.cancel) } },
        )
    }

    // Remove member confirmation
    memberToRemove?.let { m ->
        ConfirmDeleteDialog(
            title = strings.removeMember,
            message = "${strings.removeMemberConfirm}\n\n${m.name}",
            confirmLabel = strings.removeMember,
            cancelLabel = strings.cancel,
            onConfirm = {
                onRemoveMember(m.userId)
                memberToRemove = null
            },
            onDismiss = { memberToRemove = null },
        )
    }
}

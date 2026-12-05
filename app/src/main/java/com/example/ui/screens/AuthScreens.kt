package com.example.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.unit.dp
import com.example.ui.components.SectionCard
import com.example.ui.i18n.AppLanguage
import com.example.ui.i18n.AppStrings
import com.example.ui.theme.GreenAccent
import com.example.ui.theme.NavyPrimary

private enum class AuthMode {
    LOGIN, SIGNUP, FORGOT
}

@Composable
fun AuthScreen(
    strings: AppStrings,
    language: AppLanguage,
    isLoading: Boolean,
    errorMessage: String?,
    statusMessage: String?,
    generatedResetCode: String?,
    onLanguageChange: (AppLanguage) -> Unit,
    onLogin: (String, String) -> Unit,
    onSignUp: (String, String?, String?, String) -> Unit,
    onRequestResetCode: (String) -> Unit,
    onResetPassword: (String, String, String, () -> Unit) -> Unit,
    onClearMessages: () -> Unit,
) {
    var mode by remember { mutableStateOf(AuthMode.LOGIN) }
    var name by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var mobile by remember { mutableStateOf("") }
    var identifier by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var confirmPassword by remember { mutableStateOf("") }
    var resetCode by remember { mutableStateOf("") }
    var showPassword by remember { mutableStateOf(false) }
    var localError by remember { mutableStateOf<String?>(null) }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .systemBarsPadding(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth().widthIn(max = 520.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = NavyPrimary,
                    ) {
                        Icon(
                            imageVector = Icons.Outlined.AccountBalanceWallet,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.padding(10.dp).size(24.dp),
                        )
                    }
                    Column {
                        Text(
                            text = strings.appName,
                            style = MaterialTheme.typography.titleLarge,
                            color = NavyPrimary,
                        )
                        Text(
                            text = strings.tagline,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }

                // Language quick toggle
                SegmentedLanguageButton(language = language, onLanguageChange = onLanguageChange)
            }

            Spacer(Modifier.height(24.dp))

            SectionCard(modifier = Modifier.widthIn(max = 520.dp)) {
                Text(
                    text = when (mode) {
                        AuthMode.LOGIN -> strings.loginTitle
                        AuthMode.SIGNUP -> strings.signUpTitle
                        AuthMode.FORGOT -> if (generatedResetCode == null) strings.forgotPasswordTitle else strings.resetPasswordTitle
                    },
                    style = MaterialTheme.typography.headlineMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                )

                Spacer(Modifier.height(16.dp))

                val activeErr = localError ?: errorMessage
                if (activeErr != null) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.errorContainer,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = activeErr,
                            color = MaterialTheme.colorScheme.onErrorContainer,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                }

                if (statusMessage != null) {
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = statusMessage,
                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(12.dp),
                        )
                    }
                    Spacer(Modifier.height(12.dp))
                }

                when (mode) {
                    AuthMode.LOGIN -> {
                        OutlinedTextField(
                            value = identifier,
                            onValueChange = { identifier = it; localError = null; onClearMessages() },
                            label = { Text(strings.emailOrMobileLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Person, null) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it; localError = null; onClearMessages() },
                            label = { Text(strings.passwordLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Lock, null) },
                            trailingIcon = {
                                IconButton(onClick = { showPassword = !showPassword }) {
                                    Icon(
                                        if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility,
                                        contentDescription = null,
                                    )
                                }
                            },
                            visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                            TextButton(onClick = { mode = AuthMode.FORGOT; localError = null; onClearMessages() }) {
                                Text(strings.forgotPasswordLink)
                            }
                        }
                        Spacer(Modifier.height(8.dp))
                        Button(
                            onClick = { onLogin(identifier, password) },
                            enabled = !isLoading,
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(12.dp),
                        ) {
                            if (isLoading) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = Color.White)
                            } else {
                                Text(strings.loginButton)
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        TextButton(
                            onClick = { mode = AuthMode.SIGNUP; localError = null; onClearMessages() },
                            modifier = Modifier.align(Alignment.CenterHorizontally),
                        ) {
                            Text(strings.createAccountPrompt)
                        }
                    }

                    AuthMode.SIGNUP -> {
                        OutlinedTextField(
                            value = name,
                            onValueChange = { name = it; localError = null; onClearMessages() },
                            label = { Text(strings.nameLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Badge, null) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = mobile,
                            onValueChange = { mobile = it; localError = null; onClearMessages() },
                            label = { Text(strings.mobileLabel) },
                            leadingIcon = { Icon(Icons.Outlined.PhoneAndroid, null) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = email,
                            onValueChange = { email = it; localError = null; onClearMessages() },
                            label = { Text(strings.emailLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Email, null) },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Email),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = password,
                            onValueChange = { password = it; localError = null; onClearMessages() },
                            label = { Text(strings.passwordLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Lock, null) },
                            visualTransformation = if (showPassword) VisualTransformation.None else PasswordVisualTransformation(),
                            trailingIcon = {
                                IconButton(onClick = { showPassword = !showPassword }) {
                                    Icon(if (showPassword) Icons.Outlined.VisibilityOff else Icons.Outlined.Visibility, null)
                                }
                            },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        OutlinedTextField(
                            value = confirmPassword,
                            onValueChange = { confirmPassword = it; localError = null },
                            label = { Text(strings.confirmPasswordLabel) },
                            leadingIcon = { Icon(Icons.Outlined.LockReset, null) },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(16.dp))
                        Button(
                            onClick = {
                                if (password != confirmPassword) {
                                    localError = "Passwords do not match."
                                } else {
                                    onSignUp(name, email, mobile, password)
                                }
                            },
                            enabled = !isLoading,
                            modifier = Modifier.fillMaxWidth().height(48.dp),
                            shape = RoundedCornerShape(12.dp),
                            colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                        ) {
                            if (isLoading) {
                                CircularProgressIndicator(modifier = Modifier.size(20.dp), strokeWidth = 2.dp, color = Color.White)
                            } else {
                                Text(strings.signUpButton)
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        TextButton(
                            onClick = { mode = AuthMode.LOGIN; localError = null; onClearMessages() },
                            modifier = Modifier.align(Alignment.CenterHorizontally),
                        ) {
                            Text(strings.alreadyHaveAccountPrompt)
                        }
                    }

                    AuthMode.FORGOT -> {
                        OutlinedTextField(
                            value = identifier,
                            onValueChange = { identifier = it; localError = null; onClearMessages() },
                            label = { Text(strings.emailOrMobileLabel) },
                            leadingIcon = { Icon(Icons.Outlined.Person, null) },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Spacer(Modifier.height(12.dp))
                        if (generatedResetCode == null) {
                            Button(
                                onClick = { onRequestResetCode(identifier) },
                                enabled = !isLoading,
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                shape = RoundedCornerShape(12.dp),
                            ) {
                                Text(strings.sendResetCode)
                            }
                        } else {
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.primaryContainer,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Column(modifier = Modifier.padding(12.dp)) {
                                    Text(
                                        text = "Reset Verification Code (valid 15 min)",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    )
                                    Text(
                                        text = generatedResetCode,
                                        style = MaterialTheme.typography.headlineMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                                    )
                                }
                            }
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = resetCode,
                                onValueChange = { resetCode = it; localError = null },
                                label = { Text(strings.resetCodeLabel) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(12.dp))
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it; localError = null },
                                label = { Text(strings.newPasswordLabel) },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(16.dp))
                            Button(
                                onClick = {
                                    onResetPassword(identifier, resetCode, password) {
                                        mode = AuthMode.LOGIN
                                        password = ""
                                        resetCode = ""
                                    }
                                },
                                enabled = !isLoading,
                                modifier = Modifier.fillMaxWidth().height(48.dp),
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
                            ) {
                                Text(strings.resetPasswordButton)
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        TextButton(
                            onClick = { mode = AuthMode.LOGIN; localError = null; onClearMessages() },
                            modifier = Modifier.align(Alignment.CenterHorizontally),
                        ) {
                            Text(strings.backToLogin)
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun FamilyOnboardingScreen(
    userName: String,
    strings: AppStrings,
    isLoading: Boolean,
    errorMessage: String?,
    onCreateFamily: (String) -> Unit,
    onJoinFamily: (String) -> Unit,
    onLogout: () -> Unit,
) {
    var familyName by remember { mutableStateOf("") }
    var inviteCode by remember { mutableStateOf("") }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .systemBarsPadding()
            .verticalScroll(rememberScrollState())
            .padding(20.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().widthIn(max = 560.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column {
                Text(strings.setupFamilyTitle, style = MaterialTheme.typography.titleLarge, color = NavyPrimary)
                Text(userName, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            TextButton(onClick = onLogout) {
                Text(strings.logout)
            }
        }

        Spacer(Modifier.height(20.dp))

        if (errorMessage != null) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.errorContainer,
                modifier = Modifier.fillMaxWidth().widthIn(max = 560.dp),
            ) {
                Text(
                    text = errorMessage,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(12.dp),
                )
            }
            Spacer(Modifier.height(12.dp))
        }

        SectionCard(modifier = Modifier.widthIn(max = 560.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Outlined.HomeWork, null, tint = NavyPrimary)
                Text(strings.createFamilyTitle, style = MaterialTheme.typography.titleMedium)
            }
            Spacer(Modifier.height(6.dp))
            Text(strings.createFamilySubtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = familyName,
                onValueChange = { familyName = it },
                label = { Text(strings.familyNameLabel) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { onCreateFamily(familyName) },
                enabled = !isLoading && familyName.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
            ) {
                Text(strings.createFamilyButton)
            }
        }

        Spacer(Modifier.height(16.dp))

        SectionCard(modifier = Modifier.widthIn(max = 560.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Icon(Icons.Outlined.GroupAdd, null, tint = GreenAccent)
                Text(strings.joinFamilyTitle, style = MaterialTheme.typography.titleMedium)
            }
            Spacer(Modifier.height(6.dp))
            Text(strings.joinFamilySubtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(12.dp))
            OutlinedTextField(
                value = inviteCode,
                onValueChange = { inviteCode = it.uppercase() },
                label = { Text(strings.inviteCodeLabel) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(12.dp))
            Button(
                onClick = { onJoinFamily(inviteCode) },
                enabled = !isLoading && inviteCode.isNotBlank(),
                modifier = Modifier.fillMaxWidth().height(48.dp),
                shape = RoundedCornerShape(12.dp),
                colors = ButtonDefaults.buttonColors(containerColor = GreenAccent),
            ) {
                Text(strings.joinFamilyButton)
            }
        }
    }
}

@Composable
fun SegmentedLanguageButton(
    language: AppLanguage,
    onLanguageChange: (AppLanguage) -> Unit,
) {
    Surface(
        shape = RoundedCornerShape(10.dp),
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outline),
    ) {
        Row(modifier = Modifier.padding(2.dp)) {
            AppLanguage.entries.forEach { entry ->
                val selected = entry == language
                Surface(
                    onClick = { onLanguageChange(entry) },
                    shape = RoundedCornerShape(8.dp),
                    color = if (selected) NavyPrimary else Color.Transparent,
                ) {
                    Text(
                        text = if (entry == AppLanguage.EN) "EN" else "हिन्दी",
                        style = MaterialTheme.typography.labelMedium,
                        color = if (selected) Color.White else MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                    )
                }
            }
        }
    }
}

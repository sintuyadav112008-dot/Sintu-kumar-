package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

private val DarkColorScheme = darkColorScheme(
    primary = Color(0xFF7FA8DC),
    onPrimary = Color(0xFF091B33),
    primaryContainer = Color(0xFF1A3A63),
    onPrimaryContainer = Color(0xFFD6E4F7),
    secondary = Color(0xFF4ADE80),
    onSecondary = Color(0xFF052E16),
    secondaryContainer = Color(0xFF14532D),
    onSecondaryContainer = Color(0xFFDCFCE7),
    tertiary = Color(0xFFFBBF24),
    background = Color(0xFF0B1320),
    onBackground = Color(0xFFF1F5F9),
    surface = Color(0xFF111C2E),
    onSurface = Color(0xFFF1F5F9),
    surfaceVariant = Color(0xFF1B2940),
    onSurfaceVariant = Color(0xFFCBD5E1),
    outline = Color(0xFF2C3E5A),
    error = Color(0xFFF87171),
    errorContainer = Color(0xFF7F1D1D),
    onErrorContainer = Color(0xFFFEE2E2),
)

private val LightColorScheme = lightColorScheme(
    primary = NavyPrimary,
    onPrimary = PureWhite,
    primaryContainer = NavyLightContainer,
    onPrimaryContainer = NavyPrimary,
    secondary = GreenAccent,
    onSecondary = PureWhite,
    secondaryContainer = GreenAccentLight,
    onSecondaryContainer = Color(0xFF052E16),
    tertiary = WarningAmber,
    onTertiary = PureWhite,
    background = LightBackground,
    onBackground = TextPrimary,
    surface = PureWhite,
    onSurface = TextPrimary,
    surfaceVariant = SoftSurfaceVariant,
    onSurfaceVariant = TextSecondary,
    outline = HairlineBorder,
    error = ErrorCrimson,
    onError = PureWhite,
    errorContainer = ErrorCrimsonLight,
    onErrorContainer = Color(0xFF7F1D1D),
)

@Composable
fun MyApplicationTheme(
    darkTheme: Boolean = false,
    content: @Composable () -> Unit,
) {
    val colorScheme = if (darkTheme) DarkColorScheme else LightColorScheme

    MaterialTheme(
        colorScheme = colorScheme,
        typography = Typography,
        content = content,
    )
}

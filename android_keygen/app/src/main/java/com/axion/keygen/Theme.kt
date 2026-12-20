package com.axion.keygen

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

object AxionColors {
    val Canvas = Color(0xFF0B1220)
    val Surface = Color(0xFF111C2D)
    val SurfaceElevated = Color(0xFF17253B)
    val Border = Color(0xFF23334C)
    val TealPrimary = Color(0xFF0D9488)
    val TealLight = Color(0xFF2DD4BF)
    val Amber = Color(0xFFF59E0B)
    val AmberSoft = Color(0xFFFDE68A)
    val TextPrimary = Color(0xFFF1F5F9)
    val TextSecondary = Color(0xFF94A3B8)
    val Danger = Color(0xFFEF4444)
    val Success = Color(0xFF10B981)
}

private val OwnerDarkColorScheme = darkColorScheme(
    primary = AxionColors.TealPrimary,
    onPrimary = Color.White,
    secondary = AxionColors.Amber,
    onSecondary = Color(0xFF111827),
    background = AxionColors.Canvas,
    onBackground = AxionColors.TextPrimary,
    surface = AxionColors.Surface,
    onSurface = AxionColors.TextPrimary,
    surfaceVariant = AxionColors.SurfaceElevated,
    onSurfaceVariant = AxionColors.TextSecondary,
    outline = AxionColors.Border,
    error = AxionColors.Danger,
    onError = Color.White,
)

@Composable
fun AxionKeygenTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = OwnerDarkColorScheme,
        content = content,
    )
}

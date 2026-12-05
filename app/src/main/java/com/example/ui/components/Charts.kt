package com.example.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.example.ui.theme.ChartPalette
import com.example.ui.theme.GreenAccent
import com.example.ui.theme.NavyPrimary
import com.example.ui.theme.TabularNumberStyle
import kotlin.math.max

data class PieSlice(
    val label: String,
    val amount: Double,
    val color: Color,
)

data class BarGroup(
    val label: String,
    val primaryValue: Double,
    val secondaryValue: Double? = null,
)

data class LinePoint(
    val label: String,
    val value: Double,
)

@Composable
fun ExpensePieChart(
    slices: List<PieSlice>,
    emptyText: String,
    modifier: Modifier = Modifier,
) {
    val total = slices.sumOf { it.amount }
    if (slices.isEmpty() || total <= 0.0) {
        Box(
            modifier = modifier
                .fillMaxWidth()
                .height(140.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = emptyText,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Box(
            modifier = Modifier.size(144.dp),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val strokeWidth = 28.dp.toPx()
                val diameter = size.minDimension - strokeWidth
                val topLeft = Offset((size.width - diameter) / 2f, (size.height - diameter) / 2f)
                var startAngle = -90f
                slices.forEach { slice ->
                    val sweep = ((slice.amount / total) * 360.0).toFloat()
                    drawArc(
                        color = slice.color,
                        startAngle = startAngle,
                        sweepAngle = max(sweep - 1.5f, 0.5f),
                        useCenter = false,
                        topLeft = topLeft,
                        size = Size(diameter, diameter),
                        style = Stroke(width = strokeWidth, cap = StrokeCap.Butt),
                    )
                    startAngle += sweep
                }
            }
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = formatCurrencyCompact(total),
                    style = MaterialTheme.typography.titleSmall.merge(TabularNumberStyle),
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
            }
        }

        Column(
            modifier = Modifier.weight(1f),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            slices.take(6).forEach { slice ->
                val pct = ((slice.amount / total) * 100.0).toInt()
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(CircleShape)
                                .background(slice.color),
                        )
                        Text(
                            text = slice.label,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurface,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.width(8.dp))
                    Text(
                        text = "$pct% · ${formatCurrencyCompact(slice.amount)}",
                        style = MaterialTheme.typography.labelSmall.merge(TabularNumberStyle),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
    }
}

@Composable
fun ComparisonBarChart(
    groups: List<BarGroup>,
    primaryLabel: String,
    secondaryLabel: String? = null,
    primaryColor: Color = GreenAccent,
    secondaryColor: Color = NavyPrimary,
    emptyText: String,
    modifier: Modifier = Modifier,
) {
    val maxVal = groups.maxOfOrNull { max(it.primaryValue, it.secondaryValue ?: 0.0) } ?: 0.0
    if (groups.isEmpty() || maxVal <= 0.0) {
        Box(
            modifier = modifier
                .fillMaxWidth()
                .height(160.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = emptyText,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(primaryColor))
                Text(primaryLabel, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (secondaryLabel != null) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(modifier = Modifier.size(10.dp).clip(CircleShape).background(secondaryColor))
                    Text(secondaryLabel, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        val gridColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(160.dp),
        ) {
            val chartHeight = size.height - 16.dp.toPx()
            for (i in 0..3) {
                val y = chartHeight * (i / 3f)
                drawLine(color = gridColor, start = Offset(0f, y), end = Offset(size.width, y), strokeWidth = 1.dp.toPx())
            }

            val groupWidth = size.width / groups.size
            groups.forEachIndexed { idx, group ->
                val hasSecondary = group.secondaryValue != null
                val barWidth = (groupWidth * if (hasSecondary) 0.28f else 0.45f).coerceAtMost(28.dp.toPx())
                val centerX = idx * groupWidth + groupWidth / 2f

                val h1 = ((group.primaryValue / maxVal) * (chartHeight - 8.dp.toPx())).toFloat().coerceAtLeast(2f)
                val x1 = if (hasSecondary) centerX - barWidth - 3.dp.toPx() else centerX - barWidth / 2f
                drawRoundRect(
                    color = primaryColor,
                    topLeft = Offset(x1, chartHeight - h1),
                    size = Size(barWidth, h1),
                    cornerRadius = CornerRadius(4.dp.toPx(), 4.dp.toPx()),
                )

                if (hasSecondary) {
                    val v2 = group.secondaryValue ?: 0.0
                    val h2 = ((v2 / maxVal) * (chartHeight - 8.dp.toPx())).toFloat().coerceAtLeast(2f)
                    val x2 = centerX + 3.dp.toPx()
                    drawRoundRect(
                        color = secondaryColor,
                        topLeft = Offset(x2, chartHeight - h2),
                        size = Size(barWidth, h2),
                        cornerRadius = CornerRadius(4.dp.toPx(), 4.dp.toPx()),
                    )
                }
            }
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceAround) {
            groups.forEach { group ->
                Text(
                    text = group.label,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
fun TrendLineChart(
    points: List<LinePoint>,
    lineColor: Color = NavyPrimary,
    emptyText: String,
    modifier: Modifier = Modifier,
) {
    val maxVal = points.maxOfOrNull { it.value } ?: 0.0
    if (points.isEmpty() || maxVal <= 0.0) {
        Box(
            modifier = modifier
                .fillMaxWidth()
                .height(150.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = emptyText,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        return
    }

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        val gridColor = MaterialTheme.colorScheme.outline.copy(alpha = 0.5f)
        Canvas(
            modifier = Modifier
                .fillMaxWidth()
                .height(150.dp),
        ) {
            val h = size.height - 16.dp.toPx()
            val w = size.width
            for (i in 0..3) {
                val y = h * (i / 3f)
                drawLine(color = gridColor, start = Offset(0f, y), end = Offset(w, y), strokeWidth = 1.dp.toPx())
            }

            val coords = points.mapIndexed { idx, pt ->
                val x = if (points.size == 1) w / 2f else (idx.toFloat() / (points.size - 1)) * (w - 24.dp.toPx()) + 12.dp.toPx()
                val y = h - ((pt.value / maxVal) * (h - 16.dp.toPx())).toFloat()
                Offset(x, y)
            }

            if (coords.size >= 2) {
                val areaPath = Path().apply {
                    moveTo(coords.first().x, h)
                    coords.forEach { lineTo(it.x, it.y) }
                    lineTo(coords.last().x, h)
                    close()
                }
                drawPath(
                    path = areaPath,
                    brush = Brush.verticalGradient(
                        colors = listOf(lineColor.copy(alpha = 0.22f), lineColor.copy(alpha = 0.01f)),
                    ),
                )

                val linePath = Path().apply {
                    moveTo(coords.first().x, coords.first().y)
                    for (i in 1 until coords.size) {
                        lineTo(coords[i].x, coords[i].y)
                    }
                }
                drawPath(
                    path = linePath,
                    color = lineColor,
                    style = Stroke(width = 3.dp.toPx(), cap = StrokeCap.Round),
                )
            }

            coords.forEach { pt ->
                drawCircle(color = Color.White, radius = 5.dp.toPx(), center = pt)
                drawCircle(color = lineColor, radius = 3.5.dp.toPx(), center = pt)
            }
        }

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            val displayed = if (points.size > 6) listOf(points.first(), points[points.size / 2], points.last()) else points
            displayed.forEach { pt ->
                Text(
                    text = pt.label,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

fun buildCategorySlices(totalsByCategory: Map<String, Double>): List<PieSlice> {
    return totalsByCategory.entries
        .filter { it.value > 0.0 }
        .sortedByDescending { it.value }
        .mapIndexed { idx, entry ->
            PieSlice(
                label = entry.key,
                amount = entry.value,
                color = ChartPalette[idx % ChartPalette.size],
            )
        }
}

package com.example.data.export

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.graphics.pdf.PdfDocument
import androidx.core.content.FileProvider
import com.example.data.local.ExpenseEntity
import com.example.data.local.IncomeEntity
import com.example.data.local.RationTransactionEntity
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class ReportPayload(
    val familyName: String,
    val familyCode: String,
    val reportTitle: String,
    val periodLabel: String,
    val totalIncome: Double,
    val totalExpenses: Double,
    val totalRation: Double,
    val monthlyBudget: Double,
    val savings: Double,
    val categoryTotals: List<Pair<String, Double>>,
    val memberTotals: List<Pair<String, Double>>,
    val expenses: List<ExpenseEntity>,
    val rations: List<RationTransactionEntity>,
    val incomes: List<IncomeEntity>,
)

object ReportExporter {
    private val dateFmt = SimpleDateFormat("dd MMM yyyy", Locale.US)

    fun exportPdfReport(context: Context, payload: ReportPayload): File {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeTitle = payload.reportTitle.lowercase(Locale.US).replace(Regex("[^a-z0-9]+"), "_")
        val file = File(dir, "smart_ghar_kharcha_${safeTitle}_${System.currentTimeMillis()}.pdf")

        val pdf = PdfDocument()
        val pageWidth = 595
        val pageHeight = 842
        var pageNum = 1
        var pageInfo = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create()
        var page = pdf.startPage(pageInfo)
        var canvas = page.canvas
        var y = 46f

        val headerPaint = Paint().apply {
            color = Color.rgb(15, 41, 74)
            textSize = 18f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val subHeaderPaint = Paint().apply {
            color = Color.rgb(71, 85, 105)
            textSize = 11f
        }
        val sectionPaint = Paint().apply {
            color = Color.rgb(15, 41, 74)
            textSize = 13f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
        }
        val bodyPaint = Paint().apply {
            color = Color.rgb(15, 23, 42)
            textSize = 10.5f
        }
        val linePaint = Paint().apply {
            color = Color.rgb(220, 227, 238)
            strokeWidth = 1f
        }

        fun ensureSpace(needed: Float) {
            if (y + needed > pageHeight - 40f) {
                pdf.finishPage(page)
                pageNum++
                pageInfo = PdfDocument.PageInfo.Builder(pageWidth, pageHeight, pageNum).create()
                page = pdf.startPage(pageInfo)
                canvas = page.canvas
                y = 46f
            }
        }

        // Title
        canvas.drawText("Sintu and Parasant Smart Kharcha Home — ${payload.reportTitle}", 36f, y, headerPaint)
        y += 18f
        canvas.drawText("${payload.familyName} (${payload.familyCode})  |  Period: ${payload.periodLabel}", 36f, y, subHeaderPaint)
        y += 10f
        canvas.drawLine(36f, y, pageWidth - 36f, y, linePaint)
        y += 20f

        // Summary KPIs
        canvas.drawText("Financial Summary", 36f, y, sectionPaint)
        y += 18f
        val kpis = listOf(
            "Monthly Budget: Rs. ${money(payload.monthlyBudget)}",
            "Total Income: Rs. ${money(payload.totalIncome)}",
            "Total Expenses: Rs. ${money(payload.totalExpenses)}",
            "Ration Expenses: Rs. ${money(payload.totalRation)}",
            "Net Savings: Rs. ${money(payload.savings)}",
        )
        kpis.forEach { line ->
            canvas.drawText(line, 44f, y, bodyPaint)
            y += 15f
        }
        y += 10f

        // Category Totals
        if (payload.categoryTotals.isNotEmpty()) {
            ensureSpace(40f)
            canvas.drawText("Category-wise Breakdown", 36f, y, sectionPaint)
            y += 16f
            payload.categoryTotals.forEach { (cat, amt) ->
                ensureSpace(16f)
                canvas.drawText(cat.take(36), 44f, y, bodyPaint)
                canvas.drawText("Rs. ${money(amt)}", 420f, y, bodyPaint)
                y += 15f
            }
            y += 10f
        }

        // Member Totals
        if (payload.memberTotals.isNotEmpty()) {
            ensureSpace(40f)
            canvas.drawText("Member-wise Expenses", 36f, y, sectionPaint)
            y += 16f
            payload.memberTotals.forEach { (member, amt) ->
                ensureSpace(16f)
                canvas.drawText(member.take(36), 44f, y, bodyPaint)
                canvas.drawText("Rs. ${money(amt)}", 420f, y, bodyPaint)
                y += 15f
            }
            y += 10f
        }

        // Ration Rows
        if (payload.rations.isNotEmpty()) {
            ensureSpace(40f)
            canvas.drawText("Ration Transactions (${payload.rations.size})", 36f, y, sectionPaint)
            y += 16f
            payload.rations.forEach { r ->
                ensureSpace(16f)
                val date = dateFmt.format(Date(r.purchaseDate))
                canvas.drawText("$date | ${r.productName.take(20)} (${r.quantity} ${r.unit}) | ${r.addedByName.take(12)}", 40f, y, bodyPaint)
                canvas.drawText("Rs. ${money(r.totalAmount)}", 455f, y, bodyPaint)
                y += 14f
            }
            y += 10f
        }

        // Expense Rows
        if (payload.expenses.isNotEmpty()) {
            ensureSpace(40f)
            canvas.drawText("Household Expenses (${payload.expenses.size})", 36f, y, sectionPaint)
            y += 16f
            payload.expenses.forEach { e ->
                ensureSpace(16f)
                val date = dateFmt.format(Date(e.expenseDate))
                canvas.drawText("$date | ${e.categoryName.take(20)} - ${e.description.take(18)} | ${e.paymentMethod}", 40f, y, bodyPaint)
                canvas.drawText("Rs. ${money(e.amount)}", 455f, y, bodyPaint)
                y += 14f
            }
        }

        pdf.finishPage(page)
        FileOutputStream(file).use { out -> pdf.writeTo(out) }
        pdf.close()
        return file
    }

    fun exportExcelReport(context: Context, payload: ReportPayload): File {
        val dir = File(context.cacheDir, "exports").apply { mkdirs() }
        val safeTitle = payload.reportTitle.lowercase(Locale.US).replace(Regex("[^a-z0-9]+"), "_")
        val file = File(dir, "smart_ghar_kharcha_${safeTitle}_${System.currentTimeMillis()}.xls")

        val sb = StringBuilder()
        sb.append(
            """<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Styles>
  <Style ss:ID="Header"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F294A" ss:Pattern="Solid"/></Style>
  <Style ss:ID="Bold"><Font ss:Bold="1"/></Style>
 </Styles>
"""
        )

        // Sheet 1: Summary
        sb.append("<Worksheet ss:Name=\"Summary\"><Table>")
        sb.append(rowXml(listOf("Sintu and Parasant Smart Kharcha Home", payload.reportTitle), isHeader = true))
        sb.append(rowXml(listOf("Family", "${payload.familyName} (${payload.familyCode})")))
        sb.append(rowXml(listOf("Period", payload.periodLabel)))
        sb.append(rowXml(listOf("Monthly Budget", money(payload.monthlyBudget))))
        sb.append(rowXml(listOf("Total Income", money(payload.totalIncome))))
        sb.append(rowXml(listOf("Total Expenses", money(payload.totalExpenses))))
        sb.append(rowXml(listOf("Ration Expenses", money(payload.totalRation))))
        sb.append(rowXml(listOf("Net Savings", money(payload.savings))))
        sb.append(rowXml(listOf("", "")))
        sb.append(rowXml(listOf("Category", "Amount (INR)"), isHeader = true))
        payload.categoryTotals.forEach { (cat, amt) ->
            sb.append(rowXml(listOf(cat, money(amt))))
        }
        sb.append("</Table></Worksheet>")

        // Sheet 2: Ration
        sb.append("<Worksheet ss:Name=\"Ration\"><Table>")
        sb.append(rowXml(listOf("Date", "Product", "Category", "Qty", "Unit", "Rate", "Total", "Shop", "Added By", "Notes"), isHeader = true))
        payload.rations.forEach { r ->
            sb.append(
                rowXml(
                    listOf(
                        dateFmt.format(Date(r.purchaseDate)),
                        r.productName,
                        r.categoryName,
                        r.quantity.toString(),
                        r.unit,
                        money(r.ratePerUnit),
                        money(r.totalAmount),
                        r.shopName,
                        r.addedByName,
                        r.notes,
                    )
                )
            )
        }
        sb.append("</Table></Worksheet>")

        // Sheet 3: Household Expenses
        sb.append("<Worksheet ss:Name=\"Expenses\"><Table>")
        sb.append(rowXml(listOf("Date", "Category", "Amount", "Payment Method", "Description", "Added By"), isHeader = true))
        payload.expenses.forEach { e ->
            sb.append(
                rowXml(
                    listOf(
                        dateFmt.format(Date(e.expenseDate)),
                        e.categoryName,
                        money(e.amount),
                        e.paymentMethod,
                        e.description,
                        e.addedByName,
                    )
                )
            )
        }
        sb.append("</Table></Worksheet>")

        // Sheet 4: Income
        sb.append("<Worksheet ss:Name=\"Income\"><Table>")
        sb.append(rowXml(listOf("Date", "Source", "Amount", "Description", "Added By"), isHeader = true))
        payload.incomes.forEach { i ->
            sb.append(
                rowXml(
                    listOf(
                        dateFmt.format(Date(i.incomeDate)),
                        i.sourceName,
                        money(i.amount),
                        i.description,
                        i.addedByName,
                    )
                )
            )
        }
        sb.append("</Table></Worksheet>")

        sb.append("</Workbook>")
        file.writeText(sb.toString(), Charsets.UTF_8)
        return file
    }

    fun saveBackupFile(context: Context, familyCode: String, jsonContent: String): File {
        val dir = File(context.filesDir, "backups").apply { mkdirs() }
        val file = File(dir, "backup_${familyCode}_${System.currentTimeMillis()}.json")
        file.writeText(jsonContent, Charsets.UTF_8)
        return file
    }

    fun shareFile(context: Context, file: File, mimeType: String, chooserTitle: String) {
        val uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = mimeType
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, chooserTitle).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(chooser)
    }

    private fun rowXml(cells: List<String>, isHeader: Boolean = false): String {
        val styleAttr = if (isHeader) " ss:StyleID=\"Header\"" else ""
        return buildString {
            append("<Row>")
            cells.forEach { value ->
                append("<Cell$styleAttr><Data ss:Type=\"String\">${escapeXml(value)}</Data></Cell>")
            }
            append("</Row>")
        }
    }

    private fun escapeXml(input: String): String {
        return input
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
            .replace("'", "&apos;")
    }

    private fun money(amount: Double): String = String.format(Locale.US, "%.2f", amount)
}
